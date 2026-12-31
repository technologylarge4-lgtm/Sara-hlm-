import {Capacitor, registerPlugin} from '@capacitor/core';
import React, {useState} from 'react';
import {SUPABASE_KEY, SUPABASE_URL, supabase} from '../lib/supabase';

const SaraPhone = registerPlugin<{
  listen(): Promise<{text: string}>;
  run(o: {action: string; target: string; text: string}): Promise<void>;
  control(o: {goal: string; url: string; token: string; apiKey: string}): Promise<void>;
}>('SaraPhone');

interface Action {type: string; action?: string; target?: string | null; text?: string | null}
const btn = 'rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40';

export const PhoneView: React.FC = () => {
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState('');
  const [actions, setActions] = useState<Action[]>([]);
  const [conversation, setConversation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const native = Capacitor.isNativePlatform();

  const send = async (value: string) => {
    if (!value.trim()) return;
    setBusy(true);
    setActions([]);
    setAnswer('...');
    try {
      const {data} = await supabase.auth.getSession();
      if (!data.session) throw new Error('Please sign in first.');
      const res = await fetch(`${SUPABASE_URL}/functions/v1/sara-agent`, {
        method: 'POST',
        headers: {Authorization: `Bearer ${data.session.access_token}`, apikey: SUPABASE_KEY, 'Content-Type': 'application/json'},
        body: JSON.stringify({message: value, mode: 'phone', conversation_id: conversation}),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message || 'SARA could not reply.');
      setAnswer(body.answer);
      setConversation(body.conversation_id);
      setActions((body.actions ?? []).filter((a: Action) => a.type === 'phone'));
      setMessage('');
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const control = async () => {
    try {
      const {data} = await supabase.auth.refreshSession();
      if (!data.session) throw new Error('Please sign in first.');
      if (!window.confirm('SARA will operate your phone. Screen content is sent to the AI server while it works. Start?')) return;
      await SaraPhone.control({goal: message, url: `${SUPABASE_URL}/functions/v1/sara-control`, token: data.session.access_token, apiKey: SUPABASE_KEY});
      setAnswer('SARA started. Use the STOP button at the bottom of the screen at any time.');
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Could not start.');
    }
  };

  const listen = async () => {
    try {
      const {text} = await SaraPhone.listen();
      setMessage(text);
      await send(text);
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Voice input failed.');
    }
  };

  const run = async (a: Action) => {
    try {
      await SaraPhone.run({action: a.action ?? '', target: a.target ?? '', text: a.text ?? ''});
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Could not do that.');
    }
  };

  return (
    <div className="max-w-xl mx-auto p-4 space-y-3">
      <h1 className="text-xl font-semibold text-white">Phone Control</h1>
      <p className="text-sm text-slate-400">Call, WhatsApp, SMS, open an app, camera or volume. Check each action, then tap it.</p>
      <textarea className="w-full h-24 rounded-xl border border-white/10 bg-[#10131C] p-3 text-sm text-white" placeholder="Mummy ko call karo" value={message} onChange={(e) => setMessage(e.target.value)} />
      <div className="flex gap-2">
        <button className={btn} disabled={busy || !message.trim()} onClick={() => send(message)}>Send</button>
        {native && <button className={btn} disabled={busy} onClick={listen}>🎤 Speak</button>}
        {native && <button className={btn} disabled={busy || !message.trim()} onClick={control}>Do it on my phone</button>}
      </div>
      {!native && <p className="text-xs text-amber-300">Phone actions work only in the Android app.</p>}
      {answer && <p className="text-sm text-slate-200 whitespace-pre-wrap">{answer}</p>}
      {actions.map((a, i) => (
        <button key={i} className="block w-full rounded-xl border border-blue-400/40 p-3 text-left text-sm text-white disabled:opacity-40" disabled={!native} onClick={() => run(a)}>
          ▶ {a.action?.replace('_', ' ')} {a.target ?? ''} {a.text ? `“${a.text}”` : ''}
        </button>
      ))}
    </div>
  );
};
