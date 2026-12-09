import React from 'react';
import { Braces, KeyRound, LucideIcon } from 'lucide-react';
import type { Dictionary } from '../../features/i18n/Languages';
import { useTranslation } from '../../features/i18n/useTranslation';
import { ToolId, useToolsStore } from '../../features/tools-module/ToolsStore';
import JwtDecoderTool from '../../features/tools-module/components/JwtDecoderTool';
import JsonFormatterTool from '../../features/tools-module/components/JsonFormatterTool';

type ToolLabelKey = keyof Dictionary['tools']['sections'];

const tools: { id: ToolId; labelKey: ToolLabelKey; icon: LucideIcon }[] = [
  { id: 'json-formatter', labelKey: 'jsonFormatter', icon: Braces },
  { id: 'jwt-decoder', labelKey: 'jwtDecoder', icon: KeyRound },
];

const toolContent: Record<ToolId, React.ReactNode> = {
  'json-formatter': <JsonFormatterTool />,
  'jwt-decoder': <JwtDecoderTool />,
};

const ToolsPage: React.FC = () => {
  const { dictionary } = useTranslation();
  const activeTool = useToolsStore(state => state.activeTool);
  const setActiveTool = useToolsStore(state => state.setActiveTool);

  return (
    <div className="h-full overflow-y-auto bg-gray-50 dark:bg-[#0a0a0c] text-gray-900 dark:text-white">
      <div className="min-h-full flex flex-col p-6 md:p-10">
        <header className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight">{dictionary.tools.title}</h1>
          <p className="text-gray-500 dark:text-zinc-400 mt-1">{dictionary.tools.description}</p>
        </header>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-8">
          <nav className="md:w-56 shrink-0 flex flex-wrap md:flex-col gap-1">
            {tools.map(tool => {
              const ToolIcon = tool.icon;
              const isActive = tool.id === activeTool;
              return (
                <button
                  type="button"
                  key={tool.id}
                  onClick={() => setActiveTool(tool.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-left transition-colors ${isActive
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                    : 'text-gray-600 dark:text-zinc-400 hover:bg-gray-200 dark:hover:bg-white/5'}`}
                >
                  <ToolIcon className="w-4 h-4" />
                  {dictionary.tools.sections[tool.labelKey]}
                </button>
              );
            })}
          </nav>

          <main className="flex-1 min-w-0 min-h-0 flex flex-col">
            {toolContent[activeTool]}
          </main>
        </div>
      </div>
    </div>
  );
};

export default ToolsPage;
