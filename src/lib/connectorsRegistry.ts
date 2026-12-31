import type {ConnectorDefinition} from '../types/sara';

export const CONNECTOR_CATEGORIES = [
  {id: 'all', label: 'All'},
  {id: 'ai_providers', label: 'AI Providers'},
  {id: 'google', label: 'Google'},
  {id: 'social', label: 'Social'},
  {id: 'development', label: 'Development'},
  {id: 'local', label: 'Local'},
] as const;

export const CONNECTORS_REGISTRY: ConnectorDefinition[] = [
  // AI PROVIDERS
  {
    id: 'gemini',
    name: 'Google Gemini',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'Default online brain, vision, streaming & web search grounding.',
    description:
      'Powers SARA online reasoning, SSE streaming, multimodal document/image vision, Google Search research, and Website Builder via server-side GEMINI_API_KEY.',
    authType: 'server_secret',
    envVarName: 'GEMINI_API_KEY',
    providerId: 'gemini',
    permissions: ['text.generate', 'vision.analyze', 'search.grounding'],
    setupNote: 'Configured via server-side GEMINI_API_KEY in Settings > Secrets.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'GPT-4o series models routed through server-side proxy.',
    description:
      'Optional cloud LLM provider preserving SARA Personality Core and HLM memory context.',
    authType: 'server_secret',
    envVarName: 'OPENAI_API_KEY',
    providerId: 'openai',
    permissions: ['chat.completions'],
    setupNote: 'Add OPENAI_API_KEY to server environment secrets to activate.',
  },
  {
    id: 'claude',
    name: 'Anthropic Claude',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'Claude Sonnet models for writing, reasoning, and code.',
    description:
      'Optional Anthropic Claude backend routed securely through SARA server endpoints.',
    authType: 'server_secret',
    envVarName: 'ANTHROPIC_API_KEY',
    providerId: 'claude',
    permissions: ['messages.create'],
    setupNote: 'Add ANTHROPIC_API_KEY to server environment secrets to activate.',
  },
  {
    id: 'grok',
    name: 'xAI Grok',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'Grok models via official xAI OpenAI-compatible API.',
    description: 'Optional xAI provider routed server-side with SARA personality intact.',
    authType: 'server_secret',
    envVarName: 'XAI_API_KEY',
    providerId: 'grok',
    permissions: ['chat.completions'],
    setupNote: 'Add XAI_API_KEY to server environment secrets to activate.',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'DeepSeek Chat & coding models via server-side API.',
    description: 'Optional DeepSeek cloud provider for coding and reasoning tasks.',
    authType: 'server_secret',
    envVarName: 'DEEPSEEK_API_KEY',
    providerId: 'deepseek',
    permissions: ['chat.completions'],
    setupNote: 'Add DEEPSEEK_API_KEY to server environment secrets to activate.',
  },
  {
    id: 'groq',
    name: 'Groq',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'Ultra-low-latency Llama inference via Groq Cloud.',
    description: 'Optional high-speed cloud provider routed through SARA server proxy.',
    authType: 'server_secret',
    envVarName: 'GROQ_API_KEY',
    providerId: 'groq',
    permissions: ['chat.completions'],
    setupNote: 'Add GROQ_API_KEY to server environment secrets to activate.',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'Mistral Large models via official Mistral API.',
    description: 'Optional European cloud LLM backend routed server-side.',
    authType: 'server_secret',
    envVarName: 'MISTRAL_API_KEY',
    providerId: 'mistral',
    permissions: ['chat.completions'],
    setupNote: 'Add MISTRAL_API_KEY to server environment secrets to activate.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'ai_providers',
    categoryLabel: 'AI Providers',
    shortDesc: 'Unified multi-model router across 100+ cloud models.',
    description: 'Connect OpenRouter via server-side secret to route additional LLMs.',
    authType: 'server_secret',
    envVarName: 'OPENROUTER_API_KEY',
    providerId: 'openrouter',
    permissions: ['chat.completions'],
    setupNote: 'Add OPENROUTER_API_KEY to server environment secrets to activate.',
  },

  // GOOGLE
  {
    id: 'google_account',
    name: 'Google Account',
    category: 'google',
    categoryLabel: 'Google',
    shortDesc: 'Sign in with Google for private cloud sync.',
    description:
      'Google sign-in through Supabase Auth. Syncs your HLM memories, chats, research reports, websites, and 3D projects privately across devices.',
    authType: 'firebase_google',
    permissions: ['openid', 'email', 'profile'],
    setupNote: 'Needs the Google provider enabled in Supabase. Zero passwords stored.',
    featuredOnAppsPage: true,
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'google',
    categoryLabel: 'Google',
    shortDesc: 'Read permitted email threads and draft replies with confirmation.',
    description:
      'Official Gmail OAuth 2.0 integration. SARA can summarize threads and prepare drafts; sending email always requires explicit approval.',
    authType: 'oauth2',
    permissions: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ],
    setupNote: 'Requires Google Workspace OAuth client setup before connecting.',
  },
  {
    id: 'google_drive',
    name: 'Google Drive',
    category: 'google',
    categoryLabel: 'Google',
    shortDesc: 'Search and read user-authorized Drive documents.',
    description:
      'Official Google Drive OAuth 2.0 read-only integration for bringing Drive files into SARA context.',
    authType: 'oauth2',
    permissions: ['https://www.googleapis.com/auth/drive.readonly'],
    setupNote: 'Requires Google Workspace OAuth client setup before connecting.',
  },
  {
    id: 'google_calendar',
    name: 'Google Calendar',
    category: 'google',
    categoryLabel: 'Google',
    shortDesc: 'Check upcoming schedules and confirm new calendar events.',
    description:
      'Official Google Calendar API integration with explicit confirmation before creating or modifying events.',
    authType: 'oauth2',
    permissions: ['https://www.googleapis.com/auth/calendar.events'],
    setupNote: 'Requires Google Workspace OAuth client setup before connecting.',
  },

  // SOCIAL
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'social',
    categoryLabel: 'Social',
    shortDesc: 'Channel analytics, metadata planning & confirmed video uploads.',
    description:
      'Official YouTube Data & Analytics API integration. Draft titles, descriptions, and schedules; publishing always requires explicit user confirmation.',
    authType: 'oauth2',
    permissions: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
      'https://www.googleapis.com/auth/youtube.upload',
    ],
    setupNote: 'Requires Google Cloud YouTube Data API v3 OAuth credentials.',
    featuredOnAppsPage: true,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    category: 'social',
    categoryLabel: 'Social',
    shortDesc: 'Official Meta Graph API insights and confirmed publishing.',
    description:
      'Connects eligible Professional/Creator Instagram accounts through Meta Graph API OAuth—never uses passwords or unofficial scraping.',
    authType: 'oauth2',
    permissions: [
      'instagram_basic',
      'instagram_manage_insights',
      'instagram_content_publish',
    ],
    setupNote: 'Requires Meta Developer App & official Meta OAuth authorization.',
    featuredOnAppsPage: true,
  },

  // DEVELOPMENT
  {
    id: 'blender',
    name: 'Blender 4.x Agent',
    category: 'development',
    categoryLabel: 'Development',
    shortDesc: 'Execute generated bpy scripts and export genuine GLB/BLEND files.',
    description:
      'Connects SARA 3D Studio to a real local Blender 4.x installation or authorized remote Blender execution agent.',
    authType: 'local_agent',
    envVarName: 'BLENDER_AGENT_URL',
    permissions: ['blender.script.execute', 'blender.export.glb'],
    setupNote:
      'Configure BLENDER_AGENT_URL or run exported .py scripts in local Blender 4.x.',
    featuredOnAppsPage: true,
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'development',
    categoryLabel: 'Development',
    shortDesc: 'Repository inspection, issue planning, and PR assistance.',
    description:
      'Official GitHub OAuth 2.0 integration with least-privilege repository scopes.',
    authType: 'oauth2',
    permissions: ['read:user', 'repo (optional)'],
    setupNote: 'Requires GitHub OAuth App Client ID and server secret.',
    featuredOnAppsPage: true,
  },

  // LOCAL
  {
    id: 'gguf_local',
    name: 'GGUF Model Connector',
    category: 'local',
    categoryLabel: 'Local',
    shortDesc: 'Inspect and bind local GGUF models (LFM2.5-1.2B-Instruct).',
    description:
      'Genuine binary GGUF v2/v3 header parser with Capacitor Android C++/JNI (llama.cpp) native inference architecture.',
    authType: 'native_bridge',
    permissions: ['storage.selected_files', 'native.jni.llm'],
    setupNote:
      'Header inspection works in browser; native token generation activates inside Capacitor Android APK.',
    featuredOnAppsPage: true,
  },
  {
    id: 'local_files',
    name: 'Local File Access',
    category: 'local',
    categoryLabel: 'Local',
    shortDesc: 'Explicit user-selected file reading for chat, HLM & 3D import.',
    description:
      'Uses standard browser File API and Android Storage Access Framework (SAF) strictly on user-selected files.',
    authType: 'native_bridge',
    permissions: ['files.user_selected'],
    setupNote: 'Active in browser via explicit file picker.',
  },
  {
    id: 'computer_agent',
    name: 'Authorized Computer Agent',
    category: 'local',
    categoryLabel: 'Local',
    shortDesc: 'Paired desktop bridge for approved scripts and workspace actions.',
    description:
      'Connects SARA to an explicitly paired local computer agent with token authentication, per-action confirmations, and Emergency Stop.',
    authType: 'local_agent',
    envVarName: 'COMPUTER_AGENT_URL',
    permissions: ['apps.open', 'files.selected', 'scripts.approved'],
    setupNote: 'Configure COMPUTER_AGENT_URL and pair your workstation agent.',
  },
];

export interface ConnectorRuntimeState {
  connected: boolean;
  statusLabel: string;
  tone: 'emerald' | 'blue' | 'amber' | 'slate';
  actionLabel: string;
  canDirectToggle: boolean;
}

export function getConnectorRuntimeState(
  connector: ConnectorDefinition,
  ctx: {
    userSignedIn: boolean;
    systemStatus: {
      geminiConfigured?: boolean;
      blenderBinaryDetected?: boolean;
      blenderAgentConfigured?: boolean;
      computerAgentConfigured?: boolean;
      providers?: Array<{id: string; configured: boolean}>;
    } | null;
    ggufCount: number;
    nativeAndroidRuntime: boolean;
  }
): ConnectorRuntimeState {
  if (connector.id === 'google_account') {
    return ctx.userSignedIn
      ? {
          connected: true,
          statusLabel: 'Connected',
          tone: 'emerald',
          actionLabel: 'Disconnect',
          canDirectToggle: true,
        }
      : {
          connected: false,
          statusLabel: 'Not connected',
          tone: 'slate',
          actionLabel: 'Connect Google',
          canDirectToggle: true,
        };
  }

  if (connector.providerId) {
    const provider = ctx.systemStatus?.providers?.find(
      (p) => p.id === connector.providerId
    );
    const configured =
      connector.providerId === 'gemini'
        ? Boolean(ctx.systemStatus?.geminiConfigured)
        : Boolean(provider?.configured);
    return configured
      ? {
          connected: true,
          statusLabel: 'Configured',
          tone: 'emerald',
          actionLabel: 'Set Active',
          canDirectToggle: true,
        }
      : {
          connected: false,
          statusLabel: 'Key required',
          tone: 'amber',
          actionLabel: 'Setup Info',
          canDirectToggle: false,
        };
  }

  if (connector.id === 'blender') {
    const ready = Boolean(
      ctx.systemStatus?.blenderBinaryDetected ||
        ctx.systemStatus?.blenderAgentConfigured
    );
    return ready
      ? {
          connected: true,
          statusLabel: 'Agent detected',
          tone: 'emerald',
          actionLabel: 'Open 3D Studio',
          canDirectToggle: true,
        }
      : {
          connected: false,
          statusLabel: 'Script-only (Agent offline)',
          tone: 'amber',
          actionLabel: 'Open 3D Studio',
          canDirectToggle: true,
        };
  }

  if (connector.id === 'gguf_local') {
    if (ctx.nativeAndroidRuntime && ctx.ggufCount > 0) {
      return {
        connected: true,
        statusLabel: 'Android JNI Ready',
        tone: 'emerald',
        actionLabel: 'Manage GGUF',
        canDirectToggle: true,
      };
    }
    return {
      connected: ctx.ggufCount > 0,
      statusLabel:
        ctx.ggufCount > 0
          ? `${ctx.ggufCount} GGUF inspected (Web)`
          : 'Browser inspector ready',
      tone: 'blue',
      actionLabel: 'Open GGUF Connector',
      canDirectToggle: true,
    };
  }

  if (connector.id === 'local_files') {
    return {
      connected: true,
      statusLabel: 'Active (User-selected)',
      tone: 'emerald',
      actionLabel: 'Managed by Browser',
      canDirectToggle: false,
    };
  }

  if (connector.id === 'computer_agent') {
    const ready = Boolean(ctx.systemStatus?.computerAgentConfigured);
    return ready
      ? {
          connected: true,
          statusLabel: 'Agent configured',
          tone: 'emerald',
          actionLabel: 'Manage Permissions',
          canDirectToggle: true,
        }
      : {
          connected: false,
          statusLabel: 'External agent required',
          tone: 'amber',
          actionLabel: 'Configure',
          canDirectToggle: true,
        };
  }

  // Official OAuth apps (Gmail, Drive, Calendar, YouTube, Instagram, GitHub)
  return {
    connected: false,
    statusLabel: 'Credentials required',
    tone: 'amber',
    actionLabel: 'Setup Info',
    canDirectToggle: false,
  };
}

