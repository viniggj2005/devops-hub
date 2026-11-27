import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ArrowUpRight, EyeOff, Settings } from 'lucide-react';
import { useAppStore } from '../features/appFrame/AppStore';
import { useTranslation } from '../features/i18n/useTranslation';
import { appModules } from '../features/shared/constants/AppModules';
import { useAppVersion } from '../features/shared/hooks/useAppVersion';
import { useGeneralConfigsStore } from '../features/settings/store/GeneralConfigsStore';
import { moduleIconBackground } from '../features/settings/functions/ModuleIconBackground';

const statusBadgeClasses = {
    beta: 'bg-amber-500/10 text-amber-500',
    active: 'bg-green-500/10 text-green-500',
    inactive: 'bg-red-500/10 text-red-500',
};

const MainHomePage: React.FC = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const appVersion = useAppVersion();
    const openTab = useAppStore(state => state.openTab);
    const { dictionary, formatMessage } = useTranslation();
    const configsLoaded = useGeneralConfigsStore(state => state.loaded);
    const modulesConfig = useGeneralConfigsStore(state => state.modules);
    const homeTexts = dictionary.app.home;

    const visibleModules = appModules.filter(module => modulesConfig[module.configName].showOnHome);
    const hasVisibleActiveModule = visibleModules.some(module => module.status === 'active');

    return (
        <div className="h-full overflow-y-auto bg-gray-50 dark:bg-[#0a0a0c] text-gray-900 dark:text-white flex flex-col">

            <header className="relative z-10 p-6 md:p-10 flex justify-between items-center">
                <div>
                    <div className="flex items-center gap-3">
                        <h1 className="text-3xl font-bold tracking-tight">DeployOps Console</h1>
                        <span className="rounded-full border border-blue-500/20 bg-blue-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                            v{appVersion}
                        </span>
                    </div>
                    <p className="text-gray-500 dark:text-zinc-400 mt-1">
                        {formatMessage(homeTexts.welcome, { name: user?.nome || homeTexts.defaultUserName })}
                    </p>
                </div>
                <div className="flex items-center gap-4">
                    <button
                        onClick={() => openTab('settings')}
                        aria-label={homeTexts.settings}
                        title={homeTexts.settings}
                        className="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-white/5 transition-colors"
                    >
                        <Settings className="w-5 h-5 text-gray-500" />
                    </button>
                </div>
            </header>


            <main className="flex-1 flex flex-col items-center justify-center p-6">
                <div className="max-w-5xl w-full">
                    <div className="text-center mb-8">
                        <h2 className="text-3xl md:text-4xl font-extrabold py-1 leading-tight mb-2 bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                            {homeTexts.title}
                        </h2>
                        <p className="text-base text-gray-500 dark:text-zinc-400">
                            {homeTexts.subtitle}
                        </p>
                    </div>

                    {configsLoaded && !hasVisibleActiveModule && (
                        <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-gray-300 dark:border-white/10 p-10 mb-6 text-center">
                            <EyeOff className="w-8 h-8 text-gray-400 dark:text-zinc-500" />
                            <p className="text-gray-500 dark:text-zinc-400">{homeTexts.noVisibleModules}</p>
                            <button
                                onClick={() => openTab('settings')}
                                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
                            >
                                {homeTexts.chooseModules}
                            </button>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                        {configsLoaded && visibleModules.map(module => {
                            const isActive = module.status === 'active';
                            return (
                                <button
                                    type="button"
                                    key={module.id}
                                    disabled={!isActive}
                                    title={isActive ? homeTexts.openModule : undefined}
                                    onClick={() => {
                                        openTab(module.id, module.title);
                                        if (module.homePath) navigate(module.homePath);
                                    }}
                                    className={`group relative overflow-hidden text-left rounded-2xl bg-white dark:bg-zinc-900/50 border border-gray-200 dark:border-white/5 p-5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${isActive ? 'cursor-pointer hover:-translate-y-0.5 hover:border-blue-500/30 hover:shadow-xl hover:shadow-blue-500/10' : 'opacity-70 cursor-not-allowed'}`}
                                >
                                    <div className={`absolute top-0 right-0 w-24 h-24 bg-gradient-to-br ${module.color} opacity-0 group-hover:opacity-10 blur-3xl transition-opacity`} />

                                    <div className="flex items-center gap-3 mb-3">
                                        <div style={moduleIconBackground(modulesConfig[module.configName])} className={`p-2.5 rounded-xl bg-gradient-to-br ${module.color} shadow-md shadow-blue-500/20 shrink-0`}>
                                            <img src={module.icon} alt="" className="w-7 h-7 brightness-0 invert" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <h3 className="text-lg font-bold truncate group-hover:text-blue-500 transition-colors">{module.title}</h3>
                                            <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${statusBadgeClasses[module.status]}`}>
                                                {dictionary.app.moduleStatus[module.status]}
                                            </span>
                                        </div>
                                        {isActive && (
                                            <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-300 dark:text-zinc-600 group-hover:text-blue-500 transition-colors" />
                                        )}
                                    </div>

                                    <p className="text-sm text-gray-500 dark:text-zinc-400 leading-relaxed line-clamp-2">
                                        {dictionary.app.modules[module.configName]}
                                    </p>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </main>

            <footer className="p-8 text-center text-gray-400 dark:text-zinc-500 text-xs font-mono">
                {formatMessage(homeTexts.footer, { version: appVersion })}
            </footer>
        </div>
    );
};

export default MainHomePage;
