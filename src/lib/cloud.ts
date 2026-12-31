/** Supabase-backed sign-in and per-user data sync (small Firestore-like API used by the store). */
import {App as NativeApp} from '@capacitor/app';
import {Browser} from '@capacitor/browser';
import {Capacitor, registerPlugin} from '@capacitor/core';
import type {Session} from '@supabase/supabase-js';
import {SUPABASE_KEY, SUPABASE_URL, supabase} from './supabase';

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}
const REDIRECT = 'com.largetechnology.sara://auth-callback';

function toUser(session: Session | null): User | null {
  const u = session?.user;
  if (!u) return null;
  return {
    uid: u.id,
    email: u.email ?? null,
    displayName: (u.user_metadata?.full_name as string) || (u.user_metadata?.name as string) || null,
    photoURL: (u.user_metadata?.avatar_url as string) || null,
    emailVerified: true,
  };
}

async function finishNativeSignIn(url: string) {
  if (!url.startsWith(REDIRECT)) return;
  const code = new URL(url).searchParams.get('code');
  if (code) {
    const {error} = await supabase.auth.exchangeCodeForSession(code);
    if (error) console.error('Sign-in failed', error.message);
  }
  await Browser.close().catch(() => {});
}

if (Capacitor.isNativePlatform()) {
  NativeApp.addListener('appUrlOpen', ({url}) => void finishNativeSignIn(url));
  void NativeApp.getLaunchUrl().then((r) => (r?.url ? finishNativeSignIn(r.url) : undefined));
}

export const auth = {name: 'supabase'};
export const db = {name: 'supabase'};

export function onAuthStateChanged(_auth: unknown, cb: (user: User | null) => void) {
  let last: string | undefined;
  const {data} = supabase.auth.onAuthStateChange((_event, session) => {
    const id = session?.user.id ?? '';
    if (id === last) return; // ignore token refreshes
    last = id;
    cb(toUser(session));
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithGoogle() {
  const native = Capacitor.isNativePlatform();
  const settings = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {headers: {apikey: SUPABASE_KEY}}).then((r) => r.json()).catch(() => null);
  if (settings && !settings.external?.google) throw new Error('Google sign-in is not switched on yet. Use email in the Plans screen.');
  const {data, error} = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {redirectTo: native ? REDIRECT : window.location.origin, skipBrowserRedirect: native},
  });
  if (error) throw error;
  if (native && data.url) await Browser.open({url: data.url});
}

export async function signOutUser() {
  if (Capacitor.isNativePlatform()) {
    await registerPlugin<{setWake(o: {enabled: boolean}): Promise<void>}>('SaraPhone').setWake({enabled: false}).catch(() => {});
    await supabase.rpc('set_device_token', {p_hash: null});
  }
  await supabase.auth.signOut();
  // Do not leave one user's chats on a shared phone.
  Object.keys(localStorage)
    .filter((k) => k.startsWith('sara_hlm_v1_'))
    .forEach((k) => localStorage.removeItem(k));
  window.location.reload();
}

export async function testFirestoreConnection() {
  const {error} = await supabase.from('plans').select('id').limit(1);
  return {reachable: !error, message: error ? 'Cloud unreachable' : 'Cloud connected'};
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}
export function handleFirestoreError(error: unknown, operation: OperationType, path: string | null): never {
  console.error('Cloud sync error', operation, path, error);
  throw error instanceof Error ? error : new Error(String((error as {message?: string})?.message ?? error));
}

export class Timestamp {
  constructor(private ms: number) {}
  toMillis() {
    return this.ms;
  }
}
export const serverTimestamp = () => ({__ts: Date.now()});

type Data = Record<string, any>;
interface Ref {path: string; id: string}
interface Constraint {type: 'where' | 'orderBy' | 'limit'; field?: string; value?: any; dir?: 'asc' | 'desc'}

export const collection = (_db: unknown, ...parts: string[]) => ({path: parts.join('/')});
export const doc = (_db: unknown, ...parts: string[]): Ref => ({path: parts.slice(0, -1).join('/'), id: parts[parts.length - 1]});
export const where = (field: string, _op: '==', value: any): Constraint => ({type: 'where', field, value});
export const orderBy = (field: string, dir: 'asc' | 'desc' = 'asc'): Constraint => ({type: 'orderBy', field, dir});
export const limit = (value: number): Constraint => ({type: 'limit', value});
export const query = (col: {path: string}, ...constraints: Constraint[]) => ({...col, constraints});

const revive = (data: Data): Data =>
  Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v && typeof v === 'object' && '__ts' in v ? new Timestamp(v.__ts) : v]));

async function readRow(ref: Ref): Promise<Data | null> {
  const {data, error} = await supabase.from('app_docs').select('data').eq('path', ref.path).eq('id', ref.id).maybeSingle();
  if (error) throw error;
  return (data?.data as Data) ?? null;
}
export async function getDoc(ref: Ref) {
  const row = await readRow(ref);
  return {exists: () => row !== null, data: () => revive(row ?? {}), id: ref.id};
}
export async function setDoc(ref: Ref, data: Data) {
  const {error} = await supabase
    .from('app_docs')
    .upsert({path: ref.path, id: ref.id, data, updated_at: new Date().toISOString()}, {onConflict: 'user_id,path,id'});
  if (error) throw error;
}
export async function updateDoc(ref: Ref, patch: Data) {
  await setDoc(ref, {...((await readRow(ref)) ?? {}), ...patch});
}
export async function deleteDoc(ref: Ref) {
  const {error} = await supabase.from('app_docs').delete().eq('path', ref.path).eq('id', ref.id);
  if (error) throw error;
}
export async function getDocs(q: {path: string; constraints?: Constraint[]}) {
  const {data, error} = await supabase
    .from('app_docs')
    .select('id, data')
    .eq('path', q.path)
    .order('updated_at', {ascending: false})
    .limit(200);
  if (error) throw error;
  let rows = (data ?? []) as {id: string; data: Data}[];
  const num = (v: any) => (v && typeof v === 'object' && '__ts' in v ? v.__ts : v);
  for (const c of q.constraints ?? []) {
    if (c.type === 'where') rows = rows.filter((r) => r.data[c.field!] === c.value);
    if (c.type === 'orderBy') {
      const sign = c.dir === 'desc' ? -1 : 1;
      rows.sort((a, b) => (num(a.data[c.field!]) > num(b.data[c.field!]) ? sign : -sign));
    }
    if (c.type === 'limit') rows = rows.slice(0, c.value);
  }
  return {docs: rows.map((r) => ({id: r.id, data: () => revive(r.data)}))};
}
