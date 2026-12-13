import React, { useMemo } from 'react';
import { json } from '@codemirror/lang-json';
import ToolCodeEditor from './ToolCodeEditor';
import JwtEncoderView from './JwtEncoderView';
import { Extension } from '@codemirror/state';
import { useNowSeconds } from '../hooks/useNowSeconds';
import { jwtKeyFamily } from '../functions/JwtSignature';
import { useTranslation } from '../../i18n/useTranslation';
import Select from '../../shared/components/forms/Select';
import { copyToClipboard } from '../../shared/functions/clipboard';
import JwtSignaturePanel, { SignatureBadge } from './JwtSignaturePanel';
import { useJwtSignatureVerification } from '../hooks/useJwtSignatureVerification';
import { JwtToolMode, defaultJwtEncoderState, useToolsStore } from '../ToolsStore';
import { Copy, Clock, Eraser, RotateCcw, CircleAlert, CircleCheckBig } from 'lucide-react';
import { DecodedJwt, JwtValidity, decodeJwtToken, formatClaimDate, formatRelativeTime, jwtValidity } from '../functions/JwtTools';
import { ToolStatusTone, toolActionButtonClass, toolPanelHeaderClass, toolPanelTitleClass, toolStatusContainerClasses } from './ToolStyles';

const jsonLanguage = json();
const plainTextLanguage: Extension = [];

const validityTones: Record<JwtValidity, ToolStatusTone> = {
  active: 'valid',
  expired: 'warning',
  notYetValid: 'warning',
  noExpiration: 'valid',
};

const validityTextClasses: Record<ToolStatusTone, string> = {
  empty: 'text-gray-500 dark:text-zinc-400',
  valid: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  invalid: 'text-red-600 dark:text-red-400',
};

interface DecodedPanelProps {
  title: string;
  content: string;
  copyLabel: string;
  children: React.ReactNode;
  className?: string;
}

const DecodedPanel: React.FC<DecodedPanelProps> = ({ title, content, copyLabel, children, className = '' }) => (
  <section className={`min-h-0 flex flex-col gap-2 ${className}`}>
    <div className={toolPanelHeaderClass}>
      <h3 className={toolPanelTitleClass}>{title}</h3>
      <button type="button" className={toolActionButtonClass} disabled={!content} onClick={() => copyToClipboard(content)}>
        <Copy className="w-3.5 h-3.5" />
        {copyLabel}
      </button>
    </div>
    {children}
  </section>
);

const emptyToken: DecodedJwt = {
  header: '',
  payload: '',
  keyId: null,
  signature: '',
  algorithm: null,
  signingInput: '',
  notBefore: null,
  expiresAt: null,
  timeClaims: [],
};

const JwtDecoderTool: React.FC = () => {
  const { language, dictionary, formatMessage } = useTranslation();
  const jwtMode = useToolsStore(state => state.jwtMode);
  const decoder = useToolsStore(state => state.jwtDecoder);
  const setJwtMode = useToolsStore(state => state.setJwtMode);
  const updateDecoder = useToolsStore(state => state.updateJwtDecoder);
  const updateEncoder = useToolsStore(state => state.updateJwtEncoder);
  const commonTexts = dictionary.tools.common;
  const jwtTexts = dictionary.tools.jwt;

  const modeOptions = [
    { value: 'decode', label: jwtTexts.modes.decode },
    { value: 'encode', label: jwtTexts.modes.encode },
  ];

  const decodeResult = useMemo(
    () => (jwtMode === 'decode' && decoder.input.trim() ? decodeJwtToken(decoder.input) : null),
    [jwtMode, decoder.input],
  );
  const validToken = decodeResult?.valid ? decodeResult.token : null;
  const decodedToken = validToken ?? emptyToken;
  const nowSeconds = useNowSeconds(jwtMode === 'decode' && validToken !== null);
  const validity = validToken ? jwtValidity(validToken, nowSeconds) : null;
  const verification = useJwtSignatureVerification(validToken, decoder.verificationKey, decoder.secretIsBase64);

  const signatureRejected = verification.state === 'invalid';
  const statusTone: ToolStatusTone = signatureRejected ? 'invalid' : validity ? validityTones[validity] : decodeResult ? 'invalid' : 'empty';

  const validityLabel = () => {
    if (validity === 'noExpiration') return jwtTexts.validity.noExpiration;
    if (validity === 'notYetValid' && decodedToken.notBefore !== null) {
      return formatMessage(jwtTexts.validity.notYetValid, { relative: formatRelativeTime(decodedToken.notBefore, nowSeconds, language) });
    }
    const relative = formatRelativeTime(decodedToken.expiresAt ?? nowSeconds, nowSeconds, language);
    return formatMessage(validity === 'expired' ? jwtTexts.validity.expired : jwtTexts.validity.active, { relative });
  };

  const renderStatus = () => {
    if (!decodeResult) return <span className={validityTextClasses.empty}>{jwtTexts.emptyState}</span>;

    if (!decodeResult.valid) {
      return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
            <CircleAlert className="w-4 h-4" />
            {jwtTexts.invalid}
          </span>
          <span className="text-gray-600 dark:text-zinc-300">{jwtTexts.errors[decodeResult.code]}</span>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`inline-flex items-center gap-1.5 font-semibold ${validityTextClasses[statusTone]}`}>
          {statusTone === 'valid' ? <CircleCheckBig className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
          {validityLabel()}
        </span>
        {decodedToken.algorithm && (
          <span className="font-mono text-xs text-gray-500 dark:text-zinc-400">
            {formatMessage(jwtTexts.algorithm, { algorithm: decodedToken.algorithm })}
          </span>
        )}
        <SignatureBadge verification={verification} />
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-56">
          <Select
            variant="navbar"
            value={jwtMode}
            options={modeOptions}
            aria-label={jwtTexts.mode}
            onChange={value => setJwtMode(value as JwtToolMode)}
          />
        </div>
        {jwtMode === 'encode' && (
          <button
            type="button"
            className={toolActionButtonClass}
            onClick={() => updateEncoder(defaultJwtEncoderState())}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {jwtTexts.encoder.resetSample}
          </button>
        )}
      </div>

      {jwtMode === 'encode' ? (
        <JwtEncoderView />
      ) : (
        <>
          <div className="flex-1 min-h-[480px] grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="min-h-0 flex flex-col gap-4">
              <section className="flex-1 min-h-0 flex flex-col gap-2">
                <div className={toolPanelHeaderClass}>
                  <h3 className={toolPanelTitleClass}>{jwtTexts.token}</h3>
                  <button type="button" className={toolActionButtonClass} disabled={!decoder.input} onClick={() => updateDecoder({ input: '' })}>
                    <Eraser className="w-3.5 h-3.5" />
                    {commonTexts.clear}
                  </button>
                </div>
                <ToolCodeEditor
                  value={decoder.input}
                  language={plainTextLanguage}
                  className="flex-1 min-h-[160px]"
                  placeholder={jwtTexts.placeholder}
                  onChange={input => updateDecoder({ input })}
                />
              </section>

              {validToken && (
                <JwtSignaturePanel
                  keyId={validToken.keyId}
                  verification={verification}
                  onChange={updateDecoder}
                  keyText={decoder.verificationKey}
                  algorithm={validToken.algorithm}
                  secretIsBase64={decoder.secretIsBase64}
                  family={jwtKeyFamily(validToken.algorithm)}
                />
              )}

              {decodedToken.timeClaims.length > 0 && (
                <section className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4">
                  <h3 className={`${toolPanelTitleClass} mb-3`}>{jwtTexts.timeClaims}</h3>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                    {decodedToken.timeClaims.map(claim => (
                      <React.Fragment key={claim.name}>
                        <dt className="font-medium text-gray-600 dark:text-zinc-400">{jwtTexts.claimNames[claim.name]}</dt>
                        <dd className="text-gray-900 dark:text-zinc-100">
                          {formatClaimDate(claim.seconds, language)}
                          <span className="ml-2 text-xs text-gray-500 dark:text-zinc-400">
                            {formatRelativeTime(claim.seconds, nowSeconds, language)}
                          </span>
                        </dd>
                      </React.Fragment>
                    ))}
                  </dl>
                </section>
              )}
            </div>

            <div className="min-h-0 flex flex-col gap-4">
              <DecodedPanel title={jwtTexts.header} content={decodedToken.header} copyLabel={jwtTexts.copy}>
                <ToolCodeEditor readOnly value={decodedToken.header} language={jsonLanguage} className="h-36" />
              </DecodedPanel>

              <DecodedPanel className="flex-1" title={jwtTexts.payload} content={decodedToken.payload} copyLabel={jwtTexts.copy}>
                <ToolCodeEditor readOnly value={decodedToken.payload} language={jsonLanguage} className="flex-1 min-h-[160px]" />
              </DecodedPanel>

              <DecodedPanel title={jwtTexts.signature} content={decodedToken.signature} copyLabel={jwtTexts.copy}>
                <div className="max-h-24 overflow-auto rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 px-3 py-2 font-mono text-xs break-all text-gray-700 dark:text-zinc-300">
                  {decodedToken.signature || '—'}
                </div>
              </DecodedPanel>
            </div>
          </div>

          <div aria-live="polite" className={`rounded-xl border px-4 py-2.5 text-sm ${toolStatusContainerClasses[statusTone]}`}>
            {renderStatus()}
          </div>
        </>
      )}
    </div>
  );
};

export default JwtDecoderTool;
