'use client';

export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToArrayBuffer(base64Url: string): ArrayBuffer {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const normalized = padded + '='.repeat(padLen);
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export function detectFriendlyDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Phone Biometric';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Face ID / Touch ID';
  if (/iPad/i.test(ua)) return 'iPad Biometric';
  if (/Android/i.test(ua)) return 'Android Fingerprint';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Device Passkey';
}

export interface PasskeyRegisterClientPayload {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  attestationObject: string;
  spkiPublicKey?: string;
  transports: string[];
  deviceLabel: string;
}

export async function createBrowserPasskeyCredential(options: {
  challenge: string;
  rpId: string;
  rpName: string;
  userId: string;
  userName: string;
  userDisplayName: string;
  excludeCredentialIds?: string[];
}): Promise<PasskeyRegisterClientPayload> {
  if (!isWebAuthnSupported()) {
    throw new Error('Fingerprint / Face Unlock (WebAuthn) is not supported in this browser.');
  }

  const encoder = new TextEncoder();
  const publicKeyOptions: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToArrayBuffer(options.challenge),
    rp: {
      name: options.rpName,
      id: options.rpId,
    },
    user: {
      id: encoder.encode(options.userId).buffer,
      name: options.userName,
      displayName: options.userDisplayName,
    },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 }, // ES256 (ECDSA P-256)
      { type: 'public-key', alg: -257 }, // RS256 fallback
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      userVerification: 'required',
      residentKey: 'preferred',
      requireResidentKey: false,
    },
    timeout: 60000,
    attestation: 'none',
    excludeCredentials: (options.excludeCredentialIds ?? []).map((id) => ({
      type: 'public-key',
      id: base64UrlToArrayBuffer(id),
    })),
  };

  let credential: Credential | null = null;
  try {
    credential = await navigator.credentials.create({ publicKey: publicKeyOptions });
  } catch {
    // Retry without authenticatorAttachment='platform' so roaming / hybrid passkeys also work seamlessly
    credential = await navigator.credentials.create({
      publicKey: {
        ...publicKeyOptions,
        authenticatorSelection: {
          userVerification: 'required',
          residentKey: 'preferred',
        },
      },
    });
  }

  const pkCred = credential as PublicKeyCredential | null;
  if (!pkCred) {
    throw new Error('Fingerprint / passkey setup was cancelled.');
  }

  const response = pkCred.response as AuthenticatorAttestationResponse & {
    getPublicKey?: () => ArrayBuffer | null;
    getAuthenticatorData?: () => ArrayBuffer;
    getTransports?: () => string[];
  };

  const spkiBuf = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
  const authDataBuf =
    typeof response.getAuthenticatorData === 'function'
      ? response.getAuthenticatorData()
      : new ArrayBuffer(0);
  const transports = typeof response.getTransports === 'function' ? response.getTransports() : [];

  return {
    credentialId: bufferToBase64Url(pkCred.rawId),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authenticatorData: bufferToBase64Url(authDataBuf),
    attestationObject: bufferToBase64Url(response.attestationObject),
    spkiPublicKey: spkiBuf ? bufferToBase64Url(spkiBuf) : undefined,
    transports,
    deviceLabel: detectFriendlyDeviceLabel(),
  };
}

export interface PasskeyAssertClientPayload {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

export async function assertBrowserPasskeyCredential(options: {
  challenge: string;
  rpId: string;
  allowCredentialIds: string[];
}): Promise<PasskeyAssertClientPayload> {
  if (!isWebAuthnSupported()) {
    throw new Error('Fingerprint / Face Unlock (WebAuthn) is not supported on this browser.');
  }

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToArrayBuffer(options.challenge),
      rpId: options.rpId,
      allowCredentials: options.allowCredentialIds.map((id) => ({
        type: 'public-key',
        id: base64UrlToArrayBuffer(id),
      })),
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error('Fingerprint verification cancelled.');
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  return {
    credentialId: bufferToBase64Url(assertion.rawId),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authenticatorData: bufferToBase64Url(response.authenticatorData),
    signature: bufferToBase64Url(response.signature),
  };
}
