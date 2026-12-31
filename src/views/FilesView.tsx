import React, {useCallback, useEffect, useState} from 'react';
import {useSaraStore} from '../lib/store';
import {supabase} from '../lib/supabase';

interface Item {name: string; size: number}
const mb = (n: number) => (n / 1048576).toFixed(1);

export const FilesView: React.FC = () => {
  const {user} = useSaraStore();
  const [files, setFiles] = useState<Item[]>([]);
  const [limit, setLimit] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const bucket = () => supabase.storage.from('user-files');

  const load = useCallback(async () => {
    if (!user) return;
    const [list, sub, plans] = await Promise.all([
      supabase.storage.from('user-files').list(user.uid, {limit: 1000, sortBy: {column: 'created_at', order: 'desc'}}),
      supabase.from('subscriptions').select('plan_id, expires_at').eq('user_id', user.uid).maybeSingle(),
      supabase.from('plans').select('id, storage_mb'),
    ]);
    if (list.error) setNote(list.error.message);
    setFiles((list.data ?? []).map((f) => ({name: f.name, size: Number(f.metadata?.size ?? 0)})));
    const plan = sub.data && new Date(sub.data.expires_at) > new Date() ? sub.data.plan_id : 'free';
    setLimit(plans.data?.find((p) => p.id === plan)?.storage_mb ?? 0);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const used = files.reduce((n, f) => n + f.size, 0);

  const upload = async (list: FileList | null) => {
    if (!user || !list) return;
    setBusy(true);
    setNote('Uploading...');
    let message = 'Uploaded.';
    let total = used;
    for (const file of Array.from(list)) {
      if (file.size > 50 * 1048576) message = `${file.name}: each file can be 50 MB at most.`;
      else if (total + file.size > limit * 1048576) message = 'Not enough space in your plan.';
      else {
        const safe = file.name.replace(/[^\w. -]/g, '_').slice(-100);
        const {error} = await bucket().upload(`${user.uid}/${Date.now()}-${safe}`, file);
        if (error) message = error.message;
        else total += file.size;
      }
    }
    setNote(message);
    setBusy(false);
    void load();
  };

  const open = async (name: string) => {
    const {data, error} = await bucket().createSignedUrl(`${user!.uid}/${name}`, 300, {download: true});
    if (error) setNote(error.message);
    else window.location.href = data.signedUrl;
  };

  const remove = async (name: string) => {
    if (!window.confirm('Delete this file?')) return;
    const {error} = await bucket().remove([`${user!.uid}/${name}`]);
    if (error) setNote(error.message);
    void load();
  };

  if (!user) return <p className="p-4 text-sm text-slate-300">Sign in to use SARA Cloud.</p>;
  return (
    <div className="max-w-xl mx-auto p-4 space-y-3">
      <h1 className="text-xl font-semibold text-white">SARA Cloud</h1>
      <p className="text-sm text-slate-400">{mb(used)} MB of {limit} MB used</p>
      <label className="inline-block rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white">
        {busy ? 'Uploading...' : 'Upload files'}
        <input type="file" multiple className="hidden" disabled={busy} onChange={(e) => {void upload(e.target.files); e.target.value = '';}} />
      </label>
      {note && <p className="text-sm text-blue-200">{note}</p>}
      {files.map((f) => (
        <div key={f.name} className="flex items-center gap-2 rounded-xl border border-white/10 p-3 text-sm text-slate-200">
          <span className="flex-1 truncate">{f.name.replace(/^\d+-/, '')} · {mb(f.size)} MB</span>
          <button className="text-blue-300" onClick={() => open(f.name)}>Download</button>
          <button className="text-rose-300" onClick={() => remove(f.name)}>Delete</button>
        </div>
      ))}
    </div>
  );
};
