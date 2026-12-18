import 'dotenv/config';
import express from 'express';
import {GoogleGenAI} from '@google/genai';
import path from 'path';
import {fileURLToPath} from 'url';
import {
  extractHlmMemoryCandidates,
  generateBlenderProjectBlueprint,
  generateGeminiSaraReply,
  generateWebsiteProject,
  runGeminiGroundedResearch,
  streamGeminiSaraReply,
} from './server/geminiClient.ts';
import {
  generateExternalProviderReply,
  synthesizeElevenLabsSpeech,
} from './server/externalProviders.ts';
import {getSystemRuntimeStatus} from './server/providerStatus.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // CORS for the Capacitor Android app (origins: https://localhost, capacitor://localhost)
  // and any extra origins listed in ALLOWED_ORIGINS (comma separated).
  const allowedOrigins = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    ...(process.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
  ]);
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.json({limit: '15mb'}));

  // Membership redemption is deliberately fail-closed until a persistent, authenticated
  // membership ledger and signed QR issuer are configured. Never unlock from a decorative QR.
  app.post('/api/membership/redeem', (_req, res) => {
    res.status(503).json({error: 'Membership activation is not configured. Add authenticated account verification, a persistent membership database, signed QR issuance, and redemption/revocation rules before enabling lifetime access.'});
  });

  const videoOperations = new Map<string, any>();
  const mediaRequestWindows = new Map<string, {start: number; count: number}>();
  const mediaAllowed = (req: express.Request, res: express.Response, max: number, windowMs: number) => {
    if (process.env.SARA_MEDIA_ENABLED !== 'true') { res.status(503).json({error: 'Media generation is disabled. Enable it only after configuring Vertex AI billing, authentication, and server-side usage controls.'}); return false; }
    const key = `${req.ip}:${req.path}`; const now = Date.now(); const current = mediaRequestWindows.get(key);
    const next = !current || now - current.start >= windowMs ? {start: now, count: 1} : {start: current.start, count: current.count + 1};
    mediaRequestWindows.set(key, next);
    if (next.count > max) { res.status(429).json({error: 'Media request limit reached. Please wait before trying again.'}); return false; }
    return true;
  };
  const hasVertexMediaConfig = () => Boolean(
    process.env.GOOGLE_CLOUD_PROJECT?.trim() &&
    process.env.GOOGLE_CLOUD_LOCATION?.trim() &&
    process.env.GOOGLE_GENAI_USE_ENTERPRISE === 'true'
  );
  const getVertexMediaClient = () => {
    if (!hasVertexMediaConfig()) throw new Error('Image/video generation requires Vertex AI configuration: GOOGLE_CLOUD_PROJECT, GOOGLE_CLOUD_LOCATION, and GOOGLE_GENAI_USE_ENTERPRISE=true. A GGUF text model cannot replace these media models.');
    return new GoogleGenAI({enterprise: true, project: process.env.GOOGLE_CLOUD_PROJECT, location: process.env.GOOGLE_CLOUD_LOCATION});
  };

  app.post('/api/media/image', async (req, res) => {
    if (!mediaAllowed(req, res, 4, 60_000)) return;
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt || prompt.length > 4000) { res.status(400).json({error: 'Enter an image prompt (maximum 4,000 characters).'}); return; }
      const ai = getVertexMediaClient();
      const result = await ai.models.generateImages({model: process.env.SARA_IMAGE_MODEL || 'imagen-4.0-generate-001', prompt, config: {numberOfImages: 1, aspectRatio: '1:1'}});
      const bytes = result.generatedImages?.[0]?.image?.imageBytes;
      if (!bytes) { res.status(502).json({error: 'The image provider returned no image.'}); return; }
      res.json({mimeType: 'image/png', imageBase64: bytes});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image generation failed.';
      res.status(msg.includes('requires Vertex AI configuration') ? 503 : 502).json({error: msg});
    }
  });

  app.post('/api/media/video/start', async (req, res) => {
    if (!mediaAllowed(req, res, 2, 60 * 60_000)) return;
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt || prompt.length > 3000) { res.status(400).json({error: 'Enter a video prompt (maximum 3,000 characters).'}); return; }
      const ai = getVertexMediaClient();
      const operation = await ai.models.generateVideos({model: process.env.SARA_VIDEO_MODEL || 'veo-3.1-fast-generate-001', source: {prompt}, config: {numberOfVideos: 1, durationSeconds: 5, aspectRatio: '16:9', enhancePrompt: true}});
      const id = String(operation.name || `video-${Date.now()}`);
      videoOperations.set(id, operation);
      res.status(202).json({operationId: id, status: operation.done ? 'completed' : 'processing'});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video generation failed.';
      res.status(msg.includes('requires Vertex AI configuration') ? 503 : 502).json({error: msg});
    }
  });

  app.get('/api/media/video/status/:id', async (req, res) => {
    try {
      const operation = videoOperations.get(req.params.id);
      if (!operation) { res.status(404).json({error: 'Video operation not found. It may have expired after a server restart.'}); return; }
      const ai = getVertexMediaClient();
      const current = operation.done ? operation : await ai.operations.getVideosOperation({operation});
      videoOperations.set(req.params.id, current);
      if (current.error) { res.status(502).json({status: 'failed', error: JSON.stringify(current.error)}); return; }
      const video = current.response?.generatedVideos?.[0]?.video;
      res.json({status: current.done ? 'completed' : 'processing', videoUri: video?.uri || null});
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Could not check video status.'});
    }
  });

  // Real system & provider runtime status (never exposes secrets)
  app.get('/api/system/status', (_req, res) => {
    res.json(getSystemRuntimeStatus());
  });

  // Live backend diagnostics endpoint
  app.get('/api/diagnostics', (_req, res) => {
    const status = getSystemRuntimeStatus();
    const mem = process.memoryUsage();
    res.json({
      checkedAt: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      serverMemoryMb: Math.round(mem.rss / (1024 * 1024)),
      configuredProvidersCount: status.providers.filter((p) => p.configured).length,
      totalProvidersCount: status.providers.length,
      status,
    });
  });

  // Primary SARA conversation endpoint (non-streaming JSON)
  app.post('/api/chat', async (req, res) => {
    try {
      const {
        message = '',
        history = [],
        provider = 'gemini',
        model,
        userDisplayName,
        languagePreference = 'auto',
        playfulnessLevel = 'balanced',
        memories = [],
        knowledgeSources = [],
        attachment = null,
      } = req.body ?? {};

      if (typeof message !== 'string' || message.length > 16000) {
        res.status(400).json({error: 'Invalid message payload (max 16,000 characters).'});
        return;
      }

      if (!message.trim() && !attachment) {
        res.status(400).json({error: 'Provide a message or attach a file.'});
        return;
      }

      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (t): t is {role: 'user' | 'assistant'; content: string} =>
                Boolean(t) &&
                (t.role === 'user' || t.role === 'assistant') &&
                typeof t.content === 'string'
            )
            .slice(-20)
        : [];

      let result: {reply: string; modelUsed: string};
      if (provider === 'gemini') {
        result = await generateGeminiSaraReply({
          message,
          history: safeHistory,
          model,
          userDisplayName,
          languagePreference,
          playfulnessLevel,
          memories: Array.isArray(memories) ? memories : [],
          knowledgeSources: Array.isArray(knowledgeSources) ? knowledgeSources : [],
          attachment,
        });
      } else {
        result = await generateExternalProviderReply({
          provider: String(provider),
          model,
          message,
          history: safeHistory,
          userDisplayName,
          languagePreference,
          playfulnessLevel,
          memories: Array.isArray(memories) ? memories : [],
          knowledgeSources: Array.isArray(knowledgeSources) ? knowledgeSources : [],
        });
      }

      res.json({
        reply: result.reply,
        modelUsed: result.modelUsed,
        provider,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error.';
      const status = msg.includes('not configured') ? 503 : 500;
      res.status(status).json({error: msg});
    }
  });

  // Real SSE Streaming SARA conversation endpoint
  app.post('/api/chat/stream', async (req, res) => {
    const {
      message = '',
      history = [],
      provider = 'gemini',
      model,
      userDisplayName,
      languagePreference = 'auto',
      playfulnessLevel = 'balanced',
      memories = [],
      knowledgeSources = [],
      attachment = null,
    } = req.body ?? {};

    if (typeof message !== 'string' || message.length > 16000) {
      res.status(400).json({error: 'Invalid message payload (max 16,000 characters).'});
      return;
    }

    if (!message.trim() && !attachment) {
      res.status(400).json({error: 'Provide a message or attach a file.'});
      return;
    }

    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (t): t is {role: 'user' | 'assistant'; content: string} =>
              Boolean(t) &&
              (t.role === 'user' || t.role === 'assistant') &&
              typeof t.content === 'string'
          )
          .slice(-20)
      : [];

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      if (provider === 'gemini') {
        let modelUsed = 'gemini-4-hydrogen';
        for await (const part of streamGeminiSaraReply({
          message,
          history: safeHistory,
          model,
          userDisplayName,
          languagePreference,
          playfulnessLevel,
          memories: Array.isArray(memories) ? memories : [],
          knowledgeSources: Array.isArray(knowledgeSources) ? knowledgeSources : [],
          attachment,
        })) {
          if (clientClosed) break;
          modelUsed = part.modelUsed;
          if (part.chunk) {
            writeEvent({type: 'chunk', text: part.chunk, modelUsed});
          }
        }
        writeEvent({type: 'done', modelUsed});
      } else {
        const result = await generateExternalProviderReply({
          provider: String(provider),
          model,
          message,
          history: safeHistory,
          userDisplayName,
          languagePreference,
          playfulnessLevel,
          memories: Array.isArray(memories) ? memories : [],
          knowledgeSources: Array.isArray(knowledgeSources) ? knowledgeSources : [],
        });
        writeEvent({type: 'chunk', text: result.reply, modelUsed: result.modelUsed});
        writeEvent({type: 'done', modelUsed: result.modelUsed});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Streaming failed.';
      writeEvent({type: 'error', error: msg});
    } finally {
      if (!clientClosed) {
        res.end();
      }
    }
  });

  // HLM Memory Candidate & Contradiction Extractor
  app.post('/api/hlm/extract', async (req, res) => {
    try {
      const {userMessage, assistantReply, existingMemories = []} = req.body ?? {};
      if (typeof userMessage !== 'string' || typeof assistantReply !== 'string') {
        res.status(400).json({error: 'userMessage and assistantReply are required.'});
        return;
      }
      const candidates = await extractHlmMemoryCandidates(
        userMessage,
        assistantReply,
        Array.isArray(existingMemories) ? existingMemories : []
      );
      res.json({candidates});
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Memory extraction failed.';
      res.status(500).json({error: msg, candidates: []});
    }
  });

  // Real Grounded Web Research Agent (Google Search Grounding)
  app.post('/api/research', async (req, res) => {
    try {
      const {query, memories = []} = req.body ?? {};
      if (typeof query !== 'string' || query.trim().length < 2 || query.length > 500) {
        res.status(400).json({error: 'Enter a research query between 2 and 500 characters.'});
        return;
      }
      const result = await runGeminiGroundedResearch(
        query.trim(),
        Array.isArray(memories) ? memories : []
      );
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Web research failed.';
      const status = msg.includes('not configured') ? 503 : 500;
      res.status(status).json({error: msg});
    }
  });

  // SARA Conversational AI Website Builder (creates & edits real multi-file web projects)
  app.post('/api/website/generate', async (req, res) => {
    try {
      const {prompt, existingFiles = [], projectName} = req.body ?? {};
      if (
        typeof prompt !== 'string' ||
        prompt.trim().length < 4 ||
        prompt.length > 6000
      ) {
        res.status(400).json({
          error: 'Describe the website or edit request (4 to 6,000 characters).',
        });
        return;
      }

      const safeExisting = Array.isArray(existingFiles)
        ? existingFiles
            .filter(
              (f): f is {path: string; language: string; content: string} =>
                Boolean(f) &&
                typeof f.path === 'string' &&
                typeof f.content === 'string' &&
                !f.path.includes('..') &&
                !f.path.startsWith('/')
            )
            .slice(0, 14)
        : [];

      const project = await generateWebsiteProject({
        prompt: prompt.trim(),
        existingFiles: safeExisting,
        projectName:
          typeof projectName === 'string' ? projectName.slice(0, 120) : undefined,
      });

      res.json({
        ...project,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Website generation failed.';
      const status = msg.includes('not configured') ? 503 : 500;
      res.status(status).json({error: msg});
    }
  });

  // SARA 3D Studio — Blender Specification & Python Script Generator
  app.post('/api/blender/generate', async (req, res) => {
    try {
      const {prompt, targetFormat = 'glb'} = req.body ?? {};
      const allowedFormats = ['glb', 'gltf', 'obj', 'blend'] as const;
      const fmt = allowedFormats.includes(targetFormat) ? targetFormat : 'glb';

      if (typeof prompt !== 'string' || prompt.trim().length < 5 || prompt.length > 4000) {
        res.status(400).json({error: 'Describe your 3D project (5 to 4,000 characters).'});
        return;
      }

      const blueprint = await generateBlenderProjectBlueprint(prompt.trim(), fmt);
      const status = getSystemRuntimeStatus();

      res.json({
        ...blueprint,
        targetFormat: fmt,
        executionStatus: 'script_ready_no_blender_agent',
        blenderExecuted: false,
        executionNotice: status.blenderAgentConfigured
          ? 'Script prepared. Dispatch to your paired Blender execution agent to render and export.'
          : 'Blender is not installed on this server and no local Blender agent is paired. Your 3D specification and runnable Blender Python (bpy) script are ready to download and run locally—no GLB render has been simulated.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '3D blueprint generation failed.';
      const status = msg.includes('not configured') ? 503 : 500;
      res.status(status).json({error: msg});
    }
  });

  // Honest Blender execution dispatcher (never fakes execution)
  app.post('/api/blender/execute', (_req, res) => {
    const status = getSystemRuntimeStatus();
    if (!status.blenderBinaryDetected && !status.blenderAgentConfigured) {
      res.status(503).json({
        executed: false,
        error:
          'No Blender binary or authorized Blender execution agent is connected. Configure BLENDER_AGENT_URL in server secrets or download the .py script and run it locally in Blender 4.x.',
      });
      return;
    }
    res.status(501).json({
      executed: false,
      error:
        'Remote Blender agent pairing handshake has not been completed yet. Download the generated .py script to execute locally.',
    });
  });

  // SARA Voice Agent — Real ElevenLabs Server-Side Proxy (no silent fallback)
  app.post('/api/voice/speak', async (req, res) => {
    try {
      const {text} = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({error: 'Text is required for voice synthesis.'});
        return;
      }
      const {audioBuffer, contentType} = await synthesizeElevenLabsSpeech(text);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.send(Buffer.from(audioBuffer));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ElevenLabs synthesis failed.';
      const status = msg.includes('not configured') ? 503 : 502;
      res.status(status).json({error: msg, configured: !msg.includes('not configured')});
    }
  });

  // Vite dev middleware or static production build
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SARA HLM server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SARA HLM server:', err);
  process.exit(1);
});
