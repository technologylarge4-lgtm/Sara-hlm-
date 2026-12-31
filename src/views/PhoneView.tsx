import {Capacitor, registerPlugin} from '@capacitor/core';
import React, {useCallback, useEffect, useState} from 'react';
import {SUPABASE_KEY, SUPABASE_URL, supabase} from '../lib/supabase';

const SaraPhone = registerPlugin<{
  wakeStatus(): Promise<{enabled: boolean; accessibility: boolean}>;
  openAccessibility(): Promise<void>;
  setWake(o: {enabled: boolean; token?: string; url?: string; apiKey?: string}): Promise<void>;
}>('SaraPhone');

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const PhoneView: React.FC = () => {
  const native = Capacitor.isNativePlatform();
  const [enabled, setEnabled] = useState(false);
  const [access, setAccess] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!native) return;
    const s = await SaraPhone.wakeStatus();
    setEnabled(s.enabled);
    setAccess(s.accessibility);
  }, [native]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const toggle = async (on: boolean) => {
    setBusy(true);
    setNote('');
    try {
      if (!on) {
        await SaraPhone.setWake({enabled: false});
        await supabase.rpc('set_device_token', {p_hash: null});
      } else {
        const {data} = await supabase.auth.getSession();
        if (!data.session) throw new Error('Please sign in first (Plans screen).');
        if (!access) {
          await SaraPhone.openAccessibility();
          throw new Error("Turn on 'SARA HLM' in Accessibility, come back and tick Wake Mode again.");
        }
        if (!window.confirm('Wake Mode keeps the microphone listening. While SARA works, screen content is sent to the AI server. Turn on?')) return;
        // A separate token that only works for phone control and can be revoked.
        const token = 'dev_' + hex(crypto.getRandomValues(new Uint8Array(32)));
        const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
        const {error} = await supabase.rpc('set_device_token', {p_hash: hash});
        if (error) throw new Error(error.message);
        await SaraPhone.setWake({enabled: true, token, url: `${SUPABASE_URL}/functions/v1/sara-control`, apiKey: SUPABASE_KEY});
      }
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not change Wake Mode.');
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  return (
    <div className="max-w-xl mx-auto p-4 space-y-3">
      <h1 className="text-xl font-semibold text-white">Phone Control</h1>
      <label className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#10131C] p-4">
        <span>
          <span className="block font-medium text-white">Wake Mode</span>
          <span className="block text-xs text-slate-400">Say "Sara" and then your task.</span>
        </span>
        <input type="checkbox" className="h-6 w-6 accent-blue-600" checked={enabled} disabled={!native || busy} onChange={(e) => void toggle(e.target.checked)} />
      </label>
      <button className="flex w-full justify-between rounded-2xl border border-white/10 bg-[#10131C] p-4 text-sm text-slate-200" disabled={!native} onClick={() => void SaraPhone.openAccessibility()}>
        <span>Accessibility permission</span>
        <span className={access ? 'text-emerald-300' : 'text-amber-300'}>{access ? 'On' : 'Off: tap to open'}</span>
      </button>
      {note && <p className="text-sm text-amber-300">{note}</p>}
      {!native && <p className="text-xs text-amber-300">Works only in the Android app.</p>}
      <p className="text-xs text-slate-500">Wake Mode stays on while the app is in the background. Turn it on again after restarting the phone or closing the app from recents. It uses more battery and some phones beep while listening.</p>
    </div>
  );
};
