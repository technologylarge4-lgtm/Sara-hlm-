import JSZip from 'jszip';
import {initVideo} from './video';
/** Adds sign-in, Wake Mode, live voice, project preview and SARA Cloud on top of public/app.js. */
import {App as NativeApp} from '@capacitor/app';
import {Browser} from '@capacitor/browser';
import {Capacitor, registerPlugin} from '@capacitor/core';
import {Directory, Encoding, Filesystem} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
import {createClient, type Session} from '@supabase/supabase-js';
import './extra.css';

const URL_ = 'https://dphuohhqvjfpldvjpxsi.supabase.co';
const KEY = 'sb_publishable_3QhB3NNBgj5x_qJ_oLg9_g_HyCKXOdC';
const REDIRECT = 'com.largetechnology.sara://auth-callback';
const supabase = createClient(URL_, KEY, {auth: {flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false}});
const SaraPhone = registerPlugin<{
  wakeStatus(): Promise<{enabled: boolean; accessibility: boolean; heard: string; error: string}>;
  openAccessibility(): Promise<void>;
  openBattery(): Promise<void>;
  setWake(o: {enabled: boolean; token?: string; url?: string; apiKey?: string}): Promise<void>;
  pauseWake(o: {paused: boolean}): Promise<void>;
  listen(): Promise<{text: string}>;
  openAppInfo(): Promise<void>;
  say(o: {text: string; url?: string; token?: string; apiKey?: string}): Promise<void>;
  shutUp(): Promise<void>;
}>('SaraPhone');
const native = Capacitor.isNativePlatform();
const w = window as any;
const $ = (id: string) => document.getElementById(id) as any;
const el = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstChild as HTMLElement;
};
let session: Session | null = null;

/* ---------- Sign in ---------- */
const auth = el(`<div id="auth" class="hidden">
  <div class="lt-orb"><i></i><i></i><i></i><b>L.T</b></div>
  <h2>SARA HLM में साइन इन करें</h2>
  <button class="google" id="gBtn"><span>G</span> Continue with Google</button>
  <div class="or">या</div>
  <input class="field" id="aEmail" type="email" placeholder="Email" autocomplete="email">
  <input class="field" id="aPass" type="password" placeholder="Password (कम से कम 8 अक्षर)">
  <button class="primary wide" id="aIn">Sign in</button>
  <button class="secondary wide" id="aUp">Create account</button>
  <div class="status-note" id="aNote"></div>
  <button class="link-btn" id="aSkip">अभी नहीं</button>
</div>`);
$('app').appendChild(auth);
const note = (t: string) => ($('aNote').textContent = t);
const showAuth = (on: boolean) => auth.classList.toggle('hidden', !on);
// The Google button appears only when Google is switched on in Supabase.
$('gBtn').classList.add('hidden');
auth.querySelector('.or')!.classList.add('hidden');
void fetch(`${URL_}/auth/v1/settings`, {headers: {apikey: KEY}})
  .then((r) => r.json())
  .then((s) => {
    if (!s.external?.google) return;
    $('gBtn').classList.remove('hidden');
    auth.querySelector('.or')!.classList.remove('hidden');
  })
  .catch(() => {});

async function google() {
  note('Google खुल रहा है...');
  const {data, error} = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {redirectTo: native ? REDIRECT : location.origin, skipBrowserRedirect: native, queryParams: {prompt: 'select_account'}},
  });
  if (error) return note(error.message);
  if (native && data.url) await Browser.open({url: data.url});
}

async function email(create: boolean) {
  const creds = {email: $('aEmail').value.trim(), password: $('aPass').value};
  if (!creds.email || creds.password.length < 8) return note('ईमेल और 8 अक्षर का password डालें।');
  note('Please wait...');
  const {data, error} = create ? await supabase.auth.signUp(creds) : await supabase.auth.signInWithPassword(creds);
  note(error ? error.message : create && !data.session ? 'ईमेल में आया confirm link दबाएँ, फिर Sign in करें।' : '');
}
$('gBtn').onclick = () => void google();
$('aIn').onclick = () => void email(false);
$('aUp').onclick = () => void email(true);
$('aSkip').onclick = () => showAuth(false);

const account = el(`<div class="card settings-card"><h3>☁ Account</h3><div class="status-note" id="accNote"></div><button class="primary wide" id="accBtn"></button></div>`);
$('settings').insertBefore(account, $('settings').querySelector('.card'));

function onSession(next: Session | null) {
  session = next;
  // public/app.js reads this to know that SARA Cloud is connected.
  if (next) localStorage.setItem('sara_session', JSON.stringify({a: next.access_token, r: '', x: (next.expires_at ?? 0) * 1000, e: next.user.email}));
  else localStorage.removeItem('sara_session');
  const name = next?.user.user_metadata?.full_name || next?.user.email || 'Guest';
  $('accNote').textContent = next ? `Signed in: ${next.user.email}` : 'Not signed in';
  $('accBtn').textContent = next ? 'Sign out' : 'Sign in';
  const head = document.querySelector('.profile-head') as HTMLElement;
  head.querySelector('h2')!.textContent = name;
  head.querySelector('.avatar')!.textContent = name.slice(0, 1).toUpperCase();
  head.querySelector('.pill')!.textContent = next ? 'Signed in' : 'Guest Session';
  if (next) showAuth(false);
}
$('accBtn').onclick = async () => {
  if (!session) return showAuth(true);
  if (native) await SaraPhone.setWake({enabled: false}).catch(() => {});
  await supabase.rpc('set_device_token', {p_hash: null});
  await supabase.auth.signOut();
  w.clearChat();
};
w.sbToken = async () => {
  const {data} = await supabase.auth.getSession();
  if (!data.session) {
    showAuth(true);
    throw new Error('पहले साइन इन करें।');
  }
  return data.session.access_token;
};
supabase.auth.onAuthStateChange((_e, s) => onSession(s));
void supabase.auth.getSession().then(({data}) => {
  onSession(data.session);
  if (!data.session) showAuth(true);
});
async function openedWith(url: string) {
  if (!url.startsWith(REDIRECT)) return;
  const params = new URL(url).searchParams;
  const code = params.get('code');
  if (code) {
    const {error} = await supabase.auth.exchangeCodeForSession(code);
    if (error) note(error.message);
  } else note(params.get('error_description') ?? 'साइन इन पूरा नहीं हुआ।');
  await Browser.close().catch(() => {});
}
if (native) {
  void NativeApp.addListener('appUrlOpen', ({url}) => void openedWith(url));
  void NativeApp.getLaunchUrl().then((r) => r && openedWith(r.url));
}

async function say(text: string) {
  const {data} = await supabase.auth.getSession();
  await SaraPhone.say({text, url: `${URL_}/functions/v1/sara-control`, token: data.session?.access_token ?? '', apiKey: KEY});
}

/* ---------- Wake Mode ---------- */
const wake = el(`<button class="wake" id="wakeBtn"><span class="wake-core">🎙️</span><span><strong>Wake Mode</strong><small id="wakeText">बंद है</small></span></button>`);
const wakeExtra = el(`<div class="wake-links"><button class="link-btn" id="accessBtn">Accessibility</button><button class="link-btn" id="batteryBtn">Battery: background में चलने दें</button></div>`);
const wakeInfo = el('<p class="small" id="wakeInfo"></p>');
document.querySelector('.orb-stage')!.before(wake, wakeExtra, wakeInfo);
let wakeOn = false;
let access = false;
async function refreshWake() {
  if (!native) return;
  const s = await SaraPhone.wakeStatus();
  wakeOn = s.enabled;
  access = s.accessibility;
  wake.classList.toggle('on', wakeOn);
  $('wakeText').textContent = wakeOn ? 'चालू है। "सारा" बोलिए' : 'बंद है';
  $('accessBtn').textContent = `Accessibility: ${access ? 'On' : 'Off'}`;
  $('wakeInfo').textContent = !wakeOn ? '' : s.error ? s.error : s.heard ? `आखिरी बार सुना: ${s.heard}` : 'अभी तक कुछ नहीं सुना।';
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
wake.onclick = async () => {
  wake.classList.remove('burst');
  void wake.offsetWidth; // restart the animation
  wake.classList.add('burst');
  navigator.vibrate?.(30);
  try {
    if (!native) throw new Error('Wake Mode सिर्फ़ Android ऐप में चलता है।');
    if (wakeOn) {
      await SaraPhone.setWake({enabled: false});
      await supabase.rpc('set_device_token', {p_hash: null});
    } else {
      if (!session) return showAuth(true);
      if (!access) {
        return accessHelp();
      }
      if (!confirm('Wake Mode में mic सुनता रहेगा और काम करते समय स्क्रीन का text AI server पर जाएगा। चालू करें?')) return;
      // A separate token that only works for phone control and can be revoked.
      const token = 'dev_' + hex(crypto.getRandomValues(new Uint8Array(32)));
      const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
      const {error} = await supabase.rpc('set_device_token', {p_hash: hash});
      if (error) throw new Error(error.message);
      await SaraPhone.setWake({enabled: true, token, url: `${URL_}/functions/v1/sara-control`, apiKey: KEY});
    }
  } catch (e) {
    w.toast((e as Error).message);
  }
  await refreshWake();
};
function accessHelp() {
  const view = el(`<div class="full help"><h3>Accessibility चालू करें</h3>
    <p><b>Android 13 या नया फ़ोन:</b> फ़ाइल से install की गई app को फ़ोन पहले रोकता है।</p>
    <ol><li>नीचे "Accessibility खोलें" दबाकर SARA HLM को एक बार on करने की कोशिश करें। "Restricted setting" लिखा आए तो OK दबाकर वापस आएँ।</li>
    <li>"App info खोलें" दबाएँ → ऊपर ⋮ → <b>Allow restricted settings</b> → अपना PIN डालें।</li>
    <li>फिर "Accessibility खोलें" → SARA HLM → On.</li></ol>
    <button class="primary wide" data-a="acc">Accessibility खोलें</button>
    <button class="secondary wide" data-a="info">App info खोलें</button>
    <button class="secondary wide" data-a="x">बंद करें</button></div>`);
  view.onclick = (e) => {
    const action = (e.target as HTMLElement).dataset.a;
    if (action === 'acc') void SaraPhone.openAccessibility();
    if (action === 'info') void SaraPhone.openAppInfo();
    if (action === 'x') view.remove();
  };
  $('app').appendChild(view);
}
$('accessBtn').onclick = () => native && accessHelp();
$('batteryBtn').onclick = () => native && void SaraPhone.openBattery();
void refreshWake();
setInterval(() => void refreshWake(), 2500);

/* ---------- Live voice and voice typing ---------- */
let live = false;
let lastReply = '';
const add = w.addMessage;
w.addMessage = (text: string, type: string) => {
  if (type === 'sara') lastReply = String(text);
  return add(text, type);
};
const liveUi = (status: string) => w.onVoiceServiceStatus({status});
async function talk() {
  await SaraPhone.pauseWake({paused: true});
  try {
    while (live) {
      liveUi('listening');
      const {text} = await SaraPhone.listen();
      if (!live || !text) break;
      w.onLiveTranscript(text);
      liveUi('सोच रही हूँ...');
      lastReply = '';
      await w.sendMessage(text);
      w.showPage('live');
      const clean = lastReply.replace(/```[\s\S]*?```/g, ' कोड चैट में है। ').replace(/[*#`]/g, '').slice(0, 3500);
      if (!live || !clean) continue;
      w.onLiveTranscript(clean);
      w.onLiveSpeaking(true);
      liveUi('बोल रही हूँ...');
      await say(clean);
      w.onLiveSpeaking(false);
    }
  } catch (e) {
    w.toast((e as Error).message);
  }
  live = false;
  w.stopLive();
  await SaraPhone.pauseWake({paused: false});
}
if (native) {
  w.SARA = {
    speakText: (text: string) => void say(text.replace(/```[\s\S]*?```/g, ' ').replace(/[*#`]/g, '')),
    startBackgroundVoiceService: () => {
      live = true;
      void talk();
    },
    stopBackgroundVoiceService: () => {
      live = false;
    },
    stopSpeaking: () => void SaraPhone.shutUp(),
    startVoiceTyping: async () => {
      await SaraPhone.pauseWake({paused: true});
      const {text} = await SaraPhone.listen().catch(() => ({text: ''}));
      await SaraPhone.pauseWake({paused: false});
      if (text) $('chatInput').value = text;
    },
    pickAttachment: () => w.showPage('cloud'),
  };
}
(document.querySelector('.live-note') as HTMLElement).textContent = 'माइक दबाकर बात करें। SARA सुनेगी, जवाब बोलेगी और फिर सुनेगी।';

/* ---------- Project preview inside chat ---------- */
async function shareProject(code: string) {
  if (!native) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([code], {type: 'text/html'}));
    a.download = 'sara-project.html';
    a.click();
    return;
  }
  const file = await Filesystem.writeFile({path: 'sara-project.html', data: code, directory: Directory.Cache, encoding: Encoding.UTF8});
  await Share.share({title: 'SARA project', files: [file.uri]}).catch(() => {});
}
/** The preview frame is sandboxed, where storage throws; give generated apps an in-memory one. */
const SHIM = '<script>for(const k of ["localStorage","sessionStorage"]){try{window[k].length}catch(e){const m=new Map();Object.defineProperty(window,k,{value:{getItem:n=>m.has(n)?m.get(n):null,setItem:(n,v)=>m.set(n,String(v)),removeItem:n=>m.delete(n),clear:()=>m.clear(),key:i=>[...m.keys()][i]??null,get length(){return m.size}}})}}</scr' + 'ipt>';
const withShim = (html: string) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (h) => h + SHIM) : SHIM + html);

interface ProjectFile {
  name: string;
  code: string;
}
export function projectFiles(text: string): ProjectFile[] {
  const files: ProjectFile[] = [];
  const names: Record<string, string> = {html: 'index.html', css: 'style.css', javascript: 'script.js', js: 'script.js', python: 'main.py', java: 'Main.java', json: 'data.json'};
  text.split('```').forEach((part, i) => {
    if (!(i % 2)) return;
    const info = part.slice(0, part.indexOf('\n')).trim().split(/\s+/);
    const code = part.slice(part.indexOf('\n') + 1);
    // a path given by the model, kept inside the project folder
    let name = (info.slice(1).find((x) => /\.\w+$/.test(x)) ?? (info[0]?.includes('.') ? info[0] : '')).replace(/[^\w./-]/g, '').replace(/\.\.+/g, '.').replace(/^[./]+/, '');
    name ||= names[(info[0] || '').toLowerCase()] ?? `file${files.length + 1}.txt`;
    const same = files.findIndex((f) => f.name === name);
    if (same >= 0) name = `${files.length + 1}-${name}`;
    files.push({name, code});
  });
  return files;
}
/** index.html with its local stylesheets and scripts put inline. */
function page(files: ProjectFile[]) {
  const main = files.find((f) => f.name.endsWith('index.html')) ?? files.find((f) => /<!doctype html|<html/i.test(f.code));
  if (!main) return '';
  const find = (ref: string) => files.find((f) => f !== main && f.name.endsWith(ref.replace(/^\.?\//, '')))?.code;
  return main.code
    .replace(/<link[^>]+href=["']([^"':]+\.css)["'][^>]*>/gi, (tag, ref) => (find(ref) ? `<style>${find(ref)}</style>` : tag))
    .replace(/<script([^>]*)\ssrc=["']([^"':]+\.js)["']([^>]*)><\/script>/gi, (tag, a, ref, b) => (find(ref) ? `<script${a}${b}>${find(ref)}</scr` + 'ipt>' : tag));
}
async function shareZip(files: ProjectFile[]) {
  const zip = new JSZip();
  files.forEach((f) => zip.file(f.name, f.code));
  const name = 'sara-project.zip';
  if (!native) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await zip.generateAsync({type: 'blob'}));
    a.download = name;
    a.click();
    return;
  }
  const file = await Filesystem.writeFile({path: name, data: await zip.generateAsync({type: 'base64'}), directory: Directory.Cache});
  await Share.share({title: 'SARA project', files: [file.uri]}).catch(() => {});
}
function fullScreen(code: string) {
  const view = el(`<div class="full"><button class="secondary">✕ बंद करें</button><iframe sandbox="allow-scripts"></iframe></div>`);
  view.querySelector('iframe')!.srcdoc = withShim(code);
  view.querySelector('button')!.onclick = () => view.remove();
  $('app').appendChild(view);
}
const render = w.render;
w.render = (body: HTMLElement, text: string) => {
  render(body, text);
  const files = projectFiles(text);
  if (!files.length) return;
  const code = page(files);
  const bar = el('<div class="project"></div>');
  bar.append(w.button('🗜 ZIP download', () => void shareZip(files)));
  body.append(bar);
  if (!code) return;
  bar.append(
    w.button('⛶ Full screen', () => fullScreen(code)),
    w.button('☁ Cloud में save', () => void upload([new File([code], 'project.html', {type: 'text/html'})])),
    w.button('⬇ HTML share', () => void shareProject(code)),
  );
  const frame = el('<iframe class="preview" sandbox="allow-scripts"></iframe>') as HTMLIFrameElement;
  frame.srcdoc = withShim(code);
  body.append(frame);
};

/* ---------- SARA Cloud (1 GB) ---------- */
const LIMIT = 1024 * 1048576;
$('app').insertBefore(el(`<section id="cloud" class="screen">
  <header class="topbar"><button class="icon-btn" onclick="showPage('tools')">‹</button><div class="chat-title">SARA CLOUD</div><span class="pill">1 GB</span></header>
  <p class="small" id="cloudUsed"></p>
  <label class="primary wide upload">Upload files<input type="file" multiple hidden id="cloudInput"></label>
  <div id="cloudList"></div>
</section>`), $('bottomNav'));
document.querySelector('.tool-list')!.prepend(
  el(`<button class="tool-card" onclick="showPage('cloud')"><div class="symbol">☁</div><strong>SARA Cloud</strong><small>1 GB storage</small></button>`),
);
const bucket = () => supabase.storage.from('user-files');
let used = 0;
async function loadCloud() {
  $('cloudList').textContent = '';
  if (!session) return ($('cloudUsed').textContent = 'साइन इन करें।');
  const uid = session.user.id;
  const {data, error} = await bucket().list(uid, {limit: 1000, sortBy: {column: 'created_at', order: 'desc'}});
  if (error) return ($('cloudUsed').textContent = error.message);
  used = data.reduce((n, f) => n + Number(f.metadata?.size ?? 0), 0);
  $('cloudUsed').textContent = `${(used / 1048576).toFixed(1)} MB / 1024 MB`;
  for (const f of data) {
    const row = el('<div class="card file"><span></span><button class="tool-btn">Download</button><button class="tool-btn">Delete</button></div>');
    row.querySelector('span')!.textContent = f.name.replace(/^\d+-/, '');
    const [get, del] = Array.from(row.querySelectorAll('button'));
    get.onclick = async () => {
      const r = await bucket().createSignedUrl(`${uid}/${f.name}`, 300, {download: true});
      if (r.data) await Browser.open({url: r.data.signedUrl});
    };
    del.onclick = async () => {
      if (!confirm('यह file delete करें?')) return;
      await bucket().remove([`${uid}/${f.name}`]);
      void loadCloud();
    };
    $('cloudList').appendChild(row);
  }
}
async function upload(files: File[]) {
  if (!session) return showAuth(true);
  await loadCloud();
  let message = 'Cloud में save हो गया।';
  for (const file of files) {
    if (file.size > 50 * 1048576) message = 'एक file अधिकतम 50 MB की हो सकती है।';
    else if (used + file.size > LIMIT) message = '1 GB जगह भर गई है।';
    else {
      const name = file.name.replace(/[^\w. -]/g, '_').slice(-100);
      const {error} = await bucket().upload(`${session.user.id}/${Date.now()}-${name}`, file);
      if (error) message = error.message;
      else used += file.size;
    }
  }
  w.toast(message);
  await loadCloud();
}
$('cloudInput').onchange = (e: Event) => {
  const input = e.target as HTMLInputElement;
  void upload(Array.from(input.files ?? []));
  input.value = '';
};
const showPage = w.showPage;
w.showPage = (page: string) => {
  showPage(page);
  if (page === 'cloud') void loadCloud();
};

/* ---------- Video made by code ---------- */
initVideo({
  native,
  url: URL_,
  key: KEY,
  token: () => w.sbToken(),
});

/* Cards lean towards the finger, for depth. */
const CARDS = '.quick,.tool-card,.card,.suggestion';
document.addEventListener('pointerdown', (e) => {
  const card = (e.target as HTMLElement).closest<HTMLElement>(CARDS);
  if (!card || (e.target as HTMLElement).matches('input,textarea,select')) return;
  const r = card.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5;
  const y = (e.clientY - r.top) / r.height - 0.5;
  card.style.transform = `perspective(600px) rotateX(${-y * 12}deg) rotateY(${x * 12}deg) scale(.97)`;
  const release = () => {
    card.style.transform = '';
    removeEventListener('pointerup', release);
    removeEventListener('pointercancel', release);
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
});
