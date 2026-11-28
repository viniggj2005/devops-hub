import React from 'react';
import toast from 'react-hot-toast';
import { FileUp, ShieldCheck, X } from 'lucide-react';
import { requireToken } from '../../actions/ActionHelpers';
import { useTranslation } from '../../../i18n/useTranslation';
import { VulpesServices } from '../../services/VulpesServices';
import { errorMessage } from '../../../shared/functions/ErrorMessage';
import { fieldInputClass, fieldLabelClass, iconButtonClass, secondaryButtonClass } from './FormStyles';

interface CaCertificateEditorProps {
  path: string;
  onChange: (path: string) => void;
}

const CaCertificateEditor: React.FC<CaCertificateEditorProps> = ({ path, onChange }) => {
  const { dictionary } = useTranslation();
  const settingsTexts = dictionary.vulpes.collectionSettings;

  const chooseFile = async () => {
    try {
      const chosenPath = await VulpesServices.chooseCaCertificateFile(requireToken());
      if (chosenPath) onChange(chosenPath);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-2">
      <label className={fieldLabelClass}>{settingsTexts.caCertificate}</label>
      <div className="flex items-center gap-2">
        <input
          value={path}
          spellCheck={false}
          aria-label={settingsTexts.caCertificate}
          placeholder={settingsTexts.caCertificatePlaceholder}
          onChange={(event) => onChange(event.target.value)}
          className={`${fieldInputClass} flex-1 min-w-0 font-mono`}
        />
        <button type="button" onClick={chooseFile} className={secondaryButtonClass}>
          <FileUp className="w-4 h-4 text-amber-500" />
          {settingsTexts.chooseFile}
        </button>
        {path && (
          <button
            type="button"
            onClick={() => onChange('')}
            className={iconButtonClass}
            title={settingsTexts.removeCaCertificate}
            aria-label={settingsTexts.removeCaCertificate}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {!path && (
        <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-zinc-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          {settingsTexts.noCaCertificate}
        </p>
      )}
      <p className="text-[11px] text-gray-400 dark:text-zinc-500">{settingsTexts.caCertificateHint}</p>
    </div>
  );
};

export default CaCertificateEditor;
