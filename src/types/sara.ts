export type NavSection =
  | 'home'
  | 'chat'
  | 'create'
  | 'plans'
  | 'phone'
  | 'files'
  | 'connections'
  | 'studio3d'
  | 'settings';

export type SettingsTab =
  | 'general'
  | 'appearance'
  | 'language'
  | 'personality'
  | 'hlm'
  | 'connectors'
  | 'gguf'
  | 'voice'
  | 'devices'
  | 'privacy'
  | 'storage'
  | 'diagnostics';

export type ChatToolMode =
  | 'chat'
  | 'research'
  | 'website'
  | 'studio3d';

export interface UiLocalSettings {
  auraIntensity: 'subtle' | 'vivid' | 'minimal';
  voiceLocale: 'en-IN' | 'hi-IN' | 'en-US';
  continuousVoice: boolean;
  confirmSensitiveActions: boolean;
  autoLogDeviceActions: boolean;
}

export type OperatingMode = 'online' | 'offline';
export type LanguagePreference = 'auto' | 'hinglish' | 'english' | 'hindi';
export type PlayfulnessLevel = 'balanced' | 'subtle' | 'expressive';
export type MemoryCategory =
  | 'fact'
  | 'preference'
  | 'project'
  | 'correction'
  | 'person'
  | 'workflow';
export type MemorySource =
  | 'user_taught'
  | 'conversation_approved'
  | 'correction'
  | 'document';

export interface UserPreferences {
  displayName: string;
  operatingMode: OperatingMode;
  activeProvider: string;
  activeModel: string;
  languagePreference: LanguagePreference;
  playfulnessLevel: PlayfulnessLevel;
  autoExtractMemories: boolean;
}

export interface ConversationThread {
  id: string;
  title: string;
  mode: OperatingMode;
  modelUsed: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
}

export interface ResearchSource {
  title: string;
  uri: string;
}

export interface ChatMessageItem {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed: string;
  mode: OperatingMode;
  attachmentName?: string;
  sources?: ResearchSource[];
  websiteProjectId?: string;
  blenderProjectId?: string;
  feedback: 'none' | 'helpful' | 'corrected';
  correctionNote?: string;
  createdAt: number;
}

export interface WebsiteProjectFile {
  path: string;
  language: string;
  content: string;
}

export interface WebsiteProjectItem {
  id: string;
  projectName: string;
  prompt: string;
  summary: string;
  plan: string[];
  files: WebsiteProjectFile[];
  createdAt: number;
  updatedAt: number;
}

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  source: MemorySource;
  approved: boolean;
  confidence: number;
  tags: string[];
  contradictsId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface KnowledgeSourceItem {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  content: string;
  summary: string;
  sizeBytes: number;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface GgufModelRecord {
  id: string;
  fileName: string;
  displayName: string;
  sizeBytes: number;
  ggufVersion: number | null;
  architecture: string;
  quantization: string;
  tensorCount: number | null;
  contextLength: number | null;
  layerCount: number | null;
  validGgufHeader: boolean;
  compatibilityStatus: 'compatible_header' | 'invalid_file' | 'warning';
  compatibilityNotes: string;
  runtimeStatus: 'unloaded_no_native_runtime';
  estimatedRamMb: number;
  isSelectedTarget: boolean;
  addedAt: number;
}

export interface BlenderProjectItem {
  id: string;
  title: string;
  prompt: string;
  specification: string;
  pythonScript: string;
  targetFormat: 'glb' | 'gltf' | 'obj' | 'blend';
  executionStatus: 'script_ready_no_blender_agent' | 'queued' | 'exported';
  createdAt: number;
  updatedAt: number;
}

export interface ResearchReportItem {
  id: string;
  query: string;
  summary: string;
  sourcesCount: number;
  sources: ResearchSource[];
  createdAt: number;
}

export interface AutomationLogItem {
  id: string;
  target: 'android' | 'computer' | 'web';
  action: string;
  status:
    | 'pending_native_bridge'
    | 'confirmed'
    | 'cancelled'
    | 'revoked'
    | 'emergency_stopped';
  details: string;
  createdAt: number;
}

export interface ProviderStatusInfo {
  id: string;
  name: string;
  configured: boolean;
  defaultModel: string;
  supportsVision: boolean;
  supportsSearch: boolean;
  envVarName: string;
}

export interface SystemRuntimeStatus {
  platform: string;
  nodeVersion: string;
  geminiConfigured: boolean;
  elevenLabsConfigured: boolean;
  blenderBinaryDetected: boolean;
  blenderAgentConfigured: boolean;
  computerAgentConfigured: boolean;
  nativeGgufRuntimeAvailable: boolean;
  androidBridgeAvailable: boolean;
  providers: ProviderStatusInfo[];
}

export interface MemoryCandidateItem {
  category: MemoryCategory;
  title: string;
  content: string;
  tags: string[];
  confidence: number;
  contradictsId?: string;
  contradictionReason?: string;
}

export type ConnectorCategory =
  | 'ai_providers'
  | 'google'
  | 'social'
  | 'development'
  | 'local';

export interface ConnectorDefinition {
  id: string;
  name: string;
  category: ConnectorCategory;
  categoryLabel: string;
  shortDesc: string;
  description: string;
  authType: 'firebase_google' | 'server_secret' | 'oauth2' | 'native_bridge' | 'local_agent';
  permissions: string[];
  setupNote: string;
  envVarName?: string;
  providerId?: string;
  featuredOnAppsPage?: boolean;
}
