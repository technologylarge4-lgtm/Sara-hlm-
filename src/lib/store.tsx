import {apiFetch} from './api';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  auth, collection, db, deleteDoc, doc, getDoc, getDocs, handleFirestoreError, limit,
  onAuthStateChanged, OperationType, orderBy, query, serverTimestamp, setDoc, signInWithGoogle,
  signOutUser, testFirestoreConnection, Timestamp, type User, updateDoc, where,
} from './cloud';
import type {
  AutomationLogItem,
  BlenderProjectItem,
  ChatMessageItem,
  ChatToolMode,
  ConversationThread,
  GgufModelRecord,
  KnowledgeSourceItem,
  MemoryCategory,
  MemoryItem,
  MemorySource,
  NavSection,
  ResearchReportItem,
  SettingsTab,
  SystemRuntimeStatus,
  UiLocalSettings,
  UserPreferences,
  WebsiteProjectFile,
  WebsiteProjectItem,
} from '../types/sara';

const LOCAL_PREFIX = 'sara_hlm_v1_';

const DEFAULT_PREFS: UserPreferences = {
  displayName: 'User',
  operatingMode: 'online',
  activeProvider: 'gemini',
  activeModel: 'gemini-4-hydrogen',
  languagePreference: 'auto',
  playfulnessLevel: 'balanced',
  autoExtractMemories: true,
};

const DEFAULT_UI_SETTINGS: UiLocalSettings = {
  auraIntensity: 'subtle',
  voiceLocale: 'en-IN',
  continuousVoice: false,
  confirmSensitiveActions: true,
  autoLogDeviceActions: true,
};

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, val: T): void {
  try {
    localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(val));
  } catch {
    // Ignore quota errors
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeForDuplicateCheck(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').trim();
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  existingMemory?: MemoryItem;
}

interface SaraStoreValue {
  nav: NavSection;
  setNav: (s: NavSection) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  openSettings: (tab: SettingsTab) => void;
  pendingQuickPrompt: string | null;
  pendingQuickTool: ChatToolMode | null;
  launchQuickCommand: (prompt: string, tool?: ChatToolMode) => void;
  consumeQuickPrompt: () => string | null;
  consumeQuickTool: () => ChatToolMode | null;
  openLiveOnChat: boolean;
  setOpenLiveOnChat: (open: boolean) => void;
  openLiveVoiceInChat: () => void;
  startNewChat: () => void;
  uiSettings: UiLocalSettings;
  updateUiSettings: (patch: Partial<UiLocalSettings>) => void;
  user: User | null;
  authReady: boolean;
  firestoreConnected: boolean;
  signingIn: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  systemStatus: SystemRuntimeStatus | null;
  refreshSystemStatus: () => Promise<void>;
  prefs: UserPreferences;
  updatePrefs: (patch: Partial<UserPreferences>) => Promise<void>;
  conversations: ConversationThread[];
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  messages: ChatMessageItem[];
  allMessagesMap: Record<string, ChatMessageItem[]>;
  loadingMessages: boolean;
  createConversation: (title: string) => Promise<ConversationThread>;
  appendMessage: (
    conversationId: string,
    msg: Omit<ChatMessageItem, 'id' | 'conversationId' | 'createdAt'>
  ) => Promise<ChatMessageItem>;
  clearConversationMessages: (conversationId: string) => Promise<void>;
  truncateConversationBefore: (
    conversationId: string,
    messageId: string
  ) => Promise<ChatMessageItem[]>;
  updateMessageFeedback: (
    conversationId: string,
    messageId: string,
    feedback: 'none' | 'helpful' | 'corrected',
    correctionNote?: string
  ) => Promise<void>;
  deleteConversation: (conversationId: string) => Promise<void>;
  memories: MemoryItem[];
  checkDuplicateMemory: (title: string, content: string) => DuplicateCheckResult;
  addMemory: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    source: MemorySource;
    approved?: boolean;
    confidence?: number;
    tags?: string[];
    contradictsId?: string;
  }) => Promise<MemoryItem>;
  updateMemory: (
    id: string,
    patch: Partial<
      Pick<
        MemoryItem,
        'category' | 'title' | 'content' | 'approved' | 'confidence' | 'tags' | 'contradictsId'
      >
    >
  ) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;
  knowledgeSources: KnowledgeSourceItem[];
  addKnowledgeSource: (input: {
    title: string;
    fileName: string;
    mimeType: string;
    content: string;
    summary: string;
    sizeBytes: number;
  }) => Promise<KnowledgeSourceItem>;
  toggleKnowledgeSource: (id: string, enabled: boolean) => Promise<void>;
  deleteKnowledgeSource: (id: string) => Promise<void>;
  ggufModels: GgufModelRecord[];
  addGgufModel: (model: GgufModelRecord) => void;
  setSelectedGgufTarget: (id: string | null) => void;
  removeGgufModel: (id: string) => void;
  websiteProjects: WebsiteProjectItem[];
  activeWebsiteProjectId: string | null;
  setActiveWebsiteProjectId: (id: string | null) => void;
  saveWebsiteProject: (input: {
    id?: string;
    projectName: string;
    prompt: string;
    summary: string;
    plan: string[];
    files: WebsiteProjectFile[];
  }) => WebsiteProjectItem;
  deleteWebsiteProject: (id: string) => void;
  blenderProjects: BlenderProjectItem[];
  activeBlenderProjectId: string | null;
  setActiveBlenderProjectId: (id: string | null) => void;
  openBlenderProjectInStudio: (id: string) => void;
  saveBlenderProject: (input: {
    title: string;
    prompt: string;
    specification: string;
    pythonScript: string;
    targetFormat: 'glb' | 'gltf' | 'obj' | 'blend';
    executionStatus: 'script_ready_no_blender_agent' | 'queued' | 'exported';
  }) => Promise<BlenderProjectItem>;
  deleteBlenderProject: (id: string) => Promise<void>;
  researchReports: ResearchReportItem[];
  saveResearchReport: (input: {
    query: string;
    summary: string;
    sources: Array<{title: string; uri: string}>;
  }) => Promise<ResearchReportItem>;
  deleteResearchReport: (id: string) => Promise<void>;
  automationLogs: AutomationLogItem[];
  addAutomationLog: (input: {
    target: 'android' | 'computer' | 'web';
    action: string;
    status: AutomationLogItem['status'];
    details: string;
  }) => Promise<AutomationLogItem>;
}

const SaraStoreContext = createContext<SaraStoreValue | null>(null);

export const SaraStoreProvider: React.FC<{children: React.ReactNode}> = ({
  children,
}) => {
  const [nav, setNav] = useState<NavSection>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [pendingQuickPrompt, setPendingQuickPrompt] = useState<string | null>(
    null
  );
  const [pendingQuickTool, setPendingQuickTool] = useState<ChatToolMode | null>(
    null
  );
  const [openLiveOnChat, setOpenLiveOnChat] = useState(false);
  const [uiSettings, setUiSettings] = useState<UiLocalSettings>(() => ({
    ...DEFAULT_UI_SETTINGS,
    ...readLocal<Partial<UiLocalSettings>>('uiSettings', {}),
  }));
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemRuntimeStatus | null>(
    null
  );

  const [prefs, setPrefs] = useState<UserPreferences>(() =>
    readLocal<UserPreferences>('prefs', DEFAULT_PREFS)
  );
  const [conversations, setConversations] = useState<ConversationThread[]>(() =>
    readLocal<ConversationThread[]>('conversations', [])
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    () => readLocal<ConversationThread[]>('conversations', [])[0]?.id ?? null
  );
  const [messagesByConv, setMessagesByConv] = useState<
    Record<string, ChatMessageItem[]>
  >(() => readLocal<Record<string, ChatMessageItem[]>>('messagesByConv', {}));
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [memories, setMemories] = useState<MemoryItem[]>(() =>
    readLocal<MemoryItem[]>('memories', [])
  );
  const [knowledgeSources, setKnowledgeSources] = useState<KnowledgeSourceItem[]>(
    () => readLocal<KnowledgeSourceItem[]>('knowledgeSources', [])
  );
  const [ggufModels, setGgufModels] = useState<GgufModelRecord[]>(() =>
    readLocal<GgufModelRecord[]>('ggufModels', [])
  );
  const [websiteProjects, setWebsiteProjects] = useState<WebsiteProjectItem[]>(
    () => readLocal<WebsiteProjectItem[]>('websiteProjects', [])
  );
  const [activeWebsiteProjectId, setActiveWebsiteProjectId] = useState<
    string | null
  >(null);
  const [blenderProjects, setBlenderProjects] = useState<BlenderProjectItem[]>(
    () => readLocal<BlenderProjectItem[]>('blenderProjects', [])
  );
  const [activeBlenderProjectId, setActiveBlenderProjectId] = useState<
    string | null
  >(null);
  const [researchReports, setResearchReports] = useState<ResearchReportItem[]>(
    () => readLocal<ResearchReportItem[]>('researchReports', [])
  );
  const [automationLogs, setAutomationLogs] = useState<AutomationLogItem[]>(() =>
    readLocal<AutomationLogItem[]>('automationLogs', [])
  );

  const refreshSystemStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/api/system/status');
      if (res.ok) {
        const data = (await res.json()) as SystemRuntimeStatus;
        setSystemStatus(data);
      }
    } catch {
      // Offline or server unavailable
    }
  }, []);

  useEffect(() => {
    refreshSystemStatus();
    testFirestoreConnection().then((res) => setFirestoreConnected(res.reachable));
  }, [refreshSystemStatus]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load user's private Firestore records when verified Google account signs in
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const uid = user.uid;

    const loadAll = async () => {
      try {
        // 1. User profile
        const profileRef = doc(db, 'users', uid);
        const profileSnap = await getDoc(profileRef);
        if (profileSnap.exists()) {
          const d = profileSnap.data();
          const loadedPrefs: UserPreferences = {
            displayName: String(d.displayName || user.displayName || 'User'),
            operatingMode: d.operatingMode === 'offline' ? 'offline' : 'online',
            activeProvider: String(d.activeProvider || 'gemini'),
            activeModel: String(d.activeModel || 'gemini-4-hydrogen'),
            languagePreference: d.languagePreference || 'auto',
            playfulnessLevel: d.playfulnessLevel || 'balanced',
            autoExtractMemories: Boolean(d.autoExtractMemories ?? true),
          };
          setPrefs(loadedPrefs);
          writeLocal('prefs', loadedPrefs);
        } else {
          const initPrefs: UserPreferences = {
            ...DEFAULT_PREFS,
            displayName: (user.displayName || 'User').slice(0, 120),
          };
          await setDoc(profileRef, {
            ownerId: uid,
            ...initPrefs,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setPrefs(initPrefs);
          writeLocal('prefs', initPrefs);
        }

        // 2. Conversations
        const convQ = query(
          collection(db, 'conversations'),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(40)
        );
        const convSnap = await getDocs(convQ);
        const loadedConvs: ConversationThread[] = convSnap.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            title: String(d.title || 'Conversation'),
            mode: d.mode === 'offline' ? 'offline' : 'online',
            modelUsed: String(d.modelUsed || 'gemini-4-hydrogen'),
            messageCount: Number(d.messageCount || 0),
            lastMessagePreview: String(d.lastMessagePreview || ''),
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          };
        });
        setConversations(loadedConvs);
        writeLocal('conversations', loadedConvs);
        if (loadedConvs.length > 0) {
          setActiveConversationId((prev) => prev || loadedConvs[0].id);
        }

        // 3. Memories
        const memQ = query(
          collection(db, 'memories'),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(100)
        );
        const memSnap = await getDocs(memQ);
        const loadedMems: MemoryItem[] = memSnap.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            category: d.category || 'fact',
            title: String(d.title || ''),
            content: String(d.content || ''),
            source: d.source || 'user_taught',
            approved: Boolean(d.approved),
            confidence: Number(d.confidence ?? 1),
            tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
            contradictsId: d.contradictsId ? String(d.contradictsId) : undefined,
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          };
        });
        setMemories(loadedMems);
        writeLocal('memories', loadedMems);

        // 4. Knowledge Sources
        const ksQ = query(
          collection(db, 'knowledgeSources'),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(40)
        );
        const ksSnap = await getDocs(ksQ);
        const loadedKs: KnowledgeSourceItem[] = ksSnap.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            title: String(d.title || ''),
            fileName: String(d.fileName || ''),
            mimeType: String(d.mimeType || 'text/plain'),
            content: String(d.content || ''),
            summary: String(d.summary || ''),
            sizeBytes: Number(d.sizeBytes || 0),
            enabled: Boolean(d.enabled),
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          };
        });
        setKnowledgeSources(loadedKs);
        writeLocal('knowledgeSources', loadedKs);

        // 5. Blender Projects
        const bpQ = query(
          collection(db, 'blenderProjects'),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc'),
          limit(30)
        );
        const bpSnap = await getDocs(bpQ);
        const loadedBp: BlenderProjectItem[] = bpSnap.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            title: String(d.title || ''),
            prompt: String(d.prompt || ''),
            specification: String(d.specification || ''),
            pythonScript: String(d.pythonScript || ''),
            targetFormat: d.targetFormat || 'glb',
            executionStatus: d.executionStatus || 'script_ready_no_blender_agent',
            createdAt: toMillis(d.createdAt),
            updatedAt: toMillis(d.updatedAt),
          };
        });
        setBlenderProjects(loadedBp);
        writeLocal('blenderProjects', loadedBp);

        // 6. Research Reports
        const rrQ = query(
          collection(db, 'researchReports'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(30)
        );
        const rrSnap = await getDocs(rrQ);
        const loadedRr: ResearchReportItem[] = rrSnap.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            query: String(d.query || ''),
            summary: String(d.summary || ''),
            sourcesCount: Number(d.sourcesCount || 0),
            sources: Array.isArray(d.sources) ? d.sources : [],
            createdAt: toMillis(d.createdAt),
          };
        });
        setResearchReports(loadedRr);
        writeLocal('researchReports', loadedRr);

        // 7. Automation Logs
        const alQ = query(
          collection(db, 'automationLogs'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        const alSnap = await getDocs(alQ);
        const loadedAl: AutomationLogItem[] = alSnap.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            target: d.target || 'web',
            action: String(d.action || ''),
            status: d.status || 'pending_native_bridge',
            details: String(d.details || ''),
            createdAt: toMillis(d.createdAt),
          };
        });
        setAutomationLogs(loadedAl);
        writeLocal('automationLogs', loadedAl);
      } catch (err) {
        console.error('Failed loading Firestore workspace:', err);
      }
    };

    loadAll();
  }, [authReady, user]);

  // Load messages for active conversation when signed in
  useEffect(() => {
    if (!activeConversationId || !user || !user.emailVerified) return;
    const uid = user.uid;
    let cancelled = false;

    const loadMsgs = async () => {
      setLoadingMessages(true);
      const path = `conversations/${activeConversationId}/messages`;
      try {
        const q = query(
          collection(db, 'conversations', activeConversationId, 'messages'),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'asc'),
          limit(100)
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        const list: ChatMessageItem[] = snap.docs.map((dSnap) => {
          const d = dSnap.data();
          return {
            id: dSnap.id,
            conversationId: activeConversationId,
            role: d.role === 'assistant' ? 'assistant' : 'user',
            content: String(d.content || ''),
            modelUsed: String(d.modelUsed || 'gemini-4-hydrogen'),
            mode: d.mode === 'offline' ? 'offline' : 'online',
            attachmentName: d.attachmentName ? String(d.attachmentName) : undefined,
            feedback: d.feedback || 'none',
            correctionNote: d.correctionNote ? String(d.correctionNote) : undefined,
            createdAt: toMillis(d.createdAt),
          };
        });
        setMessagesByConv((prev) => {
          const prevById = new Map(
            (prev[activeConversationId] || []).map((m) => [m.id, m])
          );
          const merged = list.map((m) => {
            const cached = prevById.get(m.id);
            if (!cached) return m;
            return {
              ...m,
              sources: cached.sources,
              websiteProjectId: cached.websiteProjectId,
              blenderProjectId: cached.blenderProjectId,
            };
          });
          const next = {...prev, [activeConversationId]: merged};
          writeLocal('messagesByConv', next);
          return next;
        });
      } catch (err) {
        if (!cancelled) {
          console.error('Could not load conversation messages:', err);
          if (String(err).includes('Missing or insufficient permissions')) {
            handleFirestoreError(err, OperationType.LIST, path);
          }
        }
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    };

    loadMsgs();
    return () => {
      cancelled = true;
    };
  }, [activeConversationId, user]);

  const openSettings = useCallback((tab: SettingsTab) => {
    setSettingsTab(tab);
    setNav('settings');
  }, []);

  const launchQuickCommand = useCallback(
    (prompt: string, tool?: ChatToolMode) => {
      const clean = prompt.trim();
      if (clean) {
        setPendingQuickPrompt(clean);
      }
      if (tool) {
        setPendingQuickTool(tool);
      }
      setNav('chat');
    },
    []
  );

  const consumeQuickPrompt = useCallback((): string | null => {
    const current = pendingQuickPrompt;
    if (current !== null) {
      setPendingQuickPrompt(null);
    }
    return current;
  }, [pendingQuickPrompt]);

  const consumeQuickTool = useCallback((): ChatToolMode | null => {
    const current = pendingQuickTool;
    if (current !== null) {
      setPendingQuickTool(null);
    }
    return current;
  }, [pendingQuickTool]);

  const openLiveVoiceInChat = useCallback(() => {
    setOpenLiveOnChat(true);
    setNav('chat');
  }, []);

  const startNewChat = useCallback(() => {
    setActiveConversationId(null);
    setActiveWebsiteProjectId(null);
    setNav('chat');
  }, []);

  const updateUiSettings = useCallback((patch: Partial<UiLocalSettings>) => {
    setUiSettings((prev) => {
      const next = {...prev, ...patch};
      writeLocal('uiSettings', next);
      return next;
    });
  }, []);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await signOutUser();
  }, []);

  const updatePrefs = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const next: UserPreferences = {...prefs, ...patch};
      setPrefs(next);
      writeLocal('prefs', next);
      if (user && user.emailVerified) {
        const path = `users/${user.uid}`;
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            displayName: next.displayName.slice(0, 120),
            operatingMode: next.operatingMode,
            activeProvider: next.activeProvider.slice(0, 40),
            activeModel: next.activeModel.slice(0, 120),
            languagePreference: next.languagePreference,
            playfulnessLevel: next.playfulnessLevel,
            autoExtractMemories: next.autoExtractMemories,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    },
    [prefs, user]
  );

  const createConversation = useCallback(
    async (title: string): Promise<ConversationThread> => {
      const id = makeId('conv');
      const now = Date.now();
      const safeTitle = title.trim().slice(0, 180) || 'New Conversation';
      const thread: ConversationThread = {
        id,
        title: safeTitle,
        mode: prefs.operatingMode,
        modelUsed: prefs.activeModel,
        messageCount: 0,
        lastMessagePreview: '',
        createdAt: now,
        updatedAt: now,
      };
      setConversations((prev) => {
        const next = [thread, ...prev];
        writeLocal('conversations', next);
        return next;
      });
      setActiveConversationId(id);

      if (user && user.emailVerified) {
        const path = `conversations/${id}`;
        try {
          await setDoc(doc(db, 'conversations', id), {
            ownerId: user.uid,
            title: safeTitle,
            mode: thread.mode,
            modelUsed: thread.modelUsed.slice(0, 120),
            messageCount: 0,
            lastMessagePreview: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return thread;
    },
    [prefs.activeModel, prefs.operatingMode, user]
  );

  const appendMessage = useCallback(
    async (
      conversationId: string,
      msg: Omit<ChatMessageItem, 'id' | 'conversationId' | 'createdAt'>
    ): Promise<ChatMessageItem> => {
      const id = makeId('msg');
      const now = Date.now();
      const item: ChatMessageItem = {
        ...msg,
        id,
        conversationId,
        content: msg.content.slice(0, 30000),
        createdAt: now,
      };

      const existingCount = (messagesByConv[conversationId] || []).length;
      const newCount = existingCount + 1;
      const preview = item.content.replace(/\s+/g, ' ').slice(0, 220);

      setMessagesByConv((prev) => {
        const list = [...(prev[conversationId] || []), item];
        const next = {...prev, [conversationId]: list};
        writeLocal('messagesByConv', next);
        return next;
      });

      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messageCount: newCount,
                lastMessagePreview: preview,
                modelUsed: item.modelUsed,
                mode: item.mode,
                updatedAt: now,
              }
            : c
        );
        writeLocal('conversations', next);
        return next;
      });

      if (user && user.emailVerified) {
        const msgPath = `conversations/${conversationId}/messages/${id}`;
        try {
          const payload: Record<string, unknown> = {
            ownerId: user.uid,
            conversationId,
            role: item.role,
            content: item.content,
            modelUsed: item.modelUsed.slice(0, 120),
            mode: item.mode,
            feedback: item.feedback,
            createdAt: serverTimestamp(),
          };
          if (item.attachmentName) {
            payload.attachmentName = item.attachmentName.slice(0, 200);
          }
          await setDoc(
            doc(db, 'conversations', conversationId, 'messages', id),
            payload
          );
          await updateDoc(doc(db, 'conversations', conversationId), {
            messageCount: newCount,
            lastMessagePreview: preview,
            modelUsed: item.modelUsed.slice(0, 120),
            mode: item.mode,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, msgPath);
        }
      }
      return item;
    },
    [messagesByConv, user]
  );

  const updateMessageFeedback = useCallback(
    async (
      conversationId: string,
      messageId: string,
      feedback: 'none' | 'helpful' | 'corrected',
      correctionNote?: string
    ) => {
      setMessagesByConv((prev) => {
        const list = (prev[conversationId] || []).map((m) =>
          m.id === messageId
            ? {...m, feedback, correctionNote: correctionNote?.slice(0, 1000)}
            : m
        );
        const next = {...prev, [conversationId]: list};
        writeLocal('messagesByConv', next);
        return next;
      });

      if (user && user.emailVerified) {
        const path = `conversations/${conversationId}/messages/${messageId}`;
        try {
          const updatePayload: Record<string, unknown> = {feedback};
          if (correctionNote) {
            updatePayload.correctionNote = correctionNote.slice(0, 1000);
          }
          await updateDoc(
            doc(db, 'conversations', conversationId, 'messages', messageId),
            updatePayload
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    },
    [user]
  );

  const clearConversationMessages = useCallback(
    async (conversationId: string) => {
      const existing = messagesByConv[conversationId] || [];
      setMessagesByConv((prev) => {
        const next = {...prev, [conversationId]: []};
        writeLocal('messagesByConv', next);
        return next;
      });
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messageCount: 0,
                lastMessagePreview: '',
                updatedAt: Date.now(),
              }
            : c
        );
        writeLocal('conversations', next);
        return next;
      });

      if (user && user.emailVerified) {
        try {
          await Promise.all(
            existing.map((m) =>
              deleteDoc(doc(db, 'conversations', conversationId, 'messages', m.id))
            )
          );
          await updateDoc(doc(db, 'conversations', conversationId), {
            messageCount: 0,
            lastMessagePreview: '',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.DELETE,
            `conversations/${conversationId}/messages`
          );
        }
      }
    },
    [messagesByConv, user]
  );

  const truncateConversationBefore = useCallback(
    async (
      conversationId: string,
      messageId: string
    ): Promise<ChatMessageItem[]> => {
      const existing = messagesByConv[conversationId] || [];
      const idx = existing.findIndex((m) => m.id === messageId);
      if (idx === -1) return existing;

      const kept = existing.slice(0, idx);
      const removed = existing.slice(idx);
      const lastKept = kept[kept.length - 1];
      const preview = lastKept
        ? lastKept.content.replace(/\s+/g, ' ').slice(0, 220)
        : '';

      setMessagesByConv((prev) => {
        const next = {...prev, [conversationId]: kept};
        writeLocal('messagesByConv', next);
        return next;
      });
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messageCount: kept.length,
                lastMessagePreview: preview,
                updatedAt: Date.now(),
              }
            : c
        );
        writeLocal('conversations', next);
        return next;
      });

      if (user && user.emailVerified) {
        try {
          await Promise.all(
            removed.map((m) =>
              deleteDoc(doc(db, 'conversations', conversationId, 'messages', m.id))
            )
          );
          await updateDoc(doc(db, 'conversations', conversationId), {
            messageCount: kept.length,
            lastMessagePreview: preview,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.DELETE,
            `conversations/${conversationId}/messages`
          );
        }
      }

      return kept;
    },
    [messagesByConv, user]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== conversationId);
        writeLocal('conversations', next);
        return next;
      });
      setMessagesByConv((prev) => {
        const next = {...prev};
        delete next[conversationId];
        writeLocal('messagesByConv', next);
        return next;
      });
      setActiveConversationId((prev) => (prev === conversationId ? null : prev));

      if (user && user.emailVerified) {
        const path = `conversations/${conversationId}`;
        try {
          await deleteDoc(doc(db, 'conversations', conversationId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      }
    },
    [user]
  );

  const checkDuplicateMemory = useCallback(
    (title: string, content: string): DuplicateCheckResult => {
      const normTitle = normalizeForDuplicateCheck(title);
      const normContent = normalizeForDuplicateCheck(content);
      const found = memories.find((m) => {
        const mt = normalizeForDuplicateCheck(m.title);
        const mc = normalizeForDuplicateCheck(m.content);
        if (normTitle.length > 3 && mt === normTitle) return true;
        if (normContent.length > 10 && mc === normContent) return true;
        if (
          normContent.length > 16 &&
          (mc.includes(normContent) || normContent.includes(mc))
        ) {
          return true;
        }
        return false;
      });
      return {isDuplicate: Boolean(found), existingMemory: found};
    },
    [memories]
  );

  const addMemory = useCallback(
    async (input: {
      category: MemoryCategory;
      title: string;
      content: string;
      source: MemorySource;
      approved?: boolean;
      confidence?: number;
      tags?: string[];
      contradictsId?: string;
    }): Promise<MemoryItem> => {
      const id = makeId('mem');
      const now = Date.now();
      const safeTags = (input.tags || [])
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 10);

      const item: MemoryItem = {
        id,
        category: input.category,
        title: input.title.trim().slice(0, 160),
        content: input.content.trim().slice(0, 4000),
        source: input.source,
        approved: input.approved ?? true,
        confidence: Math.min(1, Math.max(0, input.confidence ?? 1)),
        tags: safeTags,
        contradictsId: input.contradictsId?.slice(0, 128),
        createdAt: now,
        updatedAt: now,
      };

      setMemories((prev) => {
        const next = [item, ...prev];
        writeLocal('memories', next);
        return next;
      });

      if (user && user.emailVerified) {
        const path = `memories/${id}`;
        try {
          const payload: Record<string, unknown> = {
            ownerId: user.uid,
            category: item.category,
            title: item.title,
            content: item.content,
            source: item.source,
            approved: item.approved,
            confidence: item.confidence,
            tags: item.tags,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (item.contradictsId) {
            payload.contradictsId = item.contradictsId;
          }
          await setDoc(doc(db, 'memories', id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return item;
    },
    [user]
  );

  const updateMemory = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          MemoryItem,
          | 'category'
          | 'title'
          | 'content'
          | 'approved'
          | 'confidence'
          | 'tags'
          | 'contradictsId'
        >
      >
    ) => {
      const now = Date.now();
      setMemories((prev) => {
        const next = prev.map((m) =>
          m.id === id ? {...m, ...patch, updatedAt: now} : m
        );
        writeLocal('memories', next);
        return next;
      });

      if (user && user.emailVerified) {
        const path = `memories/${id}`;
        try {
          const payload: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (patch.category !== undefined) payload.category = patch.category;
          if (patch.title !== undefined) payload.title = patch.title.slice(0, 160);
          if (patch.content !== undefined)
            payload.content = patch.content.slice(0, 4000);
          if (patch.approved !== undefined) payload.approved = patch.approved;
          if (patch.confidence !== undefined)
            payload.confidence = Math.min(1, Math.max(0, patch.confidence));
          if (patch.tags !== undefined)
            payload.tags = patch.tags
              .map((t) => t.trim().slice(0, 40))
              .filter(Boolean)
              .slice(0, 10);
          if (patch.contradictsId !== undefined)
            payload.contradictsId = patch.contradictsId.slice(0, 128);
          await updateDoc(doc(db, 'memories', id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    },
    [user]
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      setMemories((prev) => {
        const next = prev.filter((m) => m.id !== id);
        writeLocal('memories', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `memories/${id}`;
        try {
          await deleteDoc(doc(db, 'memories', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      }
    },
    [user]
  );

  const addKnowledgeSource = useCallback(
    async (input: {
      title: string;
      fileName: string;
      mimeType: string;
      content: string;
      summary: string;
      sizeBytes: number;
    }): Promise<KnowledgeSourceItem> => {
      const id = makeId('ks');
      const now = Date.now();
      const item: KnowledgeSourceItem = {
        id,
        title: input.title.trim().slice(0, 180),
        fileName: input.fileName.trim().slice(0, 200),
        mimeType: input.mimeType.slice(0, 120) || 'text/plain',
        content: input.content.slice(0, 50000),
        summary: input.summary.slice(0, 1200),
        sizeBytes: Math.min(10000000, Math.max(0, Math.round(input.sizeBytes))),
        enabled: true,
        createdAt: now,
        updatedAt: now,
      };

      setKnowledgeSources((prev) => {
        const next = [item, ...prev];
        writeLocal('knowledgeSources', next);
        return next;
      });

      if (user && user.emailVerified) {
        const path = `knowledgeSources/${id}`;
        try {
          await setDoc(doc(db, 'knowledgeSources', id), {
            ownerId: user.uid,
            title: item.title,
            fileName: item.fileName,
            mimeType: item.mimeType,
            content: item.content,
            summary: item.summary,
            sizeBytes: item.sizeBytes,
            enabled: item.enabled,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return item;
    },
    [user]
  );

  const toggleKnowledgeSource = useCallback(
    async (id: string, enabled: boolean) => {
      setKnowledgeSources((prev) => {
        const next = prev.map((k) =>
          k.id === id ? {...k, enabled, updatedAt: Date.now()} : k
        );
        writeLocal('knowledgeSources', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `knowledgeSources/${id}`;
        try {
          await updateDoc(doc(db, 'knowledgeSources', id), {
            enabled,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    },
    [user]
  );

  const deleteKnowledgeSource = useCallback(
    async (id: string) => {
      setKnowledgeSources((prev) => {
        const next = prev.filter((k) => k.id !== id);
        writeLocal('knowledgeSources', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `knowledgeSources/${id}`;
        try {
          await deleteDoc(doc(db, 'knowledgeSources', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      }
    },
    [user]
  );

  const addGgufModel = useCallback((model: GgufModelRecord) => {
    setGgufModels((prev) => {
      const next = [model, ...prev];
      writeLocal('ggufModels', next);
      return next;
    });
  }, []);

  const setSelectedGgufTarget = useCallback((id: string | null) => {
    setGgufModels((prev) => {
      const next = prev.map((m) => ({...m, isSelectedTarget: m.id === id}));
      writeLocal('ggufModels', next);
      return next;
    });
  }, []);

  const removeGgufModel = useCallback((id: string) => {
    setGgufModels((prev) => {
      const next = prev.filter((m) => m.id !== id);
      writeLocal('ggufModels', next);
      return next;
    });
  }, []);

  const saveWebsiteProject = useCallback(
    (input: {
      id?: string;
      projectName: string;
      prompt: string;
      summary: string;
      plan: string[];
      files: WebsiteProjectFile[];
    }): WebsiteProjectItem => {
      const now = Date.now();
      let saved: WebsiteProjectItem | null = null;
      setWebsiteProjects((prev) => {
        const existing = input.id
          ? prev.find((p) => p.id === input.id)
          : undefined;
        const item: WebsiteProjectItem = existing
          ? {
              ...existing,
              projectName: input.projectName.slice(0, 120) || existing.projectName,
              prompt: input.prompt.slice(0, 4000),
              summary: input.summary.slice(0, 2000),
              plan: input.plan.slice(0, 12),
              files: input.files.slice(0, 16),
              updatedAt: now,
            }
          : {
              id: makeId('web'),
              projectName: input.projectName.slice(0, 120) || 'Generated Website',
              prompt: input.prompt.slice(0, 4000),
              summary: input.summary.slice(0, 2000),
              plan: input.plan.slice(0, 12),
              files: input.files.slice(0, 16),
              createdAt: now,
              updatedAt: now,
            };
        saved = item;
        const next = existing
          ? [item, ...prev.filter((p) => p.id !== existing.id)]
          : [item, ...prev].slice(0, 20);
        writeLocal('websiteProjects', next);
        return next;
      });
      const result: WebsiteProjectItem = saved || {
        id: input.id || makeId('web'),
        projectName: input.projectName.slice(0, 120) || 'Generated Website',
        prompt: input.prompt.slice(0, 4000),
        summary: input.summary.slice(0, 2000),
        plan: input.plan.slice(0, 12),
        files: input.files.slice(0, 16),
        createdAt: now,
        updatedAt: now,
      };
      setActiveWebsiteProjectId(result.id);
      return result;
    },
    []
  );

  const deleteWebsiteProject = useCallback((id: string) => {
    setWebsiteProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      writeLocal('websiteProjects', next);
      return next;
    });
    setActiveWebsiteProjectId((prev) => (prev === id ? null : prev));
  }, []);

  const openBlenderProjectInStudio = useCallback((id: string) => {
    setActiveBlenderProjectId(id);
    setNav('studio3d');
  }, []);

  const saveBlenderProject = useCallback(
    async (input: {
      title: string;
      prompt: string;
      specification: string;
      pythonScript: string;
      targetFormat: 'glb' | 'gltf' | 'obj' | 'blend';
      executionStatus: 'script_ready_no_blender_agent' | 'queued' | 'exported';
    }): Promise<BlenderProjectItem> => {
      const id = makeId('blend');
      const now = Date.now();
      const item: BlenderProjectItem = {
        id,
        title: input.title.slice(0, 180),
        prompt: input.prompt.slice(0, 4000),
        specification: input.specification.slice(0, 12000),
        pythonScript: input.pythonScript.slice(0, 40000),
        targetFormat: input.targetFormat,
        executionStatus: input.executionStatus,
        createdAt: now,
        updatedAt: now,
      };
      setBlenderProjects((prev) => {
        const next = [item, ...prev];
        writeLocal('blenderProjects', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `blenderProjects/${id}`;
        try {
          await setDoc(doc(db, 'blenderProjects', id), {
            ownerId: user.uid,
            title: item.title,
            prompt: item.prompt,
            specification: item.specification,
            pythonScript: item.pythonScript,
            targetFormat: item.targetFormat,
            executionStatus: item.executionStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return item;
    },
    [user]
  );

  const deleteBlenderProject = useCallback(
    async (id: string) => {
      setBlenderProjects((prev) => {
        const next = prev.filter((p) => p.id !== id);
        writeLocal('blenderProjects', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `blenderProjects/${id}`;
        try {
          await deleteDoc(doc(db, 'blenderProjects', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      }
    },
    [user]
  );

  const saveResearchReport = useCallback(
    async (input: {
      query: string;
      summary: string;
      sources: Array<{title: string; uri: string}>;
    }): Promise<ResearchReportItem> => {
      const id = makeId('res');
      const now = Date.now();
      const safeSources = input.sources.slice(0, 25);
      const item: ResearchReportItem = {
        id,
        query: input.query.slice(0, 500),
        summary: input.summary.slice(0, 20000),
        sourcesCount: safeSources.length,
        sources: safeSources,
        createdAt: now,
      };
      setResearchReports((prev) => {
        const next = [item, ...prev];
        writeLocal('researchReports', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `researchReports/${id}`;
        try {
          await setDoc(doc(db, 'researchReports', id), {
            ownerId: user.uid,
            query: item.query,
            summary: item.summary,
            sourcesCount: item.sourcesCount,
            sources: item.sources,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return item;
    },
    [user]
  );

  const deleteResearchReport = useCallback(
    async (id: string) => {
      setResearchReports((prev) => {
        const next = prev.filter((r) => r.id !== id);
        writeLocal('researchReports', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `researchReports/${id}`;
        try {
          await deleteDoc(doc(db, 'researchReports', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      }
    },
    [user]
  );

  const addAutomationLog = useCallback(
    async (input: {
      target: 'android' | 'computer' | 'web';
      action: string;
      status: AutomationLogItem['status'];
      details: string;
    }): Promise<AutomationLogItem> => {
      const id = makeId('log');
      const now = Date.now();
      const item: AutomationLogItem = {
        id,
        target: input.target,
        action: input.action.slice(0, 200),
        status: input.status,
        details: input.details.slice(0, 1000),
        createdAt: now,
      };
      setAutomationLogs((prev) => {
        const next = [item, ...prev].slice(0, 60);
        writeLocal('automationLogs', next);
        return next;
      });
      if (user && user.emailVerified) {
        const path = `automationLogs/${id}`;
        try {
          await setDoc(doc(db, 'automationLogs', id), {
            ownerId: user.uid,
            target: item.target,
            action: item.action,
            status: item.status,
            details: item.details,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return item;
    },
    [user]
  );

  const messages = useMemo(
    () => (activeConversationId ? messagesByConv[activeConversationId] || [] : []),
    [activeConversationId, messagesByConv]
  );

  const value: SaraStoreValue = {
    nav,
    setNav,
    settingsTab,
    setSettingsTab,
    openSettings,
    pendingQuickPrompt,
    pendingQuickTool,
    launchQuickCommand,
    consumeQuickPrompt,
    consumeQuickTool,
    openLiveOnChat,
    setOpenLiveOnChat,
    openLiveVoiceInChat,
    startNewChat,
    uiSettings,
    updateUiSettings,
    user,
    authReady,
    firestoreConnected,
    signingIn,
    authError,
    signIn,
    signOut,
    systemStatus,
    refreshSystemStatus,
    prefs,
    updatePrefs,
    conversations,
    activeConversationId,
    setActiveConversationId,
    messages,
    allMessagesMap: messagesByConv,
    loadingMessages,
    createConversation,
    appendMessage,
    clearConversationMessages,
    truncateConversationBefore,
    updateMessageFeedback,
    deleteConversation,
    memories,
    checkDuplicateMemory,
    addMemory,
    updateMemory,
    deleteMemory,
    knowledgeSources,
    addKnowledgeSource,
    toggleKnowledgeSource,
    deleteKnowledgeSource,
    ggufModels,
    addGgufModel,
    setSelectedGgufTarget,
    removeGgufModel,
    websiteProjects,
    activeWebsiteProjectId,
    setActiveWebsiteProjectId,
    saveWebsiteProject,
    deleteWebsiteProject,
    blenderProjects,
    activeBlenderProjectId,
    setActiveBlenderProjectId,
    openBlenderProjectInStudio,
    saveBlenderProject,
    deleteBlenderProject,
    researchReports,
    saveResearchReport,
    deleteResearchReport,
    automationLogs,
    addAutomationLog,
  };

  return (
    <SaraStoreContext.Provider value={value}>
      {children}
    </SaraStoreContext.Provider>
  );
};

export function useSaraStore(): SaraStoreValue {
  const ctx = useContext(SaraStoreContext);
  if (!ctx) throw new Error('useSaraStore must be used inside SaraStoreProvider');
  return ctx;
}
