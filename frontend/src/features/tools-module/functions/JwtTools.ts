import { parseJson, serializeJson } from './JsonTools';

export type JwtErrorCode = 'invalidStructure' | 'encryptedToken' | 'invalidHeader' | 'invalidPayload';

export type JwtTimeClaimName = 'exp' | 'iat' | 'nbf';

export type JwtValidity = 'active' | 'expired' | 'notYetValid' | 'noExpiration';

export interface JwtTimeClaim {
  seconds: number;
  name: JwtTimeClaimName;
}

export interface DecodedJwt {
  header: string;
  payload: string;
  signature: string;
  signingInput: string;
  keyId: string | null;
  algorithm: string | null;
  notBefore: number | null;
  expiresAt: number | null;
  timeClaims: JwtTimeClaim[];
}

export type JwtDecodeResult = { valid: true; token: DecodedJwt } | { valid: false; code: JwtErrorCode };

type JsonObject = Record<string, unknown>;

const signedSegmentCount = 3;
const encryptedSegmentCount = 5;
const base64UrlPattern = /^[A-Za-z0-9_-]*$/;
const bearerPrefixPattern = /^bearer\s+/i;
const timeClaimNames: JwtTimeClaimName[] = ['iat', 'nbf', 'exp'];

const relativeTimeUnits: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
];

const decodeBase64Url = (segment: string): string | null => {
  if (!base64UrlPattern.test(segment) || segment.length % 4 === 1) return null;
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const paddedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  try {
    const bytes = Uint8Array.from(atob(paddedBase64), character => character.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

const decodeJsonSegment = (segment: string): { formatted: string; claims: JsonObject } | null => {
  const text = decodeBase64Url(segment);
  if (text === null) return null;
  const parsed = parseJson(text);
  if (!parsed.valid || parsed.root.kind !== 'object') return null;
  return {
    claims: JSON.parse(text) as JsonObject,
    formatted: serializeJson(parsed.root, { mode: 'format', indent: '2', sortKeys: false }),
  };
};

const numericClaim = (claims: JsonObject, name: string) => {
  const value = claims[name];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

export const normalizeJwtInput = (input: string) => input.trim().replace(bearerPrefixPattern, '').replace(/\s+/g, '');

export function decodeJwtToken(input: string): JwtDecodeResult {
  const segments = normalizeJwtInput(input).split('.');
  if (segments.length === encryptedSegmentCount) return { valid: false, code: 'encryptedToken' };
  if (segments.length !== signedSegmentCount) return { valid: false, code: 'invalidStructure' };

  const [headerSegment, payloadSegment, signature] = segments;
  const header = decodeJsonSegment(headerSegment);
  if (!header) return { valid: false, code: 'invalidHeader' };
  const payload = decodeJsonSegment(payloadSegment);
  if (!payload) return { valid: false, code: 'invalidPayload' };

  const timeClaims = timeClaimNames.flatMap(name => {
    const seconds = numericClaim(payload.claims, name);
    return seconds === null ? [] : [{ name, seconds }];
  });

  return {
    valid: true,
    token: {
      signature,
      timeClaims,
      signingInput: `${headerSegment}.${payloadSegment}`,
      keyId: typeof header.claims.kid === 'string' ? header.claims.kid : null,
      header: header.formatted,
      payload: payload.formatted,
      notBefore: numericClaim(payload.claims, 'nbf'),
      expiresAt: numericClaim(payload.claims, 'exp'),
      algorithm: typeof header.claims.alg === 'string' ? header.claims.alg : null,
    },
  };
}

export function jwtValidity(token: DecodedJwt, nowSeconds: number): JwtValidity {
  if (token.notBefore !== null && token.notBefore > nowSeconds) return 'notYetValid';
  if (token.expiresAt === null) return 'noExpiration';
  return token.expiresAt <= nowSeconds ? 'expired' : 'active';
}

export function formatRelativeTime(targetSeconds: number, nowSeconds: number, language: string) {
  const differenceSeconds = targetSeconds - nowSeconds;
  const [unit, unitSeconds] = relativeTimeUnits.find(([, size]) => Math.abs(differenceSeconds) >= size) ?? ['second', 1];
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(Math.round(differenceSeconds / unitSeconds), unit);
}

export const formatClaimDate = (seconds: number, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(seconds * 1000));

const base64ChunkSize = 0x8000;

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += base64ChunkSize) {
    const chunk = bytes.subarray(offset, offset + base64ChunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const encodeBase64Url = (text: string): string => bytesToBase64Url(new TextEncoder().encode(text));

export type JwtJsonValidation = { valid: true; minified: string; parsed: JsonObject } | { valid: false };

export function validateJwtJsonObject(text: string): JwtJsonValidation {
  if (!text.trim()) return { valid: false };
  const parsed = parseJson(text);
  if (!parsed.valid || parsed.root.kind !== 'object') return { valid: false };
  return {
    valid: true,
    parsed: JSON.parse(text) as JsonObject,
    minified: serializeJson(parsed.root, { mode: 'minify', indent: '2', sortKeys: false }),
  };
}

export function updateHeaderAlgorithm(headerText: string, algorithm: string): string {
  const validated = validateJwtJsonObject(headerText);
  if (!validated.valid) return headerText;
  return JSON.stringify({ ...validated.parsed, alg: algorithm }, null, 2);
}
