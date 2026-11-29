import React from 'react';
import IssueList from '../components/IssueList';
import { CircleCheck, Repeat } from 'lucide-react';
import { primaryButton } from '../../components/FormStyles';
import { useTranslation } from '../../../i18n/useTranslation';
import { Modal } from '../../../shared/components/modals/Modal';
import type { LynxDialect, ConversionResult } from '../../../../interfaces/LynxModelerInterfaces';

interface ConvertDialectModalProps {
  from: LynxDialect;
  onClose: () => void;
  onApply: () => void;
  preview: ConversionResult | null;
}

const ConvertDialectModal: React.FC<ConvertDialectModalProps> = ({
  from,
  preview,
  onClose,
  onApply,
}) => {
  const { dictionary, formatMessage } = useTranslation();
  const convertTexts = dictionary.lynxmodeler.convert;
  const dialectNames = dictionary.lynxmodeler.dialects;

  return (
    <Modal
      size="lg"
      onClose={onClose}
      isOpen={Boolean(preview)}
      title={convertTexts.title}
      icon={<Repeat className="w-4 h-4 text-indigo-500" />}
      footer={
        <button className={primaryButton} onClick={onApply}>
          {convertTexts.apply}
        </button>
      }
    >
      {preview && (
        <div className="space-y-4">
          <p className="text-sm text-gray-600 dark:text-zinc-300">
            {formatMessage(convertTexts.description, {
              from: dialectNames[from],
              to: dialectNames[preview.model.dialect],
            })}
          </p>
          {preview.issues.length ? (
            <IssueList issues={preview.issues} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
              <CircleCheck className="w-4 h-4" /> {convertTexts.noIssues}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
};

export default ConvertDialectModal;
