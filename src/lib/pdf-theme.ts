import jsPDF from 'jspdf';

export type RgbColor = readonly [number, number, number];

export const PDF_COLORS = {
  obsidian: [25, 5, 11] as RgbColor,
  slate900: [27, 13, 17] as RgbColor,
  slate600: [94, 69, 76] as RgbColor,
  slate500: [118, 95, 102] as RgbColor,
  cobalt: [190, 18, 60] as RgbColor,
  cobaltDark: [159, 18, 57] as RgbColor,
  cobaltTint: [255, 241, 242] as RgbColor,
  cobaltBorder: [254, 205, 211] as RgbColor,
  skyAccent: [251, 113, 133] as RgbColor,
  paper: [250, 245, 245] as RgbColor,
  white: [255, 255, 255] as RgbColor,
  border: [236, 224, 227] as RgbColor,
  borderStrong: [224, 204, 210] as RgbColor,
  emeraldInk: [4, 120, 87] as RgbColor,
  emeraldBg: [236, 253, 245] as RgbColor,
  emeraldBorder: [167, 243, 208] as RgbColor,
  skyInk: [159, 18, 57] as RgbColor,
  skyBg: [255, 241, 242] as RgbColor,
  skyBorder: [254, 205, 211] as RgbColor,
  amberInk: [180, 83, 9] as RgbColor,
  amberBg: [255, 251, 235] as RgbColor,
  amberBorder: [253, 230, 138] as RgbColor,
  roseInk: [190, 18, 60] as RgbColor,
  roseBg: [255, 241, 242] as RgbColor,
  roseBorder: [254, 205, 211] as RgbColor,
};

export type SemanticTone = 'cobalt' | 'emerald' | 'sky' | 'amber' | 'rose' | 'neutral';

export function getTonePalette(tone: SemanticTone): {
  ink: RgbColor;
  bg: RgbColor;
  border: RgbColor;
} {
  switch (tone) {
    case 'emerald':
      return {
        ink: PDF_COLORS.emeraldInk,
        bg: PDF_COLORS.emeraldBg,
        border: PDF_COLORS.emeraldBorder,
      };
    case 'sky':
      return {
        ink: PDF_COLORS.skyInk,
        bg: PDF_COLORS.skyBg,
        border: PDF_COLORS.skyBorder,
      };
    case 'amber':
      return {
        ink: PDF_COLORS.amberInk,
        bg: PDF_COLORS.amberBg,
        border: PDF_COLORS.amberBorder,
      };
    case 'rose':
      return {
        ink: PDF_COLORS.roseInk,
        bg: PDF_COLORS.roseBg,
        border: PDF_COLORS.roseBorder,
      };
    case 'neutral':
      return {
        ink: PDF_COLORS.slate600,
        bg: PDF_COLORS.paper,
        border: PDF_COLORS.border,
      };
    case 'cobalt':
    default:
      return {
        ink: PDF_COLORS.cobalt,
        bg: PDF_COLORS.cobaltTint,
        border: PDF_COLORS.cobaltBorder,
      };
  }
}

/**
 * Strips/normalizes characters outside standard WinAnsi Helvetica range so
 * user-entered remarks, emojis, or currency symbols never render as mojibake.
 */
export function safePdfText(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[•·]/g, '|')
    .replace(/→/g, '->')
    .replace(/✅|✓/g, '[OK]')
    .replace(/❌|✗/g, '[X]')
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, '')
    .replace(/\s+\|\s+\|/g, ' |')
    .trim();
}

export function pdfINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return 'Rs. 0';
  const sign = num < 0 ? '- ' : '';
  return `${sign}Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
    Math.abs(num)
  )}`;
}

export function formatPdfDate(raw?: string | null): string {
  const dt = raw ? new Date(raw) : new Date();
  if (Number.isNaN(dt.getTime())) {
    return safePdfText(raw || '');
  }
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPdfDateTime(raw?: string | null): string {
  const dt = raw ? new Date(raw) : new Date();
  if (Number.isNaN(dt.getTime())) return formatPdfDate();
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function computeAcademicGrade(pct: number | null): {
  grade: string;
  descriptor: string;
  tone: SemanticTone;
} {
  if (pct === null || Number.isNaN(pct)) {
    return { grade: '-', descriptor: 'Not Graded', tone: 'neutral' };
  }
  if (pct >= 90) return { grade: 'A+', descriptor: 'Distinction', tone: 'emerald' };
  if (pct >= 80) return { grade: 'A', descriptor: 'Excellent', tone: 'emerald' };
  if (pct >= 70) return { grade: 'B+', descriptor: 'Very Good', tone: 'sky' };
  if (pct >= 60) return { grade: 'B', descriptor: 'Proficient', tone: 'cobalt' };
  if (pct >= 45) return { grade: 'C', descriptor: 'Satisfactory', tone: 'amber' };
  return { grade: 'D', descriptor: 'Needs Support', tone: 'rose' };
}

/**
 * Ensures enough vertical space remains before hitting the bottom footer safe margin.
 */
export function ensurePdfSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 54) {
    doc.addPage();
    return 38;
  }
  return currentY;
}

/**
 * Draws the geometric 3-layer BatchFlow emblem matching Logo.tsx purely in crisp PDF vectors.
 */
export function drawBatchFlowEmblem(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  variant: 'dark' | 'light' = 'dark'
): void {
  const r = Math.max(3, size * 0.22);
  if (variant === 'dark') {
    doc.setFillColor(...PDF_COLORS.obsidian);
    doc.setDrawColor(...PDF_COLORS.cobalt);
    doc.setLineWidth(0.75);
    doc.roundedRect(x, y, size, size, r, r, 'FD');
  } else {
    doc.setFillColor(...PDF_COLORS.cobaltTint);
    doc.setDrawColor(...PDF_COLORS.cobaltBorder);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, y, size, size, r, r, 'FD');
  }

  const s = size / 64;
  doc.setLineCap('round');
  doc.setLineJoin('round');
  doc.setLineWidth(Math.max(1.1, 3.2 * s));

  // Top closed diamond
  doc.setDrawColor(...(variant === 'dark' ? PDF_COLORS.white : PDF_COLORS.cobalt));
  doc.line(x + 16 * s, y + 23 * s, x + 32 * s, y + 14 * s);
  doc.line(x + 32 * s, y + 14 * s, x + 48 * s, y + 23 * s);
  doc.line(x + 48 * s, y + 23 * s, x + 32 * s, y + 32 * s);
  doc.line(x + 32 * s, y + 32 * s, x + 16 * s, y + 23 * s);

  // Middle cyan/cobalt chevron
  doc.setDrawColor(...(variant === 'dark' ? PDF_COLORS.skyAccent : PDF_COLORS.obsidian));
  doc.line(x + 16 * s, y + 33 * s, x + 32 * s, y + 42 * s);
  doc.line(x + 32 * s, y + 42 * s, x + 48 * s, y + 33 * s);

  // Bottom chevron
  doc.setDrawColor(...(variant === 'dark' ? ([253, 164, 175] as RgbColor) : PDF_COLORS.cobalt));
  doc.line(x + 16 * s, y + 42.5 * s, x + 32 * s, y + 51.5 * s);
  doc.line(x + 32 * s, y + 51.5 * s, x + 48 * s, y + 42.5 * s);
}

/**
 * Draws a monogrammed Obsidian Institute Crest with Cobalt corner detail.
 */
export function drawInstituteCrest(
  doc: jsPDF,
  x: number,
  y: number,
  size: number,
  instituteName: string
): void {
  const words = safePdfText(instituteName)
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w));
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0]?.slice(0, 2) || 'BF').toUpperCase();

  const r = Math.max(4, size * 0.22);
  doc.setFillColor(...PDF_COLORS.obsidian);
  doc.setDrawColor(...PDF_COLORS.borderStrong);
  doc.setLineWidth(0.75);
  doc.roundedRect(x, y, size, size, r, r, 'FD');

  // Subtle top accent bar inside crest
  doc.setFillColor(...PDF_COLORS.cobalt);
  doc.rect(x + 4, y + 3.5, size - 8, 2.2, 'F');

  doc.setTextColor(...PDF_COLORS.white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(size * 0.39);
  doc.text(initials, x + size / 2, y + size * 0.65, { align: 'center' });
}

export interface ExecutiveMastheadOptions {
  kicker: string;
  organizationName: string;
  subtitleLines?: string[];
  documentTitle: string;
  referenceLabel: string;
  referenceValue: string;
  issuedDate?: string;
  statusBadge?: {
    text: string;
    tone: SemanticTone;
  };
  useBatchFlowLogo?: boolean;
}

/**
 * Draws an architectural white-and-alabaster letterhead with a crisp Cobalt top stripe,
 * crest/emblem, left identity column, and right-aligned Document Meta card.
 * Returns the next safe Y coordinate below the masthead.
 */
export function drawExecutiveMasthead(doc: jsPDF, opts: ExecutiveMastheadOptions): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const cardWidth = 172;
  const cardX = pageWidth - margin - cardWidth;

  const cleanSubLines = (opts.subtitleLines ?? [])
    .map((l) => safePdfText(l))
    .filter(Boolean);

  // Measure left text height cleanly
  const textX = margin + 48;
  const leftMaxWidth = cardX - textX - 18;

  doc.setFont('helvetica', 'bold');
  let titleFontSize = 16;
  const cleanOrgName = safePdfText(opts.organizationName) || 'BatchFlow Institute';
  if (doc.getTextWidth(cleanOrgName) > leftMaxWidth * 1.65) {
    titleFontSize = 13.5;
  }
  doc.setFontSize(titleFontSize);
  const titleLines = doc.splitTextToSize(cleanOrgName, leftMaxWidth) as string[];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const wrappedSubs: string[] = [];
  for (const sub of cleanSubLines) {
    const parts = doc.splitTextToSize(sub, leftMaxWidth) as string[];
    wrappedSubs.push(...parts);
  }

  const leftTextHeight = 14 + titleLines.length * (titleFontSize + 2) + wrappedSubs.length * 11;
  const rightCardHeight = opts.statusBadge ? 80 : 62;
  const bandHeight = Math.max(98, leftTextHeight + 28, rightCardHeight + 32);

  // Soft Alabaster masthead band
  doc.setFillColor(...PDF_COLORS.paper);
  doc.rect(0, 0, pageWidth, bandHeight, 'F');

  // Top 4pt Royal Cobalt rule
  doc.setFillColor(...PDF_COLORS.cobalt);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Hairline bottom divider
  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.8);
  doc.line(margin, bandHeight, pageWidth - margin, bandHeight);

  // Crest or BatchFlow emblem on left
  if (opts.useBatchFlowLogo) {
    drawBatchFlowEmblem(doc, margin, 22, 36, 'dark');
  } else {
    drawInstituteCrest(doc, margin, 22, 36, cleanOrgName);
  }

  // Left kicker
  let cursorY = 26;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_COLORS.cobalt);
  doc.text(safePdfText(opts.kicker).toUpperCase(), textX, cursorY);

  // Organization Name
  cursorY += titleFontSize * 0.95;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(titleFontSize);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(titleLines, textX, cursorY);
  cursorY += (titleLines.length - 1) * (titleFontSize + 2) + 12;

  // Subtitle lines
  if (wrappedSubs.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(...PDF_COLORS.slate600);
    doc.text(wrappedSubs, textX, cursorY);
  }

  // Right Document Meta Card
  const cardY = 18;
  doc.setFillColor(...PDF_COLORS.white);
  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.75);
  doc.roundedRect(cardX, cardY, cardWidth, rightCardHeight, 6, 6, 'FD');

  // Top thin Cobalt edge on card
  doc.setFillColor(...PDF_COLORS.cobalt);
  doc.roundedRect(cardX, cardY, cardWidth, 18, 5, 5, 'F');
  doc.rect(cardX, cardY + 12, cardWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...PDF_COLORS.white);
  doc.text(safePdfText(opts.documentTitle).toUpperCase(), cardX + cardWidth / 2, cardY + 12.2, {
    align: 'center',
  });

  // Reference label & value
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...PDF_COLORS.slate500);
  doc.text(safePdfText(opts.referenceLabel).toUpperCase(), cardX + 10, cardY + 30);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...PDF_COLORS.obsidian);
  const refVal = safePdfText(opts.referenceValue);
  doc.text(refVal, cardX + 10, cardY + 42, { maxWidth: cardWidth - 20 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_COLORS.slate600);
  doc.text(`Issued: ${opts.issuedDate || formatPdfDate()}`, cardX + 10, cardY + 54);

  if (opts.statusBadge) {
    const pal = getTonePalette(opts.statusBadge.tone);
    const pillY = cardY + 60;
    doc.setFillColor(...pal.bg);
    doc.setDrawColor(...pal.border);
    doc.setLineWidth(0.6);
    doc.roundedRect(cardX + 10, pillY, cardWidth - 20, 14, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...pal.ink);
    doc.text(safePdfText(opts.statusBadge.text).toUpperCase(), cardX + cardWidth / 2, pillY + 9.5, {
      align: 'center',
    });
  }

  return bandHeight + 14;
}

export function drawSectionTitle(
  doc: jsPDF,
  y: number,
  title: string,
  rightCaption?: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const safeY = ensurePdfSpace(doc, y, 36);

  doc.setFillColor(...PDF_COLORS.cobalt);
  doc.roundedRect(40, safeY - 9, 3.2, 12, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(safePdfText(title), 49, safeY);

  if (rightCaption) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text(safePdfText(rightCaption), pageWidth - 40, safeY, { align: 'right' });
  }

  return safeY + 12;
}

export interface MetadataRow {
  label: string;
  value: string;
  bold?: boolean;
  tone?: SemanticTone;
}

export function drawMetadataPanel(
  doc: jsPDF,
  y: number,
  title: string,
  leftRows: MetadataRow[],
  rightRows: MetadataRow[]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const panelWidth = pageWidth - margin * 2;
  const rowCount = Math.max(leftRows.length, rightRows.length);
  const rowStep = 16;
  const panelHeight = Math.max(42, 18 + rowCount * rowStep);

  let nextY = drawSectionTitle(doc, y, title);
  nextY = ensurePdfSpace(doc, nextY, panelHeight + 10);

  doc.setFillColor(...PDF_COLORS.paper);
  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.75);
  doc.roundedRect(margin, nextY, panelWidth, panelHeight, 6, 6, 'FD');

  // Vertical center hairline separator
  const midX = pageWidth / 2;
  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.5);
  doc.line(midX, nextY + 9, midX, nextY + panelHeight - 9);

  const labelW = 82;
  const renderColumn = (rows: MetadataRow[], colX: number, maxValW: number) => {
    rows.forEach((row, idx) => {
      const rowY = nextY + 19 + idx * rowStep;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.slate600);
      doc.text(safePdfText(row.label), colX, rowY);

      doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
      const valText = safePdfText(row.value || '-');
      let fontSize = 8.6;
      doc.setFontSize(fontSize);
      if (doc.getTextWidth(valText) > maxValW) {
        fontSize = 7.7;
        doc.setFontSize(fontSize);
      }
      if (row.tone) {
        doc.setTextColor(...getTonePalette(row.tone).ink);
      } else {
        doc.setTextColor(...PDF_COLORS.obsidian);
      }
      let displayText = valText;
      if (doc.getTextWidth(displayText) > maxValW) {
        while (displayText.length > 4 && doc.getTextWidth(`${displayText}...`) > maxValW) {
          displayText = displayText.slice(0, -1);
        }
        displayText = `${displayText.trimEnd()}...`;
      }
      doc.text(displayText, colX + labelW, rowY);
    });
  };

  renderColumn(leftRows, margin + 12, midX - (margin + 12 + labelW) - 8);
  renderColumn(rightRows, midX + 12, pageWidth - margin - 8 - (midX + 12 + labelW));

  return nextY + panelHeight + 12;
}

export interface KpiCardItem {
  label: string;
  value: string;
  subtext?: string;
  tone?: SemanticTone;
  progressPct?: number;
}

export function drawKpiCards(doc: jsPDF, y: number, cards: KpiCardItem[]): number {
  if (cards.length === 0) return y;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const gap = 10;
  const contentWidth = pageWidth - margin * 2;
  const cardWidth = (contentWidth - gap * (cards.length - 1)) / cards.length;
  const hasAnyProgress = cards.some((c) => typeof c.progressPct === 'number');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  const labelWrapCount = cards.reduce((max, c) => {
    const lines = doc.splitTextToSize(safePdfText(c.label).toUpperCase(), cardWidth - 18) as string[];
    return Math.max(max, lines.length);
  }, 1);
  const extraLabelOffset = labelWrapCount > 1 ? 8 : 0;
  const cardHeight = (hasAnyProgress ? 66 : 58) + extraLabelOffset;

  const startY = ensurePdfSpace(doc, y, cardHeight + 12);

  cards.forEach((card, idx) => {
    const cx = margin + idx * (cardWidth + gap);
    const pal = getTonePalette(card.tone ?? 'cobalt');

    doc.setFillColor(...PDF_COLORS.white);
    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.75);
    doc.roundedRect(cx, startY, cardWidth, cardHeight, 6, 6, 'FD');

    // Top accent bar
    doc.setFillColor(...pal.ink);
    doc.roundedRect(cx + 0.5, startY + 0.5, cardWidth - 1, 3, 1.5, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text(safePdfText(card.label).toUpperCase(), cx + 9, startY + 14, {
      maxWidth: cardWidth - 18,
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.2);
    doc.setTextColor(...PDF_COLORS.obsidian);
    doc.text(safePdfText(card.value), cx + 9, startY + 31 + extraLabelOffset, {
      maxWidth: cardWidth - 18,
    });

    if (typeof card.progressPct === 'number') {
      const clamped = Math.max(0, Math.min(100, card.progressPct));
      const barY = startY + 38 + extraLabelOffset;
      const barW = cardWidth - 18;
      doc.setFillColor(...PDF_COLORS.border);
      doc.roundedRect(cx + 9, barY, barW, 4, 2, 2, 'F');
      if (clamped > 0) {
        doc.setFillColor(...pal.ink);
        doc.roundedRect(cx + 9, barY, Math.max(4, (barW * clamped) / 100), 4, 2, 2, 'F');
      }
    }

    if (card.subtext) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...PDF_COLORS.slate600);
      doc.text(safePdfText(card.subtext), cx + 9, startY + cardHeight - 9, {
        maxWidth: cardWidth - 18,
      });
    }
  });

  return startY + cardHeight + 12;
}

export function drawCalloutBox(
  doc: jsPDF,
  y: number,
  opts: {
    title: string;
    body: string;
    tone?: SemanticTone;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const width = pageWidth - margin * 2;
  const pal = getTonePalette(opts.tone ?? 'cobalt');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const bodyLines = doc.splitTextToSize(safePdfText(opts.body), width - 26) as string[];
  const boxHeight = Math.max(36, 22 + bodyLines.length * 11);

  const startY = ensurePdfSpace(doc, y, boxHeight + 8);

  doc.setFillColor(...pal.bg);
  doc.setDrawColor(...pal.border);
  doc.setLineWidth(0.75);
  doc.roundedRect(margin, startY, width, boxHeight, 5, 5, 'FD');

  doc.setFillColor(...pal.ink);
  doc.roundedRect(margin, startY, 3.5, boxHeight, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...pal.ink);
  doc.text(safePdfText(opts.title).toUpperCase(), margin + 12, startY + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.slate900);
  doc.text(bodyLines, margin + 12, startY + 25);

  return startY + boxHeight + 10;
}

export interface DistributionBarItem {
  label: string;
  count: number;
  maxCount: number;
  caption?: string;
  tone?: SemanticTone;
}

export function drawDistributionBars(
  doc: jsPDF,
  y: number,
  title: string,
  items: DistributionBarItem[]
): number {
  if (items.length === 0) return y;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const width = pageWidth - margin * 2;
  const rowHeight = 16.5;
  const boxHeight = 14 + items.length * rowHeight;

  let nextY = drawSectionTitle(doc, y, title);
  nextY = ensurePdfSpace(doc, nextY, boxHeight + 10);

  doc.setFillColor(...PDF_COLORS.white);
  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.75);
  doc.roundedRect(margin, nextY, width, boxHeight, 6, 6, 'FD');

  const labelW = 148;
  const valueW = 92;
  const barX = margin + 12 + labelW + 8;
  const barW = width - 24 - labelW - valueW - 16;

  items.forEach((item, idx) => {
    const ry = nextY + 15.5 + idx * rowHeight;
    const pal = getTonePalette(item.tone ?? 'cobalt');
    const ratio = item.maxCount > 0 ? Math.max(0, Math.min(1, item.count / item.maxCount)) : 0;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(...PDF_COLORS.slate900);
    doc.text(safePdfText(item.label), margin + 12, ry, { maxWidth: labelW });

    // Track
    doc.setFillColor(...PDF_COLORS.paper);
    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.4);
    doc.roundedRect(barX, ry - 6.5, barW, 7, 3, 3, 'FD');

    if (ratio > 0) {
      doc.setFillColor(...pal.ink);
      doc.roundedRect(barX, ry - 6.5, Math.max(5, barW * ratio), 7, 3, 3, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...PDF_COLORS.slate600);
    doc.text(
      safePdfText(item.caption ?? `${item.count}`),
      margin + width - 12,
      ry,
      { align: 'right' }
    );
  });

  return nextY + boxHeight + 12;
}

export function drawSignatoryBlock(
  doc: jsPDF,
  y: number,
  opts: {
    leftHeading: string;
    leftNote: string;
    rightSignerTitle: string;
    rightInstituteName: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const width = pageWidth - margin * 2;
  const height = 48;
  const startY = ensurePdfSpace(doc, y, height + 6);

  doc.setFillColor(...PDF_COLORS.paper);
  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.75);
  doc.roundedRect(margin, startY, width, height, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...PDF_COLORS.cobalt);
  doc.text(safePdfText(opts.leftHeading).toUpperCase(), margin + 12, startY + 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...PDF_COLORS.slate600);
  doc.text(safePdfText(opts.leftNote), margin + 12, startY + 26, {
    maxWidth: width * 0.56,
  });

  // Right signatory line
  const sigX1 = pageWidth - margin - 170;
  const sigX2 = pageWidth - margin - 14;
  doc.setDrawColor(...PDF_COLORS.borderStrong);
  doc.setLineWidth(0.75);
  doc.line(sigX1, startY + 26, sigX2, startY + 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(safePdfText(opts.rightInstituteName), (sigX1 + sigX2) / 2, startY + 35, {
    align: 'center',
    maxWidth: 152,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...PDF_COLORS.slate500);
  doc.text(safePdfText(opts.rightSignerTitle), (sigX1 + sigX2) / 2, startY + 44, {
    align: 'center',
    maxWidth: 152,
  });

  return startY + height + 8;
}

/**
 * Stamps consistent top page accent bars (pages 2+) and crisp multi-page footers
 * with the mini BatchFlow emblem and "Page X of Y" pagination across every page.
 */
export function applyExecutiveFooters(doc: jsPDF, leftFootnote: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (i > 1) {
      doc.setFillColor(...PDF_COLORS.cobalt);
      doc.rect(0, 0, pageWidth, 3.5, 'F');
    }

    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.7);
    doc.line(40, pageHeight - 44, pageWidth - 40, pageHeight - 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text(safePdfText(leftFootnote), 40, pageHeight - 28, { maxWidth: 280 });

    const pageStr = `Page ${i} of ${totalPages}`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...PDF_COLORS.slate500);
    const pageStrW = doc.getTextWidth(pageStr);
    doc.text(pageStr, pageWidth - 40, pageHeight - 28, { align: 'right' });

    const brandText = 'Powered by BatchFlow';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const brandW = doc.getTextWidth(brandText);
    const rightAnchor = pageWidth - 40 - pageStrW - 14;

    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text('|', pageWidth - 40 - pageStrW - 8, pageHeight - 28);

    doc.setTextColor(...PDF_COLORS.cobalt);
    doc.text(brandText, rightAnchor, pageHeight - 28, { align: 'right' });

    drawBatchFlowEmblem(doc, rightAnchor - brandW - 15, pageHeight - 36.5, 11.5, 'light');
  }
}
