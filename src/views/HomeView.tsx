import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  ArrowUp,
  Box,
  Code2,
  Globe,
  MessageSquare,
  Mic,
} from 'lucide-react';
import {SaraOrbCanvas} from '../components/SaraOrbCanvas';
import {CONNECTORS_REGISTRY, getConnectorRuntimeState} from '../lib/connectorsRegistry';
import {detectNativeRuntime} from '../lib/capacitorBridge';
import {useSaraStore} from '../lib/store';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const HomeView: React.FC = () => {
  const {
    prefs,
    user,
    systemStatus,
    conversations,
    memories,
    websiteProjects,
    blenderProjects,
    researchReports,
    ggufModels,
    setNav,
    setActiveConversationId,
    setActiveWebsiteProjectId,
    openBlenderProjectInStudio,
    openSettings,
    launchQuickCommand,
    openLiveVoiceInChat,
  } = useSaraStore();

  const [quickInput, setQuickInput] = useState('');
  const nativeRuntime = useMemo(() => detectNativeRuntime(), []);

  const connectedCount = useMemo(() => {
    return CONNECTORS_REGISTRY.filter(
      (c) =>
        getConnectorRuntimeState(c, {
          userSignedIn: Boolean(user),
          systemStatus,
          ggufCount: ggufModels.length,
          nativeAndroidRuntime: nativeRuntime.hasNativeGgufPlugin,
        }).connected
    ).length;
  }, [ggufModels.length, nativeRuntime.hasNativeGgufPlugin, systemStatus, user]);

  const approvedMemoryCount = useMemo(
    () => memories.filter((m) => m.approved).length,
    [memories]
  );

  const recentActivity = useMemo(() => {
    const items: Array<{
      id: string;
      kind: string;
      title: string;
      timestamp: number;
      onOpen: () => void;
    }> = [];

    websiteProjects.slice(0, 2).forEach((w) =>
      items.push({
        id: w.id,
        kind: 'Website',
        title: w.projectName,
        timestamp: w.updatedAt,
        onOpen: () => {
          setActiveWebsiteProjectId(w.id);
          setNav('chat');
        },
      })
    );

    blenderProjects.slice(0, 2).forEach((b) =>
      items.push({
        id: b.id,
        kind: '3D Project',
        title: b.title,
        timestamp: b.updatedAt,
        onOpen: () => openBlenderProjectInStudio(b.id),
      })
    );

    researchReports.slice(0, 2).forEach((r) =>
      items.push({
        id: r.id,
        kind: 'Research',
        title: r.query,
        timestamp: r.createdAt,
        onOpen: () => launchQuickCommand(r.query, 'research'),
      })
    );

    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  }, [
    blenderProjects,
    launchQuickCommand,
    openBlenderProjectInStudio,
    researchReports,
    setActiveWebsiteProjectId,
    setNav,
    websiteProjects,
  ]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    launchQuickCommand(quickInput.trim(), 'chat');
    setQuickInput('');
  };

  return (
    <div className="min-h-full flex flex-col justify-between bg-[#090B10]">
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-8 pt-8 sm:pt-14 pb-12 space-y-12">
        {/* Centered Minimal SARA Hero */}
        <section className="flex flex-col items-center text-center space-y-6">
          <SaraOrbCanvas state="idle" size={168} />

          <div className="space-y-2 max-w-xl">
            <h1 className="text-3xl sm:text-4xl font-display font-semibold tracking-tight text-white">
              {getGreeting()}, {prefs.displayName || 'Ansh'}
            </h1>
            <p className="text-[15px] text-slate-400 leading-relaxed">
              SARA HLM — your Human Learning Machine by Large Technology. Ask
              anything, build a website, research the web, or open 3D Studio.
            </p>
          </div>

          {/* ChatGPT-Style Quick Chat Entry */}
          <form
            onSubmit={handleQuickSubmit}
            className="w-full max-w-2xl sara-composer rounded-2xl p-2 flex items-center gap-2"
          >
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="Ask SARA anything in Hinglish, Hindi, or English..."
              className="flex-1 bg-transparent px-3.5 py-2.5 text-[15px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={openLiveVoiceInChat}
              className="p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
              title="Start Live Voice conversation"
              aria-label="Start Live Voice"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="submit"
              disabled={!quickInput.trim()}
              className="w-9 h-9 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-white/[0.08] disabled:text-slate-500 text-white flex items-center justify-center transition-colors shrink-0"
              aria-label="Send message to SARA"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </form>

          {/* Clean Quick Action Shortcuts (4 balanced actions, no card clutter) */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={openLiveVoiceInChat}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#10131C] hover:bg-[#161B28] hover:border-white/[0.15] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5 text-blue-400" />
              Live Voice
            </button>
            <button
              type="button"
              onClick={() => launchQuickCommand('', 'research')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#10131C] hover:bg-[#161B28] hover:border-white/[0.15] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-blue-400" />
              Web Research
            </button>
            <button
              type="button"
              onClick={() => launchQuickCommand('', 'website')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#10131C] hover:bg-[#161B28] hover:border-white/[0.15] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5 text-violet-400" />
              Website Builder
            </button>
            <button
              type="button"
              onClick={() => setNav('studio3d')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#10131C] hover:bg-[#161B28] hover:border-white/[0.15] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <Box className="w-3.5 h-3.5 text-blue-400" />
              3D Studio
            </button>
          </div>

          {/* Unboxed Minimal Status & Model Line */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-400 pt-1 tabular-nums">
            <button
              type="button"
              onClick={() => openSettings('connectors')}
              className="hover:text-white transition-colors"
            >
              Model: <span className="text-slate-200 font-mono">{prefs.activeModel}</span>{' '}
              ({prefs.operatingMode})
            </button>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <button
              type="button"
              onClick={() => openSettings('hlm')}
              className="hover:text-white transition-colors"
            >
              <span className="text-slate-200">{approvedMemoryCount}</span> HLM
              memories
            </button>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <button
              type="button"
              onClick={() => openSettings('connectors')}
              className="hover:text-white transition-colors"
            >
              <span className="text-slate-200">{connectedCount}</span> active
              connectors
            </button>
          </div>
        </section>

        {/* Minimal Two-Column Continuity Section */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-white/[0.07]">
          {/* Recent Conversations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-200">
                Recent Conversations
              </h2>
              <button
                type="button"
                onClick={() => setNav('chat')}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
              >
                Open Chat
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {conversations.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">
                No conversations yet. Start typing above to begin your first
                session with SARA.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {conversations.slice(0, 5).map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setActiveConversationId(thread.id);
                      setNav('chat');
                    }}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] px-2 -mx-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MessageSquare className="w-4 h-4 text-slate-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate">
                          {thread.title}
                        </p>
                        {thread.lastMessagePreview && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {thread.lastMessagePreview}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                      {thread.messageCount}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Workspace Activity */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-200">
                Recent Creations & Research
              </h2>
              <button
                type="button"
                onClick={() => openSettings('hlm')}
                className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
              >
                HLM Memory
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {recentActivity.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">
                Websites you build, 3D Studio scripts, and grounded web research
                will appear here for quick access.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {recentActivity.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onOpen}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] px-2 -mx-2 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-200 truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.kind}
                      </p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
