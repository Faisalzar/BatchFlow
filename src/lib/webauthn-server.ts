import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

const P256_SPKI_PREFIX = Buffer.from(
  '3059301306072a8648ce3d020106082a8648ce3d030107034200',
  'hex'
);

export function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(val: string): Buffer {
  const padded = val.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function resolveWebAuthnRpAndOrigins(req: NextRequest): {
  rpId: string;
  rpName: string;
  allowedOrigins: string[];
} {
  const hostHeader = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    req.nextUrl.host ||
    'localhost'
  ).split(',')[0].trim();
  const hostname = hostHeader.split(':')[0].toLowerCase();
  const proto = (req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '') || 'https')
    .split(',')[0]
    .trim();

  const allowedOrigins = new Set<string>([
    `${proto}://${hostHeader}`,
    `https://${hostHeader}`,
  ]);
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    allowedOrigins.add(`http://${hostHeader}`);
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      allowedOrigins.add(new URL(siteUrl).origin);
    } catch {
      // ignore invalid NEXT_PUBLIC_SITE_URL
    }
  }

  return {
    rpId: hostname,
    rpName: 'BatchFlow Parent Portal',
    allowedOrigins: Array.from(allowedOrigins),
  };
}

/**
 * Minimal synchronous CBOR decoder sufficient to extract WebAuthn `authData` and COSE EC2 P-256 keys.
 */
function decodeCborValue(buf: Buffer, offset: number): { value: unknown; nextOffset: number } {
  if (offset >= buf.length) throw new Error('Unexpected end of CBOR payload');
  const initial = buf[offset];
  const major = initial >> 5;
  const info = initial & 0x1f;
  let pos = offset + 1;

  const readUint = (add: number): number => {
    if (add < 24) return add;
    if (add === 24) {
      const v = buf.readUInt8(pos);
      pos += 1;
      return v;
    }
    if (add === 25) {
      const v = buf.readUInt16BE(pos);
      pos += 2;
      return v;
    }
    if (add === 26) {
      const v = buf.readUInt32BE(pos);
      pos += 4;
      return v;
    }
    throw new Error('Unsupported CBOR integer length');
  };

  if (major === 0) return { value: readUint(info), nextOffset: pos };
  if (major === 1) return { value: -1 - readUint(info), nextOffset: pos };
  if (major === 2) {
    const len = readUint(info);
    const slice = buf.subarray(pos, pos + len);
    return { value: slice, nextOffset: pos + len };
  }
  if (major === 3) {
    const len = readUint(info);
    const str = buf.subarray(pos, pos + len).toString('utf8');
    return { value: str, nextOffset: pos + len };
  }
  if (major === 4) {
    const count = readUint(info);
    const arr: unknown[] = [];
    for (let i = 0; i < count; i++) {
      const item = decodeCborValue(buf, pos);
      arr.push(item.value);
      pos = item.nextOffset;
    }
    return { value: arr, nextOffset: pos };
  }
  if (major === 5) {
    const count = readUint(info);
    const map = new Map<unknown, unknown>();
    for (let i = 0; i < count; i++) {
      const k = decodeCborValue(buf, pos);
      const v = decodeCborValue(buf, k.nextOffset);
      map.set(k.value, v.value);
      pos = v.nextOffset;
    }
    return { value: map, nextOffset: pos };
  }
  if (major === 7) {
    if (info === 20) return { value: false, nextOffset: pos };
    if (info === 21) return { value: true, nextOffset: pos };
    if (info === 22) return { value: null, nextOffset: pos };
  }
  throw new Error(`Unsupported CBOR major type ${major}`);
}

export function extractSpkiPublicKeyFromAttestation(options: {
  spkiPublicKeyB64Url?: string;
  attestationObjectB64Url: string;
  expectedCredentialIdB64Url?: string;
}): { spkiBase64: string; authData: Buffer; counter: number; credentialIdBytes: Buffer } {
  const attObj = decodeCborValue(fromBase64Url(options.attestationObjectB64Url), 0)
    .value as Map<unknown, unknown>;
  const authData = attObj?.get?.('authData');
  if (!Buffer.isBuffer(authData) || authData.length < 55) {
    throw new Error('Invalid WebAuthn attestation authData');
  }

  const flags = authData[32];
  const hasAttestedCred = (flags & 0x40) !== 0;
  if (!hasAttestedCred) {
    throw new Error('Attestation data missing public key');
  }

  const counter = authData.readUInt32BE(33);
  const credIdLen = authData.readUInt16BE(53);
  const coseStart = 55 + credIdLen;
  if (authData.length < coseStart + 8) {
    throw new Error('Malformed attested credential data length.');
  }

  const credentialIdBytes = authData.subarray(55, coseStart);
  if (options.expectedCredentialIdB64Url) {
    const expectedBytes = fromBase64Url(options.expectedCredentialIdB64Url);
    if (
      expectedBytes.length !== credentialIdBytes.length ||
      !crypto.timingSafeEqual(expectedBytes, credentialIdBytes)
    ) {
      throw new Error('Attested credential ID does not match submitted credential ID.');
    }
  }

  const coseKey = decodeCborValue(authData, coseStart).value as Map<unknown, unknown>;
  const kty = coseKey?.get?.(1);
  const crv = coseKey?.get?.(-1);
  const x = coseKey?.get?.(-2);
  const y = coseKey?.get?.(-3);

  if (
    kty !== 2 ||
    crv !== 1 ||
    !Buffer.isBuffer(x) ||
    !Buffer.isBuffer(y) ||
    x.length !== 32 ||
    y.length !== 32
  ) {
    throw new Error('Unsupported WebAuthn key algorithm (expected EC2 P-256).');
  }

  const spkiDer = Buffer.concat([P256_SPKI_PREFIX, Buffer.from([0x04]), x, y]);
  crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });

  if (options.spkiPublicKeyB64Url) {
    const clientSpki = fromBase64Url(options.spkiPublicKeyB64Url);
    if (
      clientSpki.length !== spkiDer.length ||
      !crypto.timingSafeEqual(clientSpki, spkiDer)
    ) {
      throw new Error('Client SPKI public key does not match hardware attestation.');
    }
  }

  return {
    spkiBase64: spkiDer.toString('base64'),
    authData,
    counter,
    credentialIdBytes,
  };
}

export function verifyClientDataAndRp(params: {
  clientDataJSONB64Url: string;
  authData: Buffer;
  expectedType: 'webauthn.create' | 'webauthn.get';
  expectedChallenge: string;
  rpId: string;
  allowedOrigins: string[];
}): { counter: number } {
  const clientBytes = fromBase64Url(params.clientDataJSONB64Url);
  const clientJson = JSON.parse(clientBytes.toString('utf8')) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (clientJson.type !== params.expectedType) {
    throw new Error('Invalid WebAuthn ceremony type.');
  }
  if (clientJson.challenge !== params.expectedChallenge) {
    throw new Error('WebAuthn challenge mismatch or expired.');
  }
  if (!clientJson.origin || !params.allowedOrigins.includes(clientJson.origin)) {
    throw new Error('Origin mismatch during biometric verification.');
  }

  if (params.authData.length < 37) {
    throw new Error('Malformed authenticatorData');
  }

  const expectedRpHash = crypto.createHash('sha256').update(params.rpId).digest();
  const actualRpHash = params.authData.subarray(0, 32);
  if (!crypto.timingSafeEqual(expectedRpHash, actualRpHash)) {
    throw new Error('RP ID hash mismatch.');
  }

  const flags = params.authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw new Error('Device biometric user verification was not completed.');
  }

  return { counter: params.authData.readUInt32BE(33) };
}

export function verifyPasskeyAssertionSignature(params: {
  spkiPublicKeyBase64: string;
  authenticatorDataB64Url: string;
  clientDataJSONB64Url: string;
  signatureB64Url: string;
}): boolean {
  const authData = fromBase64Url(params.authenticatorDataB64Url);
  const clientHash = crypto
    .createHash('sha256')
    .update(fromBase64Url(params.clientDataJSONB64Url))
    .digest();
  const signedPayload = Buffer.concat([authData, clientHash]);
  const signature = fromBase64Url(params.signatureB64Url);
  const keyObj = crypto.createPublicKey({
    key: Buffer.from(params.spkiPublicKeyBase64, 'base64'),
    format: 'der',
    type: 'spki',
  });
  return crypto.verify('sha256', signedPayload, keyObj, signature);
}
