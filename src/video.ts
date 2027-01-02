/**
 * Video by code: the AI turns the user's idea into a storyboard, and this file draws it on a
 * canvas frame by frame, mixes in voice and photos, and records the result on the phone.
 */
import {Filesystem, Directory} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';

interface Scene {
  text: string;
  subtitle: string;
  narration: string;
  colors: [string, string];
  emoji: string;
  motion: string;
  seconds: number;
  layout: string;
  items: string[];
  value: number;
  suffix: string;
}
interface Env {
  native: boolean;
  url: string;
  key: string;
  token: () => Promise<string>;
}
type Shape = 'tall' | 'wide' | 'square';

const SIZES: Record<Shape, [number, number]> = {tall: [720, 1280], wide: [1280, 720], square: [720, 720]};
let env: Env;
let making = false;

async function call(fn: string, body: unknown) {
  const r = await fetch(`${env.url}/functions/v1/${fn}`, {
    method: 'POST',
    headers: {apikey: env.key, Authorization: `Bearer ${await env.token()}`, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error?.message || d.error || `Error ${r.status}`);
  return d;
}

const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);

export function readStoryboard(answer: string): Scene[] {
  const json = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  const scenes: Scene[] = (json.scenes ?? []).slice(0, 40).map((s: any) => ({
    text: String(s.text ?? '').slice(0, 120),
    subtitle: String(s.subtitle ?? '').slice(0, 200),
    narration: String(s.narration ?? '').slice(0, 300),
    colors: [color(s.colors?.[0], '#1b1f4a'), color(s.colors?.[1], '#6a2c91')],
    emoji: String(s.emoji ?? '').slice(0, 8),
    motion: String(s.motion ?? 'zoom'),
    seconds: Math.max(2, Math.min(Number(s.seconds) || 4, 10)),
    layout: ['title', 'list', 'number', 'bars', 'quote'].includes(s.layout) ? s.layout : 'title',
    items: (Array.isArray(s.items) ? s.items : []).slice(0, 5).map((x: unknown) => String(x).slice(0, 60)),
    value: Math.max(0, Number(s.value) || 0),
    suffix: String(s.suffix ?? '').slice(0, 12),
  }));
  const total = scenes.reduce((n, s) => n + s.seconds, 0);
  if (total > 180) scenes.forEach((s) => (s.seconds *= 180 / total));
  if (!scenes.length) throw new Error('Storyboard नहीं बन पाया, दोबारा कोशिश करें।');
  return scenes;
}

async function storyboard(idea: string, photos: number, ownVoice: boolean) {
  const system = 'You are a video director. Turn the idea into a short video storyboard. Reply with JSON only: ' +
    '{"scenes":[{"text":"big headline, max 6 words","subtitle":"one short line","narration":"what the voice says in this scene, 1 sentence",' +
    '"colors":["#rrggbb","#rrggbb"],"emoji":"one emoji","motion":"zoom|slide|rise|pop","layout":"title|list|number|bars|quote","items":["for list or bars; bars as Label:number"],"value":0,"suffix":"","seconds":4}]}. ' +
    'Vary the layouts like a motion designer: open with title, use list for points, number for one impressive figure (value + suffix), bars to compare, quote for a saying. Never invent facts or figures the user did not give. ' +
    'Use the language of the idea (Hindi in Devanagari). Dark rich background colors. Follow the user\'s wishes about length, mood and content: ' +
    'if a length is asked, the seconds of all scenes add up to it (up to 180, up to 40 scenes); otherwise 5 to 8 scenes.' +
    (photos ? ` The user added ${photos} photo(s); they are shown in order, so write scenes that fit them.` : '') +
    (ownVoice ? ' The user supplies their own audio.' : '');
  const d = await call('sara-ai', {task: 'chat', max_tokens: 12000, quality: 'high', messages: [{role: 'system', content: system}, {role: 'user', content: idea}]});
  return readStoryboard(d.answer);
}

const ease = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(t, 1)), 3);

function lines(c: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, size: number, bold: boolean) {
  c.font = `${bold ? 800 : 500} ${size}px sans-serif`;
  for (const line of lines(c, text, max)) {
    c.fillText(line, x, y);
    y += size * 1.3;
  }
  return y;
}

/** t is the time inside the scene, in seconds. */
export function drawScene(c: CanvasRenderingContext2D, scene: Scene, photo: ImageBitmap | undefined, t: number, length: number) {
  const {width: w, height: h} = c.canvas;
  const u = Math.min(w, h);
  const p = t / length;
  const back = c.createLinearGradient(0, 0, w, h);
  back.addColorStop(0, scene.colors[0]);
  back.addColorStop(1, scene.colors[1]);
  c.fillStyle = back;
  c.fillRect(0, 0, w, h);
  if (photo) {
    const scale = Math.max(w / photo.width, h / photo.height) * (1.04 + p * 0.12);
    c.drawImage(photo, (w - photo.width * scale) / 2, (h - photo.height * scale) / 2, photo.width * scale, photo.height * scale);
    const shade = c.createLinearGradient(0, h * 0.4, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.85)');
    c.fillStyle = shade;
    c.fillRect(0, 0, w, h);
  } else {
    for (let i = 0; i < 14; i++) {
      c.beginPath();
      c.arc(((i * 137) % 100) / 100 * w, ((((i * 71) % 100) / 100 * h - t * (18 + i * 3)) % h + h) % h, u * (0.01 + (i % 4) * 0.012), 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,255,255,0.09)';
      c.fill();
    }
  }
  shapes(c, scene, t, u);
  const enter = ease(t / 0.7);
  c.save();
  c.globalAlpha = enter * Math.min(1, (length - t) / 0.35 + 0.05);
  c.translate(w / 2, h / 2);
  if (scene.motion === 'slide') c.translate((1 - enter) * -w * 0.6, 0);
  else if (scene.motion === 'rise') c.translate(0, (1 - enter) * h * 0.25);
  else {
    const s = scene.motion === 'pop' ? 0.4 + enter * 0.6 + Math.sin(Math.min(t, 0.7) * 4.5) * 0.06 : 0.92 + p * 0.1;
    c.scale(s, s);
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#fff';
  c.shadowColor = 'rgba(0,0,0,0.55)';
  c.shadowBlur = u * 0.025;
  c.shadowOffsetY = u * 0.008;
  const alpha = c.globalAlpha;
  if (scene.layout === 'list' || scene.layout === 'bars') {
    write(c, scene.text, 0, -u * 0.38, w * 0.85, u * 0.07, true);
    const values = scene.items.map((x) => Number(x.split(':')[1]) || 0);
    const most = Math.max(1, ...values);
    scene.items.forEach((item, i) => {
      const show = ease((t - 0.4 - i * 0.35) / 0.5);
      const y = -u * 0.18 + i * u * 0.13;
      c.globalAlpha = alpha * show;
      const width = Math.min(w, h * 0.9) * 0.82;
      const x = -width / 2 + (1 - show) * u * 0.25;
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.beginPath();
      c.roundRect(x, y - u * 0.05, width, u * 0.1, u * 0.025);
      c.fill();
      if (scene.layout === 'bars') {
        const fill = c.createLinearGradient(x, 0, x + width, 0);
        fill.addColorStop(0, '#55d9ff');
        fill.addColorStop(1, '#ff4fa3');
        c.fillStyle = fill;
        c.beginPath();
        c.roundRect(x, y - u * 0.05, Math.max(u * 0.05, width * (values[i] / most) * show), u * 0.1, u * 0.025);
        c.fill();
      }
      c.fillStyle = '#fff';
      c.font = `700 ${u * 0.04}px sans-serif`;
      c.fillText(scene.layout === 'bars' ? item.replace(':', '  ') : `✦  ${item}`, x + width / 2, y, width * 0.92);
    });
  } else if (scene.layout === 'number' && scene.value) {
    write(c, scene.text, 0, -u * 0.22, w * 0.85, u * 0.065, true);
    c.font = `900 ${u * 0.2}px sans-serif`;
    c.fillText(`${Math.round(scene.value * ease(t / 1.8)).toLocaleString('en-IN')}${scene.suffix}`, 0, u * 0.04, w * 0.9);
    c.globalAlpha = alpha * ease((t - 0.8) / 0.6);
    write(c, scene.subtitle, 0, u * 0.24, w * 0.82, u * 0.045, false);
  } else if (scene.layout === 'quote') {
    c.font = `900 ${u * 0.22}px serif`;
    c.fillText('“', 0, -u * 0.25);
    // words appear one after another
    const words = scene.text.split(' ');
    const y = write(c, words.slice(0, Math.max(1, Math.ceil(words.length * ease(t / 1.6)))).join(' '), 0, -u * 0.08, w * 0.8, u * 0.07, true);
    write(c, scene.subtitle, 0, y + u * 0.04, w * 0.8, u * 0.042, false);
  } else {
    let y = photo ? h * 0.2 : -u * 0.12;
    if (!photo && scene.emoji) {
      c.font = `${u * 0.2}px sans-serif`;
      c.fillText(scene.emoji, 0, y - u * 0.16 + Math.sin(t * 2.5) * u * 0.012);
    }
    y = write(c, scene.text, 0, y + u * 0.03, w * 0.85, u * 0.085, true);
    const line = w * 0.3 * ease((t - 0.35) / 0.5);
    c.fillStyle = '#55d9ff';
    c.fillRect(-line / 2, y - u * 0.04, line, u * 0.008);
    c.fillStyle = '#fff';
    c.globalAlpha = alpha * ease((t - 0.5) / 0.6);
    write(c, scene.subtitle, 0, y + u * 0.04, w * 0.82, u * 0.045, false);
  }
  c.restore();
  // a quick wipe opens every scene
  if (t < 0.45) {
    const k = ease(t / 0.45);
    c.fillStyle = scene.colors[1];
    c.beginPath();
    c.moveTo(w * k * 1.6, 0);
    c.lineTo(w, 0);
    c.lineTo(w, h);
    c.lineTo(w * k * 1.6 - w * 0.6, h);
    c.fill();
  }
}

/** Slowly turning glass shapes that give the background depth. */
function shapes(c: CanvasRenderingContext2D, scene: Scene, t: number, u: number) {
  const {width: w, height: h} = c.canvas;
  const seed = scene.text.length;
  for (let i = 0; i < 5; i++) {
    const size = u * (0.08 + ((seed + i * 3) % 5) * 0.025);
    c.save();
    c.translate((((seed * 53 + i * 211) % 100) / 100) * w, (((i * 97 + seed * 29) % 100) / 100) * h + Math.sin(t + i) * u * 0.03);
    c.rotate(t * (i % 2 ? 0.4 : -0.3) + i);
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.fillStyle = 'rgba(255,255,255,0.05)';
    c.lineWidth = u * 0.006;
    c.beginPath();
    if (i % 2) c.arc(0, 0, size, 0, Math.PI * 2);
    else c.roundRect(-size, -size, size * 2, size * 2, size * 0.35);
    c.fill();
    c.stroke();
    c.restore();
  }
}

async function voiceFor(audio: AudioContext, text: string) {
  const d = await call('sara-control', {tts: text});
  const bytes = Uint8Array.from(atob(d.audio), (ch) => ch.charCodeAt(0));
  return audio.decodeAudioData(bytes.buffer);
}

interface Options {
  photos: File[];
  voice?: File;
  shape: Shape;
}

async function record(canvas: HTMLCanvasElement, audio: AudioContext, scenes: Scene[], photos: ImageBitmap[],
                      sounds: (AudioBuffer | undefined)[], own: AudioBuffer | undefined, note: (s: string) => void) {
  const c = canvas.getContext('2d')!;
  const stream = canvas.captureStream(30);
  const out = audio.createMediaStreamDestination();
  if (own || sounds.some(Boolean)) out.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
  const type = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('इस फ़ोन का WebView video record नहीं कर सकता। Android System WebView update करें।');
  const recorder = new MediaRecorder(stream, {mimeType: type, videoBitsPerSecond: scenes.reduce((n, s) => n + s.seconds, 0) > 60 ? 2_500_000 : 4_000_000});
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const stopped = new Promise<void>((done) => (recorder.onstop = () => done()));
  const play = (buffer: AudioBuffer, at: number) => {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start(at);
  };
  const total = scenes.reduce((n, s) => n + s.seconds, 0);
  drawScene(c, scenes[0], photos[0], 0, scenes[0].seconds);
  recorder.start(1000);
  const begin = audio.currentTime;
  if (own) play(own, begin);
  let at = begin;
  scenes.forEach((s, i) => {
    const sound = sounds[i];
    if (sound) play(sound, at + 0.2);
    at += s.seconds;
  });
  const started = performance.now();
  await new Promise<void>((done) => {
    const frame = () => {
      let t = (performance.now() - started) / 1000;
      if (t >= total) return done();
      note(`Video बन रहा है... ${Math.round((t / total) * 100)}% (app खुली रखें)`);
      let i = 0;
      while (t >= scenes[i].seconds) t -= scenes[i++].seconds;
      drawScene(c, scenes[i], photos.length ? photos[i % photos.length] : undefined, t, scenes[i].seconds);
      requestAnimationFrame(frame);
    };
    frame();
  });
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(parts, {type: type.split(';')[0]});
}

async function save(blob: Blob) {
  const name = `sara-video-${Date.now()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
  if (!env.native) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    return;
  }
  // Written in pieces: a long video is too big to pass to Android in one go.
  const STEP = 1024 * 1024;
  let file = {uri: ''};
  for (let at = 0; at < blob.size; at += STEP) {
    const data = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result).split(',')[1]);
      reader.readAsDataURL(blob.slice(at, at + STEP));
    });
    if (at === 0) file = await Filesystem.writeFile({path: name, data, directory: Directory.Cache});
    else await Filesystem.appendFile({path: name, data, directory: Directory.Cache});
  }
  await Share.share({title: 'SARA video', files: [file.uri]}).catch(() => {});
}

export async function makeVideo(idea: string, options: Options, body: HTMLElement) {
  if (making) throw new Error('एक video पहले से बन रहा है।');
  making = true;
  const note = (s: string) => (status.textContent = s);
  const status = document.createElement('div');
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = SIZES[options.shape];
  canvas.style.cssText = 'width:100%;border-radius:12px;margin-top:6px';
  body.textContent = '';
  body.append(status, canvas);
  const audio = new AudioContext();
  // Keeps the screen on: drawing stops if it sleeps.
  const awake = await (navigator as any).wakeLock?.request('screen').catch(() => null);
  try {
    await audio.resume();
    note('आपका idea समझ रही हूँ...');
    const photos = await Promise.all(options.photos.slice(0, 12).map((f) => createImageBitmap(f)));
    const own = options.voice ? await audio.decodeAudioData(await options.voice.arrayBuffer()) : undefined;
    const scenes = await storyboard(idea, photos.length, !!own);
    const sounds: (AudioBuffer | undefined)[] = [];
    let silent = false;
    if (own) {
      // Fit the scenes to the length of the user's audio (at most three minutes).
      const factor = Math.min(own.duration, 180) / scenes.reduce((n, s) => n + s.seconds, 0);
      scenes.forEach((s) => (s.seconds *= factor));
    } else {
      note('आवाज़ तैयार कर रही हूँ...');
      for (const scene of scenes) {
        if (silent || !scene.narration) continue;
        try {
          const i = scenes.indexOf(scene);
          sounds[i] = await voiceFor(audio, scene.narration);
          scene.seconds = Math.max(scene.seconds, sounds[i]!.duration + 0.5);
        } catch {
          silent = true;
        }
      }
    }
    const blob = await record(canvas, audio, scenes, photos, sounds, own, note);
    const video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.src = URL.createObjectURL(blob);
    const button = document.createElement('button');
    button.className = 'tool-btn';
    button.textContent = '⬇ Save / Share';
    button.onclick = () => void save(blob);
    note(silent ? 'Video तैयार है (बिना आवाज़: voice server set नहीं है)।' : 'Video तैयार है।');
    canvas.replaceWith(video, button);
  } finally {
    making = false;
    void awake?.release();
    void audio.close();
  }
}

export function initVideo(e: Env) {
  env = e;
  const w = window as any;
  const $ = (id: string) => document.getElementById(id)!;
  const holder = document.createElement('div');
  holder.innerHTML = `<section id="video" class="screen">
    <header class="topbar"><button class="icon-btn" onclick="showPage('tools')">‹</button><div class="chat-title">VIDEO STUDIO</div><span class="pill">CODE</span></header>
    <p class="small">अपना idea लिखें। SARA कहानी बनाएगी और video फ़ोन पर ही तैयार होगा।</p>
    <textarea id="videoIdea" class="field prompt-area" placeholder="जैसे: मेरी दुकान के लिए 20 सेकंड का ad..."></textarea>
    <label class="vfile">📷 Photos (वैकल्पिक)<input type="file" id="videoPhotos" accept="image/*" multiple></label>
    <label class="vfile">🎙 अपनी आवाज़ या music (वैकल्पिक)<input type="file" id="videoVoice" accept="audio/*"></label>
    <select id="videoShape" class="field"><option value="tall">Reel / Shorts (9:16)</option><option value="wide">YouTube (16:9)</option><option value="square">Square</option></select>
    <button class="primary wide" id="videoMake">🎬 Video बनाएँ</button>
    <div id="videoOut" class="card" style="margin-top:12px"></div>
  </section>`;
  $('app').insertBefore(holder.firstElementChild!, $('bottomNav'));
  const card = document.createElement('button');
  card.className = 'tool-card';
  card.innerHTML = '<div class="symbol">🎬</div><strong>Video Studio</strong><small>Idea से video</small>';
  card.onclick = () => w.showPage('video');
  document.querySelector('.tool-list')!.prepend(card);
  const options = (): Options => ({
    photos: Array.from(($('videoPhotos') as HTMLInputElement).files ?? []),
    voice: ($('videoVoice') as HTMLInputElement).files?.[0],
    shape: ($('videoShape') as HTMLSelectElement).value as Shape,
  });
  const run = (idea: string, body: HTMLElement) =>
    makeVideo(idea, options(), body).catch((error) => (body.textContent = (error as Error).message));
  $('videoMake').onclick = () => {
    const idea = ($('videoIdea') as HTMLTextAreaElement).value.trim();
    if (!idea) return w.toast('पहले अपना idea लिखें।');
    void run(idea, $('videoOut'));
  };
  // "...video बनाओ" in chat uses the same maker.
  w.makeVideo = (idea: string) => {
    const body = w.bubble('sara');
    void run(idea, body).then(() => w.scrollChat());
  };
}
