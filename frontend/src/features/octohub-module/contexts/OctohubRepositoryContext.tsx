import toast from 'react-hot-toast';
import { useAuth } from '../../../contexts/AuthContext';
import { authHostFromError } from '../functions/gitStatus';
import { errorMessage } from '../../shared/functions/ErrorMessage';
import { formatMessage } from '../../i18n/Languages';
import { currentDictionary } from '../../i18n/TranslateError';
import { useConfirmToast } from '../../shared/components/toasts/ConfirmToast';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as octohubDtos from '../../../../bindings/docker-manager-go/src/octohub/dtos/models';
import { GetCurrentBranch } from '../../../../bindings/docker-manager-go/src/octohub/handlers/gitbranchhandler';
import {
    AddRepository,
    CloneRepository,
    ListRepositories,
    CreateRepository,
    LocateRepository,
    RemoveRepository,
    SelectRepository,
    PublishRepository,
    GetCurrentRepository,
} from '../../../../bindings/docker-manager-go/src/octohub/handlers/repositoryhandler';

export interface PublishRepositoryInput {
    name: string;
    owner: string;
    private: boolean;
    description: string;
}

export interface CredentialsTarget {
    host: string;
    retry?: () => void;
}

interface OctohubRepositoryContextValue {
    loading: boolean;
    revision: number;
    conflictsOpen: boolean;
    cloneModalOpen: boolean;
    createModalOpen: boolean;
    publishModalOpen: boolean;
    notifyChange: () => void;
    openConflicts: () => void;
    closeConflicts: () => void;
    openCloneModal: () => void;
    closeCloneModal: () => void;
    openCreateModal: () => void;
    closeCreateModal: () => void;
    openPublishModal: () => void;
    closePublishModal: () => void;
    credentialsRevision: number;
    currentBranch: string | null;
    closeCredentials: () => void;
    notifyCredentialsChange: () => void;
    addRepository: () => Promise<boolean>;
    repositories: octohubDtos.RepositoryDto[];
    credentialsTarget: CredentialsTarget | null;
    repository: octohubDtos.RepositoryDto | null;
    githubAccount: octohubDtos.GithubAccountDto | null;
    selectRepository: (repositoryId: number) => Promise<boolean>;
    locateRepository: (repository: octohubDtos.RepositoryDto) => Promise<boolean>;
    openCredentials: (host?: string, retry?: () => void) => void;
    removeRepository: (repository: octohubDtos.RepositoryDto) => void;
    publishRepository: (input: PublishRepositoryInput) => Promise<boolean>;
    handleGitError: (error: unknown, prefix: string, retry?: () => void) => void;
    createRepository: (parentFolder: string, name: string, withReadme: boolean) => Promise<boolean>;
    cloneRepository: (remoteUrl: string, parentFolder: string, retry?: () => void) => Promise<boolean>;
}

interface OctohubRepositoryProviderProps {
    children: React.ReactNode;
    githubAccount: octohubDtos.GithubAccountDto | null;
}

const globalContextKey = '__octohub_repository_context__';
const globalScope = globalThis as Record<string, unknown>;
const OctohubRepositoryContext =
    (globalScope[globalContextKey] as React.Context<OctohubRepositoryContextValue | undefined>) ??
    createContext<OctohubRepositoryContextValue | undefined>(undefined);
globalScope[globalContextKey] = OctohubRepositoryContext;

const showError = (error: unknown) => toast.error(errorMessage(error));

const repositoryTexts = () => currentDictionary().octohub.repository;

export const OctohubRepositoryProvider: React.FC<OctohubRepositoryProviderProps> = ({
    children,
    githubAccount,
}) => {
    const { token } = useAuth();
    const confirmToast = useConfirmToast();
    const [revision, setRevision] = useState(0);
    const [loading, setLoading] = useState(true);
    const [conflictsOpen, setConflictsOpen] = useState(false);
    const [cloneModalOpen, setCloneModalOpen] = useState(false);
    const [createModalOpen, setCreateModalOpen] = useState(false);
    const [publishModalOpen, setPublishModalOpen] = useState(false);
    const [credentialsRevision, setCredentialsRevision] = useState(0);
    const [currentBranch, setCurrentBranch] = useState<string | null>(null);
    const [repositories, setRepositories] = useState<octohubDtos.RepositoryDto[]>([]);
    const [repository, setRepository] = useState<octohubDtos.RepositoryDto | null>(null);
    const [credentialsTarget, setCredentialsTarget] = useState<CredentialsTarget | null>(null);

    const refresh = useCallback(async () => {
        if (!token) return;
        try {
            setRepository((await GetCurrentRepository(token)) ?? null);
            setRepositories(await ListRepositories(token));
        } catch (error) {
            showError(error);
        } finally {
            setLoading(false);
        }
    }, [token, githubAccount?.id]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    useEffect(() => {
        if (!repository?.exists) {
            setCurrentBranch(null);
            return;
        }
        GetCurrentBranch()
            .then(setCurrentBranch)
            .catch(() => setCurrentBranch(null));
    }, [repository?.id, repository?.exists, revision]);

    const notifyChange = useCallback(() => setRevision((previous) => previous + 1), []);

    const openCredentials = useCallback(
        (host = '', retry?: () => void) => setCredentialsTarget({ host, retry }),
        []
    );

    const handleGitError = useCallback(
        (error: unknown, prefix: string, retry?: () => void) => {
            const host = authHostFromError(error);
            if (host) {
                openCredentials(host, retry);
                toast(formatMessage(repositoryTexts().credentialsRequested, { host }));
                return;
            }
            toast.error(`${prefix}: ${errorMessage(error)}`);
        },
        [openCredentials]
    );

    const selectRepository = useCallback(
        async (repositoryId: number) => {
            if (!token) return false;
            try {
                setRepository(await SelectRepository(token, repositoryId));
                setRepositories(await ListRepositories(token));
                return true;
            } catch (error) {
                showError(error);
                return false;
            }
        },
        [token]
    );

    const locateRepository = useCallback(
        async (target: octohubDtos.RepositoryDto) => {
            if (!token) return false;
            try {
                const located = await LocateRepository(token, target.id);
                if (!located) return false;
                setRepository(located);
                setRepositories(await ListRepositories(token));
                toast.success(formatMessage(repositoryTexts().located, { name: located.name }));
                return true;
            } catch (error) {
                showError(error);
                return false;
            }
        },
        [token]
    );

    const addRepository = useCallback(async () => {
        if (!token) return false;
        try {
            const added = await AddRepository(token);
            if (!added) return false;
            setRepository(added);
            setRepositories(await ListRepositories(token));
            toast.success(formatMessage(repositoryTexts().opened, { name: added.name }));
            return true;
        } catch (error) {
            showError(error);
            return false;
        }
    }, [token]);

    const cloneRepository = useCallback(
        async (remoteUrl: string, parentFolder: string, retry?: () => void) => {
            if (!token) return false;
            try {
                const cloned = await CloneRepository(token, remoteUrl, parentFolder);
                setRepository(cloned);
                setRepositories(await ListRepositories(token));
                toast.success(formatMessage(repositoryTexts().cloned, { name: cloned?.name ?? remoteUrl }));
                return true;
            } catch (error) {
                handleGitError(error, repositoryTexts().cloneFailed, retry);
                return false;
            }
        },
        [token, handleGitError]
    );

    const createRepository = useCallback(
        async (parentFolder: string, name: string, withReadme: boolean) => {
            if (!token) return false;
            try {
                const created = await CreateRepository(token, parentFolder, name, withReadme);
                setRepository(created);
                setRepositories(await ListRepositories(token));
                toast.success(formatMessage(repositoryTexts().created, { name: created?.name ?? name }));
                return true;
            } catch (error) {
                showError(error);
                await refresh();
                return false;
            }
        },
        [token, refresh]
    );

    const publishRepository = useCallback(
        async (input: PublishRepositoryInput) => {
            if (!token) return false;
            try {
                await PublishRepository(
                    token,
                    input.owner,
                    input.name,
                    input.description,
                    input.private
                );
                toast.success(formatMessage(repositoryTexts().published, { repository: `${input.owner}/${input.name}` }));
                return true;
            } catch (error) {
                handleGitError(error, repositoryTexts().publishFailed);
                return false;
            } finally {
                notifyChange();
            }
        },
        [token, handleGitError, notifyChange]
    );

    const removeRepository = useCallback(
        (target: octohubDtos.RepositoryDto) => {
            if (!token) return;
            confirmToast({
                id: `repository-${target.id}`,
                title: formatMessage(repositoryTexts().removeTitle, { name: target.name }),
                message: formatMessage(repositoryTexts().removeMessage, { name: target.name }),
                onConfirm: async () => {
                    await RemoveRepository(token, target.id);
                    await refresh();
                },
            });
        },
        [token, confirmToast, refresh]
    );

    const openConflicts = useCallback(() => setConflictsOpen(true), []);
    const closeConflicts = useCallback(() => setConflictsOpen(false), []);
    const openCloneModal = useCallback(() => setCloneModalOpen(true), []);
    const closeCloneModal = useCallback(() => setCloneModalOpen(false), []);
    const openCreateModal = useCallback(() => setCreateModalOpen(true), []);
    const closeCreateModal = useCallback(() => setCreateModalOpen(false), []);
    const openPublishModal = useCallback(() => setPublishModalOpen(true), []);
    const closeCredentials = useCallback(() => setCredentialsTarget(null), []);
    const closePublishModal = useCallback(() => setPublishModalOpen(false), []);
    const notifyCredentialsChange = useCallback(() => setCredentialsRevision((previous) => previous + 1), []);

    const contextValue = useMemo(
        () => ({
            loading,
            revision,
            repository,
            repositories,
            notifyChange,
            githubAccount,
            currentBranch,
            addRepository,
            conflictsOpen,
            openConflicts,
            cloneModalOpen,
            handleGitError,
            closeConflicts,
            openCloneModal,
            createModalOpen,
            openCredentials,
            cloneRepository,
            closeCloneModal,
            openCreateModal,
            publishModalOpen,
            createRepository,
            selectRepository,
            locateRepository,
            removeRepository,
            closeCreateModal,
            openPublishModal,
            closeCredentials,
            publishRepository,
            credentialsTarget,
            closePublishModal,
            credentialsRevision,
            notifyCredentialsChange,
        }),
        [
            loading,
            revision,
            repository,
            repositories,
            notifyChange,
            githubAccount,
            currentBranch,
            addRepository,
            conflictsOpen,
            openConflicts,
            cloneModalOpen,
            handleGitError,
            closeConflicts,
            openCloneModal,
            createModalOpen,
            openCredentials,
            cloneRepository,
            closeCloneModal,
            openCreateModal,
            publishModalOpen,
            createRepository,
            selectRepository,
            locateRepository,
            removeRepository,
            closeCreateModal,
            openPublishModal,
            closeCredentials,
            publishRepository,
            credentialsTarget,
            closePublishModal,
            credentialsRevision,
            notifyCredentialsChange,
        ]
    );

    return (
        <OctohubRepositoryContext.Provider value={contextValue}>
            {children}
        </OctohubRepositoryContext.Provider>
    );
};

export function useOctohubRepository() {
    const context = useContext(OctohubRepositoryContext);
    if (!context) {
        throw new Error(
            'useOctohubRepository deve ser usado dentro de OctohubRepositoryProvider'
        );
    }
    return context;
}
