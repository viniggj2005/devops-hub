import React, { useState } from 'react';
import { json } from '@codemirror/lang-json';
import ToolCodeEditor from './ToolCodeEditor';
import { Extension } from '@codemirror/state';
import { useToolsStore } from '../ToolsStore';
import { useJwtEncoder } from '../hooks/useJwtEncoder';
import { useTranslation } from '../../i18n/useTranslation';
import Select from '../../shared/components/forms/Select';
import { updateHeaderAlgorithm } from '../functions/JwtTools';
import { copyToClipboard } from '../../shared/functions/clipboard';
import ToggleSwitch from '../../shared/components/forms/ToggleSwitch';
import { JwtEncodeAlgorithm, jwtEncodeAlgorithms, jwtKeyFamily } from '../functions/JwtSignature';
import { Eye, Copy, EyeOff, Loader2, CircleAlert, CircleCheckBig, ArrowRightLeft } from 'lucide-react';
import {
  ToolStatusTone,
  toolPanelTitleClass,
  toolPanelHeaderClass,
  toolActionButtonClass,
  toolStatusContainerClasses,
} from './ToolStyles';

const jsonLanguage = json();
const plainTextLanguage: Extension = [];

const fieldClass =
  'w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/80 px-3 py-2 font-mono text-xs text-gray-900 dark:text-zinc-100 placeholder:text-gray-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20';

const algorithmOptions = jwtEncodeAlgorithms.map(algorithm => ({
  value: algorithm,
  label: algorithm,
}));

const isKnownEncodeAlgorithm = (algorithm: string): algorithm is JwtEncodeAlgorithm =>
  (jwtEncodeAlgorithms as readonly string[]).includes(algorithm);

const JwtEncoderView: React.FC = () => {
  const { dictionary, formatMessage } = useTranslation();
  const encoder = useToolsStore(state => state.jwtEncoder);
  const setJwtMode = useToolsStore(state => state.setJwtMode);
  const updateDecoder = useToolsStore(state => state.updateJwtDecoder);
  const updateEncoder = useToolsStore(state => state.updateJwtEncoder);
  const [secretVisible, setSecretVisible] = useState(false);

  const jwtTexts = dictionary.tools.jwt;
  const encoderTexts = jwtTexts.encoder;
  const signatureTexts = jwtTexts.signatureCheck;
  const SecretVisibilityIcon = secretVisible ? EyeOff : Eye;

  const encodeStatus = useJwtEncoder({
    header: encoder.header,
    payload: encoder.payload,
    signingKey: encoder.signingKey,
    secretIsBase64: encoder.secretIsBase64,
    fallbackAlgorithm: encoder.algorithm,
  });

  const effectiveAlgorithm = encodeStatus.algorithm;
  const family = jwtKeyFamily(effectiveAlgorithm);
  const generatedToken = encodeStatus.state === 'ready' ? encodeStatus.token : '';
  const generatedSignature = encodeStatus.state === 'ready' ? encodeStatus.signature : '';

  const selectedAlgorithm: JwtEncodeAlgorithm = isKnownEncodeAlgorithm(effectiveAlgorithm)
    ? effectiveAlgorithm
    : encoder.algorithm;

  const handleAlgorithmChange = (nextAlgorithm: string) => {
    if (!isKnownEncodeAlgorithm(nextAlgorithm)) return;
    updateEncoder({
      algorithm: nextAlgorithm,
      header: updateHeaderAlgorithm(encoder.header, nextAlgorithm),
    });
  };

  const openGeneratedInDecoder = () => {
    if (!generatedToken) return;
    updateDecoder({
      input: generatedToken,
      ...(family === 'hmac'
        ? { verificationKey: encoder.signingKey, secretIsBase64: encoder.secretIsBase64 }
        : {}),
    });
    setJwtMode('decode');
  };

  const statusTone: ToolStatusTone = (() => {
    if (encodeStatus.state === 'ready') return effectiveAlgorithm === 'none' ? 'warning' : 'valid';
    if (encodeStatus.state === 'pending') return 'empty';
    if (encodeStatus.state === 'error' && encodeStatus.code === 'missingKey') return 'warning';
    return 'invalid';
  })();

  const renderStatus = () => {
    if (encodeStatus.state === 'pending') {
      return (
        <span className="inline-flex items-center gap-1.5 text-gray-600 dark:text-zinc-300">
          <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
          {encoderTexts.encoding}
        </span>
      );
    }

    if (encodeStatus.state === 'ready') {
      const isUnsigned = effectiveAlgorithm === 'none';
      return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              isUnsigned ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <CircleCheckBig className="w-4 h-4" />
            {isUnsigned ? encoderTexts.unsignedReady : encoderTexts.ready}
          </span>
          <span className="font-mono text-xs text-gray-500 dark:text-zinc-400">
            {formatMessage(jwtTexts.algorithm, { algorithm: effectiveAlgorithm })}
          </span>
        </div>
      );
    }

    const message =
      encodeStatus.state === 'invalidHeader'
        ? encoderTexts.errors.invalidHeader
        : encodeStatus.state === 'invalidPayload'
          ? encoderTexts.errors.invalidPayload
          : formatMessage(encoderTexts.errors[encodeStatus.code], { algorithm: effectiveAlgorithm });

    const isMissingKey = encodeStatus.state === 'error' && encodeStatus.code === 'missingKey';

    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CircleAlert
          className={`w-4 h-4 shrink-0 ${
            isMissingKey ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400'
          }`}
        />
        <span
          className={
            isMissingKey
              ? 'font-medium text-amber-700 dark:text-amber-300'
              : 'font-medium text-red-600 dark:text-red-400'
          }
        >
          {message}
        </span>
      </div>
    );
  };

  return (
    <>
      <div className="flex-1 min-h-[480px] grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="min-h-0 flex flex-col gap-4">
          <section className="flex flex-col gap-2">
            <div className={toolPanelHeaderClass}>
              <h3 className={toolPanelTitleClass}>{jwtTexts.header}</h3>
            </div>
            <ToolCodeEditor
              value={encoder.header}
              language={jsonLanguage}
              className="h-36"
              onChange={header => updateEncoder({ header })}
            />
          </section>

          <section className="flex-1 min-h-0 flex flex-col gap-2">
            <div className={toolPanelHeaderClass}>
              <h3 className={toolPanelTitleClass}>{jwtTexts.payload}</h3>
            </div>
            <ToolCodeEditor
              value={encoder.payload}
              language={jsonLanguage}
              className="flex-1 min-h-[160px]"
              onChange={payload => updateEncoder({ payload })}
            />
          </section>

          <section className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={toolPanelTitleClass}>{encoderTexts.signing}</h3>
              <div className="w-36">
                <Select
                  variant="navbar"
                  value={selectedAlgorithm}
                  options={algorithmOptions}
                  onChange={handleAlgorithmChange}
                  aria-label={encoderTexts.algorithmLabel}
                />
              </div>
            </div>

            {family === 'hmac' && (
              <>
                <div className="relative">
                  <input
                    autoComplete="off"
                    spellCheck={false}
                    value={encoder.signingKey}
                    aria-label={signatureTexts.secret}
                    className={`${fieldClass} pr-10`}
                    type={secretVisible ? 'text' : 'password'}
                    placeholder={encoderTexts.secretPlaceholder}
                    onChange={event => updateEncoder({ signingKey: event.target.value })}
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
                    checked={encoder.secretIsBase64}
                    label={signatureTexts.secretIsBase64}
                    onChange={secretIsBase64 => updateEncoder({ secretIsBase64 })}
                  />
                  {signatureTexts.secretIsBase64}
                </label>
              </>
            )}

            {family === 'asymmetric' && (
              <textarea
                rows={5}
                spellCheck={false}
                value={encoder.signingKey}
                className={`${fieldClass} resize-y`}
                aria-label={encoderTexts.privateKey}
                placeholder={encoderTexts.privateKeyPlaceholder}
                onChange={event => updateEncoder({ signingKey: event.target.value })}
              />
            )}

            {effectiveAlgorithm === 'none' && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{encoderTexts.unsignedHint}</p>
            )}

            {family && <p className="text-[11px] text-gray-500 dark:text-zinc-400">{encoderTexts.keyStaysLocal}</p>}
          </section>
        </div>

        <div className="min-h-0 flex flex-col gap-4">
          <section className="flex-1 min-h-0 flex flex-col gap-2">
            <div className={toolPanelHeaderClass}>
              <h3 className={toolPanelTitleClass}>{encoderTexts.generatedToken}</h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!generatedToken}
                  onClick={openGeneratedInDecoder}
                  className={toolActionButtonClass}
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  {encoderTexts.openInDecoder}
                </button>
                <button
                  type="button"
                  disabled={!generatedToken}
                  className={toolActionButtonClass}
                  onClick={() => copyToClipboard(generatedToken)}
                >
                  <Copy className="w-3.5 h-3.5" />
                  {jwtTexts.copy}
                </button>
              </div>
            </div>
            <ToolCodeEditor
              readOnly
              value={generatedToken}
              language={plainTextLanguage}
              className="flex-1 min-h-[240px]"
            />
          </section>

          <section className="flex flex-col gap-2">
            <div className={toolPanelHeaderClass}>
              <h3 className={toolPanelTitleClass}>{jwtTexts.signature}</h3>
              <button
                type="button"
                disabled={!generatedSignature}
                className={toolActionButtonClass}
                onClick={() => copyToClipboard(generatedSignature)}
              >
                <Copy className="w-3.5 h-3.5" />
                {jwtTexts.copy}
              </button>
            </div>
            <div className="max-h-24 overflow-auto rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900/50 px-3 py-2 font-mono text-xs break-all text-gray-700 dark:text-zinc-300">
              {generatedSignature || '—'}
            </div>
          </section>
        </div>
      </div>

      <div aria-live="polite" className={`rounded-xl border px-4 py-2.5 text-sm ${toolStatusContainerClasses[statusTone]}`}>
        {renderStatus()}
      </div>
    </>
  );
};

export default JwtEncoderView;
