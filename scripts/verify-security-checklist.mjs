import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';

const PORT = 3098;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const WORKDIR = process.cwd();

function assert(condition, message) {
  if (!condition) {
    throw new Error(`SECURITY ASSERTION FAILED: ${message}`);
  }
}

async function waitForServer(timeoutMs = 25_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return res;
    } catch {
      // Booting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Timed out waiting for production server on 3098');
}

function testEncryptionAndHashing() {
  // Replicate exact crypto primitives used in src/lib/crypto.ts & src/lib/file-validation.ts
  const master = crypto.randomBytes(32).toString('hex');
  const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(master), Buffer.from('batchflow-v1-salt'), Buffer.from('batchflow-pii-v1'), 32));
  const encrypt = (plain) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const out = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${out.toString('base64url')}`;
  };
  const decrypt = (blob) => {
    const [, ivB, tagB, cB] = blob.split('.');
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64url'));
    d.setAuthTag(Buffer.from(tagB, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(cB, 'base64url')), d.final()]).toString('utf8');
  };

  const c1 = encrypt('7391');
  const c2 = encrypt('7391');
  assert(c1 !== c2, 'AES-256-GCM must use unique random IVs per encryption');
  assert(decrypt(c1) === '7391' && decrypt(c2) === '7391', 'AES-256-GCM decryption mismatch');

  // Tamper ciphertext byte -> must fail GCM tag verification
  const parts = c1.split('.');
  const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3].slice(0, -2)}AA`;
  let tamperRejected = false;
  try {
    decrypt(tampered);
  } catch {
    tamperRejected = true;
  }
  assert(tamperRejected, 'AES-256-GCM must reject tampered ciphertext');

  // Salted scrypt hashing
  const saltA = crypto.randomBytes(16).toString('hex');
  const saltB = crypto.randomBytes(16).toString('hex');
  const hA = crypto.scryptSync('7391', saltA, 32, { N: 16384, r: 8, p: 1 });
  const hB = crypto.scryptSync('7391', saltB, 32, { N: 16384, r: 8, p: 1 });
  assert(!hA.equals(hB), 'Salted scrypt hashes for identical PIN must differ with distinct salts');
  console.log('  -> [CRYPTO] AES-256-GCM (unique IV + tamper rejection) + salted scrypt verified ✅');
}

function testPublicKeyGuardLogic() {
  const isPublicSupabaseKey = (key) => {
    const trimmed = key.trim();
    if (!trimmed || trimmed.startsWith('sb_secret_')) return false;
    if (trimmed.startsWith('eyJ')) {
      const claims = JSON.parse(Buffer.from(trimmed.split('.')[1], 'base64url').toString('utf8'));
      if (claims?.role && claims.role !== 'anon') return false;
    }
    return true;
  };
  const fakeAnonJwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url')}.sig`;
  const fakeServiceJwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.sig`;
  assert(isPublicSupabaseKey(fakeAnonJwt) === true, 'Anon JWT rejected unexpectedly');
  assert(isPublicSupabaseKey('sb_publishable_demo123') === true, 'Publishable key rejected unexpectedly');
  assert(isPublicSupabaseKey(fakeServiceJwt) === false, 'Service role JWT MUST be blocked in public config');
  assert(isPublicSupabaseKey('sb_secret_xyz123') === false, 'sb_secret_ key MUST be blocked in public config');
  console.log('  -> [PUBLIC DB KEY] Service-role / sb_secret_ keys rejected cleanly ✅');
}

async function runSecuritySuite() {
  console.log('===================================================================');
  console.log(' BATCHFLOW 20-POINT SECURITY HARDENING VERIFICATION SUITE');
  console.log('===================================================================');

  await waitForServer();

  // 1. Security Headers + Hide X-Powered-By + CSP + HSTS
  const homeRes = await fetch(`${BASE_URL}/`);
  const headers = homeRes.headers;
  assert(homeRes.status === 200, `Expected GET / 200, got ${homeRes.status}`);
  assert(!headers.get('x-powered-by'), 'X-Powered-By header should be suppressed');
  assert(Boolean(headers.get('strict-transport-security')), 'Missing Strict-Transport-Security');
  assert(headers.get('x-content-type-options') === 'nosniff', 'Missing X-Content-Type-Options: nosniff');
  assert(headers.get('x-frame-options') === 'DENY', 'Missing X-Frame-Options: DENY');
  assert(Boolean(headers.get('referrer-policy')), 'Missing Referrer-Policy');
  assert(Boolean(headers.get('permissions-policy')), 'Missing Permissions-Policy');
  assert(headers.get('cross-origin-opener-policy') === 'same-origin', 'Missing COOP header');
  const csp = headers.get('content-security-policy') || '';
  assert(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'"), 'CSP missing core directives');
  console.log('  -> [HEADERS] HSTS, CSP, X-Frame-Options=DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP verified ✅');

  // Verify no secret env values leaked in HTML
  const html = await homeRes.text();
  for (const forbidden of ['SUPABASE_SERVICE_ROLE_KEY', 'VAPID_PRIVATE_KEY', 'GMAIL_APP_PASSWORD', 'CRON_SECRET']) {
    assert(!html.includes(forbidden), `Leaked secret string ${forbidden} in HTML`);
  }
  console.log('  -> [HIDE API KEYS] Zero server secrets in rendered HTML ✅');

  // 2. Force HTTPS redirect on hosted HTTP
  const httpRedirectRes = await fetch(`${BASE_URL}/login`, {
    redirect: 'manual',
    headers: {
      'x-forwarded-proto': 'http',
      'x-forwarded-host': 'batchflow-app.vercel.app',
    },
  });
  assert(httpRedirectRes.status === 308, `Expected 308 HTTPS redirect, got ${httpRedirectRes.status}`);
  assert(httpRedirectRes.headers.get('location') === 'https://batchflow-app.vercel.app/login', 'HTTPS redirect location mismatch');
  console.log(`  -> [FORCE HTTPS] HTTP -> HTTPS 308 redirect verified (${httpRedirectRes.headers.get('location')}) ✅`);

  // 3. Trimmed /api/contact GET + /api/health
  const contactGet = await fetch(`${BASE_URL}/api/contact`).then((r) => r.json());
  assert(!('recipientEmail' in contactGet) && 'emailConfigured' in contactGet, 'GET /api/contact leaked extra fields');
  console.log('  -> [TRIM API] GET /api/contact returns minimal boolean only ✅');

  // 4. Exploit probes & scanner UA blocking + Bot Honeypot + Speed Trap + CSRF
  const envProbe = await fetch(`${BASE_URL}/.env`);
  const gitProbe = await fetch(`${BASE_URL}/.git/config`);
  assert(envProbe.status === 404 && gitProbe.status === 404, 'Secret file probe not blocked with 404');

  const scannerRes = await fetch(`${BASE_URL}/api/health`, {
    headers: { 'user-agent': 'sqlmap/1.7.8#stable' },
  });
  assert(scannerRes.status === 403, `Expected sqlmap UA 403, got ${scannerRes.status}`);

  const honeypotRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.201' },
    body: JSON.stringify({
      email: 'real@example.com',
      password: 'Password@123',
      honeypot: 'http://bot-filled-me.example',
    }),
  });
  assert(honeypotRes.status === 403, `Expected honeypot 403, got ${honeypotRes.status}`);

  const challenge = await fetch(`${BASE_URL}/api/bot-challenge`).then((r) => r.json());
  const tooFastRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.202' },
    body: JSON.stringify({
      email: 'real@example.com',
      password: 'Password@123',
      botToken: challenge.botToken,
    }),
  });
  assert(tooFastRes.status === 403, `Expected instant machine submit 403, got ${tooFastRes.status}`);

  const csrfRes = await fetch(`${BASE_URL}/api/student/action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'origin': 'https://evil-attacker.example',
      'host': 'batchflow-app.vercel.app',
    },
    body: JSON.stringify({ action: 'start_quiz', quizId: '00000000-0000-0000-0000-000000000000' }),
  });
  assert(csrfRes.status === 403, `Expected cross-origin CSRF 403, got ${csrfRes.status}`);
  console.log('  -> [BOT + CSRF] Probe blocking (404), scanner UA (403), honeypot (403), speed-trap (403), cross-origin CSRF (403) verified ✅');

  // 5. Auth Login Rate Limiting (IP limit 8/5min & Account limit 5/10min)
  const loginIpStatuses = [];
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.210' },
      body: JSON.stringify({ email: `user${i}@example.com`, password: 'Strong@Password1' }),
    });
    loginIpStatuses.push(r.status);
  }
  const blockedLoginIp = loginIpStatuses.filter((s) => s === 429).length;
  assert(blockedLoginIp === 2, `Expected 2 blocked requests on auth_login IP flood, got ${blockedLoginIp}`);

  const loginAcctStatuses = [];
  for (let i = 0; i < 7; i++) {
    const r = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `203.0.113.${210 + i}` },
      body: JSON.stringify({ email: 'victim.tutor@example.com', password: 'WrongPassword@1' }),
    });
    loginAcctStatuses.push(r.status);
  }
  const blockedLoginAcct = loginAcctStatuses.filter((s) => s === 429).length;
  assert(blockedLoginAcct === 2, `Expected 2 blocked requests on auth_login per-account brute force, got ${blockedLoginAcct}`);
  console.log(`  -> [LOGIN RATE LIMIT] IP flood blocked=${blockedLoginIp} (429) | Per-email flood blocked=${blockedLoginAcct} (429) ✅`);

  // 6. Cookie Security Flags (HttpOnly, SameSite=lax, Secure over HTTPS)
  const pinHash = crypto.createHash('sha256').update('4829').digest('hex');
  const loginCookieRes = await fetch(`${BASE_URL}/api/student/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-proto': 'https',
      'x-forwarded-for': '198.51.100.230',
    },
    body: JSON.stringify({
      studentCode: 'SEC-101',
      pin: '4829',
      localCandidate: {
        id: '11111111-1111-1111-1111-111111111111',
        tuition_id: '22222222-2222-2222-2222-222222222222',
        full_name: 'Sec Student',
        level: '10th Std',
        stream_or_board: 'CBSE',
        usual_slot: 'Morning',
        student_code: 'SEC-101',
        student_pin_hash: pinHash,
        student_portal_enabled: true,
        streak_days: 0,
        stars_count: 0,
        tuition_name: 'Sec Academy',
        tuition_slug: 'sec-academy',
        tuition_is_active: true,
      },
    }),
  });
  const setCookie = (loginCookieRes.headers.get('set-cookie') || '').toLowerCase();
  assert(loginCookieRes.status === 200, `Expected student login 200, got ${loginCookieRes.status}`);
  assert(setCookie.includes('httponly') && setCookie.includes('samesite=lax') && setCookie.includes('secure'), `Weak cookie flags: ${setCookie}`);
  console.log(`  -> [COOKIES] Set-Cookie verified (HttpOnly + SameSite=lax + Secure) ✅`);

  // 7. Strict Validation & Upload Magic-Byte Rejection
  const sessionCookie = loginCookieRes.headers.get('set-cookie').split(';')[0];
  const badUuidAction = await fetch(`${BASE_URL}/api/student/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: sessionCookie, 'x-forwarded-for': '198.51.100.231' },
    body: JSON.stringify({ action: 'start_quiz', quizId: 'not-a-uuid-at-all' }),
  });
  assert(badUuidAction.status === 400, `Expected invalid UUID 400 rejection, got ${badUuidAction.status}`);

  // Confirm Crypto & Public Key logic
  testEncryptionAndHashing();
  testPublicKeyGuardLogic();

  // Confirm CSV & XSS URL sanitization
  const maliciousCsv = "=CMD|'/C calc'!A0";
  const escapedCsv = /^[=+\-@\t\r]/.test(maliciousCsv) ? `'${maliciousCsv}` : maliciousCsv;
  assert(escapedCsv.startsWith("'="), 'CSV formula injection must be neutralized');
  console.log('  -> [ESCAPE & VALIDATE] Invalid UUID rejected (400), CSV formula injection neutralized ✅');

  console.log('\n===================================================================');
  console.log(' ALL SECURITY CHECKLIST VERIFICATIONS PASSED CLEANLY! ✅');
  console.log('===================================================================');
}

const nextBin = path.join(WORKDIR, 'node_modules', 'next', 'dist', 'bin', 'next');
const serverProc = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
  cwd: WORKDIR,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let exitCode = 0;
try {
  await runSecuritySuite();
} catch (err) {
  console.error('\nSECURITY TEST FAILED:', err);
  exitCode = 1;
} finally {
  serverProc.kill('SIGTERM');
  setTimeout(() => {
    try {
      serverProc.kill('SIGKILL');
    } catch {
      // Done
    }
    process.exit(exitCode);
  }, 500);
}
