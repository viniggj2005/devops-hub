import React, { useEffect, useState } from 'react';
import { Database } from 'lucide-react';
import { fieldLabel, inputField, primaryButton } from '../../components/FormStyles';
import { useTranslation } from '../../../i18n/useTranslation';
import { Modal } from '../../../shared/components/modals/Modal';
import type { LynxDialect, ModelFolder } from '../../../../interfaces/LynxModelerInterfaces';

interface NewModelModalProps {
  isOpen: boolean;
  folders: ModelFolder[];
  initialFolder?: string | null;
  onClose: () => void;
  onCreate: (name: string, dialect: LynxDialect, folder: string | null) => void;
}

const dialectOptions: LynxDialect[] = ['postgres', 'oracle', 'mysql'];

const NewModelModal: React.FC<NewModelModalProps> = ({
  isOpen,
  folders,
  initialFolder = null,
  onClose,
  onCreate,
}) => {
  const { dictionary } = useTranslation();
  const modalTexts = dictionary.lynxmodeler.newModel;
  const [name, setName] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [dialect, setDialect] = useState<LynxDialect>('postgres');
  const dialectHints: Record<LynxDialect, string> = {
    mysql: modalTexts.mysqlHint,
    oracle: modalTexts.oracleHint,
    postgres: modalTexts.postgresHint,
  };

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setDialect('postgres');
    setFolder(initialFolder);
  }, [isOpen, initialFolder]);

  const trimmedName = name.trim();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmedName) return;
    onCreate(trimmedName, dialect, folder);
    onClose();
  };

  return (
    <Modal
      size="sm"
      isOpen={isOpen}
      onClose={onClose}
      title={modalTexts.title}
      footer={
        <button
          type="submit"
          form="lynx-new-model"
          disabled={!trimmedName}
          className={primaryButton}
        >
          {modalTexts.create}
        </button>
      }
    >
      <form id="lynx-new-model" onSubmit={submit} className="space-y-5">
        <div>
          <label className={fieldLabel} htmlFor="lynx-model-name">
            {modalTexts.nameLabel}
          </label>
          <input
            autoFocus
            value={name}
            id="lynx-model-name"
            className={inputField}
            placeholder={modalTexts.namePlaceholder}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
        <div>
          <span className={fieldLabel}>{modalTexts.dialectLabel}</span>
          <div className="grid grid-cols-2 gap-3">
            {dialectOptions.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setDialect(option)}
                className={`text-left p-3 rounded-xl border transition-colors ${
                  dialect === option
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-gray-200 dark:border-white/10 hover:border-indigo-500/50'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-zinc-100">
                  <Database className="w-4 h-4 text-indigo-500" />
                  {dictionary.lynxmodeler.dialects[option]}
                </span>
                <span className="block mt-1 text-[11px] text-gray-500 dark:text-zinc-400">
                  {dialectHints[option]}
                </span>
              </button>
            ))}
          </div>
        </div>
        {folders.length > 0 && (
          <div>
            <label className={fieldLabel} htmlFor="lynx-model-folder">
              {modalTexts.folderLabel}
            </label>
            <select
              id="lynx-model-folder"
              value={folder ?? ''}
              className={`${inputField} font-mono`}
              onChange={(event) => setFolder(event.target.value || null)}
            >
              <option value="">{modalTexts.noFolder}</option>
              {folders
                .filter((candidate) => candidate.exists)
                .map((candidate) => (
                  <option key={candidate.path} value={candidate.path}>
                    {candidate.path}
                  </option>
                ))}
            </select>
          </div>
        )}
      </form>
    </Modal>
  );
};

export default NewModelModal;
