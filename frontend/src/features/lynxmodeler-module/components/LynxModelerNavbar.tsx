import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../../appFrame/AppStore';
import { useLynxModelerStore } from '../LynxModelerStore';
import { useTranslation } from '../../i18n/useTranslation';
import { FolderOpen, LogOut, PenTool } from 'lucide-react';
import { LYNXMODELER_MODULE, LynxModelerModuleIcon } from '../moduleInfo';
import type { LynxView } from '../../../interfaces/LynxModelerInterfaces';
import ToggleThemeButton from '../../shared/components/buttons/ToggleThemeButton';

const LynxModelerNavbar: React.FC = () => {
  const { dictionary } = useTranslation();
  const navbarTexts = dictionary.lynxmodeler.navbar;
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const { view, dirty, setView, recents } = useLynxModelerStore(
    useShallow((state) => ({
      view: state.view,
      dirty: state.dirty,
      setView: state.setView,
      recents: state.recents,
    }))
  );

  const links: {
    view: LynxView;
    label: string;
    icon: typeof PenTool;
    badge?: number;
    dot?: boolean;
  }[] = [
    { view: 'workspace', label: navbarTexts.workspace, icon: PenTool, dot: dirty },
    { view: 'home', label: navbarTexts.models, icon: FolderOpen, badge: recents.length },
  ];

  return (
    <nav className="h-16 flex-shrink-0 border-b border-gray-200 dark:border-white/5 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md z-40 px-6 flex items-center justify-between">
      <div className="flex items-center gap-6 min-w-0">
        <button
          onClick={() => setView('workspace')}
          className="flex items-center gap-3 cursor-pointer group flex-shrink-0"
        >
          <div
            className={`p-2.5 bg-gradient-to-br ${LYNXMODELER_MODULE.gradient} rounded-xl shadow-lg shadow-indigo-500/20 group-hover:scale-110 transition-transform`}
          >
            <LynxModelerModuleIcon className="w-8 h-8 text-white" />
          </div>
          <span
            className={`text-xl font-bold tracking-tight bg-gradient-to-r ${LYNXMODELER_MODULE.textGradient} bg-clip-text text-transparent hidden sm:inline`}
          >
            {LYNXMODELER_MODULE.name}
          </span>
          <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 text-[10px] font-extrabold uppercase tracking-wider shadow-sm">
            {dictionary.app.moduleStatus.active}
          </span>
        </button>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-gray-100/80 dark:bg-white/5 border border-gray-200/60 dark:border-white/5">
          {links.map(({ view: linkView, label, icon: Icon, badge, dot }) => (
            <button
              key={linkView}
              onClick={() => setView(linkView)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                view === linkView
                  ? 'bg-white dark:bg-zinc-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-gray-500 hover:text-gray-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              {dot && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
              {!!badge && (
                <span className="min-w-[18px] h-4 px-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold flex items-center justify-center">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-4 flex-shrink-0 pl-4">
        <ToggleThemeButton />
        <button
          onClick={() => setActiveTab('home')}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-red-500 hover:bg-red-500/10 transition-all group"
          title={dictionary.docker.navigation.backToConsole}
        >
          <LogOut className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          <span className="hidden xl:inline">{dictionary.app.common.back}</span>
        </button>
      </div>
    </nav>
  );
};

export default LynxModelerNavbar;
