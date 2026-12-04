import '../functions/ModelHandoff';
import toast from 'react-hot-toast';
import React, { useEffect } from 'react';
import LynxModelerNavbar from './LynxModelerNavbar';
import { formatMessage } from '../../i18n/Languages';
import { useAuth } from '../../../contexts/AuthContext';
import { useLynxModelerStore } from '../LynxModelerStore';
import { useModelActions } from '../hooks/useModelActions';
import LynxModelerHomePage from '../home/LynxModelerHomePage';
import { currentDictionary } from '../../i18n/TranslateError';
import ModelWorkspacePage from '../workspace/ModelWorkspacePage';
import { errorMessage } from '../../shared/functions/ErrorMessage';

const LynxModelerModuleWrapper: React.FC = () => {
  const { token } = useAuth();
  const actions = useModelActions();
  const view = useLynxModelerStore((state) => state.view);
  const pendingFile = useLynxModelerStore((state) => state.pendingFile);

  useEffect(() => {
    if (!token || !pendingFile) return;
    useLynxModelerStore.getState().queueFile(null);
    actions.openModelFile(pendingFile);
  }, [token, pendingFile, actions]);

  useEffect(() => {
    if (!token) return;
    const { loadRecents, loadFolders } = useLynxModelerStore.getState();
    const reportFailure = (template: string) => (error: unknown) =>
      toast.error(formatMessage(template, { error: errorMessage(error) }));
    const homeTexts = currentDictionary().lynxmodeler.home;
    loadRecents(token).catch(reportFailure(homeTexts.loadRecentsFailed));
    loadFolders(token).catch(reportFailure(homeTexts.loadFoldersFailed));
  }, [token]);

  useEffect(() => () => useLynxModelerStore.getState().reset(), []);

  return (
    <div className="flex flex-col h-full min-h-0 bg-gray-50 dark:bg-[#0a0a0c] transition-colors duration-200">
      <LynxModelerNavbar />
      <main className="flex-1 min-h-0 relative">
        <div
          className={`absolute inset-0 overflow-auto transition-opacity duration-300 ${view === 'home' ? 'opacity-100' : 'opacity-0 invisible'}`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <LynxModelerHomePage />
          </div>
        </div>
        <div
          className={`absolute inset-0 transition-opacity duration-300 ${view === 'workspace' ? 'opacity-100' : 'opacity-0 invisible'}`}
        >
          <ModelWorkspacePage />
        </div>
      </main>
    </div>
  );
};

export default LynxModelerModuleWrapper;
