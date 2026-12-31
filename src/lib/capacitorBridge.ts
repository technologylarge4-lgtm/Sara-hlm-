/**
 * SARA HLM — Capacitor Android Native Runtime Bridge Contract
 *
 * Detects whether SARA is running inside a packaged Capacitor Android APK
 * with native JNI (llama.cpp) and Android Kotlin device plugins, versus
 * a standard web browser. Never fakes native execution in browser mode.
 */

export interface NativeRuntimeCapabilities {
  isCapacitorNative: boolean;
  platform: 'android' | 'ios' | 'web';
  hasNativeGgufPlugin: boolean;
  hasNativeDevicePlugin: boolean;
  summary: string;
}

interface CapacitorWindowLike {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      SaraLocalLlm?: {
        loadModel: (opts: {path: string; contextSize: number; threads: number}) => Promise<{loaded: boolean; modelInfo: string}>;
        unloadModel: () => Promise<void>;
        generate: (opts: {systemPrompt: string; prompt: string; maxTokens: number}) => Promise<{text: string; tokensPerSecond: number}>;
      };
      SaraDeviceControl?: {
        openApp: (opts: {packageName: string}) => Promise<{opened: boolean}>;
        openSettings: (opts: {screen: string}) => Promise<{opened: boolean}>;
        pickDocument: () => Promise<{uri: string; name: string}>;
        shareContent: (opts: {title: string; text: string}) => Promise<void>;
        setReminder: (opts: {title: string; timestampMs: number}) => Promise<{scheduled: boolean}>;
      };
    };
  };
}

export function detectNativeRuntime(): NativeRuntimeCapabilities {
  const cap = (window as unknown as CapacitorWindowLike).Capacitor;
  const isNative = Boolean(cap?.isNativePlatform?.());
  const rawPlatform = cap?.getPlatform?.() || 'web';
  const platform: 'android' | 'ios' | 'web' =
    rawPlatform === 'android'
      ? 'android'
      : rawPlatform === 'ios'
        ? 'ios'
        : 'web';

  const hasNativeGgufPlugin = Boolean(isNative && cap?.Plugins?.SaraLocalLlm);
  const hasNativeDevicePlugin = Boolean(
    isNative && cap?.Plugins?.SaraDeviceControl
  );

  let summary =
    'Running in standard web browser. Native Android C++/JNI (llama.cpp) and OS Intents activate when packaged with Capacitor Android.';
  if (isNative && hasNativeGgufPlugin) {
    summary = 'Capacitor Android native runtime active with SaraLocalLlm JNI plugin.';
  } else if (isNative) {
    summary =
      'Running inside Capacitor shell, but native SaraLocalLlm C++/JNI plugin is not compiled into this APK build yet.';
  }

  return {
    isCapacitorNative: isNative,
    platform,
    hasNativeGgufPlugin,
    hasNativeDevicePlugin,
    summary,
  };
}

export const ANDROID_NATIVE_BRIDGE_SPEC = {
  targetModel: 'LFM2.5-1.2B-Instruct (Q4_K_M / Q6_K GGUF)',
  capacitorPluginName: 'SaraLocalLlm',
  nativeEngine: 'llama.cpp (arm64-v8a / NDK r26+ via JNI)',
  storagePath: 'Context.getExternalFilesDir("models") / Android SAF URI',
  personalitySeparation:
    'SARA Personality Core system prompt is always prepended by SARA before passing context to the native JNI inference session.',
};
