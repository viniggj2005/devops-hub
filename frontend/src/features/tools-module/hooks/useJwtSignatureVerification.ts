import { useEffect, useState } from 'react';
import type { DecodedJwt } from '../functions/JwtTools';
import { SignatureVerification, jwtKeyFamily, verifyJwtSignature } from '../functions/JwtSignature';

export type VerificationStatus = { state: 'idle' } | { state: 'pending' } | SignatureVerification;

const verificationDelayMs = 250;

export function useJwtSignatureVerification(token: DecodedJwt | null, keyText: string, secretIsBase64: boolean) {
  const [status, setStatus] = useState<VerificationStatus>({ state: 'idle' });
  const requiresKey = jwtKeyFamily(token?.algorithm ?? null) !== null;
  const missingKey = requiresKey && !keyText.trim();

  useEffect(() => {
    if (!token || missingKey) {
      setStatus({ state: 'idle' });
      return undefined;
    }

    let cancelled = false;
    setStatus({ state: 'pending' });
    const timeoutId = window.setTimeout(async () => {
      const verification = await verifyJwtSignature({
        keyText,
        secretIsBase64,
        keyId: token.keyId,
        algorithm: token.algorithm,
        signature: token.signature,
        signingInput: token.signingInput,
      });
      if (!cancelled) setStatus(verification);
    }, verificationDelayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [token, keyText, secretIsBase64, missingKey]);

  return status;
}
