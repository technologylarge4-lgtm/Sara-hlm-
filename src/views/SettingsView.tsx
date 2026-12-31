import {apiFetch} from '../lib/api';
import React, {useState} from 'react';
import {
  Activity,
  Brain,
  Cpu,
  Database,
  Download,
  Globe,
  Link2,
  Lock,
  Palette,
  Shield,
  Sliders,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {ConnectorsPanel} from '../components/ConnectorsPanel';
import {GgufConnectorPanel} from '../components/GgufConnectorPanel';
import {useSaraStore} from '../lib/store';
import type {
  LanguagePreference,
  PlayfulnessLevel,
  SettingsTab,
} from '../types/sara';
import {DeviceControlView} from './DeviceControlView';
import {DiagnosticsView} from './DiagnosticsView';
import {HlmCenterView} from './HlmCenterView';

const SETTINGS_NAV: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'general', label: 'General', icon: Sliders},
  {id: 'appearance', label: 'Appearance', icon: Palette},
  {id: 'language', label: 'Language', icon: Globe},
  {id: 'personality', label: 'SARA Personality', icon: Sparkles},
  {id: 'hlm', label: 'HLM Memory', icon: Brain},
  {id: 'connectors', label: 'Connectors', icon: Link2},
  {id: 'gguf', label: 'GGUF Connector', icon: Cpu},
  {id: 'voice', label: 'Voice & ElevenLabs', icon: Volume2},
  {id: 'devices', label: 'Device Permissions', icon: Shield},
  {id: 'privacy', label: 'Privacy & Security', icon: Lock},
  {id: 'storage', label: 'Storage', icon: Database},
  {id: 'diagnostics', label: 'Diagnostics', icon: Activity},
];

export const SettingsView: React.FC = () => {
  const {
    settingsTab,
    setSettingsTab,
    prefs,
    updatePrefs,
    uiSettings,
    updateUiSettings,
    user,
    signIn,
    signOut,
    signingIn,
    firestoreConnected,
    systemStatus,
    conversations,
    memories,
    knowledgeSources,
    websiteProjects,
    blenderProjects,
    researchReports,
    ggufModels,
  } = useSaraStore();

  const [displayNameDraft, setDisplayNameDraft] = useState(prefs.displayName);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [voiceTestState, setVoiceTestState] = useState<string | null>(null);
  const [testingVoice, setTestingVoice] = useState(false);

  const flashSaved = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(null), 2200);
  };

  const handleTestElevenLabs = async () => {
    setTestingVoice(true);
    setVoiceTestState(null);
    try {
      const res = await apiFetch('/api/voice/speak', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          text: 'Namaste! Main SARA hoon, Large Technology se. ElevenLabs voice ready hai.',
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setVoiceTestState(
          err.error ||
            'ElevenLabs is not configured. Add ELEVENLABS_API_KEY in server secrets.'
        );
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      setVoiceTestState('Played live ElevenLabs voice sample.');
    } catch (err) {
      setVoiceTestState(
        err instanceof Error ? err.message : 'ElevenLabs test failed.'
      );
    } finally {
      setTestingVoice(false);
    }
  };

  const handleExportWorkspaceJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'SARA HLM — Large Technology',
      prefs,
      memories,
      knowledgeSources,
      conversations,
      websiteProjects,
      blenderProjects,
      researchReports,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sara-hlm-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderPanel = () => {
    switch (settingsTab) {
      case 'general':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                General
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Manage your profile, cloud sync account, and operating mode.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">
                  How SARA should address you
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={displayNameDraft}
                    onChange={(e) => setDisplayNameDraft(e.target.value)}
                    className="flex-1 rounded-xl border border-white/[0.1] bg-[#090B10] px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await updatePrefs({
                        displayName: displayNameDraft.trim() || 'Ansh',
                      });
                      flashSaved('Display name updated.');
                    }}
                    className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">
                    Operating Mode
                  </p>
                  <p className="text-xs text-slate-400">
                    Online uses configured cloud APIs; Offline requires a paired
                    native Android GGUF runtime.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-white/[0.1] bg-[#090B10] p-1">
                  {(['online', 'offline'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updatePrefs({operatingMode: m})}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                        prefs.operatingMode === m
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-white">
                  Google Account & Cloud Sync
                </p>
                <p className="text-xs text-slate-400">
                  {user
                    ? `Signed in as ${user.email || user.displayName} · Cloud ${
                        firestoreConnected ? 'connected' : 'checking'
                      }`
                    : 'Sign in with Google to sync HLM memories, chats, and projects across devices.'}
                </p>
              </div>
              {user ? (
                <button
                  type="button"
                  onClick={signOut}
                  className="rounded-xl border border-white/[0.12] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                >
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={signIn}
                  className="rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
                >
                  {signingIn ? 'Signing in...' : 'Sign in with Google'}
                </button>
              )}
            </div>
          </div>
        );

      case 'appearance':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                Appearance
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                SARA uses a minimal obsidian and deep graphite interface with
                subtle blue-violet illumination.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">
                    AI Orb Visual Intensity
                  </p>
                  <p className="text-xs text-slate-400">
                    Adjust ambient glow intensity on the SARA Home and Live
                    Voice orb.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-white/[0.1] bg-[#090B10] p-1">
                  {(['minimal', 'subtle', 'vivid'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => updateUiSettings({auraIntensity: level})}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                        uiSettings.auraIntensity === level
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );

      case 'language':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                Language
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Configure SARA&apos;s conversational language and microphone
                speech recognition locale.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-medium text-white">
                  Conversation Language Style
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      {id: 'auto', label: 'Auto Match'},
                      {id: 'hinglish', label: 'Hinglish'},
                      {id: 'english', label: 'English'},
                      {id: 'hindi', label: 'Hindi'},
                    ] as Array<{id: LanguagePreference; label: string}>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updatePrefs({languagePreference: opt.id})
                      }
                      className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                        prefs.languagePreference === opt.id
                          ? 'border-blue-500/45 bg-blue-600/20 text-white'
                          : 'border-white/[0.08] bg-[#090B10] text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.07] space-y-2">
                <p className="text-sm font-medium text-white">
                  Speech Recognition Locale
                </p>
                <select
                  value={uiSettings.voiceLocale}
                  onChange={(e) =>
                    updateUiSettings({
                      voiceLocale: e.target.value as
                        | 'en-IN'
                        | 'hi-IN'
                        | 'en-US',
                    })
                  }
                  className="rounded-xl border border-white/[0.1] bg-[#090B10] px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="en-IN">English / Hinglish (India)</option>
                  <option value="hi-IN">Hindi (India)</option>
                  <option value="en-US">English (US)</option>
                </select>
              </div>
            </div>
          </div>
        );

      case 'personality':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                SARA Personality
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                SARA&apos;s Personality Core stays permanent and consistent
                across Gemini, OpenAI, Claude, and local GGUF models.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase tracking-wider text-blue-400">
                  Locked Core Identity
                </p>
                <p className="text-sm text-slate-200 leading-relaxed">
                  <strong>SARA HLM</strong> (Human Learning Machine) —
                  developed by <strong>Large Technology</strong>, founded by{' '}
                  <strong>Ansh Shiva</strong>. Honest AI identity, empathetic
                  communication, natural Hindi/Hinglish/English flow, and
                  contextual humor when the moment fits.
                </p>
              </div>

              <div className="pt-4 border-t border-white/[0.07] space-y-2.5">
                <p className="text-sm font-medium text-white">
                  Humor & Playfulness Tone
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'subtle',
                        label: 'Subtle',
                        desc: 'Warm, grounded, minimal teasing',
                      },
                      {
                        id: 'balanced',
                        label: 'Balanced',
                        desc: 'Natural banter & serious when needed',
                      },
                      {
                        id: 'expressive',
                        label: 'Expressive',
                        desc: 'Playful Hinglish wit & high energy',
                      },
                    ] as Array<{
                      id: PlayfulnessLevel;
                      label: string;
                      desc: string;
                    }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePrefs({playfulnessLevel: opt.id})}
                      className={`rounded-xl border p-3.5 text-left transition-colors ${
                        prefs.playfulnessLevel === opt.id
                          ? 'border-blue-500/45 bg-blue-600/18 text-white'
                          : 'border-white/[0.08] bg-[#090B10] text-slate-300 hover:border-white/[0.16]'
                      }`}
                    >
                      <p className="text-sm font-medium">{opt.label}</p>
                      <p className="text-xs text-slate-400 mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.07] flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    Propose HLM Memories After Conversations
                  </p>
                  <p className="text-xs text-slate-400">
                    SARA asks for your approval before saving preferences or
                    facts learned during chat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updatePrefs({
                      autoExtractMemories: !prefs.autoExtractMemories,
                    })
                  }
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    prefs.autoExtractMemories
                      ? 'bg-blue-600 text-white'
                      : 'border border-white/[0.12] text-slate-400'
                  }`}
                >
                  {prefs.autoExtractMemories ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          </div>
        );

      case 'hlm':
        return (
          <div className="-mx-2 sm:-mx-4">
            <HlmCenterView />
          </div>
        );

      case 'connectors':
        return <ConnectorsPanel />;

      case 'gguf':
        return <GgufConnectorPanel />;

      case 'voice':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                Voice & ElevenLabs
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                SARA uses server-side ElevenLabs multilingual v2 speech
                synthesis and never silently falls back to robotic browser TTS.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">
                    ElevenLabs Server Proxy
                  </p>
                  <p
                    className={`text-xs font-mono mt-0.5 ${
                      systemStatus?.elevenLabsConfigured
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {systemStatus?.elevenLabsConfigured
                      ? 'ELEVENLABS_API_KEY configured on server'
                      : 'ELEVENLABS_API_KEY not set in server Secrets'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={testingVoice}
                  onClick={handleTestElevenLabs}
                  className="rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
                >
                  {testingVoice ? 'Testing...' : 'Test Voice Sample'}
                </button>
              </div>

              {voiceTestState && (
                <p className="text-xs text-slate-300 rounded-xl border border-white/[0.08] bg-[#090B10] px-3.5 py-2.5">
                  {voiceTestState}
                </p>
              )}

              <div className="pt-4 border-t border-white/[0.07] flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">
                    Continuous Live Listening
                  </p>
                  <p className="text-xs text-slate-400">
                    Automatically resume listening after SARA finishes speaking
                    in Live Voice Mode.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateUiSettings({
                      continuousVoice: !uiSettings.continuousVoice,
                    })
                  }
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    uiSettings.continuousVoice
                      ? 'bg-blue-600 text-white'
                      : 'border border-white/[0.12] text-slate-400'
                  }`}
                >
                  {uiSettings.continuousVoice ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </div>
        );

      case 'devices':
        return (
          <div className="-mx-2 sm:-mx-4">
            <DeviceControlView />
          </div>
        );

      case 'privacy':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                Privacy & Security
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Built around explicit user approval, server-side secret
                isolation, and owner-only database rules.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 space-y-4 text-sm text-slate-300">
              <div className="space-y-1">
                <p className="font-medium text-white">
                  Zero API Keys in Client Storage
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Gemini, ElevenLabs, and optional cloud provider keys live
                  exclusively in server environment secrets and are never
                  exposed to the browser.
                </p>
              </div>

              <div className="pt-3 border-t border-white/[0.07] space-y-1">
                <p className="font-medium text-white">
                  Owner-Only Database Security
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Row level security lets each signed-in user read and change only their own data.
                </p>
              </div>

              <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-white">
                    Require Confirmation Before Sensitive Device Actions
                  </p>
                  <p className="text-xs text-slate-400">
                    Always prompt before triggering external OS intents or
                    paired computer agent actions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateUiSettings({
                      confirmSensitiveActions:
                        !uiSettings.confirmSensitiveActions,
                    })
                  }
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    uiSettings.confirmSensitiveActions
                      ? 'bg-blue-600 text-white'
                      : 'border border-white/[0.12] text-slate-400'
                  }`}
                >
                  {uiSettings.confirmSensitiveActions ? 'Required' : 'Off'}
                </button>
              </div>
            </div>
          </div>
        );

      case 'storage':
        return (
          <div className="space-y-6">
            <div className="border-b border-white/[0.08] pb-4">
              <h2 className="text-xl font-display font-semibold text-white">
                Storage
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Inspect your local & cloud-synced records and export a complete
                JSON backup.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 tabular-nums">
              {[
                {label: 'Conversations', count: conversations.length},
                {label: 'HLM Memories', count: memories.length},
                {label: 'Knowledge Docs', count: knowledgeSources.length},
                {label: 'Websites Built', count: websiteProjects.length},
                {label: '3D Projects', count: blenderProjects.length},
                {label: 'GGUF Records', count: ggufModels.length},
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/[0.08] bg-[#10131C] p-4"
                >
                  <p className="text-xs text-slate-400">{stat.label}</p>
                  <p className="text-2xl font-display font-semibold text-white mt-1">
                    {stat.count}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#10131C] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">
                  Export Full SARA HLM Workspace Backup
                </p>
                <p className="text-xs text-slate-400">
                  Downloads conversations, HLM memories, generated websites, and
                  3D scripts as JSON.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportWorkspaceJson}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
            </div>
          </div>
        );

      case 'diagnostics':
        return (
          <div className="-mx-2 sm:-mx-4">
            <DiagnosticsView />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      <div className="flex flex-col md:flex-row gap-6 lg:gap-10">
        {/* Left Settings Navigation Column */}
        <aside className="md:w-56 shrink-0">
          <div className="mb-4 hidden md:block">
            <h1 className="text-lg font-display font-semibold text-white">
              Settings
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              SARA HLM Configuration
            </p>
          </div>

          {/* Mobile Horizontal Scroll Tabs */}
          <div className="flex md:hidden overflow-x-auto gap-1.5 pb-2 -mx-1 px-1">
            {SETTINGS_NAV.map((item) => {
              const Icon = item.icon;
              const active = settingsTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSettingsTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600/20 text-white border border-blue-500/35'
                      : 'border border-white/[0.08] bg-[#10131C] text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Desktop Vertical Settings Rail */}
          <nav
            aria-label="Settings sections"
            className="hidden md:flex flex-col space-y-0.5"
          >
            {SETTINGS_NAV.map((item) => {
              const Icon = item.icon;
              const active = settingsTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSettingsTab(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium transition-colors text-left whitespace-nowrap ${
                    active
                      ? 'bg-white/[0.08] text-white'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-blue-400' : 'text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Active Settings Content Area */}
        <div className="flex-1 min-w-0">
          {savedToast && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
              {savedToast}
            </div>
          )}
          {renderPanel()}
        </div>
      </div>
    </div>
  );
};
