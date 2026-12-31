import {Capacitor} from '@capacitor/core';
import {Directory, Filesystem} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import React, {useEffect, useRef, useState} from 'react';
import {callSara, readError} from '../lib/api';

const btn = 'rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40';

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export const CreateView: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{url: string; blob: Blob; video: boolean} | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const call = async (body: unknown) => {
    const res = await callSara(body);
    if (!res.ok) throw new Error(await readError(res));
    return res;
  };

  const show = (blob: Blob, video: boolean) => {
    if (result) URL.revokeObjectURL(result.url);
    setResult({url: URL.createObjectURL(blob), blob, video});
    setStatus('Ready.');
  };

  const run = async (kind: 'image' | 'video') => {
    setBusy(true);
    setStatus(kind === 'image' ? 'Making your image...' : 'Making your video. This takes a few minutes; keep this screen open.');
    try {
      const data = await (await call({task: kind, prompt})).json();
      if (kind === 'image') {
        show(await (await fetch(`data:${data.mime};base64,${data.data}`)).blob(), false);
        return;
      }
      for (let i = 0; i < 60 && alive.current; i++) {
        await new Promise((r) => setTimeout(r, 10000));
        const s = await (await call({task: 'video_status', operation: data.operation, slot: data.slot})).json();
        if (s.done) {
          show(await (await call({task: 'video_fetch', operation: data.operation, slot: data.slot})).blob(), true);
          return;
        }
      }
      setStatus('The video is taking too long. Please try again later.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!result) return;
    const name = `sara-${Date.now()}.${result.video ? 'mp4' : result.blob.type === 'image/png' ? 'png' : 'jpg'}`;
    if (!Capacitor.isNativePlatform()) {
      const a = document.createElement('a');
      a.href = result.url;
      a.download = name;
      a.click();
      return;
    }
    try {
      const file = await Filesystem.writeFile({path: name, data: await toBase64(result.blob), directory: Directory.Cache});
      await Share.share({files: [file.uri]});
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not save.');
    }
  };

  return (
    <div className="max-w-xl mx-auto p-4 space-y-3">
      <h1 className="text-xl font-semibold text-white">Create</h1>
      <textarea className="w-full h-28 rounded-xl border border-white/10 bg-[#10131C] p-3 text-sm text-white" maxLength={4000} placeholder="Describe your image or video..." value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      <div className="flex gap-2">
        <button className={btn} disabled={busy || !prompt.trim()} onClick={() => run('image')}>Image</button>
        <button className={btn} disabled={busy || !prompt.trim()} onClick={() => run('video')}>Video</button>
      </div>
      {status && <p className="text-sm text-slate-300">{status}</p>}
      {result && (
        <div className="space-y-2">
          {result.video ? <video className="w-full rounded-xl" src={result.url} controls playsInline /> : <img className="w-full rounded-xl" src={result.url} alt="Generated" />}
          <button className={btn} onClick={save}>Save / Share</button>
        </div>
      )}
    </div>
  );
};
