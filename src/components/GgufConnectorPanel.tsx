import React, {useMemo, useRef, useState} from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  FolderOpen,
  Play,
  Smartphone,
  Square,
  Trash2,
} from 'lucide-react';
import {
  ANDROID_NATIVE_BRIDGE_SPEC,
  detectNativeRuntime,
} from '../lib/capacitorBridge';
import {formatBytes, inspectGgufFile} from '../lib/ggufParser';
import {useSaraStore} from '../lib/store';
import type {GgufModelRecord} from '../types/sara';

export const GgufConnectorPanel: React.FC = () => {
  const {
    ggufModels,
    addGgufModel,
    setSelectedGgufTarget,
    removeGgufModel,
    prefs,
    updatePrefs,
  } = useSaraStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [runtimeNotice, setRuntimeNotice] = useState<string | null>(null);
  const [diagModelId, setDiagModelId] = useState<string | null>(null);

  const nativeRuntime = useMemo(() => detectNativeRuntime(), []);

  const handleSelectGguf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setImportProgress(18);
    setImportStatus(`Reading binary GGUF header from ${file.name}...`);
    setRuntimeNotice(null);

    try {
      setImportProgress(54);
      const record = await inspectGgufFile(file);
      setImportProgress(92);
      addGgufModel(record);
      if (record.validGgufHeader && ggufModels.length === 0) {
        setSelectedGgufTarget(record.id);
      }
      setImportProgress(100);
      setImportStatus(
        record.validGgufHeader
          ? `Verified GGUF v${record.ggufVersion} header (${record.architecture} · ${record.quantization}).`
          : `Inspection complete: ${record.compatibilityNotes}`
      );
    } catch (err) {
      setImportStatus(
        err instanceof Error ? err.message : 'Failed to inspect GGUF file.'
      );
    } finally {
      setTimeout(() => {
        setImporting(false);
        setImportProgress(0);
      }, 350);
    }
  };

  const handleAttemptLoad = (model: GgufModelRecord) => {
    setSelectedGgufTarget(model.id);
    if (!nativeRuntime.hasNativeGgufPlugin) {
      setRuntimeNotice(
        `Selected "${model.displayName}" as your active offline target. Native GGUF weight loading requires the Capacitor Android APK with the C++/JNI llama.cpp plugin (${ANDROID_NATIVE_BRIDGE_SPEC.capacitorPluginName}) — browser mode inspects real binary headers only and never fakes local token generation.`
      );
      return;
    }
    setRuntimeNotice(
      `Dispatching ${model.fileName} to Capacitor ${ANDROID_NATIVE_BRIDGE_SPEC.capacitorPluginName}...`
    );
  };

  const handleUnload = (model: GgufModelRecord) => {
    if (model.isSelectedTarget) {
      setSelectedGgufTarget(null);
    }
    setRuntimeNotice(
      `Cleared "${model.displayName}" from the active local model slot.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1 max-w-xl">
          <h2 className="text-xl font-display font-semibold text-white">
            GGUF Connector
          </h2>
          <p className="text-sm text-slate-400">
            Inspect local GGUF models and bind offline Android inference while
            keeping SARA&apos;s Personality Core and HLM Memory independent of
            the underlying model.
          </p>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".gguf,.bin,application/octet-stream"
            onChange={handleSelectGguf}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-4 py-2 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4" />
            {importing ? 'Inspecting...' : 'Add / Select .gguf File'}
          </button>
        </div>
      </div>

      {/* Binary Inspection Progress Bar */}
      {(importing || importStatus) && (
        <div className="rounded-xl border border-white/[0.09] bg-[#10131C] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>{importStatus}</span>
            {importing && (
              <span className="font-mono tabular-nums text-blue-400">
                {importProgress}%
              </span>
            )}
          </div>
          {importing && (
            <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-[width] duration-200"
                style={{width: `${importProgress}%`}}
              />
            </div>
          )}
        </div>
      )}

      {/* Honest Runtime Status & Target Offline Architecture */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-blue-400 shrink-0" />
            <h3 className="text-sm font-display font-semibold text-white">
              Native Android C++/JNI Architecture
            </h3>
          </div>
          <span
            className={`text-xs font-mono ${
              nativeRuntime.hasNativeGgufPlugin
                ? 'text-emerald-400'
                : 'text-amber-300'
            }`}
          >
            {nativeRuntime.hasNativeGgufPlugin
              ? 'Capacitor JNI Active'
              : `Web Sandbox (${nativeRuntime.platform})`}
          </span>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          {nativeRuntime.summary}
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0D14] p-3">
            <p className="text-[11px] text-slate-500">Target Offline Model</p>
            <p className="font-mono text-slate-200 mt-0.5">
              {ANDROID_NATIVE_BRIDGE_SPEC.targetModel}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0D14] p-3">
            <p className="text-[11px] text-slate-500">Native Bridge Engine</p>
            <p className="font-mono text-slate-200 mt-0.5">
              {ANDROID_NATIVE_BRIDGE_SPEC.nativeEngine}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0D14] p-3">
            <p className="text-[11px] text-slate-500">Capacitor Plugin</p>
            <p className="font-mono text-slate-200 mt-0.5">
              {ANDROID_NATIVE_BRIDGE_SPEC.capacitorPluginName}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0D14] p-3">
            <p className="text-[11px] text-slate-500">Operating Mode</p>
            <div className="flex items-center justify-between mt-0.5">
              <span className="font-mono text-slate-200 capitalize">
                {prefs.operatingMode}
              </span>
              <button
                type="button"
                onClick={() =>
                  updatePrefs({
                    operatingMode:
                      prefs.operatingMode === 'online' ? 'offline' : 'online',
                  })
                }
                className="text-blue-400 hover:text-blue-300 text-[11px]"
              >
                Switch to {prefs.operatingMode === 'online' ? 'Offline' : 'Online'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {runtimeNotice && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/25 p-4 flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{runtimeNotice}</span>
        </div>
      )}

      {/* Inspected GGUF Models List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Inspected Local GGUF Models ({ggufModels.length})
          </h3>
        </div>

        {ggufModels.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#0C0F17] p-8 text-center space-y-3">
            <Cpu className="w-7 h-7 text-slate-500 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-200">
                No GGUF model files added yet
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Select any local <span className="font-mono">.gguf</span> file
                (such as{' '}
                <span className="font-mono">
                  LFM2.5-1.2B-Instruct-Q4_K_M.gguf
                </span>
                ) to parse its genuine binary GGUF v2/v3 header, quantization,
                tensor count, and RAM estimate.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {ggufModels.map((model) => {
              const showDiag = diagModelId === model.id;
              return (
                <div
                  key={model.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    model.isSelectedTarget
                      ? 'border-blue-500/35 bg-[#121726]'
                      : 'border-white/[0.08] bg-[#10131C]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-display font-semibold text-white truncate">
                          {model.displayName}
                        </h4>
                        {model.isSelectedTarget && (
                          <span className="text-xs font-medium text-blue-400">
                            · Active Offline Target
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-slate-400 tabular-nums">
                        {model.fileName} · {formatBytes(model.sizeBytes)} ·{' '}
                        {model.quantization} · ~{model.estimatedRamMb} MB RAM
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        model.validGgufHeader
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {model.validGgufHeader ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5" />
                      )}
                      {model.validGgufHeader
                        ? `GGUF v${model.ggufVersion}`
                        : 'Invalid Header'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {model.compatibilityNotes}
                  </p>

                  {/* Model Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.07]">
                    <button
                      type="button"
                      disabled={!model.validGgufHeader}
                      onClick={() => handleAttemptLoad(model)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      Load / Set Active
                    </button>

                    {model.isSelectedTarget && (
                      <button
                        type="button"
                        onClick={() => handleUnload(model)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        <Square className="w-3 h-3" />
                        Unload
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setDiagModelId(showDiag ? null : model.id)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-slate-300 hover:text-white whitespace-nowrap"
                    >
                      <Activity className="w-3 h-3" />
                      Diagnostics
                    </button>

                    <button
                      type="button"
                      onClick={() => removeGgufModel(model.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-400 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>

                  {showDiag && (
                    <div className="rounded-xl border border-white/[0.07] bg-[#090B10] p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                      <div>
                        <p className="text-[10px] text-slate-500">Architecture</p>
                        <p className="text-slate-200 mt-0.5">
                          {model.architecture}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Tensors</p>
                        <p className="text-slate-200 mt-0.5 tabular-nums">
                          {model.tensorCount ?? 'Unknown'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Context</p>
                        <p className="text-slate-200 mt-0.5 tabular-nums">
                          {model.contextLength ?? 'Unknown'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Layers</p>
                        <p className="text-slate-200 mt-0.5 tabular-nums">
                          {model.layerCount ?? 'Unknown'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
