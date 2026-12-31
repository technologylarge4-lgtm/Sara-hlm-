import {apiFetch} from '../lib/api';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Activity,
  Box,
  Brain,
  CheckCircle2,
  Cpu,
  Globe,
  HardDrive,
  Link2,
  Mic,
  RefreshCw,
  Shield,
  Wifi,
} from 'lucide-react';
import {testFirestoreConnection} from '../lib/cloud';
import {useSaraStore} from '../lib/store';

interface DiagnosticsApiPayload {
  checkedAt: string;
  uptimeSeconds: number;
  serverMemoryMb: number;
  configuredProvidersCount: number;
  totalProvidersCount: number;
  status: {
    platform: string;
    nodeVersion: string;
    geminiConfigured: boolean;
    elevenLabsConfigured: boolean;
    blenderBinaryDetected: boolean;
    blenderAgentConfigured: boolean;
    computerAgentConfigured: boolean;
    androidBridgeAvailable: boolean;
    providers: Array<{
      id: string;
      name: string;
      configured: boolean;
      defaultModel: string;
    }>;
  };
}

function estimateLocalStorageKb(): number {
  try {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sara_hlm_')) {
        const val = localStorage.getItem(key) || '';
        bytes += (key.length + val.length) * 2;
      }
    }
    return Math.round((bytes / 1024) * 10) / 10;
  } catch {
    return 0;
  }
}

export const DiagnosticsView: React.FC = () => {
  const {
    user,
    firestoreConnected,
    prefs,
    memories,
    knowledgeSources,
    ggufModels,
    blenderProjects,
    researchReports,
    automationLogs,
    refreshSystemStatus,
  } = useSaraStore();

  const [probing, setProbing] = useState(false);
  const [apiDiag, setApiDiag] = useState<DiagnosticsApiPayload | null>(null);
  const [apiLatencyMs, setApiLatencyMs] = useState<number | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [fsProbeOk, setFsProbeOk] = useState<boolean>(firestoreConnected);
  const [fsProbeError, setFsProbeError] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean>(navigator.onLine);

  const webglSupported = useMemo(() => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }, []);

  const speechRecSupported = useMemo(() => {
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  const runProbe = useCallback(async () => {
    setProbing(true);
    setApiError(null);
    setFsProbeError(null);
    setOnline(navigator.onLine);

    const t0 = performance.now();
    try {
      const res = await apiFetch('/api/diagnostics');
      const elapsed = Math.round(performance.now() - t0);
      setApiLatencyMs(elapsed);
      if (!res.ok) {
        throw new Error(`Diagnostics endpoint returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as DiagnosticsApiPayload;
      setApiDiag(data);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to reach /api/diagnostics'
      );
    }

    try {
      const fsRes = await testFirestoreConnection();
      setFsProbeOk(fsRes.reachable);
      if (!fsRes.reachable && fsRes.message) {
        setFsProbeError(fsRes.message);
      }
    } catch (err) {
      setFsProbeOk(false);
      setFsProbeError(
        err instanceof Error ? err.message : 'Firestore probe failed'
      );
    }

    await refreshSystemStatus();
    setProbing(false);
  }, [refreshSystemStatus]);

  useEffect(() => {
    runProbe();
  }, [runProbe]);

  const localCacheKb = useMemo(() => estimateLocalStorageKb(), [
    memories.length,
    knowledgeSources.length,
    blenderProjects.length,
    researchReports.length,
  ]);

  const cards = [
    {
      icon: Activity,
      title: 'Backend Server & API Health',
      status: apiDiag?.checkedAt
        ? 'Healthy'
        : apiError
          ? 'Unreachable'
          : 'Checking',
      tone: apiDiag?.checkedAt ? 'emerald' : 'amber',
      rows: [
        ['Endpoint', '/api/diagnostics'],
        [
          'Round-Trip Latency',
          apiLatencyMs !== null ? `${apiLatencyMs} ms` : '—',
        ],
        ['Server Uptime', apiDiag ? `${apiDiag.uptimeSeconds}s` : '—'],
        [
          'Runtime / RSS',
          apiDiag
            ? `${apiDiag.status.nodeVersion} · ${apiDiag.serverMemoryMb} MB`
            : '—',
        ],
      ],
    },
    {
      icon: Cpu,
      title: 'AI Provider & Active Brain',
      status: apiDiag?.status.geminiConfigured
        ? 'Gemini Ready'
        : 'Key Required',
      tone: apiDiag?.status.geminiConfigured ? 'emerald' : 'amber',
      rows: [
        ['Operating Mode', prefs.operatingMode],
        ['Active Provider', prefs.activeProvider],
        ['Active Model', prefs.activeModel],
        [
          'Configured Cloud Providers',
          String(
            (apiDiag?.status.providers || []).filter((p) => p.configured).length
          ),
        ],
      ],
    },
    {
      icon: HardDrive,
      title: 'Local GGUF Runtime',
      status: 'Not Attached (Web Sandbox)',
      tone: 'amber',
      rows: [
        ['Binary Header Parser', 'Active (GGUF v2/v3)'],
        ['Inspected Local Files', `${ggufModels.length} registered`],
        ['Native Inference Engine', 'Requires Android JNI / llama.cpp'],
        ['Target Local Model', 'LFM2.5-1.2B-Instruct'],
      ],
    },
    {
      icon: Brain,
      title: 'HLM Memory & Firestore',
      status: fsProbeOk ? 'Connected' : 'Local Cache Only',
      tone: fsProbeOk ? 'emerald' : 'amber',
      rows: [
        ['Firestore Reachability', fsProbeOk ? 'Reachable' : 'Unavailable'],
        ['Google Auth', user ? user.email || 'Signed In' : 'Not Signed In'],
        [
          'HLM Memories',
          `${memories.filter((m) => m.approved).length} active / ${memories.length} total`,
        ],
        [
          'Knowledge Files',
          `${knowledgeSources.filter((k) => k.enabled).length} enabled / ${knowledgeSources.length} total`,
        ],
      ],
    },
    {
      icon: Mic,
      title: 'Voice Engine & Speech I/O',
      status: apiDiag?.status.elevenLabsConfigured
        ? 'ElevenLabs Ready'
        : 'ElevenLabs Key Missing',
      tone: apiDiag?.status.elevenLabsConfigured ? 'emerald' : 'amber',
      rows: [
        [
          'ElevenLabs Server Secret',
          apiDiag?.status.elevenLabsConfigured ? 'Configured' : 'Not set',
        ],
        [
          'Browser Speech Input',
          speechRecSupported ? 'Supported' : 'Unavailable',
        ],
        ['Silent Browser TTS Fallback', 'Disabled by design'],
      ],
    },
    {
      icon: Globe,
      title: 'Web Research Grounding',
      status: apiDiag?.status.geminiConfigured
        ? 'Google Search Ready'
        : 'Requires Gemini Key',
      tone: apiDiag?.status.geminiConfigured ? 'emerald' : 'amber',
      rows: [
        ['Grounding Tool', 'Gemini googleSearch'],
        ['Saved Reports', `${researchReports.length} stored`],
        ['Offline Behavior', 'Explicitly blocked when Offline'],
      ],
    },
    {
      icon: Box,
      title: 'Blender 3D Execution Bridge',
      status:
        apiDiag?.status.blenderBinaryDetected ||
        apiDiag?.status.blenderAgentConfigured
          ? 'Connected'
          : 'Script Preparation Mode',
      tone:
        apiDiag?.status.blenderBinaryDetected ||
        apiDiag?.status.blenderAgentConfigured
          ? 'emerald'
          : 'amber',
      rows: [
        [
          'Local Blender Binary',
          apiDiag?.status.blenderBinaryDetected ? 'Detected' : 'Not installed',
        ],
        [
          'Remote Blender Agent',
          apiDiag?.status.blenderAgentConfigured
            ? 'Configured'
            : 'Not configured',
        ],
        ['Three.js GLB/OBJ Inspector', webglSupported ? 'WebGL Ready' : 'Fallback'],
        ['Saved 3D Blueprints', `${blenderProjects.length} projects`],
      ],
    },
    {
      icon: Shield,
      title: 'Device Control & Bridges',
      status: 'Web Boundary Enforced',
      tone: 'amber',
      rows: [
        [
          'Android Capacitor Bridge',
          apiDiag?.status.androidBridgeAvailable ? 'Active' : 'Not packaged',
        ],
        [
          'Computer Agent URL',
          apiDiag?.status.computerAgentConfigured
            ? 'Configured'
            : 'Not paired',
        ],
        ['Audit Log Entries', `${automationLogs.length} recorded`],
      ],
    },
    {
      icon: Link2,
      title: 'Connected Apps & OAuth',
      status: user ? 'Google Account Active' : 'No OAuth Active',
      tone: user ? 'emerald' : 'amber',
      rows: [
        ['Google Account (Firebase)', user ? 'Connected' : 'Not signed in'],
        ['Gmail / Drive / Calendar', 'Not connected (OAuth setup needed)'],
        ['YouTube / Instagram', 'Not connected (OAuth setup needed)'],
      ],
    },
    {
      icon: Wifi,
      title: 'Client Environment & Storage',
      status: online ? 'Browser Online' : 'Browser Offline',
      tone: online ? 'emerald' : 'amber',
      rows: [
        ['Navigator Network', online ? 'Online' : 'Offline'],
        ['WebGL 3D Support', webglSupported ? 'Enabled' : 'Unavailable'],
        ['Local Cache Size', `${localCacheKb} KB`],
      ],
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-8 pb-24 lg:pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold text-white">
            System Diagnostics
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Live verification of SARA HLM backend APIs, Firestore reachability, AI provider secrets, local GGUF boundaries, Blender execution bridge, and browser capabilities.
          </p>
        </div>

        <button
          type="button"
          onClick={runProbe}
          disabled={probing}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
          {probing ? 'Running Probes...' : 'Run Live Diagnostics'}
        </button>
      </div>

      {(apiError || fsProbeError) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-4 py-3 text-xs text-amber-200 space-y-1">
          {apiError && <p>Backend Probe: {apiError}</p>}
          {fsProbeError && <p>Firestore Probe: {fsProbeError}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="w-4 h-4 text-blue-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-white truncate">
                    {card.title}
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-mono shrink-0 ${
                    card.tone === 'emerald'
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }`}
                >
                  {card.tone === 'emerald' && (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {card.status}
                </span>
              </div>

              <div className="divide-y divide-white/[0.06] text-xs">
                {card.rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-slate-400">{label}</span>
                    <span className="text-slate-200 font-mono text-right truncate max-w-[60%] tabular-nums">
                      {value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
