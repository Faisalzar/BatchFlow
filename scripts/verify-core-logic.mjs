import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

const requireFromHere = createRequire(import.meta.url);
const ROOT = process.cwd();
const moduleCache = new Map();

function loadTsModule(relOrAbsPath) {
  const resolved = path.isAbsolute(relOrAbsPath)
    ? relOrAbsPath
    : path.resolve(ROOT, relOrAbsPath);

  if (moduleCache.has(resolved)) {
    return moduleCache.get(resolved).exports;
  }

  const source = fs.readFileSync(resolved, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: resolved,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const mod = { exports: {} };
  moduleCache.set(resolved, mod);

  const customRequire = (specifier) => {
    if (specifier.startsWith('@/')) {
      const target = path.resolve(ROOT, 'src', `${specifier.slice(2)}.ts`);
      return loadTsModule(target);
    }
    if (specifier.startsWith('.')) {
      const candidate = path.resolve(path.dirname(resolved), `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return loadTsModule(candidate);
      }
    }
    return requireFromHere(specifier);
  };

  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', compiled.outputText);
  fn(customRequire, mod, mod.exports, resolved, path.dirname(resolved));
  return mod.exports;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`CORE LOGIC ASSERTION FAILED: ${message}`);
  }
}

const phone = loadTsModule('src/lib/phone.ts');
const pwd = loadTsModule('src/lib/password.ts');
const sanitize = loadTsModule('src/lib/sanitize.ts');
const alphabet = loadTsModule('src/lib/alphabet.ts');
const eod = loadTsModule('src/lib/attendance-eod.ts');
const upi = loadTsModule('src/lib/upi.ts');
const parentAuth = loadTsModule('src/lib/parent-auth.ts');
const webauthnServer = loadTsModule('src/lib/webauthn-server.ts');
const qrTokenLib = loadTsModule('src/lib/qr-token.ts');

console.log('===================================================================');
console.log(' BATCHFLOW CORE BUSINESS LOGIC & TIMEZONE TEST SUITE');
console.log('===================================================================');

// 1. Phone normalization & 10-digit checks
assert(phone.sanitizePhoneInput('+91 88796-06491') === '8879606491', 'Failed +91 strip');
assert(phone.sanitizePhoneInput('08879606491') === '8879606491', 'Failed leading zero strip');
assert(phone.getMobilePhoneError('8879', { required: true }) !== null, 'Rejected short 4-digit check failed');
assert(phone.getMobilePhoneError('0000000000', { required: true }) !== null, 'Repeated digit check failed');
assert(phone.getMobilePhoneError('8879606491', { required: true }) === null, 'Valid 10-digit rejected');
console.log('  [PASS] 10-digit Indian mobile & WhatsApp normalization');

// 2. Password strength + non-repeating generator
assert(pwd.getFirstPasswordError('weak') !== null, 'Weak password accepted unexpectedly');
assert(pwd.getFirstPasswordError('Sky@faisal 3') !== null, 'Space in password accepted unexpectedly');
assert(pwd.getFirstPasswordError('Sky@faisal3') === null, 'Valid strong password rejected');
const generated = new Set();
for (let i = 0; i < 25; i += 1) {
  const candidate = pwd.generateUniqueStrongPassword(12);
  assert(pwd.evaluatePasswordStrength(candidate).isValid, `Generated invalid pwd: ${candidate}`);
  assert(!generated.has(candidate), 'Generated duplicate password in same session');
  generated.add(candidate);
}
console.log('  [PASS] Strong password enforcement & 25x unique generator');

// 3. XSS, CSV injection, & URL sanitizer
assert(sanitize.escapeHtml('<script>alert(1)</script>') === '&lt;script&gt;alert(1)&lt;/script&gt;', 'HTML escape failed');
assert(sanitize.escapeCsvFormulaCell('=CMD("calc")') === '"\'=CMD(""calc"")"', 'CSV formula guard failed');
assert(sanitize.escapeCsvFormulaCell(' =1+1') === "' =1+1", 'Leading-space CSV formula guard failed');
assert(sanitize.escapeCsvFormulaCell('\t+cmd') === "'\t+cmd", 'Leading-tab CSV formula guard failed');
assert(sanitize.sanitizeSafeUrl('javascript:alert(1)') === '', 'javascript: scheme allowed');
assert(sanitize.sanitizeSafeUrl('data:image/svg+xml;base64,PHN2Zz4=') === '', 'SVG data URI allowed');
assert(sanitize.sanitizeSafeUrl('data:application/pdf;base64,JVBERi0=') === '', 'PDF data URI allowed');
assert(sanitize.sanitizeSafeUrl('//evil.example.com') === '', 'Protocol-relative redirect allowed');
assert(sanitize.sanitizeSafeUrl('/\\evil.example.com') === '', 'Backslash protocol-relative bypass allowed');
assert(sanitize.sanitizeSafeUrl('/tutor/fees') === '/tutor/fees', 'Safe relative URL rejected');
assert(sanitize.sanitizeSameOriginPath('https://evil.example.com/login', '/') === '/', 'External push URL allowed');
assert(sanitize.sanitizeSameOriginPath('/\\evil.example.com', '/') === '/', 'Backslash push path allowed');
assert(sanitize.sanitizeSameOriginPath('/tutor/fees?tab=due', '/') === '/tutor/fees?tab=due', 'Valid same-origin path rejected');
assert(upi.isValidUpiId('brightacademy@okicici') === true, 'Valid UPI VPA rejected');
assert(upi.isValidUpiId('invalid vpa spaces') === false, 'Invalid UPI VPA accepted');
assert(upi.buildUpiPayLink({ upiId: 'bad-vpa', payeeName: 'Test', amount: 500, note: 'Fee' }) === '', 'Invalid VPA built UPI link');
console.log('  [PASS] HTML, CSV formula, and scheme URL sanitization');

// 4. Alphabetical grouping, join-date billing eligibility, & attendance percentage
assert(
  alphabet.isStudentEligibleForBillingMonth({ joined_at: '2026-08-05' }, '2026-07') === false,
  'August student should not be eligible for July billing'
);
assert(
  alphabet.isStudentEligibleForBillingMonth({ joined_at: '2026-08-05' }, '2026-08') === true,
  'August student should be eligible for August billing'
);
const stu = { id: 's1', full_name: 'Ábel Sharma', joined_at: '2026-08-10', created_at: '2026-08-10T05:00:00Z' };
assert(alphabet.computeStudentAttendanceStats(stu, []).percent === 0, 'Unmarked attendance must be 0%');
assert(
  alphabet.computeStudentAttendanceStats(stu, [
    { id: 'a1', student_id: 's1', attendance_date: '2026-08-10', status: 'present' },
    { id: 'a2', student_id: 's1', attendance_date: '2026-08-09', status: 'absent' }, // before join_at -> ignored
  ]).percent === 100,
  'Post-join-date Present with ignored pre-join record must equal 100%'
);
const grouped = alphabet.groupStudentsByAlphabet([
  { full_name: 'Zoya Khan' },
  { full_name: 'Ábel Sharma' },
  { full_name: 'ankit Patel' },
]);
assert(grouped.map((g) => g.letter).join(',') === 'A,Z', 'Alphabet diacritic grouping failed');
console.log('  [PASS] Alphabet sorting, join-date billing exclusion & 0%/100% attendance rules');

// 5. IST timezone & EOD auto-absent invariants
const fixedUtc = new Date('2026-08-15T18:45:00.000Z'); // 2026-08-16 00:15 IST!
assert(eod.getLocalISODate(fixedUtc, 'Asia/Kolkata') === '2026-08-16', 'IST date rollover failed');
assert(eod.getLocalTimeHHMM(fixedUtc, 'Asia/Kolkata') === '00:15', 'IST HH:MM failed');
const eodRows = eod.buildMissingEndOfDayAbsentRows({
  tuition: {
    id: 't1',
    is_active: true,
    created_at: '2026-08-01T00:00:00Z',
    sessions_offered: ['Morning', 'Evening'],
    weekly_off_days: [0], // Sunday off
  },
  students: [
    { id: 's1', tuition_id: 't1', full_name: 'Farzeen', level: '4th Std', is_active: true, usual_slot: 'Both', joined_at: '2026-08-10' },
  ],
  attendance: [
    { id: 'att1', tuition_id: 't1', student_id: 's1', attendance_date: '2026-08-10', session: 'Morning', status: 'present' },
  ],
  holidays: [{ id: 'h1', tuition_id: 't1', holiday_date: '2026-08-11', title: 'Holiday', target_levels: [] }],
  excludedStudentDates: new Set(['s1::2026-08-12']),
  now: new Date('2026-08-13T10:00:00+05:30'),
  maxLookbackDays: 5,
});
assert(
  eodRows.length === 0,
  `Expected 0 auto-absent rows (Day10 marked, Day11 holiday, Day12 excluded, Day13 today), got ${JSON.stringify(eodRows)}`
);
console.log('  [PASS] IST rollover, single-mark daily protection, holidays & EOD undo exclusions');

// 6. UPI, INR formatting & itemized arrears formula
assert(upi.formatBillingMonthLabel('2026-07') === 'July 2026', 'Billing month label mismatch');
assert(upi.formatINR(342000).includes('3,42,000'), 'INR Lakh grouping mismatch');
assert(
  ['Morning', 'Afternoon', 'Evening'].includes(upi.detectActiveSession(['Morning', 'Evening'])),
  'Invalid active session detection'
);
assert(
  upi.formatUnpaidMonthsFormula([
    { feeId: 'f1', billingMonth: '2026-07', monthLabel: 'July 2026', balance: 1200 },
    { feeId: 'f2', billingMonth: '2026-08', monthLabel: 'August 2026', balance: 1200 },
  ]).includes('Total Due'),
  'Unpaid months formula formatting mismatch'
);
console.log('  [PASS] IST session detection, INR formatting & itemized fee breakdown');

// 7. Tutor-issued Option B parent auth helpers
const synthEmail = parentAuth.buildInternalParentEmail('9876543210', '9c1130e9-1234-5678-aaaa-bbbbccccdddd');
assert(parentAuth.isInternalParentEmail(synthEmail) === true, 'Synthetic parent domain check failed');
assert(parentAuth.formatParentDisplayEmail(synthEmail) === '', 'Synthetic parent email leaked in display helper');
assert(parentAuth.formatParentDisplayEmail('family@example.com') === 'family@example.com', 'Real parent email display failed');
assert(
  parentAuth.formatAccountIdentifier({ email: synthEmail, phone: '9876543210' }) === '9876543210',
  'Account identifier exposed internal synthetic domain instead of mobile'
);
for (let i = 0; i < 20; i += 1) {
  const code = parentAuth.generateParentPasscode();
  assert(parentAuth.isValidParentPasscode(code), `Invalid 6-digit parent passcode generated: ${code}`);
}
const secret = parentAuth.deriveSupabaseParentSecret('482910');
assert(secret.length >= 8 && secret !== '482910', 'Derived secret must satisfy strict policy length');
assert(
  parentAuth.buildParentPasswordCandidates('482910')[0] === secret,
  'Passcode candidate lookup order mismatch'
);
assert(parentAuth.checkPortalRoleMismatch('tutor', 'tutor') === null, 'Tutor must be allowed on Tutor portal');
assert(parentAuth.checkPortalRoleMismatch('parent', 'parent') === null, 'Parent must be allowed on Parent portal');
assert(parentAuth.checkPortalRoleMismatch('parent', 'tutor') !== null, 'Tutor credentials must be blocked on Parent portal');
assert(parentAuth.checkPortalRoleMismatch('tutor', 'parent') !== null, 'Parent credentials must be blocked on Tutor portal');
assert(parentAuth.checkPortalRoleMismatch('parent', 'super_admin') !== null, 'Admin credentials must be blocked on Parent portal');

// 8. 24-hour temp passcode TTL, custom 6-digit parent PIN, & WebAuthn P-256 assertion checks
const baseNow = Date.parse('2026-12-20T10:00:00.000Z');
const expIso = parentAuth.computeTempPasscodeExpiryIso(baseNow);
assert(
  Date.parse(expIso) - baseNow === parentAuth.TEMP_PASSCODE_TTL_MS,
  '24h temporary passcode expiry calculation mismatch'
);
assert(
  parentAuth.isTempPasscodeExpired(
    { must_change_passcode: true, temp_passcode_expires_at: expIso },
    baseNow + 23 * 60 * 60 * 1000
  ) === false,
  'Temp passcode should stay valid at 23h'
);
assert(
  parentAuth.isTempPasscodeExpired(
    { must_change_passcode: true, temp_passcode_expires_at: expIso },
    baseNow + 24 * 60 * 60 * 1000 + 1000
  ) === true,
  'Temp passcode must expire after 24h'
);
assert(
  parentAuth.isTempPasscodeExpired(
    { must_change_passcode: false, temp_passcode_expires_at: expIso },
    baseNow + 48 * 60 * 60 * 1000
  ) === false,
  'Changed private PIN must never auto-expire'
);
assert(
  parentAuth.formatTempPasscodeRemaining(expIso, baseNow + 2 * 60 * 60 * 1000) === '22h 0m left',
  'Remaining 24h timer formatting mismatch'
);
assert(parentAuth.validateCustomParentPasscode('492815') === null, 'Custom 6-digit parent PIN should be valid');
assert(parentAuth.validateCustomParentPasscode('111111') !== null, 'Repeating 6-digit parent PIN must be rejected');
assert(parentAuth.validateCustomParentPasscode('12345') !== null, '5-digit numeric PIN must be rejected');

// WebAuthn P-256 signature verification roundtrip
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const spkiBase64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const rpHash = crypto.createHash('sha256').update('batchflow-app.vercel.app').digest();
const flagsBuf = Buffer.from([0x05]); // UP + UV
const counterBuf = Buffer.alloc(4);
counterBuf.writeUInt32BE(3, 0);
const authDataBuf = Buffer.concat([rpHash, flagsBuf, counterBuf]);
const clientDataBuf = Buffer.from(
  JSON.stringify({
    type: 'webauthn.get',
    challenge: 'test-challenge-123',
    origin: 'https://batchflow-app.vercel.app',
  }),
  'utf8'
);
const clientHash = crypto.createHash('sha256').update(clientDataBuf).digest();
const sigBuf = crypto.sign('sha256', Buffer.concat([authDataBuf, clientHash]), privateKey);
assert(
  webauthnServer.verifyPasskeyAssertionSignature({
    spkiPublicKeyBase64: spkiBase64,
    authenticatorDataB64Url: webauthnServer.toBase64Url(authDataBuf),
    clientDataJSONB64Url: webauthnServer.toBase64Url(clientDataBuf),
    signatureB64Url: webauthnServer.toBase64Url(sigBuf),
  }) === true,
  'Valid P-256 WebAuthn assertion signature rejected'
);
const tamperedSig = Buffer.from(sigBuf);
tamperedSig[0] ^= 0xff;
assert(
  webauthnServer.verifyPasskeyAssertionSignature({
    spkiPublicKeyBase64: spkiBase64,
    authenticatorDataB64Url: webauthnServer.toBase64Url(authDataBuf),
    clientDataJSONB64Url: webauthnServer.toBase64Url(clientDataBuf),
    signatureB64Url: webauthnServer.toBase64Url(tamperedSig),
  }) === false,
  'Tampered WebAuthn assertion signature accepted'
);

// WebAuthn attestation CBOR SPKI extraction + anti-substitution binding checks
function cborBytes(buf) {
  if (buf.length < 24) return Buffer.concat([Buffer.from([0x40 | buf.length]), buf]);
  return Buffer.concat([Buffer.from([0x58, buf.length]), buf]);
}
function cborText(str) {
  const b = Buffer.from(str, 'utf8');
  return Buffer.concat([Buffer.from([0x60 | b.length]), b]);
}
const jwk = publicKey.export({ format: 'jwk' });
const xBytes = Buffer.from(jwk.x, 'base64url');
const yBytes = Buffer.from(jwk.y, 'base64url');
// CBOR map { 1: 2 (EC2), -1: 1 (P-256), -2: xBytes, -3: yBytes } -> key count 4 -> 0xa4
const coseKeyCbor = Buffer.concat([
  Buffer.from([0xa4]),
  Buffer.from([0x01, 0x02]),       // 1: 2
  Buffer.from([0x20, 0x01]),       // -1: 1
  Buffer.from([0x21]), cborBytes(xBytes), // -2: x
  Buffer.from([0x22]), cborBytes(yBytes), // -3: y
]);
const attCredId = Buffer.from('0123456789abcdef', 'utf8');
const credIdLenBuf = Buffer.alloc(2);
credIdLenBuf.writeUInt16BE(attCredId.length, 0);
const attFlags = Buffer.from([0x45]); // UP + UV + AT
const attAaguid = Buffer.alloc(16, 0xaa);
const attAuthData = Buffer.concat([rpHash, attFlags, counterBuf, attAaguid, credIdLenBuf, attCredId, coseKeyCbor]);
const attestationObjectCbor = Buffer.concat([
  Buffer.from([0xa1]),
  cborText('authData'),
  cborBytes(attAuthData),
]);
const extractedAtt = webauthnServer.extractSpkiPublicKeyFromAttestation({
  attestationObjectB64Url: webauthnServer.toBase64Url(attestationObjectCbor),
  expectedCredentialIdB64Url: webauthnServer.toBase64Url(attCredId),
  spkiPublicKeyB64Url: webauthnServer.toBase64Url(Buffer.from(spkiBase64, 'base64')),
});
assert(extractedAtt.spkiBase64 === spkiBase64, 'Attestation CBOR SPKI extraction mismatch');

let credIdMismatchRejected = false;
try {
  webauthnServer.extractSpkiPublicKeyFromAttestation({
    attestationObjectB64Url: webauthnServer.toBase64Url(attestationObjectCbor),
    expectedCredentialIdB64Url: webauthnServer.toBase64Url(Buffer.from('wrong-cred-id', 'utf8')),
  });
} catch {
  credIdMismatchRejected = true;
}
assert(credIdMismatchRejected, 'Attestation accepted mismatched credential ID');

let spkiMismatchRejected = false;
const altPair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const altSpkiDer = altPair.publicKey.export({ format: 'der', type: 'spki' });
try {
  webauthnServer.extractSpkiPublicKeyFromAttestation({
    attestationObjectB64Url: webauthnServer.toBase64Url(attestationObjectCbor),
    expectedCredentialIdB64Url: webauthnServer.toBase64Url(attCredId),
    spkiPublicKeyB64Url: webauthnServer.toBase64Url(altSpkiDer),
  });
} catch {
  spkiMismatchRejected = true;
}
assert(spkiMismatchRejected, 'Attestation accepted attacker-substituted SPKI public key');

console.log('  [PASS] Tutor-issued parent passcodes, 24h temp TTL, WebAuthn P-256 verification & strict portal role checks');

// 9. 20-second single-use signed Student Door QR verification
const qrNow = Date.parse('2026-12-20T10:00:00.000Z');
const mintedQr = qrTokenLib.mintDoorQrToken({
  tuitionId: '11111111-1111-4111-8111-111111111111',
  studentId: '22222222-2222-4222-8222-222222222222',
  studentCode: 'VSH-101',
  nowMs: qrNow,
});
assert(mintedQr.ttlSeconds === 20, 'Door QR TTL must be 20 seconds');
assert(
  qrTokenLib.parseAndVerifyDoorQrTokenSignature(mintedQr.token, qrNow + 19_000).ok === true,
  'Live QR should remain valid at 19s'
);
assert(
  qrTokenLib.parseAndVerifyDoorQrTokenSignature(mintedQr.token, qrNow + 20_500).ok === false,
  'QR screenshot must expire cleanly after 20s'
);
assert(
  qrTokenLib.parseAndVerifyDoorQrTokenSignature('BFQR:111:VSH-101', qrNow).reason === 'static_disabled',
  'Static legacy QR codes must be disabled'
);
const firstScan = await qrTokenLib.verifyAndConsumeDoorQrToken({
  rawToken: mintedQr.token,
  expectedTuitionId: '11111111-1111-4111-8111-111111111111',
  nowMs: qrNow + 5_000,
});
assert(firstScan.ok === true, 'First valid scan within 20s must succeed');
const replayScan = await qrTokenLib.verifyAndConsumeDoorQrToken({
  rawToken: mintedQr.token,
  expectedTuitionId: '11111111-1111-4111-8111-111111111111',
  nowMs: qrNow + 8_000,
});
assert(replayScan.ok === false, 'Replayed screenshot within 20s must be blocked after single scan');
console.log('  [PASS] 20-second single-use rotating Student Door QR security');
console.log('ALL CORE BUSINESS LOGIC & TIMEZONE TESTS PASSED.');
