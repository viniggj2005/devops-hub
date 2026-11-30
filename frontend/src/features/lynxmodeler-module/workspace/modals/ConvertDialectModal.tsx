import React from 'react';
import IssueList from '../components/IssueList';
import { CircleCheck, Repeat } from 'lucide-react';
import { primaryButton, sectionTitle, segmentButton } from '../../components/FormStyles';
import { useTranslation } from '../../../i18n/useTranslation';
import { Modal } from '../../../shared/components/modals/Modal';
import type { LynxDialect, ConversionResult } from '../../../../interfaces/LynxModelerInterfaces';

const dialectOrder: LynxDialect[] = ['postgres', 'oracle', 'mysql'];

export const conversionTargets = (from: LynxDialect) =>
  dialectOrder.filter((dialect) => dialect !== from);

interface ConvertDialectModalProps {
  from: LynxDialect;
  onClose: () => void;
  onApply: () => void;
  preview: ConversionResult | null;
  onSelectTarget: (dialect: LynxDialect) => void;
}

const ConvertDialectModal: React.FC<ConvertDialectModalProps> = ({
  from,
  preview,
  onClose,
  onApply,
  onSelectTarget,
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
          <div className="space-y-1.5">
            <p className={sectionTitle}>{convertTexts.target}</p>
            <div className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
              {conversionTargets(from).map((dialect) => (
                <button
                  key={dialect}
                  className={segmentButton(preview.model.dialect === dialect)}
                  onClick={() => preview.model.dialect !== dialect && onSelectTarget(dialect)}
                >
                  {dialectNames[dialect]}
                </button>
              ))}
            </div>
          </div>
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
