export type JwtKeyFamily = 'hmac' | 'asymmetric';

export type SignatureErrorCode =
  | 'privateKey'
  | 'invalidKey'
  | 'keyNotFound'
  | 'invalidSecret'
  | 'unsignedToken'
  | 'cryptoUnavailable'
  | 'unsupportedAlgorithm';

export type SignatureVerification =
  | { state: 'valid' }
  | { state: 'invalid' }
  | { state: 'error'; code: SignatureErrorCode };

export interface SignatureVerificationRequest {
  keyText: string;
  signature: string;
  signingInput: string;
  keyId: string | null;
  secretIsBase64: boolean;
  algorithm: string | null;
}

interface AlgorithmSpec {
  family: JwtKeyFamily;
  verifyParams: AlgorithmIdentifier | RsaPssParams | EcdsaParams;
  importParams: AlgorithmIdentifier | HmacImportParams | RsaHashedImportParams | EcKeyImportParams;
}

interface DerElement {
  tag: number;
  end: number;
  start: number;
}

type JsonWebKeySet = { keys: (JsonWebKey & { kid?: string })[] };

const shaBits = [256, 384, 512] as const;
const ellipticCurves = { 256: 'P-256', 384: 'P-384', 512: 'P-521' } as const;
const pemPattern = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]+?)-----END \1-----/;
const certificateFieldsBeforePublicKey = 5;
const explicitVersionTag = 0xa0;

const buildAlgorithmSpecs = () => {
  const specs: Record<string, AlgorithmSpec> = {
    EdDSA: { family: 'asymmetric', importParams: { name: 'Ed25519' }, verifyParams: { name: 'Ed25519' } },
    Ed25519: { family: 'asymmetric', importParams: { name: 'Ed25519' }, verifyParams: { name: 'Ed25519' } },
  };
  for (const bits of shaBits) {
    const hash = `SHA-${bits}`;
    specs[`HS${bits}`] = { family: 'hmac', importParams: { name: 'HMAC', hash }, verifyParams: { name: 'HMAC' } };
    specs[`RS${bits}`] = {
      family: 'asymmetric',
      importParams: { name: 'RSASSA-PKCS1-v1_5', hash },
      verifyParams: { name: 'RSASSA-PKCS1-v1_5' },
    };
    specs[`PS${bits}`] = {
      family: 'asymmetric',
      importParams: { name: 'RSA-PSS', hash },
      verifyParams: { name: 'RSA-PSS', saltLength: bits / 8 },
    };
    specs[`ES${bits}`] = {
      family: 'asymmetric',
      importParams: { name: 'ECDSA', namedCurve: ellipticCurves[bits] },
      verifyParams: { name: 'ECDSA', hash },
    };
  }
  return specs;
};

const algorithmSpecs = buildAlgorithmSpecs();

class KeyImportFailure extends Error {
  constructor(readonly code: SignatureErrorCode) {
    super(code);
  }
}

export const jwtKeyFamily = (algorithm: string | null): JwtKeyFamily | null =>
  (algorithm && algorithmSpecs[algorithm]?.family) || null;

const base64ToBytes = (encoded: string): Uint8Array<ArrayBuffer> | null => {
  const unpadded = encoded.replace(/\s+/g, '').replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*$/.test(unpadded) || unpadded.length % 4 === 1) return null;
  try {
    const padded = unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, '=');
    return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
  } catch {
    return null;
  }
};

const readDerElement = (bytes: Uint8Array, offset: number): DerElement => {
  const tag = bytes[offset];
  const firstLengthByte = bytes[offset + 1];
  if (tag === undefined || firstLengthByte === undefined) throw new KeyImportFailure('invalidKey');
  if (firstLengthByte < 0x80) return { tag, start: offset + 2, end: offset + 2 + firstLengthByte };

  const lengthByteCount = firstLengthByte & 0x7f;
  let length = 0;
  for (let lengthIndex = 0; lengthIndex < lengthByteCount; lengthIndex++) {
    length = length * 256 + bytes[offset + 2 + lengthIndex];
  }
  const start = offset + 2 + lengthByteCount;
  if (start + length > bytes.length) throw new KeyImportFailure('invalidKey');
  return { tag, start, end: start + length };
};

const certificatePublicKey = (certificate: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> => {
  const certificateSequence = readDerElement(certificate, 0);
  const signedFields = readDerElement(certificate, certificateSequence.start);
  let cursor = signedFields.start;
  if (readDerElement(certificate, cursor).tag === explicitVersionTag) cursor = readDerElement(certificate, cursor).end;
  for (let fieldIndex = 0; fieldIndex < certificateFieldsBeforePublicKey; fieldIndex++) {
    cursor = readDerElement(certificate, cursor).end;
  }
  return certificate.slice(cursor, readDerElement(certificate, cursor).end);
};

const importPemKey = (keyText: string, spec: AlgorithmSpec) => {
  const pemMatch = keyText.match(pemPattern);
  if (!pemMatch) throw new KeyImportFailure('invalidKey');
  const [, label, body] = pemMatch;
  if (label.includes('PRIVATE')) throw new KeyImportFailure('privateKey');
  const derBytes = base64ToBytes(body);
  if (!derBytes) throw new KeyImportFailure('invalidKey');
  if (label === 'PUBLIC KEY') return crypto.subtle.importKey('spki', derBytes, spec.importParams, false, ['verify']);
  if (label === 'CERTIFICATE') {
    return crypto.subtle.importKey('spki', certificatePublicKey(derBytes), spec.importParams, false, ['verify']);
  }
  throw new KeyImportFailure('invalidKey');
};

const selectJsonWebKey = (parsedKey: JsonWebKey | JsonWebKeySet, keyId: string | null): JsonWebKey => {
  if (!('keys' in parsedKey) || !Array.isArray(parsedKey.keys)) return parsedKey as JsonWebKey;
  const { keys } = parsedKey;
  const matchingKey = keyId ? keys.find(candidate => candidate.kid === keyId) : keys.length === 1 ? keys[0] : undefined;
  if (!matchingKey) throw new KeyImportFailure('keyNotFound');
  return matchingKey;
};

const importJsonWebKey = (keyText: string, keyId: string | null, spec: AlgorithmSpec) => {
  let parsedKey: JsonWebKey | JsonWebKeySet;
  try {
    parsedKey = JSON.parse(keyText);
  } catch {
    throw new KeyImportFailure('invalidKey');
  }
  const { key_ops: _keyOperations, use: _keyUse, ...jsonWebKey } = selectJsonWebKey(parsedKey, keyId);
  if ('d' in jsonWebKey) throw new KeyImportFailure('privateKey');
  return crypto.subtle.importKey('jwk', jsonWebKey, spec.importParams, false, ['verify']);
};

const importSecret = (secret: string, secretIsBase64: boolean, spec: AlgorithmSpec) => {
  const secretBytes = secretIsBase64 ? base64ToBytes(secret.trim()) : new TextEncoder().encode(secret);
  if (!secretBytes || secretBytes.length === 0) throw new KeyImportFailure('invalidSecret');
  return crypto.subtle.importKey('raw', secretBytes, spec.importParams, false, ['verify']);
};

const importVerificationKey = async (request: SignatureVerificationRequest, spec: AlgorithmSpec): Promise<CryptoKey> => {
  try {
    if (spec.family === 'hmac') return await importSecret(request.keyText, request.secretIsBase64, spec);
    const keyText = request.keyText.trim();
    if (keyText.startsWith('{')) return await importJsonWebKey(keyText, request.keyId, spec);
    return await importPemKey(keyText, spec);
  } catch (failure) {
    if (failure instanceof KeyImportFailure) throw failure;
    throw new KeyImportFailure(spec.family === 'hmac' ? 'invalidSecret' : 'invalidKey');
  }
};

export async function verifyJwtSignature(request: SignatureVerificationRequest): Promise<SignatureVerification> {
  if (request.algorithm === 'none') return { state: 'error', code: 'unsignedToken' };
  const spec = request.algorithm ? algorithmSpecs[request.algorithm] : undefined;
  if (!spec) return { state: 'error', code: 'unsupportedAlgorithm' };
  if (!globalThis.crypto?.subtle) return { state: 'error', code: 'cryptoUnavailable' };

  const signatureBytes = base64ToBytes(request.signature);
  if (!signatureBytes || signatureBytes.length === 0) return { state: 'invalid' };

  try {
    const verificationKey = await importVerificationKey(request, spec);
    const signingInputBytes = new TextEncoder().encode(request.signingInput);
    const verified = await crypto.subtle.verify(spec.verifyParams, verificationKey, signatureBytes, signingInputBytes);
    return verified ? { state: 'valid' } : { state: 'invalid' };
  } catch (failure) {
    return { state: 'error', code: failure instanceof KeyImportFailure ? failure.code : 'invalidKey' };
  }
}
