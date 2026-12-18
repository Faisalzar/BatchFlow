import * as THREE from 'three';

export interface BookTextureSet {
  frontCoverMap: THREE.CanvasTexture;
  frontCoverBump: THREE.CanvasTexture;
  backCoverMap: THREE.CanvasTexture;
  backCoverBump: THREE.CanvasTexture;
  spineMap: THREE.CanvasTexture;
  spineBump: THREE.CanvasTexture;
  leftPageMap: THREE.CanvasTexture;
  rightPageMap: THREE.CanvasTexture;
  pageEdgeMap: THREE.CanvasTexture;
  paperBumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for 3D book textures');
  }
  return [canvas, ctx];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawLeatherGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  isBump = false
) {
  const rng = mulberry32(seed);
  if (isBump) {
    ctx.fillStyle = '#505050';
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#440E20');
    grad.addColorStop(0.45, '#310816');
    grad.addColorStop(1, '#20040D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  for (let i = 0; i < 9500; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 1.1 + rng() * 2.5;
    if (isBump) {
      const v = rng() > 0.5 ? 115 : 55;
      ctx.fillStyle = `rgba(${v},${v},${v},0.34)`;
    } else {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(92, 24, 46, 0.24)' : 'rgba(14, 2, 7, 0.30)';
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAsteriskSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  fill: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = fill;
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.bezierCurveTo(radius * 0.24, -radius * 0.65, radius * 0.26, -radius * 0.24, 0, -radius * 0.08);
    ctx.bezierCurveTo(-radius * 0.26, -radius * 0.24, -radius * 0.24, -radius * 0.65, 0, -radius);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function createFrontCover(isBump: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawLeatherGrain(ctx, w, h, 101, isBump);

  const gold = isBump ? '#E8E8E8' : '#E9BE96';
  const goldSoft = isBump ? '#B8B8B8' : 'rgba(233, 190, 150, 0.55)';
  const roseInk = isBump ? '#C4C4C4' : '#FDA4AF';

  // Spine French groove shadow strip on left
  if (!isBump) {
    const groove = ctx.createLinearGradient(0, 0, 96, 0);
    groove.addColorStop(0, 'rgba(10, 1, 5, 0.65)');
    groove.addColorStop(0.55, 'rgba(10, 1, 5, 0.18)');
    groove.addColorStop(1, 'rgba(10, 1, 5, 0)');
    ctx.fillStyle = groove;
    ctx.fillRect(0, 0, 96, h);
  }

  // Embossed stitched leather perimeter + double gold rule
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 3;
  ctx.strokeRect(86, 62, w - 134, h - 124);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(102, 78, w - 166, h - 156);

  // Corner brackets
  const corners: [number, number][] = [
    [102, 78],
    [w - 64, 78],
    [102, h - 78],
    [w - 64, h - 78],
  ];
  ctx.fillStyle = gold;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const centerX = w * 0.52;

  // Top Pill Badge
  ctx.fillStyle = isBump ? '#A0A0A0' : 'rgba(233, 190, 150, 0.14)';
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(centerX - 220, 160, 440, 56, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = gold;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EDITION 2026  ·  TUITION OS', centerX, 196);

  // Embossed Gold Medallion Crest
  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(centerX, 390, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, 390, 92, 0, Math.PI * 2);
  ctx.stroke();
  drawAsteriskSeal(ctx, centerX, 390, 62, gold);

  // Main Cover Title
  ctx.fillStyle = isBump ? '#F0F0F0' : '#FAF2EC';
  ctx.font = '800 94px system-ui, -apple-system, sans-serif';
  ctx.fillText('BatchFlow', centerX, 610);

  ctx.fillStyle = roseInk;
  ctx.font = '500 34px Georgia, serif';
  ctx.fillText('The Digital Coaching Register', centerX, 674);

  // Horizontal rule
  ctx.fillStyle = goldSoft;
  ctx.fillRect(centerX - 180, 742, 360, 2);

  // Key Portal Highlights on Cover
  const tags = [
    'TUTOR COMMAND CENTER',
    'PARENT INVITE PORTAL',
    'STUDENT ID & 4-DIGIT PIN',
  ];
  tags.forEach((label, idx) => {
    const ty = 842 + idx * 84;
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(centerX - 240, ty - 38, 480, 58, 29);
    ctx.stroke();
    ctx.fillStyle = gold;
    ctx.font = '600 23px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, centerX, ty - 1);
  });

  // Bottom Edition Stamp
  ctx.fillStyle = goldSoft;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('ZERO COMMISSION UPI  ·  MULTI-TENANT RLS', centerX, h - 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isBump ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createBackCover(isBump: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawLeatherGrain(ctx, w, h, 202, isBump);

  const gold = isBump ? '#E8E8E8' : '#E9BE96';
  const goldSoft = isBump ? '#B0B0B0' : 'rgba(233, 190, 150, 0.55)';
  const roseInk = isBump ? '#C4C4C4' : '#FDA4AF';

  if (!isBump) {
    const groove = ctx.createLinearGradient(w - 96, 0, w, 0);
    groove.addColorStop(0, 'rgba(10, 1, 5, 0)');
    groove.addColorStop(0.55, 'rgba(10, 1, 5, 0.18)');
    groove.addColorStop(1, 'rgba(10, 1, 5, 0.65)');
    ctx.fillStyle = groove;
    ctx.fillRect(w - 96, 0, 96, h);
  }

  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 62, w - 134, h - 124);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 78, w - 166, h - 156);

  const centerX = w * 0.48;
  ctx.textAlign = 'center';
  ctx.fillStyle = gold;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('SYSTEM ARCHITECTURE', centerX, 210);

  ctx.fillStyle = isBump ? '#F0F0F0' : '#FAF2EC';
  ctx.font = '700 46px system-ui, -apple-system, sans-serif';
  ctx.fillText('Built for Indian', centerX, 290);
  ctx.fillText('Coaching Institutes', centerX, 348);

  const bullets = [
    'Morning & Evening Batch Attendance',
    'Direct Tuition UPI QR at ₹0 Fee Cut',
    'Parent Sibling Switcher & PDF Reports',
    'Student PIN Portal · Homework & MCQs',
    'Holiday Calendar Auto-Skip & Notes Vault',
  ];
  bullets.forEach((line, idx) => {
    const by = 480 + idx * 88;
    drawAsteriskSeal(ctx, centerX - 270, by - 10, 14, roseInk);
    ctx.textAlign = 'left';
    ctx.fillStyle = isBump ? '#D8D8D8' : '#F3E5E9';
    ctx.font = '500 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(line, centerX - 236, by);
  });

  // Back Cover Verification Box
  ctx.textAlign = 'center';
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(centerX - 240, 990, 480, 150, 20);
  ctx.stroke();

  ctx.fillStyle = roseInk;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('BATCHFLOW CLOUD SECURITY', centerX, 1048);
  ctx.fillStyle = gold;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('ROW-LEVEL TENANT ISOLATION  ·  OTP RESET', centerX, 1098);

  drawAsteriskSeal(ctx, centerX, 1235, 32, gold);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isBump ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createSpineTexture(isBump: boolean): THREE.CanvasTexture {
  const w = 384;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawLeatherGrain(ctx, w, h, 303, isBump);

  const gold = isBump ? '#EFEFEF' : '#E9BE96';
  const bandPositions = [170, 320, 1080, 1230];
  for (const by of bandPositions) {
    ctx.fillStyle = gold;
    ctx.fillRect(0, by - 10, w, 6);
    ctx.fillRect(0, by + 6, w, 6);
  }

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = gold;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px system-ui, -apple-system, sans-serif';
  ctx.fillText('BATCHFLOW  ·  OS', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isBump ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function drawPaperBase(ctx: CanvasRenderingContext2D, w: number, h: number, side: 'left' | 'right', seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#F7EFE7';
  ctx.fillRect(0, 0, w, h);

  // Subtle rag cotton fiber grain
  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 96, 86, 0.032)' : 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 8, 1.4);
  }

  // Soft natural gutter curve shading along the inner spine seam
  if (side === 'left') {
    const g = ctx.createLinearGradient(w - 170, 0, w, 0);
    g.addColorStop(0, 'rgba(62, 22, 32, 0)');
    g.addColorStop(0.7, 'rgba(62, 22, 32, 0.08)');
    g.addColorStop(1, 'rgba(42, 10, 20, 0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(w - 170, 0, 170, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, 170, 0);
    g.addColorStop(0, 'rgba(42, 10, 20, 0.24)');
    g.addColorStop(0.3, 'rgba(62, 22, 32, 0.08)');
    g.addColorStop(1, 'rgba(62, 22, 32, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 170, h);
  }

  // Double crimson margin & horizontal ledger lines
  const marginX = side === 'left' ? 128 : 112;
  ctx.fillStyle = 'rgba(190, 18, 60, 0.34)';
  ctx.fillRect(marginX, 118, 3, h - 180);
  ctx.fillRect(marginX + 9, 118, 1.4, h - 180);

  for (let y = 178; y < h - 84; y += 54) {
    ctx.fillStyle = y === 178 ? 'rgba(38, 9, 18, 0.26)' : 'rgba(92, 62, 68, 0.14)';
    ctx.fillRect(70, y, w - 140, y === 178 ? 2.8 : 1.5);
  }
}

function createLeftPage(): THREE.CanvasTexture {
  const w = 1024;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawPaperBase(ctx, w, h, 'left', 404);

  // Header sits in top 35% so hero initial half-peek shows real portal content immediately!
  ctx.fillStyle = '#BE123C';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('01  ·  TUTOR REGISTER WORKSPACE', 152, 148);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.fillText('Attendance & UPI Ledger', 152, 242);

  // Top-half attendance & collection summary box
  ctx.fillStyle = 'rgba(190, 18, 60, 0.06)';
  ctx.strokeStyle = 'rgba(190, 18, 60, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(152, 286, 760, 210, 22);
  ctx.fill();
  ctx.stroke();

  // Mini circular progress gauge on page
  ctx.strokeStyle = '#E5D1D6';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(246, 391, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#BE123C';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(246, 391, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.84);
  ctx.stroke();

  ctx.fillStyle = '#1B0D11';
  ctx.textAlign = 'center';
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('94%', 246, 402);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1B0D11';
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  ctx.fillText('Morning · Evening Live Roll', 340, 360);
  ctx.fillStyle = '#5E454C';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('₹1,48,500 collected at ₹0 gateway fee', 340, 404);
  ctx.fillStyle = '#059669';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('✓ QR Door Check-In · Holiday Auto-Skip Armed', 340, 448);

  // Student Ledger Entries down lower half
  const rows: [string, string, string, string][] = [
    ['Ananya Sharma', '10th Morning', '₹1,500 UPI', 'Present'],
    ['Rohan Kapoor', '10th Morning', '₹1,500 UPI', 'Present'],
    ['Priya Mehta', '12th Sci', '₹2,200 Cash', 'Present'],
    ['Vivaan Deshmukh', '10th Evening', 'Arrears Queue', 'Remind WA'],
    ['Zoya Khan', 'NEET Batch', '₹3,000 UPI', 'Approved'],
    ['Kabir Verma', '8th Std', '₹1,200 Paid', 'Present'],
  ];
  rows.forEach(([name, batch, fee, badge], idx) => {
    const ry = 592 + idx * 108;
    ctx.fillStyle = '#1B0D11';
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(name, 152, ry);
    ctx.fillStyle = '#765F66';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${batch}  ·  ${fee}`, 152, ry + 34);

    const isAlert = badge === 'Remind WA';
    ctx.fillStyle = isAlert ? '#FFF1F2' : '#ECFDF5';
    ctx.beginPath();
    ctx.roundRect(732, ry - 26, 180, 46, 23);
    ctx.fill();
    ctx.fillStyle = isAlert ? '#BE123C' : '#059669';
    ctx.textAlign = 'center';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(badge, 822, ry + 4);
    ctx.textAlign = 'left';
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRightPage(): THREE.CanvasTexture {
  const w = 1024;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawPaperBase(ctx, w, h, 'right', 505);

  ctx.fillStyle = '#BE123C';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('02  ·  PARENT & STUDENT PORTALS', 150, 148);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.fillText('Synced Across Every Role', 150, 242);

  // Upper Card 1: Parent Portal
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(5, 150, 105, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(150, 290, 770, 270, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#059669';
  ctx.font = '700 21px system-ui, -apple-system, sans-serif';
  ctx.fillText('PARENT PORTAL  ·  INVITE CODE JOIN', 184, 340);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('Live Attendance, Dues & Sibling View', 184, 392);

  ctx.fillStyle = '#5E454C';
  ctx.font = '500 23px system-ui, -apple-system, sans-serif';
  ctx.fillText('• Switch children (Ananya 10th / Kabir 7th) seamlessly', 184, 446);
  ctx.fillText('• View month-by-month dues, pay via UPI QR & PDF receipts', 184, 488);
  ctx.fillText('• Download multi-month PDF report cards & priority notes', 184, 530);

  // Lower Card 2: Student Portal
  ctx.fillStyle = '#FFF9FA';
  ctx.strokeStyle = 'rgba(190, 18, 60, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(150, 610, 770, 310, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#BE123C';
  ctx.font = '700 21px system-ui, -apple-system, sans-serif';
  ctx.fillText('STUDENT PORTAL  ·  ID + 4-DIGIT PIN', 184, 660);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('Homework, Quizzes, Notes & Certificates', 184, 712);

  ctx.fillStyle = '#5E454C';
  ctx.font = '500 23px system-ui, -apple-system, sans-serif';
  ctx.fillText('• Privacy locked — zero parent fee information visible', 184, 766);
  ctx.fillText('• Multi-page homework upload & reload-safe timed quizzes', 184, 808);
  ctx.fillText('• Earn +1 ★ on approval, XP level ups & Achievement shelf', 184, 850);
  ctx.fillText('• Study PYQs & Formula PDFs inside permanent Notes Vault', 184, 892);

  // Bottom Achievement Seal Strip
  ctx.fillStyle = '#260912';
  ctx.beginPath();
  ctx.roundRect(150, 986, 770, 148, 24);
  ctx.fill();

  drawAsteriskSeal(ctx, 224, 1060, 34, '#E9BE96');
  ctx.fillStyle = '#FAF2EC';
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('Strict Multi-Tenant Data Isolation', 284, 1048);
  ctx.fillStyle = '#FDA4AF';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('Every institute, tutor, parent & student scoped via Supabase RLS', 284, 1092);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPageEdgeTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const rng = mulberry32(606);

  ctx.fillStyle = '#E8DDD2';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < h; i += 3) {
    const shade = 205 + Math.floor((rng() - 0.5) * 32);
    ctx.fillStyle = `rgb(${shade}, ${shade - 12}, ${shade - 20})`;
    ctx.fillRect(0, i, w, 1.8);
  }
  // Subtle warm vignette near spine/corners
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(60, 20, 30, 0.14)');
  grad.addColorStop(0.5, 'rgba(255, 250, 244, 0.0)');
  grad.addColorStop(1, 'rgba(60, 20, 30, 0.08)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createPaperBumpTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const rng = mulberry32(707);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2400; i++) {
    const shade = rng() > 0.5 ? 142 : 112;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.25)`;
    ctx.fillRect(rng() * w, rng() * h, 3, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createBookTextures(): BookTextureSet {
  const frontCoverMap = createFrontCover(false);
  const frontCoverBump = createFrontCover(true);
  const backCoverMap = createBackCover(false);
  const backCoverBump = createBackCover(true);
  const spineMap = createSpineTexture(false);
  const spineBump = createSpineTexture(true);
  const leftPageMap = createLeftPage();
  const rightPageMap = createRightPage();
  const pageEdgeMap = createPageEdgeTexture();
  const paperBumpMap = createPaperBumpTexture();

  return {
    frontCoverMap,
    frontCoverBump,
    backCoverMap,
    backCoverBump,
    spineMap,
    spineBump,
    leftPageMap,
    rightPageMap,
    pageEdgeMap,
    paperBumpMap,
    dispose: () => {
      frontCoverMap.dispose();
      frontCoverBump.dispose();
      backCoverMap.dispose();
      backCoverBump.dispose();
      spineMap.dispose();
      spineBump.dispose();
      leftPageMap.dispose();
      rightPageMap.dispose();
      pageEdgeMap.dispose();
      paperBumpMap.dispose();
    },
  };
}
