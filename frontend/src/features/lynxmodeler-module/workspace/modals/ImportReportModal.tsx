import React from 'react';
import { FileUp } from 'lucide-react';
import IssueList from '../components/IssueList';
import { primaryButton } from '../../components/FormStyles';
import { useLynxModelerStore } from '../../LynxModelerStore';
import { useTranslation } from '../../../i18n/useTranslation';
import { Modal } from '../../../shared/components/modals/Modal';

const ImportReportModal: React.FC = () => {
  const { dictionary, formatMessage } = useTranslation();
  const reportTexts = dictionary.lynxmodeler.importReport;
  const issues = useLynxModelerStore((state) => state.importIssues);
  const tableCount = useLynxModelerStore((state) => state.model?.tables.length ?? 0);
  const dismiss = useLynxModelerStore((state) => state.dismissImportIssues);

  return (
    <Modal
      size="lg"
      onClose={dismiss}
      isOpen={Boolean(issues)}
      title={reportTexts.title}
      icon={<FileUp className="w-4 h-4 text-indigo-500" />}
      footer={
        <button className={primaryButton} onClick={dismiss}>
          {reportTexts.close}
        </button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-zinc-300">
          {formatMessage(reportTexts.summary, { tables: tableCount })}
        </p>
        {issues && <IssueList issues={issues} />}
      </div>
    </Modal>
  );
};

export default ImportReportModal;
