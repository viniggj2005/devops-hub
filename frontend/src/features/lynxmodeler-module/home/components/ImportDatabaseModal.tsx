import React, { useState } from 'react';
import { DatabaseZap } from 'lucide-react';
import { useTranslation } from '../../../i18n/useTranslation';
import { Modal } from '../../../shared/components/modals/Modal';
import { primaryButton } from '../../components/FormStyles';
import DatabaseTargetPicker from '../../components/DatabaseTargetPicker';
import type { DatabaseTarget } from '../../../../interfaces/LynxModelerInterfaces';

interface ImportDatabaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (target: DatabaseTarget) => void;
}

const ImportDatabaseModal: React.FC<ImportDatabaseModalProps> = ({ isOpen, onClose, onImport }) => {
  const { dictionary } = useTranslation();
  const databaseTexts = dictionary.lynxmodeler.database;
  const [target, setTarget] = useState<DatabaseTarget | null>(null);

  const submit = () => {
    if (!target) return;
    onImport(target);
    onClose();
  };

  return (
    <Modal
      size="lg"
      isOpen={isOpen}
      onClose={onClose}
      title={databaseTexts.importTitle}
      icon={<DatabaseZap className="w-4 h-4 text-indigo-500" />}
      footer={
        <button className={primaryButton} disabled={!target} onClick={submit}>
          {databaseTexts.import}
        </button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-zinc-300">{databaseTexts.importHint}</p>
        {isOpen && (
          <DatabaseTargetPicker
            withSchemas
            value={target}
            onChange={setTarget}
            dialects={['postgres', 'oracle', 'mysql']}
          />
        )}
      </div>
    </Modal>
  );
};

export default ImportDatabaseModal;
