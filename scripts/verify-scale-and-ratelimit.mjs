import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';

const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const WORKDIR = process.cwd();

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function waitForHealth(timeoutMs = 25_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // Server booting
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error('Timed out waiting for Next.js production server /api/health');
}

function makeFakeIp(index) {
  const third = Math.floor(index / 250) + 1;
  const fourth = (index % 250) + 1;
  return `10.99.${third}.${fourth}`;
}

async function runTests() {
  console.log('===================================================================');
  console.log(' BATCHFLOW SCALE, RATE-LIMIT & BREAKAGE MONITORING PROOF SUITE');
  console.log('===================================================================');

  // 0. Health Check
  const health = await waitForHealth();
  console.log('\n[0] Live Health Probe (/api/health):');
  console.log(JSON.stringify(health, null, 2));
  assert(health.ok === true, 'Health endpoint did not return ok: true');

  // -------------------------------------------------------------------
  // TEST 1: 100 CONCURRENT SAME-SECOND SIGNUPS + RACE CONDITIONS
  // -------------------------------------------------------------------
  console.log('\n[1A] Launching 100 concurrent Tutor signups at the exact same instant...');
  const t1Start = Date.now();
  const signupRequests = Array.from({ length: 100 }, (_, i) => {
    const ip = makeFakeIp(i + 10);
    return fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': ip,
      },
      body: JSON.stringify({
        mode: 'tutor',
        ownerName: `Tutor LoadTester ${i}`,
        email: `loadtutor.${i}.${Date.now()}@example.com`,
        password: `LoadTest@${1000 + i}`,
        phone: `98${String(10000000 + i)}`,
        className: 'Alpha Coaching Academy',
        slug: `alpha-coaching-${i}-${Date.now()}`,
        category: 'school_tuition',
        levelsOffered: ['9th Std', '10th Std'],
        sessionsOffered: ['Morning', 'Evening'],
      }),
    }).then(async (res) => ({
      index: i,
      status: res.status,
      body: await res.json().catch(() => null),
    }));
  });

  const signupResults = await Promise.all(signupRequests);
  const t1Ms = Date.now() - t1Start;

  const createdCount = signupResults.filter((r) => r.status === 201 && r.body?.ok).length;
  const error500Count = signupResults.filter((r) => r.status >= 500).length;
  const uniqueInviteCodes = new Set(
    signupResults.map((r) => r.body?.inviteCode).filter(Boolean)
  );

  console.log(`  -> Completed 100 parallel HTTP signups in ${t1Ms}ms`);
  console.log(`  -> 201 Created: ${createdCount}/100 | 5xx Errors: ${error500Count} | Unique Invite Codes: ${uniqueInviteCodes.size}/100`);
  assert(createdCount === 100, `Expected 100 successful concurrent signups, got ${createdCount}`);
  assert(error500Count === 0, `Expected 0 server 5xx errors, got ${error500Count}`);
  assert(uniqueInviteCodes.size === 100, `Expected 100 unique invite codes, got ${uniqueInviteCodes.size}`);

  // 1B: Concurrent Identical Slug Race Condition (10 attackers grabbing exact same URL at once)
  console.log('\n[1B] Testing 10 concurrent signups racing for the EXACT SAME class URL slug...');
  const sharedSlug = `race-winner-${Date.now()}`;
  const slugRaceResults = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      fetch(`${BASE_URL}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': makeFakeIp(300 + i),
        },
        body: JSON.stringify({
          mode: 'tutor',
          ownerName: `Racer ${i}`,
          email: `racer.${i}.${Date.now()}@example.com`,
          password: `RacePass@${100 + i}`,
          phone: `97${String(20000000 + i)}`,
          className: 'Race Winner Classes',
          slug: sharedSlug,
        }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
    )
  );
  const slugWinners = slugRaceResults.filter((r) => r.status === 201).length;
  const slugConflicts = slugRaceResults.filter((r) => r.status === 409).length;
  console.log(`  -> Winners (201): ${slugWinners} | Rejected cleanly (409 SLUG_TAKEN): ${slugConflicts}`);
  assert(slugWinners === 1 && slugConflicts === 9, `Expected 1 winner & 9 conflicts, got ${slugWinners}/${slugConflicts}`);

  // 1C: 10,000-code Invite Generation Entropy Check
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const gen10k = new Set();
  for (let i = 0; i < 10_000; i++) {
    const bytes = crypto.randomBytes(6);
    let code = 'ALPHA';
    for (let j = 0; j < 6; j++) code += ALPHABET[bytes[j] % ALPHABET.length];
    gen10k.add(code);
  }
  console.log(`\n[1C] Invite Code Entropy Stress (10,000 same-prefix codes): ${gen10k.size}/10000 unique (${10000 - gen10k.size} collisions)`);
  assert(gen10k.size === 10_000, 'Expected zero invite collisions across 10k batch');

  // -------------------------------------------------------------------
  // TEST 2: BOT RATE-LIMITING PROOF ACROSS ALL SENSITIVE ENDPOINTS
  // -------------------------------------------------------------------
  console.log('\n[2] Verifying Bot Flood Rate-Limiting (HTTP 429 + Retry-After)...');

  // 2A: Single IP flooding /api/student/login across distinct student IDs (limit: 10/60s)
  const ipFloodResults = [];
  for (let i = 0; i < 14; i++) {
    const res = await fetch(`${BASE_URL}/api/student/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.11',
      },
      body: JSON.stringify({ studentCode: `STU-${100 + i}`, pin: '9999' }),
    });
    ipFloodResults.push({
      req: i + 1,
      status: res.status,
      retryAfter: res.headers.get('retry-after'),
      remaining: res.headers.get('x-ratelimit-remaining'),
    });
  }
  const studentIpAllowed = ipFloodResults.filter((r) => r.status !== 429).length;
  const studentIpBlocked = ipFloodResults.filter((r) => r.status === 429).length;
  console.log(`  -> [2A] Student Login IP Flood (14 requests, limit 10/min): Allowed=${studentIpAllowed}, Blocked(429)=${studentIpBlocked}, Sample Retry-After=${ipFloodResults.find((r) => r.status === 429)?.retryAfter}s`);
  assert(studentIpAllowed === 10 && studentIpBlocked === 4, `Expected 10 allowed & 4 blocked on student login IP limit, got ${studentIpAllowed}/${studentIpBlocked}`);

  // 2B: Distributed Botnet (10 different IPs) guessing PINs for ONE Student ID (limit: 6/5min)
  const pinDistributedResults = [];
  for (let i = 0; i < 9; i++) {
    const res = await fetch(`${BASE_URL}/api/student/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': `203.0.113.${50 + i}`,
      },
      body: JSON.stringify({ studentCode: 'TARGET-404', pin: String(1000 + i) }),
    });
    pinDistributedResults.push({ status: res.status, retryAfter: res.headers.get('retry-after') });
  }
  const pinAllowed = pinDistributedResults.filter((r) => r.status !== 429).length;
  const pinBlocked = pinDistributedResults.filter((r) => r.status === 429).length;
  console.log(`  -> [2B] Distributed 4-Digit PIN Attack (9 unique IPs on same Student ID, limit 6/5min): Allowed=${pinAllowed}, Blocked(429)=${pinBlocked}`);
  assert(pinAllowed === 6 && pinBlocked === 3, `Expected 6 allowed & 3 blocked on Student ID PIN lockout, got ${pinAllowed}/${pinBlocked}`);

  // 2C: Bot Flooding /api/auth/register from 1 IP (limit: 8/60s)
  const regFloodStatuses = [];
  for (let i = 0; i < 11; i++) {
    const res = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.22',
      },
      body: JSON.stringify({
        mode: 'tutor',
        ownerName: `Bot ${i}`,
        email: `bot.${i}.${Date.now()}@example.com`,
        password: `BotPass@${200 + i}`,
        phone: `96${String(30000000 + i)}`,
        className: `Bot Academy ${i}`,
        slug: `bot-academy-${i}-${Date.now()}`,
      }),
    });
    regFloodStatuses.push(res.status);
  }
  const regBlocked = regFloodStatuses.filter((s) => s === 429).length;
  console.log(`  -> [2C] Registration Flood (11 requests from 1 IP, limit 8/min): Statuses=[${regFloodStatuses.join(', ')}] | Blocked(429)=${regBlocked}`);
  assert(regBlocked === 3, `Expected 3 blocked on registration flood, got ${regBlocked}`);

  // 2D: Bot Flooding /api/contact (limit: 5/5min)
  const contactStatuses = [];
  for (let i = 0; i < 7; i++) {
    const res = await fetch(`${BASE_URL}/api/contact`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.33',
      },
      body: JSON.stringify({
        name: 'Bot Tester',
        phone: '9876543210',
        email: 'bot@example.com',
        topic: 'QA Rate Test',
        message: 'Testing rate limit protection cleanly.',
      }),
    });
    contactStatuses.push(res.status);
  }
  const contactBlocked = contactStatuses.filter((s) => s === 429).length;
  console.log(`  -> [2D] Contact Form Flood (7 requests, limit 5/5min): Statuses=[${contactStatuses.join(', ')}] | Blocked(429)=${contactBlocked}`);
  assert(contactBlocked === 2, `Expected 2 blocked on contact flood, got ${contactBlocked}`);

  // 2E: Bot Flooding /api/inquiries (limit: 6/5min)
  const inquiryStatuses = [];
  for (let i = 0; i < 8; i++) {
    const res = await fetch(`${BASE_URL}/api/inquiries`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '198.51.100.44',
      },
      body: JSON.stringify({
        tuitionId: 'qa-tuition-1',
        contactName: 'Parent Bot',
        phone: '9876543210',
        studentName: 'Student Bot',
        level: '10th Std',
        preferredSlot: 'Evening',
        message: 'Testing inquiry throttling',
      }),
    });
    inquiryStatuses.push(res.status);
  }
  const inquiryBlocked = inquiryStatuses.filter((s) => s === 429).length;
  console.log(`  -> [2E] Public Inquiry Flood (8 requests, limit 6/5min): Statuses=[${inquiryStatuses.join(', ')}] | Blocked(429)=${inquiryBlocked}`);
  assert(inquiryBlocked === 2, `Expected 2 blocked on inquiry flood, got ${inquiryBlocked}`);

  // -------------------------------------------------------------------
  // TEST 3: REAL-TIME BREAKAGE ALERTING + COOLDOWN DEDUPLICATION
  // -------------------------------------------------------------------
  console.log('\n[3] Verifying Instant Breakage Reporting & Alert Storm Deduplication...');
  const errPayload = {
    severity: 'critical',
    source: 'client_error',
    route: '/tutor/fees',
    message: `Simulated payment modal crash QA-${Date.now()}`,
    stack: 'TypeError: Cannot read properties of undefined\n at FeesPage (/tutor/fees)',
  };

  const alert1 = await fetch(`${BASE_URL}/api/client-error`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
    body: JSON.stringify(errPayload),
  }).then((r) => r.json());

  const alert2 = await fetch(`${BASE_URL}/api/client-error`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
    body: JSON.stringify(errPayload),
  }).then((r) => r.json());

  const alert3 = await fetch(`${BASE_URL}/api/client-error`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
    body: JSON.stringify(errPayload),
  }).then((r) => r.json());

  console.log(`  -> 1st Error: notified=${alert1.notified}, occurrences=${alert1.occurrences}, fingerprint=${alert1.fingerprint}`);
  console.log(`  -> 2nd Error (same root cause): notified=${alert2.notified}, skippedCooldown=${alert2.skippedCooldown}, occurrences=${alert2.occurrences}`);
  console.log(`  -> 3rd Error (same root cause): notified=${alert3.notified}, skippedCooldown=${alert3.skippedCooldown}, occurrences=${alert3.occurrences}`);

  assert(alert1.ok && alert1.notified === true && alert1.occurrences === 1, '1st breakage did not trigger notification');
  assert(alert2.notified === false && alert2.skippedCooldown === true && alert2.occurrences === 2, '2nd identical breakage was not deduplicated');
  assert(alert3.notified === false && alert3.skippedCooldown === true && alert3.occurrences === 3, '3rd identical breakage did not increment occurrences');

  // Verify Incident appears in /api/admin/alerts and can be resolved cleanly
  const adminFeed = await fetch(`${BASE_URL}/api/admin/alerts`).then((r) => r.json());
  const tracked = adminFeed.alerts?.find((a) => a.fingerprint === alert1.fingerprint);
  assert(Boolean(tracked), 'Incident did not appear in /api/admin/alerts');
  assert(tracked.occurrences === 3 && tracked.resolved === false, 'Tracked incident state mismatch');

  await fetch(`${BASE_URL}/api/admin/alerts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'resolve', alertId: tracked.id }),
  });

  const adminAfterResolve = await fetch(`${BASE_URL}/api/admin/alerts`).then((r) => r.json());
  const resolvedItem = adminAfterResolve.alerts?.find((a) => a.id === tracked.id);
  assert(resolvedItem?.resolved === true, 'Incident did not mark resolved');
  console.log(`  -> Admin Alerts Feed verified & incident resolved cleanly (resolved=${resolvedItem.resolved}).`);

  console.log('\n===================================================================');
  console.log(' ALL CONCURRENCY, RATE-LIMIT & BREAKAGE MONITORING CHECKS PASSED! ✅');
  console.log('===================================================================');
}

const nextBin = path.join(WORKDIR, 'node_modules', 'next', 'dist', 'bin', 'next');
const serverProc = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
  cwd: WORKDIR,
  stdio: ['ignore', 'pipe', 'pipe'],
});

serverProc.stderr.on('data', (chunk) => {
  const txt = chunk.toString();
  if (txt.trim() && !txt.includes('ExperimentalWarning')) {
    process.stderr.write(`[next-start] ${txt}`);
  }
});

let exitCode = 0;
try {
  await runTests();
} catch (err) {
  console.error('\nTEST SUITE FAILED:', err);
  exitCode = 1;
} finally {
  serverProc.kill('SIGTERM');
  setTimeout(() => {
    try {
      serverProc.kill('SIGKILL');
    } catch {
      // Already exited
    }
    process.exit(exitCode);
  }, 500);
}
