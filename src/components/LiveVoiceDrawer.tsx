import {apiFetch} from '../lib/api';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Mic,
  MicOff,
  Repeat,
  Send,
  Settings,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {SaraOrbCanvas, type OrbVisualState} from './SaraOrbCanvas';
import {useSaraStore} from '../lib/store';

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {transcript: string};
    };
    length: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: {error: string}) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface LiveVoiceDrawerProps {
  open: boolean;
  onClose: () => void;
  onTurnComplete?: (userText: string, assistantReply: string) => void;
}

export const LiveVoiceDrawer: React.FC<LiveVoiceDrawerProps> = ({
  open,
  onClose,
  onTurnComplete,
}) => {
  const {
    prefs,
    memories,
    knowledgeSources,
    systemStatus,
    uiSettings,
    updateUiSettings,
    openSettings,
  } = useSaraStore();

  const [orbState, setOrbState] = useState<OrbVisualState>('idle');
  const [micPermission, setMicPermission] = useState<string>('prompt');
  const [transcript, setTranscript] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [lastReply, setLastReply] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [turnHistory, setTurnHistory] = useState<
    Array<{role: 'user' | 'assistant'; content: string}>
  >([]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const continuousRef = useRef(uiSettings.continuousVoice);
  continuousRef.current = uiSettings.continuousVoice;

  useEffect(() => {
    if (!open) return;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({name: 'microphone' as PermissionName})
        .then((status) => {
          setMicPermission(status.state);
          status.onchange = () => setMicPermission(status.state);
        })
        .catch(() => {});
    }
  }, [open]);

  const stopAudioPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const interruptAll = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    recognitionRef.current?.stop();
    stopAudioPlayback();
    setOrbState('idle');
  }, [stopAudioPlayback]);

  useEffect(() => {
    if (!open) {
      interruptAll();
    }
    return () => {
      interruptAll();
    };
  }, [open, interruptAll]);

  const startListeningRef = useRef<() => void>(() => {});

  const sendLiveTurn = useCallback(
    async (spokenText: string) => {
      const clean = spokenText.trim();
      if (!clean) return;

      if (prefs.operatingMode === 'offline') {
        setVoiceError(
          'Offline Mode is active. Live Voice Mode requires Online Mode and ElevenLabs voice synthesis.'
        );
        return;
      }

      interruptAll();
      setVoiceError(null);
      setVoiceNotice(null);
      setTranscript(clean);
      setOrbState('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const chatRes = await apiFetch('/api/chat', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            message: clean,
            history: turnHistory.slice(-12),
            provider: prefs.activeProvider,
            model: prefs.activeModel,
            userDisplayName: prefs.displayName,
            languagePreference: prefs.languagePreference,
            playfulnessLevel: prefs.playfulnessLevel,
            memories: memories
              .filter((m) => m.approved)
              .slice(0, 25)
              .map((m) => ({
                id: m.id,
                category: m.category,
                title: m.title,
                content: m.content,
                approved: m.approved,
              })),
            knowledgeSources: knowledgeSources
              .filter((k) => k.enabled)
              .slice(0, 4)
              .map((k) => ({
                id: k.id,
                title: k.title,
                fileName: k.fileName,
                summary: k.summary,
                content: k.content.slice(0, 1500),
              })),
          }),
        });

        const chatData = await chatRes.json();
        if (!chatRes.ok) {
          throw new Error(chatData.error || 'SARA could not reply.');
        }

        const replyText = String(chatData.reply || '');
        setLastReply(replyText);
        setTurnHistory((prev) => [
          ...prev,
          {role: 'user', content: clean},
          {role: 'assistant', content: replyText},
        ]);
        onTurnComplete?.(clean, replyText);

        // Real ElevenLabs synthesis only (zero silent browser/Google/Android TTS fallback)
        const ttsRes = await apiFetch('/api/voice/speak', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({text: replyText}),
        });

        if (!ttsRes.ok) {
          const ttsErr = await ttsRes.json().catch(() => ({}));
          setOrbState('idle');
          setVoiceNotice(
            ttsErr.error ||
              'ElevenLabs voice is not configured on the server. Showing text response without silent browser TTS fallback.'
          );
          return;
        }

        const blob = await ttsRes.blob();
        stopAudioPlayback();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;

        setOrbState('speaking');
        audio.onended = () => {
          stopAudioPlayback();
          setOrbState('idle');
          if (continuousRef.current) {
            setTimeout(() => startListeningRef.current(), 250);
          }
        };
        audio.onerror = () => {
          stopAudioPlayback();
          setOrbState('idle');
          setVoiceError('Audio playback failed.');
        };
        await audio.play();
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setOrbState('idle');
        setVoiceError(
          err instanceof Error ? err.message : 'Live conversation error.'
        );
      }
    },
    [
      interruptAll,
      knowledgeSources,
      memories,
      onTurnComplete,
      prefs.activeModel,
      prefs.activeProvider,
      prefs.displayName,
      prefs.languagePreference,
      prefs.operatingMode,
      prefs.playfulnessLevel,
      stopAudioPlayback,
      turnHistory,
    ]
  );

  const startListening = useCallback(() => {
    interruptAll();
    setVoiceError(null);

    const SpeechRecognitionCtor =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceError(
        'Browser Speech Recognition is unavailable here. Type below to test Live Mode with ElevenLabs.'
      );
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = uiSettings.voiceLocale;
    recognition.continuous = false;
    recognition.interimResults = true;

    let finalSpoken = '';
    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalSpoken = combined;
        }
      }
      setTranscript(combined);
    };
    recognition.onerror = (ev) => {
      setOrbState('idle');
      setVoiceError(`Microphone error: ${ev.error}`);
    };
    recognition.onend = () => {
      if (finalSpoken.trim()) {
        sendLiveTurn(finalSpoken.trim());
      } else {
        setOrbState((prev) => (prev === 'listening' ? 'idle' : prev));
      }
    };

    recognitionRef.current = recognition;
    setOrbState('listening');
    recognition.start();
  }, [interruptAll, sendLiveTurn, uiSettings.voiceLocale]);

  startListeningRef.current = startListening;

  const toggleListening = () => {
    if (orbState === 'listening') {
      recognitionRef.current?.stop();
      setOrbState('idle');
      return;
    }
    startListening();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-white/[0.1] bg-[#0D1018] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display font-semibold text-base text-white">
              SARA Live Voice
            </h2>
            <p className="text-xs text-slate-400">
              ElevenLabs Multilingual v2 · Mic:{' '}
              <span className="capitalize text-slate-200">{micPermission}</span>{' '}
              ·{' '}
              <span
                className={
                  systemStatus?.elevenLabsConfigured
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }
              >
                {systemStatus?.elevenLabsConfigured
                  ? 'ElevenLabs Ready'
                  : 'ElevenLabs Key Missing'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                interruptAll();
                onClose();
                openSettings('voice');
              }}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
              title="Voice & ElevenLabs Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                interruptAll();
                onClose();
              }}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
              aria-label="Close Live Voice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Interactive Orb Stage */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="sara-aura-hero rounded-2xl border border-white/[0.08] py-7 px-5 flex flex-col items-center text-center space-y-5">
            <SaraOrbCanvas state={orbState} size={210} />

            <div className="space-y-1">
              <p className="text-sm font-display font-semibold text-white capitalize">
                SARA · {orbState}
              </p>
              <p className="text-xs text-slate-400 max-w-md">
                {orbState === 'listening'
                  ? 'Listening — speak naturally in Hinglish, Hindi, or English.'
                  : orbState === 'thinking'
                    ? 'Thinking with your HLM memory context...'
                    : orbState === 'speaking'
                      ? 'Speaking via ElevenLabs — click Interrupt anytime.'
                      : 'Tap Speak to talk with SARA live. Turns sync into your active chat.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={toggleListening}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  orbState === 'listening'
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-blue-600 text-white hover:bg-blue-500'
                }`}
              >
                {orbState === 'listening' ? (
                  <>
                    <MicOff className="w-4 h-4" />
                    Stop Listening
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    Speak
                  </>
                )}
              </button>

              {orbState !== 'idle' && (
                <button
                  type="button"
                  onClick={interruptAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-[#121622] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <Square className="w-3.5 h-3.5" />
                  Interrupt
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  updateUiSettings({
                    continuousVoice: !uiSettings.continuousVoice,
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  uiSettings.continuousVoice
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
                    : 'border-white/[0.1] bg-[#121622] text-slate-300 hover:text-white'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                Continuous: {uiSettings.continuousVoice ? 'On' : 'Off'}
              </button>

              <select
                aria-label="Voice recognition language"
                value={uiSettings.voiceLocale}
                onChange={(e) =>
                  updateUiSettings({
                    voiceLocale: e.target.value as 'en-IN' | 'hi-IN' | 'en-US',
                  })
                }
                className="rounded-xl border border-white/[0.1] bg-[#121622] px-3 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="en-IN">Hinglish / English (IN)</option>
                <option value="hi-IN">Hindi (IN)</option>
                <option value="en-US">English (US)</option>
              </select>
            </div>
          </div>

          {voiceError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-3.5 flex items-start gap-2.5 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{voiceError}</span>
            </div>
          )}

          {voiceNotice && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
              <Volume2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{voiceNotice}</span>
            </div>
          )}

          {(transcript || lastReply) && (
            <div className="rounded-xl border border-white/[0.08] bg-[#111520] p-4 space-y-3 text-sm">
              {transcript && (
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">
                    You
                  </p>
                  <p className="text-slate-200 mt-0.5">{transcript}</p>
                </div>
              )}
              {lastReply && (
                <div className="border-t border-white/[0.07] pt-3">
                  <p className="text-[11px] uppercase tracking-wider text-blue-400">
                    SARA
                  </p>
                  <p className="text-slate-100 mt-0.5 leading-relaxed whitespace-pre-wrap">
                    {lastReply}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quick Text Turn Fallback */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualInput.trim()) {
              const txt = manualInput.trim();
              setManualInput('');
              sendLiveTurn(txt);
            }
          }}
          className="px-5 py-3.5 border-t border-white/[0.08] bg-[#0A0D14] flex items-center gap-2"
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Or type a message to hear SARA respond..."
            className="flex-1 rounded-xl border border-white/[0.1] bg-[#121622] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={!manualInput.trim() || orbState === 'thinking'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
};
