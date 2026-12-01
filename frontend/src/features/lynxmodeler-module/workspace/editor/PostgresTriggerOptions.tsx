import React from 'react';
import DeferrableSelect from './DeferrableSelect';
import { useTranslation } from '../../../i18n/useTranslation';
import { compactInput, fieldLabel, toggleChip } from '../../components/FormStyles';
import type {
  LynxModel,
  ModelTable,
  ModelTrigger,
} from '../../../../interfaces/LynxModelerInterfaces';

interface PostgresTriggerOptionsProps {
  model: LynxModel;
  table: ModelTable;
  trigger: ModelTrigger;
  onChange: (field: keyof ModelTrigger, patch: Partial<ModelTrigger>) => void;
}

const PostgresTriggerOptions: React.FC<PostgresTriggerOptionsProps> = ({
  model,
  table,
  trigger,
  onChange,
}) => {
  const { dictionary } = useTranslation();
  const triggerTexts = dictionary.lynxmodeler.editor.trigger;
  const acceptsTransitionTables = trigger.timing === 'AFTER' && !trigger.constraint;

  const toggleConstraint = () =>
    onChange(
      'constraint',
      trigger.constraint
        ? { constraint: false, deferrable: false, initiallyDeferred: false, referencedTableId: '' }
        : { constraint: true, timing: 'AFTER', forEach: 'ROW', oldTable: '', newTable: '' }
    );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          title={triggerTexts.constraintHint}
          className={toggleChip(Boolean(trigger.constraint))}
          onClick={toggleConstraint}
        >
          CONSTRAINT
        </button>
        {trigger.constraint && (
          <>
            <DeferrableSelect
              className={`${compactInput} !w-56`}
              deferrable={trigger.deferrable}
              initiallyDeferred={trigger.initiallyDeferred}
              onChange={(deferral) => onChange('deferrable', deferral)}
            />
            <select
              title={triggerTexts.referencedTableHint}
              value={trigger.referencedTableId ?? ''}
              className={`${compactInput} !w-48`}
              onChange={(event) =>
                onChange('referencedTableId', { referencedTableId: event.target.value })
              }
            >
              <option value="">{triggerTexts.noReferencedTable}</option>
              {model.tables
                .filter((candidate) => candidate.id !== table.id)
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    FROM {candidate.schema}.{candidate.name}
                  </option>
                ))}
            </select>
          </>
        )}
      </div>
      {acceptsTransitionTables && (
        <div>
          <span className={fieldLabel} title={triggerTexts.transitionHint}>
            {triggerTexts.transitionTables}
          </span>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={trigger.oldTable ?? ''}
              spellCheck={false}
              placeholder="OLD TABLE AS …"
              className={`${compactInput} font-mono`}
              onChange={(event) => onChange('oldTable', { oldTable: event.target.value })}
            />
            <input
              value={trigger.newTable ?? ''}
              spellCheck={false}
              placeholder="NEW TABLE AS …"
              className={`${compactInput} font-mono`}
              onChange={(event) => onChange('newTable', { newTable: event.target.value })}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default PostgresTriggerOptions;
