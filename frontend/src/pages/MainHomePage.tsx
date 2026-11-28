import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useAppStore } from '../features/appFrame/AppStore';
import { ArrowUpRight, EyeOff, Settings } from 'lucide-react';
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

interface HomeCardProps {
    title: string;
    hint?: string;
    color: string;
    disabled?: boolean;
    description: string;
    badge?: React.ReactNode;
    icon: React.ReactNode;
    onOpen: () => void;
    iconStyle?: React.CSSProperties;
}

const HomeCard: React.FC<HomeCardProps> = ({ icon, hint, title, color, badge, onOpen, disabled = false, iconStyle, description }) => (
    <button
        type="button"
        title={hint}
        onClick={onOpen}
        disabled={disabled}
        className={`group relative overflow-hidden text-left rounded-2xl bg-white dark:bg-zinc-900/50 border border-gray-200 dark:border-white/5 p-5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${disabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-0.5 hover:border-blue-500/30 hover:shadow-xl hover:shadow-blue-500/10'}`}
    >
        <div className={`absolute top-0 right-0 w-24 h-24 bg-gradient-to-br ${color} opacity-0 group-hover:opacity-10 blur-3xl transition-opacity`} />

        <div className="flex items-center gap-3 mb-3">
            <div style={iconStyle} className={`p-2.5 rounded-xl bg-gradient-to-br ${color} shadow-md shadow-blue-500/20 shrink-0`}>
                {icon}
            </div>
            <div className="min-w-0 flex-1 flex items-center gap-2">
                <h3 className="text-lg font-bold truncate group-hover:text-blue-500 transition-colors">{title}</h3>
                {badge}
            </div>
            {!disabled && (
                <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-300 dark:text-zinc-600 group-hover:text-blue-500 transition-colors" />
            )}
        </div>

        <p className="text-sm text-gray-500 dark:text-zinc-400 leading-relaxed line-clamp-2">{description}</p>
    </button>
);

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
    const openSettings = () => openTab('settings');

    return (
        <div className="h-full overflow-y-auto bg-gray-50 dark:bg-[#0a0a0c] text-gray-900 dark:text-white">
            <div className="min-h-full w-full max-w-6xl mx-auto px-6 md:px-10 flex flex-col">
                <header className="py-8 md:py-10 border-b border-gray-200 dark:border-white/5">
                    <div className="flex items-center gap-3">
                        <h1 className="text-3xl font-bold tracking-tight">DeployOps Console</h1>
                        <span className="rounded-full border border-blue-500/20 bg-blue-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                            v{appVersion}
                        </span>
                    </div>
                    <p className="text-gray-500 dark:text-zinc-400 mt-1">
                        {formatMessage(homeTexts.welcome, { name: user?.nome || homeTexts.defaultUserName })}
                    </p>
                </header>

                <main className="flex-1 py-8">
                    <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-zinc-400">
                        {homeTexts.modulesTitle}
                    </h2>

                    {configsLoaded && !hasVisibleActiveModule && (
                        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-gray-300 dark:border-white/10 p-10 mb-4 text-center">
                            <EyeOff className="w-8 h-8 text-gray-400 dark:text-zinc-500" />
                            <p className="text-gray-500 dark:text-zinc-400">{homeTexts.noVisibleModules}</p>
                            <button
                                type="button"
                                onClick={openSettings}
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
                                <HomeCard
                                    key={module.id}
                                    title={module.title}
                                    color={module.color}
                                    disabled={!isActive}
                                    hint={isActive ? homeTexts.openModule : undefined}
                                    description={dictionary.app.modules[module.configName]}
                                    iconStyle={moduleIconBackground(modulesConfig[module.configName])}
                                    icon={<img src={module.icon} alt="" className="w-7 h-7 brightness-0 invert" />}
                                    onOpen={() => {
                                        openTab(module.id, module.title);
                                        if (module.homePath) navigate(module.homePath);
                                    }}
                                    badge={!isActive && (
                                        <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${statusBadgeClasses[module.status]}`}>
                                            {dictionary.app.moduleStatus[module.status]}
                                        </span>
                                    )}
                                />
                            );
                        })}
                        {configsLoaded && (
                            <HomeCard
                                onOpen={openSettings}
                                title={homeTexts.settings}
                                color="from-zinc-500 to-zinc-700"
                                description={homeTexts.settingsDescription}
                                icon={<Settings className="w-7 h-7 text-white" />}
                            />
                        )}
                    </div>
                </main>

                <footer className="py-6 text-center text-gray-400 dark:text-zinc-500 text-xs font-mono">
                    {formatMessage(homeTexts.footer, { version: appVersion })}
                </footer>
            </div>
        </div>
    );
};

export default MainHomePage;
