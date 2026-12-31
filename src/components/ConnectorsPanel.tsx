import React, {useMemo, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {detectNativeRuntime} from '../lib/capacitorBridge';
import {
  CONNECTOR_CATEGORIES,
  CONNECTORS_REGISTRY,
  getConnectorRuntimeState,
} from '../lib/connectorsRegistry';
import {useSaraStore} from '../lib/store';
import type {ConnectorDefinition} from '../types/sara';

export const ConnectorsPanel: React.FC = () => {
  const {
    user,
    signIn,
    signOut,
    signingIn,
    systemStatus,
    refreshSystemStatus,
    prefs,
    updatePrefs,
    ggufModels,
    setNav,
    setSettingsTab,
  } = useSaraStore();

  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [setupInfoId, setSetupInfoId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const nativeRuntime = useMemo(() => detectNativeRuntime(), []);

  const enriched = useMemo(() => {
    return CONNECTORS_REGISTRY.map((connector) => ({
      connector,
      runtime: getConnectorRuntimeState(connector, {
        userSignedIn: Boolean(user),
        systemStatus,
        ggufCount: ggufModels.length,
        nativeAndroidRuntime: nativeRuntime.hasNativeGgufPlugin,
      }),
    }));
  }, [ggufModels.length, nativeRuntime.hasNativeGgufPlugin, systemStatus, user]);

  const connectedList = useMemo(
    () => enriched.filter((e) => e.runtime.connected),
    [enriched]
  );

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enriched.filter(({connector}) => {
      const catMatch =
        selectedCategory === 'all' || connector.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        connector.name.toLowerCase().includes(q) ||
        connector.shortDesc.toLowerCase().includes(q) ||
        connector.categoryLabel.toLowerCase().includes(q) ||
        (connector.envVarName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [enriched, searchQuery, selectedCategory]);

  const handleAction = async (connector: ConnectorDefinition) => {
    setSetupInfoId(null);

    if (connector.id === 'google_account') {
      if (user) {
        await signOut();
      } else {
        await signIn();
      }
      return;
    }

    if (connector.providerId) {
      const provider = systemStatus?.providers?.find(
        (p) => p.id === connector.providerId
      );
      const configured =
        connector.providerId === 'gemini'
          ? Boolean(systemStatus?.geminiConfigured)
          : Boolean(provider?.configured);
      if (configured) {
        const defaultModel =
          connector.providerId === 'gemini'
            ? 'gemini-4-hydrogen'
            : provider?.defaultModel || prefs.activeModel;
        await updatePrefs({
          activeProvider: connector.providerId,
          activeModel: defaultModel,
          operatingMode: 'online',
        });
        return;
      }
      setSetupInfoId(connector.id);
      setExpandedId(connector.id);
      return;
    }

    if (connector.id === 'gguf_local') {
      setDiscoveryOpen(false);
      setSettingsTab('gguf');
      return;
    }

    if (connector.id === 'blender') {
      setDiscoveryOpen(false);
      setNav('studio3d');
      return;
    }

    if (connector.id === 'computer_agent') {
      setDiscoveryOpen(false);
      setSettingsTab('devices');
      return;
    }

    setSetupInfoId(connector.id);
    setExpandedId(connector.id);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshSystemStatus();
    setRefreshing(false);
  };

  const renderConnectorRow = (
    connector: ConnectorDefinition,
    runtime: ReturnType<typeof getConnectorRuntimeState>
  ) => {
    const isActiveProvider =
      Boolean(connector.providerId) &&
      prefs.activeProvider === connector.providerId &&
      runtime.connected;
    const expanded = expandedId === connector.id;
    const toneClass =
      runtime.tone === 'emerald'
        ? 'text-emerald-400'
        : runtime.tone === 'blue'
          ? 'text-blue-400'
          : runtime.tone === 'amber'
            ? 'text-amber-300'
            : 'text-slate-400';

    return (
      <div
        key={connector.id}
        className="rounded-xl border border-white/[0.08] bg-[#10131C] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-display font-semibold text-white">
                {connector.name}
              </h3>
              <span className="text-xs text-slate-500">
                · {connector.categoryLabel}
              </span>
              <span className={`text-xs font-medium ${toneClass}`}>
                · {isActiveProvider ? 'Active Brain' : runtime.statusLabel}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {connector.shortDesc}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setExpandedId(expanded ? null : connector.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-xs text-slate-400 hover:text-white transition-colors whitespace-nowrap"
            >
              Details
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {isActiveProvider ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 whitespace-nowrap">
                <Check className="w-3.5 h-3.5" />
                Active
              </span>
            ) : (
              <button
                type="button"
                disabled={
                  (connector.id === 'google_account' && signingIn) ||
                  connector.id === 'local_files'
                }
                onClick={() => handleAction(connector)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                  runtime.connected && connector.id === 'google_account'
                    ? 'border border-white/[0.12] text-slate-200 hover:bg-white/[0.06]'
                    : runtime.canDirectToggle
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                {connector.id === 'google_account' && signingIn
                  ? 'Connecting...'
                  : runtime.actionLabel}
              </button>
            )}
          </div>
        </div>

        {setupInfoId === connector.id && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-950/25 px-3 py-2.5 text-xs text-amber-200 leading-relaxed">
            {connector.setupNote}
            {connector.envVarName ? (
              <span className="block mt-1 font-mono text-[11px] text-amber-100">
                Server secret: {connector.envVarName}
              </span>
            ) : null}
          </div>
        )}

        {expanded && (
          <div className="rounded-lg border border-white/[0.07] bg-[#090B10] p-3 space-y-2 text-xs">
            <p className="text-slate-300 leading-relaxed">
              {connector.description}
            </p>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500 mb-1">
                Permissions / Scopes
              </p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-slate-400">
                {connector.permissions.map((perm) => (
                  <span key={perm}>{perm}</span>
                ))}
              </div>
            </div>
            <p className="text-slate-400 pt-1 border-t border-white/[0.06]">
              Setup: {connector.setupNote}
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Prominent + Add Connector Action */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1 max-w-xl">
          <h2 className="text-xl font-display font-semibold text-white">
            Connectors
          </h2>
          <p className="text-sm text-slate-400">
            Central marketplace for AI providers, Google services, social APIs,
            developer tools, and local runtimes.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#10131C] hover:bg-white/[0.05] px-3 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            Refresh Status
          </button>

          <button
            type="button"
            onClick={() => setDiscoveryOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Connector
          </button>
        </div>
      </div>

      {/* Connected Summary */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Connected & Ready ({connectedList.length})
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {CONNECTORS_REGISTRY.length} total connectors
          </span>
        </div>

        <div className="space-y-2.5">
          {connectedList.map(({connector, runtime}) =>
            renderConnectorRow(connector, runtime)
          )}
        </div>
      </div>

      {/* Browse All Connectors Inline */}
      <div className="space-y-4 pt-4 border-t border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            All Connectors
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search connectors..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#0A0D14] pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CONNECTOR_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === cat.id
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/35'
                  : 'border border-white/[0.08] bg-[#10131C] text-slate-400 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {filteredList.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No connectors match "{searchQuery}".
            </p>
          ) : (
            filteredList.map(({connector, runtime}) =>
              renderConnectorRow(connector, runtime)
            )
          )}
        </div>
      </div>

      {/* + Add Connector Discovery Modal */}
      {discoveryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-3xl max-h-[86vh] rounded-2xl border border-white/[0.12] bg-[#0C0F17] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-semibold text-base text-white">
                  Add Connector
                </h3>
                <p className="text-xs text-slate-400">
                  Discover official AI providers, Google apps, social APIs, dev
                  tools, and local GGUF/device bridges.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiscoveryOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
                aria-label="Close connector discovery"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-white/[0.07] space-y-3 bg-[#090B10]">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search OpenAI, Claude, Gmail, YouTube, Blender, GGUF..."
                  className="w-full rounded-xl border border-white/[0.1] bg-[#121622] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CONNECTOR_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedCategory === cat.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/[0.04] text-slate-400 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {filteredList.map(({connector, runtime}) =>
                renderConnectorRow(connector, runtime)
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
