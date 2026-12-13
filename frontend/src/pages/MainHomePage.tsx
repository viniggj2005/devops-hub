import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useAppStore } from '../features/appFrame/AppStore';
import { useTranslation } from '../features/i18n/useTranslation';
import { appModules } from '../features/shared/constants/AppModules';
import { EyeOff, Wrench, Settings, ArrowUpRight } from 'lucide-react';
import { useAppVersion } from '../features/shared/hooks/useAppVersion';
import { useGeneralConfigsStore } from '../features/settings/store/GeneralConfigsStore';
import { moduleIconBackground } from '../features/settings/functions/ModuleIconBackground';

const statusBadgeClasses = {
    beta: 'bg-amber-400 text-amber-950',
    inactive: 'bg-zinc-200 text-zinc-700',
    active: 'bg-emerald-400 text-emerald-950',
};

interface HomeCardProps {
    title: string;
    hint?: string;
    color: string;
    disabled?: boolean;
    onOpen: () => void;
    description: string;
    icon: React.ReactNode;
    badge?: React.ReactNode;
    iconStyle?: React.CSSProperties;
}

const HomeCard: React.FC<HomeCardProps> = ({ icon, hint, title, color, badge, onOpen, disabled = false, iconStyle, description }) => (
    <button
        type="button"
        title={hint}
        onClick={onOpen}
        disabled={disabled}
        className={`group relative flex flex-col overflow-hidden text-left rounded-3xl bg-white dark:bg-zinc-900/60 border border-gray-200 dark:border-white/5 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-1 hover:shadow-2xl hover:shadow-black/10 dark:hover:shadow-black/40 hover:border-gray-300 dark:hover:border-white/15'}`}
    >
        <div style={iconStyle} className={`relative h-44 flex items-center justify-center overflow-hidden bg-gradient-to-br ${color}`}>
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.35),transparent_60%)]" />
            <div className="absolute inset-0 opacity-20 bg-[radial-gradient(rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:14px_14px]" />
            <div className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-56 h-32 rounded-full bg-black/20 blur-2xl" />
            <div className={`relative drop-shadow-[0_10px_18px_rgba(0,0,0,0.35)] transition-transform duration-300 ${disabled ? '' : 'group-hover:scale-110 group-hover:-rotate-2'}`}>
                {icon}
            </div>
            {badge && <div className="absolute top-3 left-3">{badge}</div>}
        </div>

        <div className="flex-1 p-5">
            <div className="flex items-center gap-2 mb-1.5">
                <h3 className="flex-1 min-w-0 text-lg font-bold truncate">{title}</h3>
                {!disabled && (
                    <ArrowUpRight className="w-4 h-4 shrink-0 text-gray-300 dark:text-zinc-600 group-hover:text-gray-700 dark:group-hover:text-zinc-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                )}
            </div>
            <p className="text-sm text-gray-500 dark:text-zinc-400 leading-relaxed line-clamp-2">{description}</p>
        </div>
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
    const showToolsOnHome = useGeneralConfigsStore(state => state.showToolsOnHome);
    const homeTexts = dictionary.app.home;

    const visibleModules = appModules.filter(module => modulesConfig[module.configName].showOnHome);
    const hasVisibleActiveModule = visibleModules.some(module => module.status !== 'inactive') || showToolsOnHome;
    const openTools = () => openTab('tools');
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                        {configsLoaded && visibleModules.map(module => {
                            const isAvailable = module.status !== 'inactive';
                            return (
                                <HomeCard
                                    key={module.id}
                                    title={module.title}
                                    color={module.color}
                                    disabled={!isAvailable}
                                    hint={isAvailable ? homeTexts.openModule : undefined}
                                    description={dictionary.app.modules[module.configName]}
                                    iconStyle={moduleIconBackground(modulesConfig[module.configName])}
                                    icon={<img src={module.icon} alt="" className="w-32 h-32 object-contain brightness-0 invert" />}
                                    onOpen={() => {
                                        openTab(module.id, module.title);
                                        if (module.homePath) navigate(module.homePath);
                                    }}
                                    badge={module.status !== 'active' && (
                                        <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full shadow-lg shadow-black/20 ${statusBadgeClasses[module.status]}`}>
                                            {dictionary.app.moduleStatus[module.status]}
                                        </span>
                                    )}
                                />
                            );
                        })}
                        {configsLoaded && showToolsOnHome && (
                            <HomeCard
                                onOpen={openTools}
                                title={homeTexts.tools}
                                color="from-slate-500 to-slate-700"
                                description={homeTexts.toolsDescription}
                                icon={<Wrench className="w-24 h-24 text-white" strokeWidth={1.5} />}
                            />
                        )}
                        {configsLoaded && (
                            <HomeCard
                                onOpen={openSettings}
                                title={homeTexts.settings}
                                color="from-zinc-500 to-zinc-700"
                                description={homeTexts.settingsDescription}
                                icon={<Settings className="w-24 h-24 text-white" strokeWidth={1.5} />}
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
