import React, {useCallback, useEffect, useState} from 'react';
import {useSaraStore} from '../lib/store';
import {supabase} from '../lib/supabase';

interface Plan {id: string; name: string; price_inr: number; daily_images: number; daily_videos: number; daily_chats: number; daily_voice: number; hd_images: boolean}
interface Settings {pay_number: string; upi_id: string | null; payee_name: string}
interface Payment {id: string; user_email: string | null; plan_id: string; amount_inr: number; utr: string; status: string; created_at: string}

const card = 'rounded-2xl border border-white/10 bg-[#10131C] p-4 space-y-2';
const btn = 'rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40';
const input = 'w-full rounded-xl border border-white/10 bg-[#090B10] px-3 py-2 text-sm text-white';

export const PlansView: React.FC = () => {
  const {user, signIn, authError} = useSaraStore();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [current, setCurrent] = useState<{plan_id: string; expires_at: string} | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [selected, setSelected] = useState<Plan | null>(null);
  const [utr, setUtr] = useState('');
  const [upi, setUpi] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      supabase.from('plans').select('*').order('price_inr'),
      supabase.from('app_settings').select('*').single(),
    ]);
    setPlans((p.data as Plan[]) ?? []);
    setSettings(s.data as Settings | null);
    setUpi((s.data as Settings | null)?.upi_id ?? '');
    if (p.error) setNote('Could not load plans. Check your internet.');
    if (!user) {
      setCurrent(null);
      setPayments([]);
      setIsAdmin(false);
      return;
    }
    const [sub, admin, pay] = await Promise.all([
      supabase.from('subscriptions').select('plan_id, expires_at').eq('user_id', user.uid).maybeSingle(),
      supabase.from('admins').select('user_id').eq('user_id', user.uid).maybeSingle(),
      supabase.from('payment_requests').select('*').order('created_at', {ascending: false}).limit(50),
    ]);
    setCurrent(sub.data && new Date(sub.data.expires_at) > new Date() ? sub.data : null);
    setIsAdmin(Boolean(admin.data));
    setPayments((pay.data as Payment[]) ?? []);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const emailAuth = async (create: boolean) => {
    setBusy(true);
    const creds = {email: email.trim(), password};
    const {data, error} = create ? await supabase.auth.signUp(creds) : await supabase.auth.signInWithPassword(creds);
    setBusy(false);
    setNote(error ? error.message : create && !data.session ? 'Check your email and tap the confirm link, then press Sign in. (The page after the link may not open; that is fine.)' : '');
  };

  const upiLink = (plan: Plan) =>
    `upi://pay?pa=${encodeURIComponent(settings!.upi_id!)}&pn=${encodeURIComponent(settings!.payee_name)}&am=${plan.price_inr}&cu=INR&tn=${encodeURIComponent('SARA ' + plan.name)}`;

  const pay = () => {
    if (!selected || !settings) return;
    void navigator.clipboard?.writeText(settings.pay_number).catch(() => {});
    if (settings.upi_id) window.location.href = upiLink(selected);
    else setNote(`Number copied. Open Paytm, send ₹${selected.price_inr} to ${settings.pay_number}, then enter the UTR below.`);
  };

  const submit = async () => {
    if (!selected) return;
    setBusy(true);
    const {error} = await supabase.rpc('submit_payment', {p_plan: selected.id, p_utr: utr.trim()});
    setBusy(false);
    if (error) {
      setNote(error.code === '23505' ? 'This UTR was already submitted.' : error.message);
      return;
    }
    setUtr('');
    setSelected(null);
    setNote('Payment sent for checking. Your plan opens after the admin confirms it.');
    void load();
  };

  const review = async (id: string, approve: boolean) => {
    if (!window.confirm(approve ? 'Did you receive this money in your account? Activate the plan?' : 'Reject this payment?')) return;
    setBusy(true);
    const {error} = await supabase.rpc('review_payment', {p_id: id, p_approve: approve});
    setBusy(false);
    setNote(error ? error.message : approve ? 'Plan activated.' : 'Rejected.');
    void load();
  };

  const saveUpi = async () => {
    const {error} = await supabase.from('app_settings').update({upi_id: upi.trim() || null}).eq('id', true);
    setNote(error ? error.message : 'UPI ID saved.');
    void load();
  };

  const pending = payments.filter((p) => p.status === 'pending');
  const mine = payments.filter((p) => !isAdmin || p.status !== 'pending');

  return (
    <div className="max-w-xl mx-auto p-4 space-y-4">
      <h1 className="text-xl font-semibold text-white">Plans</h1>
      {!user && (
        <div className={card}>
          <p className="text-sm text-slate-300">Sign in to buy a plan and use SARA.</p>
          <button className={btn} onClick={signIn}>Sign in with Google</button>
          {authError && <p className="text-xs text-rose-300">{authError}</p>}
          <p className="pt-2 text-xs text-slate-400">Or use email</p>
          <input className={input} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className={input} type="password" placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="flex gap-2">
            <button className={btn} disabled={busy || !email || password.length < 8} onClick={() => emailAuth(false)}>Sign in</button>
            <button className={btn} disabled={busy || !email || password.length < 8} onClick={() => emailAuth(true)}>Create account</button>
          </div>
        </div>
      )}
      {note && <p className="rounded-xl bg-blue-500/10 p-3 text-sm text-blue-200">{note}</p>}
      {current && <p className="text-sm text-emerald-300">Active: {current.plan_id} until {new Date(current.expires_at).toLocaleDateString('en-IN')}</p>}

      {plans.map((p) => (
        <div key={p.id} className={card}>
          <div className="flex justify-between text-white font-medium">
            <span>{p.name}</span>
            <span>{p.price_inr ? `₹${p.price_inr} / 30 days` : '₹0'}</span>
          </div>
          <p className="text-sm text-slate-400">
            Per day: {p.daily_videos} videos, {p.daily_images} images{p.hd_images ? ' (better quality)' : ''}, {p.daily_chats} messages
          </p>
          {p.price_inr > 0 && user && (
            <button className={btn} onClick={() => {setSelected(p); setNote('');}}>Buy {p.name}</button>
          )}
        </div>
      ))}

      {selected && settings && (
        <div className={card}>
          <p className="text-white font-medium">Pay ₹{selected.price_inr} for {selected.name}</p>
          <button className="text-lg font-semibold text-blue-400 underline" onClick={pay}>{settings.pay_number}</button>
          <p className="text-xs text-slate-400">Tap the number to pay. After paying, enter the 12-digit UTR / reference number from your payment app.</p>
          <input className={input} inputMode="numeric" maxLength={12} placeholder="12-digit UTR" value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))} />
          <button className={btn} disabled={busy || utr.length !== 12} onClick={submit}>I have paid</button>
        </div>
      )}

      {isAdmin && (
        <div className={card}>
          <p className="text-white font-medium">Admin: payments to confirm ({pending.length})</p>
          {pending.map((r) => (
            <div key={r.id} className="border-t border-white/10 pt-2 text-sm text-slate-300 space-y-1">
              <p>{r.user_email} · {r.plan_id} · ₹{r.amount_inr}</p>
              <p className="font-mono">UTR {r.utr} · {new Date(r.created_at).toLocaleString('en-IN')}</p>
              <button className={btn} disabled={busy} onClick={() => review(r.id, true)}>Confirm</button>
              <button className="ml-2 text-rose-300 text-sm" disabled={busy} onClick={() => review(r.id, false)}>Reject</button>
            </div>
          ))}
          <p className="pt-2 text-xs text-slate-400">Your UPI ID (opens the payment app with the amount filled in)</p>
          <input className={input} placeholder="name@bank" value={upi} onChange={(e) => setUpi(e.target.value)} />
          <button className={btn} onClick={saveUpi}>Save UPI ID</button>
        </div>
      )}

      {mine.length > 0 && (
        <div className={card}>
          <p className="text-white font-medium">Payment history</p>
          {mine.map((r) => (
            <p key={r.id} className="text-sm text-slate-400">{r.plan_id} · ₹{r.amount_inr} · {r.status}</p>
          ))}
        </div>
      )}
    </div>
  );
};
