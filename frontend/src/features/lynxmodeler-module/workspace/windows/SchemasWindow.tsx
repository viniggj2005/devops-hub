import React, { useState } from 'react';
import type { WindowProps } from './WindowTypes';
import { FolderTree, Plus, Save, Trash2 } from 'lucide-react';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { defaultSchemaOf } from '../../functions/ModelEditing';
import { useWindowDraft } from '../../hooks/useWindowDraft';
import type { ModelChange } from '../editor/EditorTypes';
import type { LynxModel } from '../../../../interfaces/LynxModelerInterfaces';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import {
  accentLink,
  iconButton,
  compactInput,
  primaryButton,
  secondaryButton,
} from '../../components/FormStyles';
import {
  addSchema,
  removeSchema,
  renameSchema,
  schemaNamesOf,
  schemaUsage,
} from '../../functions/SchemaEditing';

interface SchemaRowProps {
  usage: number;
  schema: string;
  locked: boolean;
  model: LynxModel;
  change: ModelChange;
}

const SchemaRow: React.FC<SchemaRowProps> = ({ usage, model, schema, locked, change }) => {
  const { dictionary, formatMessage } = useTranslation();
  const schemaTexts = dictionary.lynxmodeler.schemas;
  const [draft, setDraft] = useState(schema);

  const commit = () => {
    const name = draft.trim();
    if (name === schema) return;
    const taken = schemaNamesOf(model).some(
      (existing) => existing !== schema && existing.toLowerCase() === name.toLowerCase()
    );
    if (!name || taken) {
      setDraft(schema);
      return;
    }
    change((current) => renameSchema(current, schema, name));
  };

  return (
    <div className="flex items-center gap-2 px-2 py-1">
      <input
        value={draft}
        disabled={locked}
        onBlur={commit}
        className={`${compactInput} flex-1 font-mono disabled:opacity-60`}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && commit()}
      />
      <span className="w-24 text-right text-[11px] text-gray-400">
        {locked ? schemaTexts.defaultSchema : formatMessage(schemaTexts.objects, { count: usage })}
      </span>
      <button
        disabled={locked || usage > 0}
        title={usage > 0 ? schemaTexts.inUse : schemaTexts.remove}
        className={`${iconButton} hover:!text-rose-500`}
        onClick={() => change((current) => removeSchema(current, schema))}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

const SchemasWindow: React.FC<WindowProps<'schemas'>> = ({ editorWindow, initialRect }) => {
  const { dictionary } = useTranslation();
  const schemaTexts = dictionary.lynxmodeler.schemas;
  const [newSchema, setNewSchema] = useState('');
  const windowId = editorWindow.id;
  const { draft: model, dirty, change, save, close } = useWindowDraft(windowId);
  const { focusWindow } = useLynxModelerStore.getState();
  const draftTexts = dictionary.lynxmodeler.draft;

  if (!model) return null;

  const schemas = schemaNamesOf(model);
  const defaultSchema = defaultSchemaOf(model.dialect);
  const duplicate = schemas.some(
    (schema) => schema.toLowerCase() === newSchema.trim().toLowerCase()
  );

  const create = () => {
    if (!newSchema.trim() || duplicate) return;
    const name = newSchema;
    change((current) => addSchema(current, name));
    setNewSchema('');
  };

  return (
    <FloatingWindow
      minWidth={360}
      minHeight={260}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={`${schemaTexts.title}${dirty ? ' •' : ''}`}
      icon={<FolderTree className="w-4 h-4 text-indigo-500" />}
      onClose={close}
      onFocus={() => focusWindow(windowId)}
      footer={
        <>
          <button className={`${secondaryButton} ml-auto`} onClick={close}>
            {dirty ? draftTexts.cancel : dictionary.app.common.close}
          </button>
          <button
            disabled={!dirty}
            onClick={save}
            className={`${primaryButton} !h-8 !px-3 !text-xs`}
          >
            <Save className="w-3.5 h-3.5" /> {draftTexts.save}
          </button>
        </>
      }
    >
      <div className="flex items-center gap-2 p-3 border-b border-gray-200 dark:border-white/5">
        <input
          autoFocus
          value={newSchema}
          placeholder={schemaTexts.addPlaceholder}
          className={`${compactInput} flex-1 font-mono`}
          onChange={(event) => setNewSchema(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && create()}
        />
        <button
          className={accentLink}
          disabled={!newSchema.trim() || duplicate}
          onClick={create}
          title={duplicate ? schemaTexts.duplicate : undefined}
        >
          <Plus className="w-3.5 h-3.5" /> {schemaTexts.add}
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto py-1">
        {schemas.map((schema) => (
          <SchemaRow
            key={schema}
            model={model}
            schema={schema}
            change={change}
            usage={schemaUsage(model, schema)}
            locked={schema === defaultSchema}
          />
        ))}
      </div>
    </FloatingWindow>
  );
};

export default SchemasWindow;
