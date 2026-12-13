import { useEffect, useMemo, useState } from 'react';
import { encodeBase64Url, validateJwtJsonObject } from '../functions/JwtTools';
import { SignErrorCode, signJwtToken } from '../functions/JwtSignature';

export type JwtEncodeStatus =
  | { state: 'pending'; algorithm: string }
  | { state: 'invalidHeader'; algorithm: string }
  | { state: 'invalidPayload'; algorithm: string }
  | { state: 'error'; code: SignErrorCode; algorithm: string }
  | { state: 'ready'; token: string; signature: string; algorithm: string };

interface UseJwtEncoderParams {
  header: string;
  payload: string;
  signingKey: string;
  secretIsBase64: boolean;
  fallbackAlgorithm: string;
}

const encodeDelayMs = 200;

export function useJwtEncoder({
  header,
  payload,
  signingKey,
  secretIsBase64,
  fallbackAlgorithm,
}: UseJwtEncoderParams): JwtEncodeStatus {
  const prepared = useMemo(() => {
    const headerValidation = validateJwtJsonObject(header);
    if (!headerValidation.valid) return { kind: 'invalidHeader' as const, algorithm: fallbackAlgorithm };

    const algorithm =
      typeof headerValidation.parsed.alg === 'string' && headerValidation.parsed.alg.trim()
        ? headerValidation.parsed.alg.trim()
        : fallbackAlgorithm;

    const payloadValidation = validateJwtJsonObject(payload);
    if (!payloadValidation.valid) return { kind: 'invalidPayload' as const, algorithm };

    const signingInput = `${encodeBase64Url(headerValidation.minified)}.${encodeBase64Url(payloadValidation.minified)}`;
    return { kind: 'valid' as const, algorithm, signingInput };
  }, [header, payload, fallbackAlgorithm]);

  const [signedStatus, setSignedStatus] = useState<JwtEncodeStatus>({
    state: 'pending',
    algorithm: prepared.algorithm,
  });

  useEffect(() => {
    if (prepared.kind !== 'valid') return undefined;

    let cancelled = false;
    setSignedStatus({ state: 'pending', algorithm: prepared.algorithm });

    const timeoutId = window.setTimeout(async () => {
      const result = await signJwtToken({
        secretIsBase64,
        keyText: signingKey,
        algorithm: prepared.algorithm,
        signingInput: prepared.signingInput,
      });
      if (cancelled) return;
      if (result.ok) {
        setSignedStatus({
          state: 'ready',
          token: result.token,
          signature: result.signature,
          algorithm: prepared.algorithm,
        });
      } else {
        setSignedStatus({ state: 'error', code: result.code, algorithm: prepared.algorithm });
      }
    }, encodeDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [prepared, signingKey, secretIsBase64]);

  if (prepared.kind === 'invalidHeader') {
    return { state: 'invalidHeader', algorithm: prepared.algorithm };
  }
  if (prepared.kind === 'invalidPayload') {
    return { state: 'invalidPayload', algorithm: prepared.algorithm };
  }
  return signedStatus;
}
