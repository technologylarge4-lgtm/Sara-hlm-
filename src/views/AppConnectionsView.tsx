import React, {useMemo, useState} from 'react';
import {
  ArrowRight,
  Box,
  ChevronDown,
  ChevronUp,
  Cpu,
  GitBranch,
  Instagram,
  Plus,
  ShieldCheck,
  UserCheck,
  Youtube,
} from 'lucide-react';
import {detectNativeRuntime} from '../lib/capacitorBridge';
import {
  CONNECTORS_REGISTRY,
  getConnectorRuntimeState,
} from '../lib/connectorsRegistry';
import {useSaraStore} from '../lib/store';
import type {ConnectorDefinition} from '../types/sara';

function ConnectorBrandIcon({id}: {id: string}) {
  switch (id) {
    case 'google_account':
      return (
        <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-blue-300 shrink-0">
          <UserCheck className="w-5 h-5" />
        </div>
      );
    case 'youtube':
      return (
        <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/25 flex items-center justify-center text-rose-300 shrink-0">
          <Youtube className="w-5 h-5" />
        </div>
      );
    case 'instagram':
      return (
        <div className="w-10 h-10 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/25 flex items-center justify-center text-fuchsia-300 shrink-0">
          <Instagram className="w-5 h-5" />
        </div>
      );
    case 'blender':
      return (
        <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center text-amber-300 shrink-0">
          <Box className="w-5 h-5" />
        </div>
      );
    case 'github':
      return (
        <div className="w-10 h-10 rounded-xl bg-slate-500/15 border border-slate-400/25 flex items-center justify-center text-slate-200 shrink-0">
          <GitBranch className="w-5 h-5" />
        </div>
      );
    case 'gguf_local':
      return (
        <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300 shrink-0">
          <Cpu className="w-5 h-5" />
        </div>
      );
    default:
      return (
        <div className="w-10 h-10 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-slate-200 shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
      );
  }
}

export const AppConnectionsView: React.FC = () => {
  const {
    user,
    signIn,
    signOut,
    signingIn,
    systemStatus,
    ggufModels,
    setNav,
    openSettings,
  } = useSaraStore();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noticeId, setNoticeId] = useState<string | null>(null);
  const nativeRuntime = useMemo(() => detectNativeRuntime(), []);

  const featuredConnectors = useMemo(
    () => CONNECTORS_REGISTRY.filter((c) => c.featuredOnAppsPage),
    []
  );

  const handleAction = async (connector: ConnectorDefinition) => {
    setNoticeId(null);
    if (connector.id === 'google_account') {
      if (user) {
        await signOut();
      } else {
        await signIn();
      }
      return;
    }
    if (connector.id === 'gguf_local') {
      openSettings('gguf');
      return;
    }
    if (connector.id === 'blender') {
      setNav('studio3d');
      return;
    }
    setNoticeId(connector.id);
    setExpandedId(connector.id);
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-white">
            App Connections
          </h1>
          <p className="text-[15px] text-slate-400">
            Connect official accounts, developer tools, and local runtimes to
            SARA. Every integration uses explicit permissions and honest runtime
            status.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openSettings('connectors')}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add & Manage Connectors
        </button>
      </div>

      {/* Featured App Connection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {featuredConnectors.map((connector) => {
          const state = getConnectorRuntimeState(connector, {
            userSignedIn: Boolean(user),
            systemStatus,
            ggufCount: ggufModels.length,
            nativeAndroidRuntime: nativeRuntime.hasNativeGgufPlugin,
          });
          const expanded = expandedId === connector.id;
          const toneClass =
            state.tone === 'emerald'
              ? 'text-emerald-400'
              : state.tone === 'blue'
                ? 'text-blue-400'
                : state.tone === 'amber'
                  ? 'text-amber-300'
                  : 'text-slate-400';

          return (
            <div
              key={connector.id}
              className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 flex flex-col justify-between gap-4 hover:border-white/[0.14] transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ConnectorBrandIcon id={connector.id} />
                    <div className="min-w-0">
                      <h2 className="text-base font-display font-semibold text-white truncate">
                        {connector.name}
                      </h2>
                      <p className={`text-xs font-medium mt-0.5 ${toneClass}`}>
                        {state.statusLabel}
                        {connector.id === 'google_account' && user?.email
                          ? ` · ${user.email}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                    {connector.categoryLabel}
                  </span>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">
                  {connector.description}
                </p>

                {noticeId === connector.id && (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-950/25 p-3 text-xs text-amber-200 leading-relaxed">
                    {connector.setupNote} SARA never simulates third-party OAuth
                    tokens.
                  </div>
                )}

                {expanded && (
                  <div className="rounded-xl border border-white/[0.07] bg-[#0A0D14] p-3.5 space-y-2 text-xs">
                    <p className="font-medium text-slate-300">
                      Permission Scopes
                    </p>
                    <ul className="space-y-1 font-mono text-[11px] text-slate-400">
                      {connector.permissions.map((perm) => (
                        <li key={perm}>{perm}</li>
                      ))}
                    </ul>
                    <p className="text-slate-400 pt-1">{connector.setupNote}</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId(expanded ? null : connector.id)
                  }
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors whitespace-nowrap"
                >
                  Permissions
                  {expanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={
                    connector.id === 'google_account' && signingIn
                  }
                  onClick={() => handleAction(connector)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    state.connected && connector.id === 'google_account'
                      ? 'border border-white/[0.12] text-slate-200 hover:bg-white/[0.06]'
                      : state.canDirectToggle
                        ? 'bg-blue-600 hover:bg-blue-500 text-white'
                        : 'border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                  }`}
                >
                  {connector.id === 'google_account' && signingIn
                    ? 'Connecting...'
                    : state.actionLabel}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Direct Link to Full Connectors Marketplace */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-white">
            Looking for AI providers, Gmail, Google Drive, or Local Agents?
          </p>
          <p className="text-xs text-slate-400">
            Browse all {CONNECTORS_REGISTRY.length} connectors across AI
            Providers, Google, Social, Development, and Local categories in
            Settings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openSettings('connectors')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
        >
          Open Settings · Connectors
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
