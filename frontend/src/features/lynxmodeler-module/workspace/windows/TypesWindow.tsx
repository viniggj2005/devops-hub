import React, { useEffect } from 'react';
import type { WindowProps } from './WindowTypes';
import TypeEditor from '../editor/TypeEditor';
import { Plus, Save, Shapes, Trash2 } from 'lucide-react';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { typesWindow } from '../../functions/EditorWindows';
import { createSeed, useWindowDraft } from '../../hooks/useWindowDraft';
import FloatingWindow from '../../../shared/components/windows/FloatingWindow';
import { useConfirmToast } from '../../../shared/components/toasts/ConfirmToast';
import {
  accentLink,
  dangerButton,
  primaryButton,
  secondaryButton,
} from '../../components/FormStyles';
import {
  typeUsage,
  createUserType,
  removeUserType,
  supportedTypeKinds,
} from '../../functions/TypeEditing';
import type { UserType, UserTypeKind } from '../../../../interfaces/LynxModelerInterfaces';

const kindBadge: Record<UserTypeKind, string> = {
  enum: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  domain: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  composite: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
};

const TypesWindow: React.FC<WindowProps<'types'>> = ({ editorWindow, initialRect }) => {
  const confirmToast = useConfirmToast();
  const { dictionary, formatMessage } = useTranslation();
  const typeTexts = dictionary.lynxmodeler.types;
  const draftTexts = dictionary.lynxmodeler.draft;
  const { typeId, seed, id: windowId } = editorWindow;
  const { draft: model, dirty, change, addSeed, save, close } = useWindowDraft(windowId, seed);
  const { openWindow, focusWindow } = useLynxModelerStore.getState();
  const types = model?.types ?? [];
  const selected = types.find((userType) => userType.id === typeId) ?? types[0] ?? null;

  useEffect(() => {
    if (typeId && model && !model.types.some((userType) => userType.id === typeId))
      openWindow(typesWindow(null));
  }, [model, typeId, openWindow]);

  if (!model) return null;

  const availableKinds = supportedTypeKinds[model.dialect];

  const createType = (kind: UserTypeKind) => {
    const created = createSeed(model, (current) => {
      const result = createUserType(current, kind);
      return { model: result.model, created: result.userType.id };
    });
    addSeed(created.seed);
    openWindow(typesWindow(created.created));
  };

  const deleteType = (userType: UserType) => {
    const usage = typeUsage(model, userType);
    const remove = () => change((current) => removeUserType(current, userType.id));
    if (!usage.length) {
      remove();
      return;
    }
    confirmToast({
      id: `lynxmodeler-delete-type-${userType.id}`,
      title: typeTexts.deleteTitle,
      message: formatMessage(typeTexts.deleteMessage, { name: userType.name, count: usage.length }),
      onConfirm: remove,
    });
  };

  return (
    <FloatingWindow
      minWidth={620}
      minHeight={360}
      layer={editorWindow.layer}
      initialRect={initialRect}
      title={`${typeTexts.title}${dirty ? ' •' : ''}`}
      icon={<Shapes className="w-4 h-4 text-indigo-500" />}
      onClose={close}
      onFocus={() => focusWindow(windowId)}
      footer={
        <>
          {selected && (
            <button className={dangerButton} onClick={() => deleteType(selected)}>
              <Trash2 className="w-3.5 h-3.5" /> {typeTexts.deleteType}
            </button>
          )}
          {dirty && (
            <span className="ml-auto text-[11px] text-amber-600 dark:text-amber-400">
              {draftTexts.unsaved}
            </span>
          )}
          <button className={`${secondaryButton} ${dirty ? '' : 'ml-auto'}`} onClick={close}>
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
      <div className="flex-1 min-h-0 flex">
        <aside className="w-56 flex-shrink-0 flex flex-col border-r border-gray-200 dark:border-white/5">
          <div className="p-2 space-y-0.5 border-b border-gray-200 dark:border-white/5">
            {availableKinds.map((kind) => (
              <button
                key={kind}
                className={`${accentLink} w-full`}
                onClick={() => createType(kind)}
              >
                <Plus className="w-3.5 h-3.5" /> {typeTexts.add[kind]}
              </button>
            ))}
            {model.dialect !== 'postgres' && (
              <p className="px-2 pt-1 text-[10px] text-gray-400">
                {model.dialect === 'oracle' ? typeTexts.oracleHint : typeTexts.mysqlHint}
              </p>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
            {types.length === 0 && <p className="p-2 text-xs text-gray-400">{typeTexts.empty}</p>}
            {types.map((userType) => (
              <button
                key={userType.id}
                onClick={() => openWindow(typesWindow(userType.id))}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-xs transition-colors ${
                  selected?.id === userType.id
                    ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                    : 'text-gray-700 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/5'
                }`}
              >
                <span
                  className={`shrink-0 px-1.5 rounded text-[9px] font-bold uppercase ${kindBadge[userType.kind]}`}
                >
                  {typeTexts.kinds[userType.kind]}
                </span>
                <span className="font-mono truncate">{userType.name || '—'}</span>
              </button>
            ))}
          </div>
        </aside>
        <div className="flex-1 min-w-0 overflow-y-auto">
          {selected ? (
            <TypeEditor key={selected.id} model={model} userType={selected} change={change} />
          ) : (
            <p className="m-auto p-8 text-center text-sm text-gray-400">{typeTexts.noSelection}</p>
          )}
        </div>
      </div>
    </FloatingWindow>
  );
};

export default TypesWindow;
