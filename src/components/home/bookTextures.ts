import * as THREE from 'three';

export interface BookTextureSet {
  frontCoverDark: THREE.CanvasTexture;
  frontCoverLight: THREE.CanvasTexture;
  frontCoverBump: THREE.CanvasTexture;
  backCoverDark: THREE.CanvasTexture;
  backCoverLight: THREE.CanvasTexture;
  backCoverBump: THREE.CanvasTexture;
  spineDark: THREE.CanvasTexture;
  spineLight: THREE.CanvasTexture;
  spineBump: THREE.CanvasTexture;
  leftPageMap: THREE.CanvasTexture;
  rightPageMap: THREE.CanvasTexture;
  pageEdgeMap: THREE.CanvasTexture;
  paperBumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

type CoverSurface = 'dark' | 'light' | 'bump';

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

function drawCoverSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  surface: CoverSurface
) {
  const rng = mulberry32(seed);
  if (surface === 'bump') {
    ctx.fillStyle = '#505050';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = rng() > 0.5 ? 115 : 55;
      ctx.fillStyle = `rgba(${v},${v},${v},0.32)`;
      ctx.beginPath();
      ctx.arc(rng() * w, rng() * h, 1.1 + rng() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (surface === 'light') {
    // Warm Alabaster Rose-Linen Cloth so dark foreground typography stays tack-sharp over Light mode
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#F7EFEA');
    grad.addColorStop(0.5, '#EFE2DE');
    grad.addColorStop(1, '#E5D3CE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Fine editorial linen cross-weave
    for (let i = 0; i < 7500; i++) {
      const x = rng() * w;
      const y = rng() * h;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255, 255, 255, 0.28)' : 'rgba(136, 19, 55, 0.032)';
      if (i % 2 === 0) {
        ctx.fillRect(x, y, 5 + rng() * 10, 1.2);
      } else {
        ctx.fillRect(x, y, 1.2, 5 + rng() * 10);
      }
    }
    return;
  }

  // Rich Bordeaux Leather for Dark Mode
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#440E20');
  grad.addColorStop(0.45, '#310816');
  grad.addColorStop(1, '#20040D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 9500; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(92, 24, 46, 0.24)' : 'rgba(14, 2, 7, 0.30)';
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, 1.1 + rng() * 2.5, 0, Math.PI * 2);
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

function createFrontCover(surface: CoverSurface): THREE.CanvasTexture {
  const w = 1200;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawCoverSurface(ctx, w, h, 101, surface);

  const isBump = surface === 'bump';
  const isLight = surface === 'light';

  // Muted blind-embossed champagne rose ink in Light mode so overlying dark typography stays crystal-clear
  const gold = isBump ? '#E8E8E8' : isLight ? 'rgba(159, 18, 57, 0.36)' : '#E9BE96';
  const goldSoft = isBump ? '#B8B8B8' : isLight ? 'rgba(159, 18, 57, 0.2)' : 'rgba(233, 190, 150, 0.55)';
  const roseInk = isBump ? '#C4C4C4' : isLight ? 'rgba(136, 19, 55, 0.45)' : '#FDA4AF';
  const titleInk = isBump ? '#F0F0F0' : isLight ? 'rgba(136, 19, 55, 0.56)' : '#FAF2EC';

  // Spine French groove shadow strip on left
  if (!isBump) {
    const groove = ctx.createLinearGradient(0, 0, 108, 0);
    groove.addColorStop(0, isLight ? 'rgba(90, 42, 54, 0.16)' : 'rgba(10, 1, 5, 0.65)');
    groove.addColorStop(0.55, isLight ? 'rgba(90, 42, 54, 0.05)' : 'rgba(10, 1, 5, 0.18)');
    groove.addColorStop(1, 'rgba(10, 1, 5, 0)');
    ctx.fillStyle = groove;
    ctx.fillRect(0, 0, 108, h);
  }

  // Embossed stitched perimeter + double rule
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 3;
  ctx.strokeRect(96, 62, w - 154, h - 124);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(114, 78, w - 190, h - 156);

  const corners: [number, number][] = [
    [114, 78],
    [w - 76, 78],
    [114, h - 78],
    [w - 76, h - 78],
  ];
  ctx.fillStyle = gold;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const centerX = w * 0.52;

  // Top Pill Badge
  ctx.fillStyle = isBump ? '#A0A0A0' : isLight ? 'rgba(190, 18, 60, 0.06)' : 'rgba(233, 190, 150, 0.14)';
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(centerX - 240, 160, 480, 56, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = gold;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EDITION 2026  ·  TUITION OS', centerX, 196);

  // Embossed Medallion Crest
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
  ctx.fillStyle = titleInk;
  ctx.font = '800 98px system-ui, -apple-system, sans-serif';
  ctx.fillText('BatchFlow', centerX, 610);

  ctx.fillStyle = roseInk;
  ctx.font = '500 36px Georgia, serif';
  ctx.fillText('The Digital Coaching Register', centerX, 674);

  // Horizontal rule
  ctx.fillStyle = goldSoft;
  ctx.fillRect(centerX - 200, 742, 400, 2);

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
    ctx.roundRect(centerX - 260, ty - 38, 520, 58, 29);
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

function createBackCover(surface: CoverSurface): THREE.CanvasTexture {
  const w = 1200;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawCoverSurface(ctx, w, h, 202, surface);

  const isBump = surface === 'bump';
  const isLight = surface === 'light';

  const gold = isBump ? '#E8E8E8' : isLight ? 'rgba(159, 18, 57, 0.36)' : '#E9BE96';
  const goldSoft = isBump ? '#B0B0B0' : isLight ? 'rgba(159, 18, 57, 0.2)' : 'rgba(233, 190, 150, 0.55)';
  const roseInk = isBump ? '#C4C4C4' : isLight ? 'rgba(136, 19, 55, 0.45)' : '#FDA4AF';
  const titleInk = isBump ? '#F0F0F0' : isLight ? 'rgba(136, 19, 55, 0.55)' : '#FAF2EC';
  const bodyInk = isBump ? '#D8D8D8' : isLight ? 'rgba(94, 69, 76, 0.62)' : '#F3E5E9';

  if (!isBump) {
    const groove = ctx.createLinearGradient(w - 108, 0, w, 0);
    groove.addColorStop(0, 'rgba(10, 1, 5, 0)');
    groove.addColorStop(0.55, isLight ? 'rgba(90, 42, 54, 0.05)' : 'rgba(10, 1, 5, 0.18)');
    groove.addColorStop(1, isLight ? 'rgba(90, 42, 54, 0.16)' : 'rgba(10, 1, 5, 0.65)');
    ctx.fillStyle = groove;
    ctx.fillRect(w - 108, 0, 108, h);
  }

  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 3;
  ctx.strokeRect(58, 62, w - 154, h - 124);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(76, 78, w - 190, h - 156);

  const centerX = w * 0.48;
  ctx.textAlign = 'center';
  ctx.fillStyle = gold;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('SYSTEM ARCHITECTURE', centerX, 210);

  ctx.fillStyle = titleInk;
  ctx.font = '700 48px system-ui, -apple-system, sans-serif';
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
    drawAsteriskSeal(ctx, centerX - 310, by - 10, 14, roseInk);
    ctx.textAlign = 'left';
    ctx.fillStyle = bodyInk;
    ctx.font = '500 27px system-ui, -apple-system, sans-serif';
    ctx.fillText(line, centerX - 270, by);
  });

  ctx.textAlign = 'center';
  ctx.strokeStyle = goldSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(centerX - 270, 990, 540, 150, 20);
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

function createSpineTexture(surface: CoverSurface): THREE.CanvasTexture {
  const w = 384;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawCoverSurface(ctx, w, h, 303, surface);

  const isBump = surface === 'bump';
  const isLight = surface === 'light';
  const gold = isBump ? '#EFEFEF' : isLight ? 'rgba(136, 19, 55, 0.44)' : '#E9BE96';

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

  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 96, 86, 0.032)' : 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 8, 1.4);
  }

  if (side === 'left') {
    const g = ctx.createLinearGradient(w - 190, 0, w, 0);
    g.addColorStop(0, 'rgba(62, 22, 32, 0)');
    g.addColorStop(0.7, 'rgba(62, 22, 32, 0.08)');
    g.addColorStop(1, 'rgba(42, 10, 20, 0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(w - 190, 0, 190, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, 190, 0);
    g.addColorStop(0, 'rgba(42, 10, 20, 0.24)');
    g.addColorStop(0.3, 'rgba(62, 22, 32, 0.08)');
    g.addColorStop(1, 'rgba(62, 22, 32, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 190, h);
  }

  const marginX = side === 'left' ? 140 : 124;
  ctx.fillStyle = 'rgba(190, 18, 60, 0.34)';
  ctx.fillRect(marginX, 118, 3, h - 180);
  ctx.fillRect(marginX + 9, 118, 1.4, h - 180);

  for (let y = 178; y < h - 84; y += 54) {
    ctx.fillStyle = y === 178 ? 'rgba(38, 9, 18, 0.26)' : 'rgba(92, 62, 68, 0.14)';
    ctx.fillRect(76, y, w - 152, y === 178 ? 2.8 : 1.5);
  }
}

function createLeftPage(): THREE.CanvasTexture {
  const w = 1200;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawPaperBase(ctx, w, h, 'left', 404);

  ctx.fillStyle = '#BE123C';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('01  ·  TUTOR REGISTER WORKSPACE', 166, 148);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '800 48px system-ui, -apple-system, sans-serif';
  ctx.fillText('Attendance & UPI Ledger', 166, 242);

  ctx.fillStyle = 'rgba(190, 18, 60, 0.06)';
  ctx.strokeStyle = 'rgba(190, 18, 60, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(166, 286, 896, 210, 22);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#E5D1D6';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(262, 391, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#BE123C';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(262, 391, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.84);
  ctx.stroke();

  ctx.fillStyle = '#1B0D11';
  ctx.textAlign = 'center';
  ctx.font = '800 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('94%', 262, 402);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1B0D11';
  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillText('Morning · Evening Live Roll', 356, 360);
  ctx.fillStyle = '#5E454C';
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('₹1,48,500 collected at ₹0 gateway fee', 356, 404);
  ctx.fillStyle = '#059669';
  ctx.font = '700 23px system-ui, -apple-system, sans-serif';
  ctx.fillText('✓ QR Door Check-In · Holiday Auto-Skip Armed', 356, 448);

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
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(name, 166, ry);
    ctx.fillStyle = '#765F66';
    ctx.font = '500 23px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${batch}  ·  ${fee}`, 166, ry + 34);

    const isAlert = badge === 'Remind WA';
    ctx.fillStyle = isAlert ? '#FFF1F2' : '#ECFDF5';
    ctx.beginPath();
    ctx.roundRect(862, ry - 26, 198, 46, 23);
    ctx.fill();
    ctx.fillStyle = isAlert ? '#BE123C' : '#059669';
    ctx.textAlign = 'center';
    ctx.font = '700 21px system-ui, -apple-system, sans-serif';
    ctx.fillText(badge, 961, ry + 4);
    ctx.textAlign = 'left';
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createRightPage(): THREE.CanvasTexture {
  const w = 1200;
  const h = 1400;
  const [canvas, ctx] = makeCanvas(w, h);
  drawPaperBase(ctx, w, h, 'right', 505);

  ctx.fillStyle = '#BE123C';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('02  ·  PARENT & STUDENT PORTALS', 162, 148);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '800 48px system-ui, -apple-system, sans-serif';
  ctx.fillText('Synced Across Every Role', 162, 242);

  // Upper Card 1: Parent Portal
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(5, 150, 105, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(162, 290, 916, 270, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#059669';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('PARENT PORTAL  ·  INVITE CODE JOIN', 200, 340);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '700 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('Live Attendance, Dues & Sibling View', 200, 392);

  ctx.fillStyle = '#5E454C';
  ctx.font = '500 25px system-ui, -apple-system, sans-serif';
  ctx.fillText('• Switch children (Ananya 10th / Kabir 7th) seamlessly', 200, 446);
  ctx.fillText('• View month-by-month dues, pay via UPI QR & PDF receipts', 200, 488);
  ctx.fillText('• Download multi-month PDF report cards & priority notes', 200, 530);

  // Lower Card 2: Student Portal
  ctx.fillStyle = '#FFF9FA';
  ctx.strokeStyle = 'rgba(190, 18, 60, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(162, 610, 916, 310, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#BE123C';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('STUDENT PORTAL  ·  ID + 4-DIGIT PIN', 200, 660);

  ctx.fillStyle = '#1B0D11';
  ctx.font = '700 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('Homework, Quizzes, Notes & Certificates', 200, 712);

  ctx.fillStyle = '#5E454C';
  ctx.font = '500 25px system-ui, -apple-system, sans-serif';
  ctx.fillText('• Privacy locked — zero parent fee information visible', 200, 766);
  ctx.fillText('• Multi-page homework upload & reload-safe timed quizzes', 200, 810);
  ctx.fillText('• Earn +1 ★ on approval, XP level ups & Achievement shelf', 200, 854);
  ctx.fillText('• Study PYQs & Formula PDFs inside permanent Notes Vault', 200, 898);

  // Bottom security stamp
  ctx.fillStyle = '#260912';
  ctx.beginPath();
  ctx.roundRect(162, 982, 916, 150, 22);
  ctx.fill();

  drawAsteriskSeal(ctx, 246, 1057, 32, '#FDA4AF');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 30px system-ui, -apple-system, sans-serif';
  ctx.fillText('Strict Multi-Tenant Data Isolation', 310, 1048);
  ctx.fillStyle = '#FDA4AF';
  ctx.font = '500 23px system-ui, -apple-system, sans-serif';
  ctx.fillText('Every institute, tutor, parent & student scoped via Supabase RLS', 310, 1092);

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
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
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
  const frontCoverDark = createFrontCover('dark');
  const frontCoverLight = createFrontCover('light');
  const frontCoverBump = createFrontCover('bump');
  const backCoverDark = createBackCover('dark');
  const backCoverLight = createBackCover('light');
  const backCoverBump = createBackCover('bump');
  const spineDark = createSpineTexture('dark');
  const spineLight = createSpineTexture('light');
  const spineBump = createSpineTexture('bump');
  const leftPageMap = createLeftPage();
  const rightPageMap = createRightPage();
  const pageEdgeMap = createPageEdgeTexture();
  const paperBumpMap = createPaperBumpTexture();

  return {
    frontCoverDark,
    frontCoverLight,
    frontCoverBump,
    backCoverDark,
    backCoverLight,
    backCoverBump,
    spineDark,
    spineLight,
    spineBump,
    leftPageMap,
    rightPageMap,
    pageEdgeMap,
    paperBumpMap,
    dispose: () => {
      frontCoverDark.dispose();
      frontCoverLight.dispose();
      frontCoverBump.dispose();
      backCoverDark.dispose();
      backCoverLight.dispose();
      backCoverBump.dispose();
      spineDark.dispose();
      spineLight.dispose();
      spineBump.dispose();
      leftPageMap.dispose();
      rightPageMap.dispose();
      pageEdgeMap.dispose();
      paperBumpMap.dispose();
    },
  };
}
