import React, { useState } from 'react';
import { toolPanelTitleClass } from './ToolStyles';
import type { JwtDecoderState } from '../ToolsStore';
import { useTranslation } from '../../i18n/useTranslation';
import type { JwtKeyFamily } from '../functions/JwtSignature';
import ToggleSwitch from '../../shared/components/forms/ToggleSwitch';
import type { VerificationStatus } from '../hooks/useJwtSignatureVerification';
import { Eye, EyeOff, Loader2, LucideIcon, ShieldX, ShieldCheck, ShieldQuestion } from 'lucide-react';

type BadgeState = 'idle' | 'pending' | 'valid' | 'invalid';

interface SignatureBadgeProps {
  verification: VerificationStatus;
}

interface JwtSignaturePanelProps {
  keyText: string;
  keyId: string | null;
  secretIsBase64: boolean;
  algorithm: string | null;
  family: JwtKeyFamily | null;
  verification: VerificationStatus;
  onChange: (changes: Partial<JwtDecoderState>) => void;
}

const badgeIcons: Record<BadgeState, LucideIcon> = {
  idle: ShieldQuestion,
  pending: Loader2,
  valid: ShieldCheck,
  invalid: ShieldX,
};

const badgeClasses: Record<BadgeState, string> = {
  idle: 'text-gray-500 dark:text-zinc-400',
  pending: 'text-blue-600 dark:text-blue-400',
  valid: 'text-emerald-600 dark:text-emerald-400',
  invalid: 'text-red-600 dark:text-red-400',
};

const fieldClass = 'w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/80 px-3 py-2 font-mono text-xs text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

const badgeState = (verification: VerificationStatus): BadgeState =>
  verification.state === 'error' ? 'idle' : verification.state;

export const SignatureBadge: React.FC<SignatureBadgeProps> = ({ verification }) => {
  const { dictionary } = useTranslation();
  const state = badgeState(verification);
  const BadgeIcon = badgeIcons[state];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${badgeClasses[state]}`}>
      <BadgeIcon className={`w-3.5 h-3.5 ${state === 'pending' ? 'animate-spin' : ''}`} />
      {dictionary.tools.jwt.signatureCheck.states[state]}
    </span>
  );
};

const JwtSignaturePanel: React.FC<JwtSignaturePanelProps> = ({
  keyId,
  family,
  keyText,
  onChange,
  algorithm,
  verification,
  secretIsBase64,
}) => {
  const { dictionary, formatMessage } = useTranslation();
  const [secretVisible, setSecretVisible] = useState(false);
  const signatureTexts = dictionary.tools.jwt.signatureCheck;
  const SecretVisibilityIcon = secretVisible ? EyeOff : Eye;

  const errorMessage = verification.state === 'error'
    ? formatMessage(signatureTexts.errors[verification.code], { algorithm: algorithm ?? '—', keyId: keyId ?? '—' })
    : null;

  return (
    <section className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className={toolPanelTitleClass}>{signatureTexts.title}</h3>
        <SignatureBadge verification={verification} />
      </div>

      {family === 'hmac' && (
        <>
          <div className="relative">
            <input
              value={keyText}
              autoComplete="off"
              spellCheck={false}
              aria-label={signatureTexts.secret}
              className={`${fieldClass} pr-10`}
              type={secretVisible ? 'text' : 'password'}
              placeholder={signatureTexts.secretPlaceholder}
              onChange={event => onChange({ verificationKey: event.target.value })}
            />
            <button
              type="button"
              onClick={() => setSecretVisible(visible => !visible)}
              aria-label={secretVisible ? signatureTexts.hideSecret : signatureTexts.showSecret}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-gray-700 dark:hover:text-zinc-200"
            >
              <SecretVisibilityIcon className="w-4 h-4" />
            </button>
          </div>
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-gray-700 dark:text-zinc-300">
            <ToggleSwitch
              checked={secretIsBase64}
              label={signatureTexts.secretIsBase64}
              onChange={checked => onChange({ secretIsBase64: checked })}
            />
            {signatureTexts.secretIsBase64}
          </label>
        </>
      )}

      {family === 'asymmetric' && (
        <textarea
          rows={5}
          value={keyText}
          spellCheck={false}
          aria-label={signatureTexts.publicKey}
          className={`${fieldClass} resize-y`}
          placeholder={signatureTexts.publicKeyPlaceholder}
          onChange={event => onChange({ verificationKey: event.target.value })}
        />
      )}

      {errorMessage && <p className="text-xs font-medium text-red-600 dark:text-red-400">{errorMessage}</p>}

      {family && <p className="text-[11px] text-gray-500 dark:text-zinc-400">{signatureTexts.keyStaysLocal}</p>}
    </section>
  );
};

export default JwtSignaturePanel;
