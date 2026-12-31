/** The APK has no Express server: the app's /api/* calls are served by Supabase Edge Functions. */
import {buildSaraSystemInstruction} from '../../server/personalityCore';
import {SUPABASE_KEY, SUPABASE_URL, supabase} from './supabase';

export async function callSara(body: unknown, signal?: AbortSignal | null): Promise<Response> {
  const {data} = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Please sign in first (Settings → Sign in with Google).');
  return fetch(`${SUPABASE_URL}/functions/v1/sara-ai`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${token}`, apikey: SUPABASE_KEY, 'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: signal ?? undefined,
  });
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});

export async function readError(res: Response): Promise<string> {
  const body = await res.json().catch(() => ({}));
  return body?.error?.message || body?.message || `Request failed (${res.status}).`;
}

async function ask(body: Record<string, unknown>, signal?: AbortSignal | null) {
  const res = await callSara({task: 'chat', ...body}, signal);
  if (!res.ok) throw Object.assign(new Error(await readError(res)), {status: res.status});
  return (await res.json()) as {answer: string; model: string; sources: {title: string; uri: string}[]};
}

const parseJson = (text: string) => JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, ''));

function chatBody(p: any) {
  const system = buildSaraSystemInstruction({
    userDisplayName: p.userDisplayName,
    languagePreference: p.languagePreference,
    playfulnessLevel: p.playfulnessLevel,
    memories: p.memories ?? [],
    knowledgeSources: p.knowledgeSources ?? [],
  });
  const history = (p.history ?? []).slice(-20).map((m: any) => ({role: m.role, content: String(m.content).slice(0, 5000)}));
  return {
    messages: [
      {role: 'system', content: system.slice(0, 40000)},
      ...history,
      {role: 'user', content: p.message || 'Please look at the attached file.'},
    ],
    attachment: p.attachment,
    max_tokens: 8192,
  };
}

async function route(path: string, p: any, signal?: AbortSignal | null): Promise<Response> {
  if (path === '/api/system/status' || path === '/api/diagnostics') {
    const status = {
      platform: 'Supabase Edge', nodeVersion: '-', geminiConfigured: true, elevenLabsConfigured: true,
      blenderBinaryDetected: false, blenderAgentConfigured: false, computerAgentConfigured: false,
      nativeGgufRuntimeAvailable: false, androidBridgeAvailable: false, providers: [],
    };
    return json(path === '/api/system/status' ? status : {
      checkedAt: new Date().toISOString(), uptimeSeconds: 0, serverMemoryMb: 0,
      configuredProvidersCount: 0, totalProvidersCount: 0, status,
    });
  }
  if (path === '/api/chat') {
    const r = await ask(chatBody(p), signal);
    return json({reply: r.answer, modelUsed: r.model});
  }
  if (path === '/api/chat/stream') {
    const r = await ask(chatBody(p), signal);
    const events = [{type: 'chunk', text: r.answer, modelUsed: r.model}, {type: 'done', modelUsed: r.model}];
    return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''), {headers: {'Content-Type': 'text/event-stream'}});
  }
  if (path === '/api/research') {
    const r = await ask({messages: [{role: 'user', content: p.query}], grounding: true}, signal);
    return json({summary: r.answer, sources: r.sources});
  }
  if (path === '/api/website/generate') {
    const existing = JSON.stringify(p.existingFiles ?? []).slice(0, 50000);
    const r = await ask({
      json: true,
      max_tokens: 16384,
      messages: [
        {role: 'system', content: 'You build small static websites. Return only JSON: {"projectName":string,"summary":string,"plan":string[],"files":[{"path":string,"language":string,"content":string}]}. Include index.html. Return every file in full.'},
        {role: 'user', content: `Request: ${p.prompt}\nExisting files (may be empty): ${existing}`},
      ],
    }, signal);
    return json(parseJson(r.answer));
  }
  if (path === '/api/blender/generate') {
    const r = await ask({
      json: true,
      max_tokens: 16384,
      messages: [
        {role: 'system', content: 'Return only JSON: {"title":string,"specification":string,"pythonScript":string}. pythonScript is a Blender 4.x bpy script.'},
        {role: 'user', content: String(p.prompt)},
      ],
    }, signal);
    return json({...parseJson(r.answer), executionStatus: 'script_ready_no_blender_agent', executionNotice: 'Script ready. Run it in Blender on your computer.'});
  }
  if (path === '/api/voice/speak') {
    const res = await callSara({task: 'tts', text: String(p.text).slice(0, 2500)}, signal);
    return res.ok ? res : json({error: await readError(res)}, res.status);
  }
  // Automatic memory extraction is off so it does not use up the user's chat limit.
  if (path === '/api/hlm/extract') return json({candidates: []});
  return json({error: 'This feature is not available in the mobile app.'}, 503);
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await route(path, init?.body ? JSON.parse(String(init.body)) : {}, init?.signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    const message = err instanceof SyntaxError ? 'SARA returned an incomplete result. Try a smaller request.' : err instanceof Error ? err.message : 'Request failed.';
    return json({error: message}, (err as {status?: number}).status ?? 500);
  }
}
