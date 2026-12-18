import React, { useState } from 'react';
import SplitPane from '../editors/SplitPane';
import CodeEditor from '../editors/CodeEditor';
import AuthEditor from '../editors/AuthEditor';
import SectionTabs from '../editors/SectionTabs';
import { useVulpesStore } from '../../VulpesStore';
import KeyValueTable from '../editors/KeyValueTable';
import VariableInput from '../editors/VariableInput';
import RealtimeMessageLog from './RealtimeMessageLog';
import { fieldInputClass } from '../editors/FormStyles';
import { useTranslation } from '../../../i18n/useTranslation';
import { requestActions } from '../../actions/RequestActions';
import { ConnectButton, ConnectionBadge } from './ConnectionControls';
import { usePanelLayout } from '../../../settings/hooks/usePanelLayout';
import { paramsFromUrl, urlFromParams } from '../../functions/UrlParams';
import type { ProtocolEditorProps } from '../request/ProtocolEditorProps';
import type { KeyValue, SseRequest } from '../../../../interfaces/VulpesInterfaces';
import { SettingRow, SettingsSection, TlsSetting } from '../editors/ConnectionSettings';

type SseSection = 'params' | 'headers' | 'body' | 'auth' | 'settings';

const SseRequestEditor: React.FC<ProtocolEditorProps> = ({ tab, runtime, variables, inheritedHint, onSave }) => {
  const sse = tab.request.sse as SseRequest;
  const [section, setSection] = useState<SseSection>('params');
  const { dictionary } = useTranslation();
  const sseTexts = dictionary.vulpes.sse;
  const updateRequest = useVulpesStore((state) => state.updateRequest);
  const responseLayout = usePanelLayout('vulpes');
  const clearRealtimeEvents = useVulpesStore((state) => state.clearRealtimeEvents);
  const connected = runtime.connection === 'connected';

  const updateSse = (update: (current: SseRequest) => SseRequest) =>
    updateRequest(tab.id, (request) => ({ ...request, sse: update(request.sse as SseRequest) }));

  const connect = () => requestActions.connect(tab.id);

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex items-stretch gap-2 px-4 py-3 flex-shrink-0">
        <div className="flex-1 min-w-0 flex items-stretch rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-950 focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20">
          <ConnectionBadge status={runtime.connection} />
          <div className="w-px my-2 bg-gray-200 dark:bg-white/10" />
          <select
            value={sse.method}
            onChange={(event) => {
              const method = event.target.value;
              updateSse((current) => ({ ...current, method }));
              if (method !== 'POST' && section === 'body') setSection('params');
            }}
            className="bg-transparent px-2.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 focus:outline-none cursor-pointer"
          >
            <option value="GET">GET</option>
            <option value="POST">POST</option>
          </select>
          <div className="w-px my-2 bg-gray-200 dark:bg-white/10" />
          <VariableInput
            className="flex-1"
            value={sse.url}
            variables={variables}
            onEnter={connected ? undefined : connect}
            placeholder="https://api.exemplo.com/events"
            onChange={(url) => updateSse((current) => ({ ...current, url, params: paramsFromUrl(url, current.params) }))}
          />
        </div>
        <ConnectButton status={runtime.connection} onConnect={connect} onDisconnect={() => requestActions.disconnect(tab.id)} />
      </div>

      <SplitPane
        layout={responseLayout}
        defaultRatio={0.38}
        storageKey="vulpes-realtime-split"
        request={
          <>
            <SectionTabs
              active={section}
              onChange={setSection}
              tabs={[
                { key: 'params', label: 'Params', count: sse.params.filter((param) => param.enabled && param.key).length },
                { key: 'headers', label: 'Headers', count: sse.headers.filter((header) => header.enabled && header.key).length },
                { key: 'body', label: sseTexts.body, hidden: sse.method !== 'POST' },
                { key: 'auth', label: dictionary.vulpes.request.authorization },
                { key: 'settings', label: dictionary.vulpes.request.settings },
              ]}
            />
            <div className="flex-1 min-h-0 overflow-auto p-4">
              {section === 'params' && (
                <KeyValueTable
                  rows={sse.params}
                  onChange={(params: KeyValue[]) => updateSse((current) => ({ ...current, params, url: urlFromParams(current.url, params) }))}
                />
              )}
              {section === 'headers' && (
                <KeyValueTable rows={sse.headers} onChange={(headers) => updateSse((current) => ({ ...current, headers }))} />
              )}
              {section === 'body' && sse.method === 'POST' && (
                <div className="h-full min-h-[120px] rounded-lg border border-gray-200 dark:border-white/10 overflow-hidden">
                  <CodeEditor
                    language="json"
                    onSave={onSave}
                    value={sse.body}
                    placeholder={sseTexts.bodyPlaceholder}
                    onChange={(body) => updateSse((current) => ({ ...current, body }))}
                  />
                </div>
              )}
              {section === 'auth' && (
                <AuthEditor
                  auth={tab.request.auth}
                  inheritedHint={inheritedHint}
                  onChange={(auth) => updateRequest(tab.id, (request) => ({ ...request, auth }))}
                />
              )}
              {section === 'settings' && (
                <SettingsSection>
                  <SettingRow title={sseTexts.lastEventId} description={sseTexts.lastEventIdHint}>
                    <VariableInput
                      compact
                      value={sse.lastEventId}
                      variables={variables}
                      placeholder="0"
                      className="w-56"
                      inputClassName={`${fieldInputClass} font-mono`}
                      onChange={(lastEventId) => updateSse((current) => ({ ...current, lastEventId }))}
                    />
                  </SettingRow>
                  <TlsSetting
                    skipTlsVerify={sse.skipTlsVerify}
                    onChange={(skipTlsVerify) => updateSse((current) => ({ ...current, skipTlsVerify }))}
                  />
                </SettingsSection>
              )}
            </div>
          </>
        }
        response={
          <RealtimeMessageLog
            showEventNames
            events={runtime.events}
            emptyHint={sseTexts.emptyHint}
            onClear={() => clearRealtimeEvents(tab.id)}
          />
        }
      />
    </div>
  );
};

export default SseRequestEditor;
