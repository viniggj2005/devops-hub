import React from 'react';
import { compactInput } from '../../components/FormStyles';
import { useTranslation } from '../../../i18n/useTranslation';
import type { ConstraintDeferral } from '../../../../interfaces/LynxModelerInterfaces';

type DeferralMode = 'none' | 'immediate' | 'deferred';

interface DeferrableSelectProps extends ConstraintDeferral {
  className?: string;
  onChange: (deferral: Required<ConstraintDeferral>) => void;
}

const DeferrableSelect: React.FC<DeferrableSelectProps> = ({
  onChange,
  className,
  deferrable,
  initiallyDeferred,
}) => {
  const { dictionary } = useTranslation();
  const deferralTexts = dictionary.lynxmodeler.editor.deferral;
  const mode: DeferralMode = !deferrable ? 'none' : initiallyDeferred ? 'deferred' : 'immediate';
  const modes: DeferralMode[] = ['none', 'immediate', 'deferred'];

  return (
    <select
      value={mode}
      title={deferralTexts.hint}
      className={className ?? compactInput}
      onChange={(event) => {
        const selected = event.target.value as DeferralMode;
        onChange({ deferrable: selected !== 'none', initiallyDeferred: selected === 'deferred' });
      }}
    >
      {modes.map((option) => (
        <option key={option} value={option}>
          {deferralTexts[option]}
        </option>
      ))}
    </select>
  );
};

export default DeferrableSelect;
