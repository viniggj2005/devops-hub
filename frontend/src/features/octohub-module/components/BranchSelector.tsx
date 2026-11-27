import toast from 'react-hot-toast';
import MergeBranchModal from './MergeBranchModal';
import CreateBranchModal from './CreateBranchModal';
import StashChangesModal from './StashChangesModal';
import { useDismiss } from '../../shared/hooks/useDismiss';
import { hasErrorCode } from '../../i18n/TranslateError';
import { useListNavigation } from '../hooks/useListNavigation';
import { copyToClipboard } from '../../shared/functions/clipboard';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { useTranslation } from '../../i18n/useTranslation';
import { ConfirmModal } from '../../shared/components/modals/ConfirmModal';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ContextMenu, { type ContextMenuEntry } from '../../shared/components/menus/ContextMenu';
import { useOctohubRepository } from '../contexts/OctohubRepositoryContext';
import { getConflictingFiles, isConflictError } from '../functions/gitStatus';
import * as octohubStructs from '../../../../bindings/docker-manager-go/src/octohub/structs/models';
import { GetGitStatus } from '../../../../bindings/docker-manager-go/src/octohub/handlers/gitcommitshandler';
import {
    Check,
    Cloud,
    Copy,
    Trash2,
    Search,
    GitMerge,
    RefreshCw,
    GitBranch,
    ChevronDown,
    CloudUpload,
    GitBranchPlus,
    ArrowRightLeft,
    ArrowDownToLine,
} from 'lucide-react';
import {
    ListBranches,
    DeleteBranch,
    ChangeBranch,
    FetchRemotes,
    GetOriginURL,
    PublishBranch,
    PullCurrentBranch,
    HasUncommittedChanges,
} from '../../../../bindings/docker-manager-go/src/octohub/handlers/gitbranchhandler';

type BranchItem = { type: 'create' } | { type: 'branch'; branch: octohubStructs.BranchInfo };

interface BranchMenuState {
    x: number;
    y: number;
    branch: octohubStructs.BranchInfo;
}

interface BranchDeletion {
    force: boolean;
    branch: string;
}

const localName = (branch: octohubStructs.BranchInfo) =>
    branch.IsRemote ? branch.Name.slice(branch.Name.indexOf('/') + 1) : branch.Name;

const BranchSelector: React.FC = () => {
    const { dictionary, formatMessage } = useTranslation();
    const [filter, setFilter] = useState('');
    const [isOpen, setIsOpen] = useState(false);
    const selectorTexts = dictionary.octohub.branchSelector;
    const [loading, setLoading] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);
    const [originUrl, setOriginUrl] = useState('');
    const [fetching, setFetching] = useState(false);
    const [createName, setCreateName] = useState('');
    const [mergeOpen, setMergeOpen] = useState(false);
    const [createOpen, setCreateOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const [showStashModal, setShowStashModal] = useState(false);
    const [branchMenu, setBranchMenu] = useState<BranchMenuState | null>(null);
    const [branches, setBranches] = useState<octohubStructs.BranchInfo[]>([]);
    const [pendingDeletion, setPendingDeletion] = useState<BranchDeletion | null>(null);
    const [pendingBranch, setPendingBranch] = useState<octohubStructs.BranchInfo | null>(null);
    const {
        revision,
        repository,
        notifyChange,
        currentBranch,
        openConflicts,
        handleGitError,
        openPublishModal,
    } = useOctohubRepository();

    const isDetached = currentBranch === 'HEAD';
    const hasRepository = Boolean(repository?.exists);
    const current = branches.find((branch) => branch.IsCurrent);

    const loadBranches = useCallback(async () => {
        if (!hasRepository) {
            setBranches([]);
            setOriginUrl('');
            return;
        }
        try {
            const [branchList, remoteUrl] = await Promise.all([ListBranches(), GetOriginURL()]);
            setBranches(branchList);
            setOriginUrl(remoteUrl);
        } catch {
            setBranches([]);
        }
    }, [hasRepository, repository?.id]);

    useEffect(() => {
        loadBranches();
    }, [loadBranches, revision]);

    const query = filter.trim().toLowerCase();
    const newBranchName = filter.trim().replace(/\s+/g, '-');
    const matches = branches.filter((branch) => branch.Name.toLowerCase().includes(query));
    const canCreate =
        newBranchName !== '' &&
        !branches.some((branch) => !branch.IsRemote && branch.Name === newBranchName);
    const items: BranchItem[] = [
        ...(canCreate ? [{ type: 'create' } as BranchItem] : []),
        ...matches
            .filter((branch) => !branch.IsRemote)
            .map((branch) => ({ type: 'branch', branch }) as BranchItem),
        ...matches
            .filter((branch) => branch.IsRemote)
            .map((branch) => ({ type: 'branch', branch }) as BranchItem),
    ];

    const close = () => {
        setIsOpen(false);
        setFilter('');
    };

    useDismiss([triggerRef, panelRef], isOpen, close);

    const showConflictsOrError = async (error: unknown, prefix: string) => {
        if (isConflictError(error)) {
            const conflicts = getConflictingFiles(await GetGitStatus().catch(() => []));
            if (conflicts.length > 0) {
                openConflicts();
                return;
            }
        }
        toast.error(`${prefix}: ${errorMessage(error)}`);
    };

    const switchBranch = async (branch: octohubStructs.BranchInfo, leaveChanges: boolean) => {
        setLoading(true);
        try {
            await ChangeBranch(branch.Name, branch.IsRemote, leaveChanges);
            toast.success(formatMessage(selectorTexts.nowOn, { branch: localName(branch) }));
        } catch (error) {
            await showConflictsOrError(error, selectorTexts.switchFailed);
        } finally {
            setLoading(false);
            notifyChange();
        }
    };

    const handleSwitch = async (branch: octohubStructs.BranchInfo) => {
        close();
        if (branch.IsCurrent) return;
        try {
            if (await HasUncommittedChanges()) {
                setPendingBranch(branch);
                setShowStashModal(true);
                return;
            }
        } catch (error) {
            toast.error(errorMessage(error));
            return;
        }
        await switchBranch(branch, false);
    };

    const confirmSwitch = async (action: 'bring' | 'leave') => {
        if (!pendingBranch) return;
        await switchBranch(pendingBranch, action === 'leave');
        setShowStashModal(false);
        setPendingBranch(null);
    };

    const openCreateModal = (initialName = '') => {
        close();
        setCreateName(initialName);
        setCreateOpen(true);
    };

    const handlePublish = async () => {
        if (!currentBranch) return;
        if (!originUrl) {
            openPublishModal();
            return;
        }
        setLoading(true);
        try {
            await PublishBranch(currentBranch);
            toast.success(formatMessage(selectorTexts.pushed, { branch: currentBranch }));
            notifyChange();
        } catch (error) {
            handleGitError(error, selectorTexts.pushFailed, handlePublish);
        } finally {
            setLoading(false);
        }
    };

    const handleFetch = async () => {
        setFetching(true);
        try {
            await FetchRemotes();
            toast.success(selectorTexts.remotesUpdated);
            notifyChange();
        } catch (error) {
            handleGitError(error, dictionary.octohub.common.fetchFailed, handleFetch);
        } finally {
            setFetching(false);
        }
    };

    const handlePull = async () => {
        setFetching(true);
        try {
            const state = await PullCurrentBranch();
            notifyChange();
            if (state.Kind) openConflicts();
            else toast.success(formatMessage(selectorTexts.pulled, { branch: currentBranch }));
        } catch (error) {
            handleGitError(error, selectorTexts.pullFailed, handlePull);
        } finally {
            setFetching(false);
        }
    };

    const openBranchMenu = (event: React.MouseEvent, branch: octohubStructs.BranchInfo) => {
        event.preventDefault();
        event.stopPropagation();
        setBranchMenu({ x: event.clientX, y: event.clientY, branch });
    };

    const deleteHint = (branch: octohubStructs.BranchInfo) => {
        if (branch.IsRemote) return selectorTexts.deleteRemoteHint;
        if (branch.IsCurrent) return selectorTexts.deleteCurrentHint;
        return undefined;
    };

    const branchMenuEntries = (branch: octohubStructs.BranchInfo): ContextMenuEntry[] => [
        {
            icon: ArrowRightLeft,
            disabled: branch.IsCurrent,
            label: selectorTexts.switchTo,
            onClick: () => handleSwitch(branch),
        },
        {
            icon: Copy,
            label: selectorTexts.copyBranchName,
            onClick: () => copyToClipboard(branch.Name, selectorTexts.branchNameCopied),
        },
        'separator',
        {
            icon: Trash2,
            hint: deleteHint(branch),
            label: selectorTexts.deleteBranch,
            disabled: branch.IsRemote || branch.IsCurrent,
            onClick: () => {
                close();
                setPendingDeletion({ branch: branch.Name, force: false });
            },
        },
    ];

    const confirmDeletion = async () => {
        if (!pendingDeletion) return;
        const { branch, force } = pendingDeletion;
        setDeleting(true);
        try {
            await DeleteBranch(branch, force);
            toast.success(formatMessage(selectorTexts.deleted, { branch }));
            setPendingDeletion(null);
            notifyChange();
        } catch (error) {
            if (!force && hasErrorCode(error, 'octohub.branchNotMerged')) {
                setPendingDeletion({ branch, force: true });
                return;
            }
            toast.error(errorMessage(error));
            setPendingDeletion(null);
        } finally {
            setDeleting(false);
        }
    };

    const choose = (index: number) => {
        const item = items[index];
        if (!item) return;
        if (item.type === 'create') openCreateModal(newBranchName);
        else handleSwitch(item.branch);
    };

    const { activeIndex, setActiveIndex, onKeyDown, listRef } = useListNavigation(
        items.length,
        choose,
        close
    );

    const showPublish =
        hasRepository && !isDetached && current && (!current.Upstream || current.Ahead > 0);
    const canPull = Boolean(!isDetached && current?.Upstream && current.Behind > 0);

    return (
        <div className="relative">
            <div className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100/80 dark:bg-white/5 p-0.5">
                <button
                    ref={triggerRef}
                    disabled={!hasRepository || loading}
                    onClick={() => (isOpen ? close() : setIsOpen(true))}
                    className="flex items-center gap-2 px-2.5 py-1 hover:bg-zinc-200/70 dark:hover:bg-white/10 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <GitBranch className="w-4 h-4 text-emerald-500 shrink-0" />
                    <div className="flex flex-col items-start leading-none min-w-0">
                        <span className="text-[9px] text-zinc-500 uppercase font-bold tracking-wider">
                            {selectorTexts.branch}
                        </span>
                        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate max-w-[140px]">
                            {!hasRepository
                                ? selectorTexts.noRepository
                                : isDetached
                                  ? dictionary.octohub.common.detachedHead
                                  : currentBranch || dictionary.octohub.common.loading}
                        </span>
                    </div>
                    {loading ? (
                        <div className="w-3.5 h-3.5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin shrink-0" />
                    ) : (
                        <ChevronDown
                            className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
                                isOpen ? 'rotate-180' : ''
                            }`}
                        />
                    )}
                </button>

                <div className="h-5 w-px bg-zinc-200 dark:bg-white/10 mx-0.5" />

                <button
                    onClick={canPull ? handlePull : handleFetch}
                    disabled={!hasRepository || !originUrl || loading || fetching}
                    title={
                        !originUrl
                            ? selectorTexts.noRemote
                            : canPull
                              ? formatMessage(selectorTexts.pullHint, { count: current?.Behind ?? 0, upstream: current?.Upstream ?? '' })
                              : selectorTexts.fetchHint
                    }
                    className="px-2.5 py-1.5 hover:bg-zinc-200/70 dark:hover:bg-white/10 rounded-lg transition-all flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    {canPull && !fetching ? (
                        <ArrowDownToLine className="w-3.5 h-3.5 text-amber-500" />
                    ) : (
                        <RefreshCw
                            className={`w-3.5 h-3.5 text-emerald-500 ${fetching ? 'animate-spin' : ''}`}
                        />
                    )}
                    <span className="text-xs font-bold hidden xl:inline text-zinc-700 dark:text-zinc-300">
                        {canPull ? 'Pull' : 'Fetch'}
                    </span>
                    {current && current.Behind > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-mono font-bold">
                            ↓{current.Behind}
                        </span>
                    )}
                </button>

                {showPublish && (
                    <button
                        onClick={handlePublish}
                        disabled={loading}
                        title={
                            !originUrl
                                ? selectorTexts.createOnGithubHint
                                : current?.Upstream
                                  ? formatMessage(selectorTexts.pushHint, { upstream: current.Upstream })
                                  : selectorTexts.publishHint
                        }
                        className="ml-0.5 px-2.5 py-1.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 rounded-lg transition-all flex items-center gap-1.5 disabled:opacity-50"
                    >
                        <CloudUpload className="w-3.5 h-3.5" />
                        <span className="text-xs font-bold">
                            {!originUrl
                                ? selectorTexts.publish
                                : current?.Upstream
                                  ? formatMessage(selectorTexts.push, { count: current.Ahead })
                                  : selectorTexts.publish}
                        </span>
                    </button>
                )}
            </div>

            {isOpen && (
                <div
                    ref={panelRef}
                    className="absolute top-full left-0 mt-2 w-80 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 rounded-xl shadow-2xl z-40 overflow-hidden flex flex-col animate-in fade-in slide-in-from-top-2 duration-200"
                >
                    <div className="p-3 border-b border-zinc-100 dark:border-white/5">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                            <input
                                type="text"
                                autoFocus
                                value={filter}
                                onKeyDown={onKeyDown}
                                placeholder={selectorTexts.filterPlaceholder}
                                onChange={(event) => {
                                    setFilter(event.target.value);
                                    setActiveIndex(0);
                                }}
                                className="w-full pl-9 pr-4 py-2 bg-zinc-50 dark:bg-black/20 border border-zinc-200 dark:border-white/10 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                        </div>
                    </div>

                    <div ref={listRef} className="max-h-72 overflow-y-auto p-1">
                        {items.length === 0 && (
                            <p className="px-3 py-4 text-center text-xs text-zinc-500 italic">
                                {selectorTexts.typeToCreate}
                            </p>
                        )}
                        {items.map((item, index) => {
                            const isActive = index === activeIndex;
                            const previous = items[index - 1];
                            const groupTitle =
                                item.type === 'branch' &&
                                (previous?.type !== 'branch' ||
                                    previous.branch.IsRemote !== item.branch.IsRemote)
                                    ? item.branch.IsRemote
                                        ? selectorTexts.remote
                                        : selectorTexts.local
                                    : null;

                            if (item.type === 'create') {
                                return (
                                    <div
                                        key="create"
                                        data-active={isActive}
                                        onClick={() => choose(index)}
                                        onMouseEnter={() => setActiveIndex(index)}
                                        className={`flex items-start gap-2 px-3 py-2.5 rounded-lg cursor-pointer text-emerald-600 dark:text-emerald-400 ${
                                            isActive ? 'bg-emerald-500/10' : ''
                                        }`}
                                    >
                                        <GitBranchPlus className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                        <div className="min-w-0">
                                            <div className="text-xs font-bold truncate">
                                                {formatMessage(selectorTexts.createNamed, { name: newBranchName })}
                                            </div>
                                            <div className="text-[10px] text-zinc-500">
                                                {selectorTexts.chooseSource}
                                            </div>
                                        </div>
                                    </div>
                                );
                            }

                            const { branch } = item;
                            return (
                                <React.Fragment key={`${branch.IsRemote}-${branch.Name}`}>
                                    {groupTitle && (
                                        <div className="px-3 pt-2 pb-1 text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                                            {groupTitle}
                                        </div>
                                    )}
                                    <div
                                        data-active={isActive}
                                        onClick={() => choose(index)}
                                        onMouseEnter={() => setActiveIndex(index)}
                                        onContextMenu={(event) => openBranchMenu(event, branch)}
                                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                                            branch.IsCurrent
                                                ? 'text-emerald-500'
                                                : 'text-zinc-600 dark:text-zinc-400'
                                        } ${isActive ? 'bg-zinc-100 dark:bg-white/5' : ''}`}
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            {branch.IsRemote ? (
                                                <Cloud className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                                            ) : (
                                                <GitBranch
                                                    className={`w-3.5 h-3.5 shrink-0 ${
                                                        branch.IsCurrent
                                                            ? 'text-emerald-500'
                                                            : 'text-zinc-400'
                                                    }`}
                                                />
                                            )}
                                            <span
                                                title={branch.Name}
                                                className="text-xs font-medium truncate"
                                            >
                                                {branch.Name}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-zinc-400">
                                            {branch.Ahead > 0 && (
                                                <span title={formatMessage(selectorTexts.aheadHint, { count: branch.Ahead })}>
                                                    ↑{branch.Ahead}
                                                </span>
                                            )}
                                            {branch.Behind > 0 && (
                                                <span title={formatMessage(selectorTexts.behindHint, { count: branch.Behind })}>
                                                    ↓{branch.Behind}
                                                </span>
                                            )}
                                            {branch.IsCurrent && (
                                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                            )}
                                        </div>
                                    </div>
                                </React.Fragment>
                            );
                        })}
                    </div>

                    <div className="border-t border-zinc-100 dark:border-white/5 py-1">
                        <button
                            onClick={() => openCreateModal()}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/5 transition-colors"
                        >
                            <GitBranchPlus className="w-4 h-4" />
                            {selectorTexts.newBranch}
                        </button>
                        <button
                            onClick={() => {
                                close();
                                setMergeOpen(true);
                            }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/5 transition-colors"
                        >
                            <GitMerge className="w-4 h-4" />
                            <span className="truncate">
                                {formatMessage(selectorTexts.mergeInto, { branch: isDetached ? 'HEAD' : currentBranch })}
                            </span>
                        </button>
                    </div>

                    <div className="px-3 py-2 border-t border-zinc-100 dark:border-white/5 text-[10px] text-zinc-400">
                        {selectorTexts.keyboardHint}
                    </div>
                </div>
            )}

            {branchMenu && (
                <ContextMenu
                    x={branchMenu.x}
                    y={branchMenu.y}
                    title={branchMenu.branch.Name}
                    onClose={() => setBranchMenu(null)}
                    entries={branchMenuEntries(branchMenu.branch)}
                />
            )}

            <ConfirmModal
                type="danger"
                isLoading={deleting}
                isOpen={Boolean(pendingDeletion)}
                onConfirm={confirmDeletion}
                cancelText={dictionary.app.common.cancel}
                onClose={() => !deleting && setPendingDeletion(null)}
                title={pendingDeletion?.force ? selectorTexts.forceDeleteTitle : selectorTexts.deleteTitle}
                confirmText={pendingDeletion?.force ? selectorTexts.forceDelete : selectorTexts.deleteBranch}
                message={formatMessage(
                    pendingDeletion?.force ? selectorTexts.forceDeleteMessage : selectorTexts.deleteMessage,
                    { branch: pendingDeletion?.branch ?? '' }
                )}
            />

            <MergeBranchModal open={mergeOpen} onClose={() => setMergeOpen(false)} />

            <CreateBranchModal
                open={createOpen}
                initialName={createName}
                onClose={() => setCreateOpen(false)}
            />

            <StashChangesModal
                loading={loading}
                isOpen={showStashModal}
                onConfirm={confirmSwitch}
                currentBranch={currentBranch || ''}
                onClose={() => setShowStashModal(false)}
                targetBranch={pendingBranch ? localName(pendingBranch) : null}
            />
        </div>
    );
};

export default BranchSelector;
