import {apiFetch} from '../lib/api';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ArrowUp,
  BookmarkPlus,
  Box,
  Camera,
  Check,
  Code2,
  Copy,
  Cpu,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Link2,
  Mic,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Square,
  ThumbsUp,
  X,
} from 'lucide-react';
import {LiveVoiceDrawer} from '../components/LiveVoiceDrawer';
import {WebsiteBuilderPane} from '../components/WebsiteBuilderPane';
import {useSaraStore} from '../lib/store';
import {buildWebsiteZipBlob} from '../lib/zipExporter';
import type {
  ChatMessageItem,
  ChatToolMode,
  MemoryCandidateItem,
} from '../types/sara';

interface PendingAttachment {
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl?: string;
}

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ChatView: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    activeConversationId,
    messages,
    loadingMessages,
    createConversation,
    appendMessage,
    truncateConversationBefore,
    updateMessageFeedback,
    memories,
    knowledgeSources,
    addMemory,
    checkDuplicateMemory,
    systemStatus,
    pendingQuickPrompt,
    pendingQuickTool,
    consumeQuickPrompt,
    consumeQuickTool,
    openLiveOnChat,
    setOpenLiveOnChat,
    openSettings,
    websiteProjects,
    activeWebsiteProjectId,
    setActiveWebsiteProjectId,
    saveWebsiteProject,
    deleteWebsiteProject,
    saveBlenderProject,
    openBlenderProjectInStudio,
    saveResearchReport,
    ggufModels,
  } = useSaraStore();

  const [input, setInput] = useState('');
  const [toolMode, setToolMode] = useState<ChatToolMode>('chat');
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [liveDrawerOpen, setLiveDrawerOpen] = useState(false);
  const [mobileWorkspaceView, setMobileWorkspaceView] = useState<
    'chat' | 'builder'
  >('chat');

  const [streaming, setStreaming] = useState(false);
  const [streamingReply, setStreamingReply] = useState('');
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [memoryProposals, setMemoryProposals] = useState<MemoryCandidateItem[]>(
    []
  );
  const [savedResearchIds, setSavedResearchIds] = useState<
    Record<string, boolean>
  >({});

  const [correctingMsgId, setCorrectingMsgId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const toolsPopoverRef = useRef<HTMLDivElement | null>(null);

  const activeWebsiteProject = useMemo(
    () =>
      websiteProjects.find((p) => p.id === activeWebsiteProjectId) || null,
    [websiteProjects, activeWebsiteProjectId]
  );

  // Sync Live Voice launch trigger from Home or other views
  useEffect(() => {
    if (openLiveOnChat) {
      setLiveDrawerOpen(true);
      setOpenLiveOnChat(false);
    }
  }, [openLiveOnChat, setOpenLiveOnChat]);

  // Close Tools popover on outside click
  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        toolsPopoverRef.current &&
        !toolsPopoverRef.current.contains(e.target as Node)
      ) {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [toolsMenuOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [messages.length, streamingReply, streaming]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      abortRef.current?.abort();
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment'},
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera permission denied: ${err.message}`
          : 'Camera permission denied.'
      );
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const base64 = dataUrl.split(',')[1] || '';
    setAttachment({
      name: `camera_${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      dataBase64: base64,
      previewUrl: dataUrl,
    });
    stopCamera();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Attachments must be 10 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setAttachment({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: base64,
        previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
      });
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const runMemoryExtraction = useCallback(
    (userMessage: string, assistantReply: string) => {
      if (!prefs.autoExtractMemories || userMessage.length < 12) return;
      apiFetch('/api/hlm/extract', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          userMessage,
          assistantReply,
          existingMemories: memories.slice(0, 35).map((m) => ({
            id: m.id,
            category: m.category,
            title: m.title,
            content: m.content,
            approved: m.approved,
          })),
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((extracted) => {
          if (extracted?.candidates?.length) {
            const fresh = (extracted.candidates as MemoryCandidateItem[]).filter(
              (c) => !checkDuplicateMemory(c.title, c.content).isDuplicate
            );
            if (fresh.length > 0) {
              setMemoryProposals((prev) => [...fresh, ...prev].slice(0, 4));
            }
          }
        })
        .catch(() => {});
    },
    [checkDuplicateMemory, memories, prefs.autoExtractMemories]
  );

  const streamSaraResponse = useCallback(
    async (
      convId: string,
      promptText: string,
      historySnapshot: Array<{role: 'user' | 'assistant'; content: string}>,
      currentAttachment: PendingAttachment | null
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setStreamingReply('');
      setBusyLabel('SARA is responding...');
      setErrorMsg(null);

      let accumulated = '';
      let modelUsed = prefs.activeModel;

      try {
        const res = await apiFetch('/api/chat/stream', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            message: promptText,
            history: historySnapshot,
            provider: prefs.activeProvider,
            model: prefs.activeModel,
            userDisplayName: prefs.displayName,
            languagePreference: prefs.languagePreference,
            playfulnessLevel: prefs.playfulnessLevel,
            memories: memories
              .filter((m) => m.approved)
              .slice(0, 30)
              .map((m) => ({
                id: m.id,
                category: m.category,
                title: m.title,
                content: m.content,
                approved: m.approved,
              })),
            knowledgeSources: knowledgeSources
              .filter((k) => k.enabled)
              .slice(0, 6)
              .map((k) => ({
                id: k.id,
                title: k.title,
                fileName: k.fileName,
                summary: k.summary,
                content: k.content.slice(0, 2500),
              })),
            attachment: currentAttachment
              ? {
                  name: currentAttachment.name,
                  mimeType: currentAttachment.mimeType,
                  dataBase64: currentAttachment.dataBase64,
                }
              : null,
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || 'SARA could not complete the request.'
          );
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response body was unavailable.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const {value, done} = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, {stream: true});

          let newlineIdx = buffer.indexOf('\n');
          while (newlineIdx !== -1) {
            const line = buffer.slice(0, newlineIdx).trim();
            buffer = buffer.slice(newlineIdx + 1);
            if (line.startsWith('data:')) {
              const jsonStr = line.slice(5).trim();
              if (jsonStr) {
                try {
                  const evt = JSON.parse(jsonStr) as {
                    type: 'chunk' | 'done' | 'error';
                    text?: string;
                    reply?: string;
                    modelUsed?: string;
                    error?: string;
                  };
                  if (evt.type === 'chunk' && evt.text) {
                    accumulated += evt.text;
                    setStreamingReply(accumulated);
                  } else if (evt.type === 'done') {
                    if (evt.reply && evt.reply.length >= accumulated.length) {
                      accumulated = evt.reply;
                    }
                    if (evt.modelUsed) modelUsed = evt.modelUsed;
                  } else if (evt.type === 'error') {
                    throw new Error(evt.error || 'Streaming failed.');
                  }
                } catch (parseErr) {
                  if (
                    parseErr instanceof Error &&
                    parseErr.message !== 'Unexpected end of JSON input' &&
                    !parseErr.message.startsWith('Unexpected token')
                  ) {
                    throw parseErr;
                  }
                }
              }
            }
            newlineIdx = buffer.indexOf('\n');
          }
        }

        if (accumulated.trim()) {
          await appendMessage(convId, {
            role: 'assistant',
            content: accumulated,
            modelUsed,
            mode: 'online',
            feedback: 'none',
          });
          runMemoryExtraction(promptText, accumulated);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (accumulated.trim()) {
            await appendMessage(convId, {
              role: 'assistant',
              content: `${accumulated.trim()}\n\n*(Stopped)*`,
              modelUsed,
              mode: 'online',
              feedback: 'none',
            });
          }
        } else {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to reach SARA backend.'
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setStreamingReply('');
        setBusyLabel(null);
      }
    },
    [
      appendMessage,
      knowledgeSources,
      memories,
      prefs.activeModel,
      prefs.activeProvider,
      prefs.displayName,
      prefs.languagePreference,
      prefs.playfulnessLevel,
      runMemoryExtraction,
    ]
  );

  const runWebResearchTool = useCallback(
    async (convId: string, queryText: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setBusyLabel('Searching live web with Google Search grounding...');
      setErrorMsg(null);
      try {
        const res = await apiFetch('/api/research', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            query: queryText,
            memories: memories
              .filter((m) => m.approved)
              .slice(0, 12)
              .map((m) => ({
                id: m.id,
                category: m.category,
                title: m.title,
                content: m.content,
                approved: m.approved,
              })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Web research failed.');
        }

        const sources = Array.isArray(data.sources) ? data.sources : [];
        const summary = String(data.summary || '');
        await saveResearchReport({
          query: queryText,
          summary,
          sources,
        });
        await appendMessage(convId, {
          role: 'assistant',
          content: summary,
          modelUsed: 'gemini-4-hydrogen · Web Research',
          mode: 'online',
          sources,
          feedback: 'none',
        });
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Web research failed.'
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setBusyLabel(null);
      }
    },
    [appendMessage, memories, saveResearchReport]
  );

  const runWebsiteBuilderTool = useCallback(
    async (convId: string, promptText: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setBusyLabel(
        activeWebsiteProject
          ? `Updating ${activeWebsiteProject.projectName}...`
          : 'Planning and generating website files...'
      );
      setErrorMsg(null);
      try {
        const res = await apiFetch('/api/website/generate', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({
            prompt: promptText,
            projectName: activeWebsiteProject?.projectName,
            existingFiles: activeWebsiteProject?.files || [],
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Website generation failed.');
        }

        const saved = saveWebsiteProject({
          id: activeWebsiteProject?.id,
          projectName: String(data.projectName || 'Generated Website'),
          prompt: promptText,
          summary: String(data.summary || ''),
          plan: Array.isArray(data.plan) ? data.plan : [],
          files: Array.isArray(data.files) ? data.files : [],
        });

        const planLines =
          saved.plan.length > 0
            ? `\n\n**Build Plan**\n${saved.plan.map((s) => `- ${s}`).join('\n')}`
            : '';
        const fileList = saved.files.map((f) => `\`${f.path}\``).join(', ');
        const replyMd = `Built **${saved.projectName}** (${saved.files.length} files: ${fileList}).\n\n${saved.summary}${planLines}\n\nYou can interact with the **Live Preview**, inspect the **Code & Files**, export a **.zip** package, or keep typing changes here to refine it.`;

        await appendMessage(convId, {
          role: 'assistant',
          content: replyMd,
          modelUsed: 'gemini-4-hydrogen · Website Builder',
          mode: 'online',
          websiteProjectId: saved.id,
          feedback: 'none',
        });
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Website Builder failed.'
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setBusyLabel(null);
      }
    },
    [activeWebsiteProject, appendMessage, saveWebsiteProject]
  );

  const runStudio3DTool = useCallback(
    async (convId: string, promptText: string) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);
      setBusyLabel('Generating 3D specification and Blender Python script...');
      setErrorMsg(null);
      try {
        const res = await apiFetch('/api/blender/generate', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          signal: controller.signal,
          body: JSON.stringify({prompt: promptText, targetFormat: 'glb'}),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || '3D project generation failed.');
        }

        const saved = await saveBlenderProject({
          title: String(data.title || '3D Concept'),
          prompt: promptText,
          specification: String(data.specification || ''),
          pythonScript: String(data.pythonScript || ''),
          targetFormat: 'glb',
          executionStatus:
            data.executionStatus || 'script_ready_no_blender_agent',
        });

        const replyMd = `Created 3D blueprint **${saved.title}**.\n\n${saved.specification}\n\n> ${String(
          data.executionNotice ||
            'Runnable Blender 4.x bpy script is ready in 3D Studio.'
        )}`;

        await appendMessage(convId, {
          role: 'assistant',
          content: replyMd,
          modelUsed: 'gemini-4-hydrogen · 3D Studio',
          mode: 'online',
          blenderProjectId: saved.id,
          feedback: 'none',
        });
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setErrorMsg(
            err instanceof Error ? err.message : '3D generation failed.'
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setBusyLabel(null);
      }
    },
    [appendMessage, saveBlenderProject]
  );

  const sendPrompt = useCallback(
    async (
      rawPrompt: string,
      explicitAttachment?: PendingAttachment | null,
      explicitTool?: ChatToolMode
    ) => {
      const trimmed = rawPrompt.trim();
      const useAttachment =
        explicitAttachment !== undefined ? explicitAttachment : attachment;
      const activeTool = explicitTool || toolMode;
      if ((!trimmed && !useAttachment) || streaming) return;

      setErrorMsg(null);

      if (prefs.operatingMode === 'offline') {
        setErrorMsg(
          'Offline Mode is active, and no native local GGUF inference engine is attached in this browser runtime. Switch to Online Mode or configure a native Capacitor Android GGUF bridge in Settings > GGUF Connector.'
        );
        return;
      }

      let convId = activeConversationId;
      if (!convId) {
        const title =
          trimmed.slice(0, 56) ||
          useAttachment?.name ||
          'New conversation';
        const created = await createConversation(title);
        convId = created.id;
      }

      const historySnapshot = messages.slice(-16).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      await appendMessage(convId, {
        role: 'user',
        content: trimmed || `[Attached: ${useAttachment?.name}]`,
        modelUsed: prefs.activeModel,
        mode: prefs.operatingMode,
        attachmentName: useAttachment?.name,
        feedback: 'none',
      });

      setInput('');
      setAttachment(null);

      if (activeTool === 'research') {
        await runWebResearchTool(convId, trimmed);
      } else if (activeTool === 'website') {
        await runWebsiteBuilderTool(convId, trimmed);
      } else if (activeTool === 'studio3d') {
        await runStudio3DTool(convId, trimmed);
      } else {
        await streamSaraResponse(
          convId,
          trimmed,
          historySnapshot,
          useAttachment || null
        );
      }
    },
    [
      activeConversationId,
      appendMessage,
      attachment,
      createConversation,
      messages,
      prefs.activeModel,
      prefs.operatingMode,
      runStudio3DTool,
      runWebResearchTool,
      runWebsiteBuilderTool,
      streamSaraResponse,
      streaming,
      toolMode,
    ]
  );

  // Consume quick commands or tool triggers launched from Home
  useEffect(() => {
    if (streaming) return;
    if (pendingQuickTool) {
      const nextTool = consumeQuickTool();
      if (nextTool) setToolMode(nextTool);
    }
    if (pendingQuickPrompt) {
      const prompt = consumeQuickPrompt();
      const targetTool = pendingQuickTool || toolMode;
      if (prompt) {
        sendPrompt(prompt, null, targetTool);
      }
    }
  }, [
    pendingQuickPrompt,
    pendingQuickTool,
    consumeQuickPrompt,
    consumeQuickTool,
    sendPrompt,
    streaming,
    toolMode,
  ]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await sendPrompt(input);
  };

  const handleCopyMessage = async (msg: ChatMessageItem) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      setErrorMsg('Clipboard access was blocked by the browser.');
    }
  };

  const handleRegenerate = async (assistantMsg: ChatMessageItem) => {
    if (!activeConversationId || streaming) return;
    if (prefs.operatingMode === 'offline') {
      setErrorMsg('Switch to Online Mode to regenerate via cloud model.');
      return;
    }
    const kept = await truncateConversationBefore(
      activeConversationId,
      assistantMsg.id
    );
    const lastUser = [...kept].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const lastUserIdx = kept.lastIndexOf(lastUser);
    const priorHistory = kept
      .slice(0, lastUserIdx)
      .slice(-16)
      .map((m) => ({role: m.role, content: m.content}));
    await streamSaraResponse(
      activeConversationId,
      lastUser.content,
      priorHistory,
      null
    );
  };

  const handleSaveEditedUserMessage = async (userMsg: ChatMessageItem) => {
    if (!activeConversationId || streaming || !editingMsgText.trim()) return;
    const newText = editingMsgText.trim();
    setEditingMsgId(null);
    setEditingMsgText('');

    const kept = await truncateConversationBefore(
      activeConversationId,
      userMsg.id
    );
    const historySnapshot = kept.slice(-16).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    await appendMessage(activeConversationId, {
      role: 'user',
      content: newText,
      modelUsed: prefs.activeModel,
      mode: prefs.operatingMode,
      feedback: 'none',
    });
    await streamSaraResponse(
      activeConversationId,
      newText,
      historySnapshot,
      null
    );
  };

  const approveProposal = async (proposal: MemoryCandidateItem) => {
    await addMemory({
      category: proposal.category,
      title: proposal.title,
      content: proposal.content,
      source: 'conversation_approved',
      approved: true,
      confidence: proposal.confidence,
      tags: proposal.tags,
      contradictsId: proposal.contradictsId,
    });
    setMemoryProposals((prev) => prev.filter((p) => p !== proposal));
  };

  const submitCorrection = async (msgId: string) => {
    if (!activeConversationId || !correctionText.trim()) return;
    await updateMessageFeedback(
      activeConversationId,
      msgId,
      'corrected',
      correctionText.trim()
    );
    await addMemory({
      category: 'correction',
      title: `Correction: ${correctionText.trim().slice(0, 60)}`,
      content: correctionText.trim(),
      source: 'correction',
      approved: true,
      confidence: 1,
      tags: ['correction', 'feedback'],
    });
    setCorrectingMsgId(null);
    setCorrectionText('');
  };

  const handleSaveResearchFinding = async (msg: ChatMessageItem) => {
    await addMemory({
      category: 'fact',
      title: `Web Research: ${msg.content.replace(/[#*`]/g, '').slice(0, 64)}`,
      content: msg.content.slice(0, 2000),
      source: 'conversation_approved',
      approved: true,
      confidence: 0.9,
      tags: ['web-research'],
    });
    setSavedResearchIds((prev) => ({...prev, [msg.id]: true}));
  };

  const handleVoiceTurnComplete = useCallback(
    async (userText: string, assistantReply: string) => {
      let convId = activeConversationId;
      if (!convId) {
        const created = await createConversation(
          userText.slice(0, 56) || 'Live Voice Chat'
        );
        convId = created.id;
      }
      await appendMessage(convId, {
        role: 'user',
        content: userText,
        modelUsed: prefs.activeModel,
        mode: 'online',
        feedback: 'none',
      });
      await appendMessage(convId, {
        role: 'assistant',
        content: assistantReply,
        modelUsed: `${prefs.activeModel} · Live Voice`,
        mode: 'online',
        feedback: 'none',
      });
    },
    [activeConversationId, appendMessage, createConversation, prefs.activeModel]
  );

  const handleProviderSelect = (value: string) => {
    const [provider, model] = value.split('::');
    if (!provider || !model) return;
    updatePrefs({activeProvider: provider, activeModel: model});
  };

  const activeProviderValue = `${prefs.activeProvider}::${prefs.activeModel}`;
  const selectedGguf = ggufModels.find((m) => m.isSelectedTarget) || ggufModels[0];

  const toolPlaceholder =
    toolMode === 'research'
      ? 'Search the web with Google Search grounding...'
      : toolMode === 'website'
        ? activeWebsiteProject
          ? `Describe edits for ${activeWebsiteProject.projectName}...`
          : 'Describe the website you want SARA to build...'
        : toolMode === 'studio3d'
          ? 'Describe a 3D model or Blender scene to generate...'
          : 'Message SARA in Hinglish, Hindi, or English...';

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-[#090B10]">
      {/* Mobile Chat / Website Builder Switcher when a Website Project is open */}
      {activeWebsiteProject && (
        <div className="lg:hidden px-4 py-2 border-b border-white/[0.08] bg-[#0C0F17] flex items-center justify-between gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#121622] p-0.5">
            <button
              type="button"
              onClick={() => setMobileWorkspaceView('chat')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                mobileWorkspaceView === 'chat'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setMobileWorkspaceView('builder')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                mobileWorkspaceView === 'builder'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400'
              }`}
            >
              Website Preview & Code
            </button>
          </div>
          <span className="text-xs text-slate-400 truncate">
            {activeWebsiteProject.projectName}
          </span>
        </div>
      )}

      {/* Primary Conversational Column */}
      <div
        className={`flex-1 flex flex-col min-w-0 min-h-0 ${
          activeWebsiteProject && mobileWorkspaceView === 'builder'
            ? 'hidden lg:flex'
            : 'flex'
        } ${activeWebsiteProject ? 'lg:w-[44%] lg:flex-none' : ''}`}
      >
        {/* Subtle Minimal Context Strip */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 bg-[#090B10] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <select
              aria-label="Active AI model"
              value={activeProviderValue}
              onChange={(e) => handleProviderSelect(e.target.value)}
              className="rounded-lg bg-transparent hover:bg-white/[0.05] px-2 py-1 text-xs font-medium text-slate-200 focus:outline-none focus:bg-[#141824] cursor-pointer"
            >
              <option
                value="gemini::gemini-4-hydrogen"
                className="bg-[#121622]"
                disabled={!systemStatus?.geminiConfigured}
              >
                SARA · Gemini 4 Hydrogen
              </option>
              {(systemStatus?.providers || [])
                .filter((p) => p.id !== 'gemini')
                .map((p) => (
                  <option
                    key={p.id}
                    value={`${p.id}::${p.defaultModel}`}
                    className="bg-[#121622]"
                    disabled={!p.configured}
                  >
                    {p.name} · {p.defaultModel}
                    {p.configured ? '' : ' (Add key)'}
                  </option>
                ))}
            </select>

            <span className="text-xs text-slate-500 hidden sm:inline tabular-nums">
              · {memories.filter((m) => m.approved).length} memories
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {websiteProjects.length > 0 && !activeWebsiteProject && (
              <button
                type="button"
                onClick={() =>
                  setActiveWebsiteProjectId(websiteProjects[0].id)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5 text-blue-400" />
                Open Website ({websiteProjects[0].projectName})
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                updatePrefs({
                  operatingMode:
                    prefs.operatingMode === 'online' ? 'offline' : 'online',
                })
              }
              className="rounded-lg border border-white/[0.08] hover:border-white/[0.16] px-2.5 py-1 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              {prefs.operatingMode === 'online' ? 'Online' : 'Offline'}
            </button>
          </div>
        </div>

        {/* User-Approved HLM Memory Proposal Banner */}
        {memoryProposals.length > 0 && (
          <div className="border-b border-blue-500/20 bg-blue-950/20 px-4 sm:px-6 py-2.5 shrink-0">
            <div className="max-w-3xl mx-auto space-y-2">
              <p className="text-xs font-medium text-blue-300">
                SARA noticed something worth remembering — approve to save to HLM Memory
              </p>
              {memoryProposals.map((prop, idx) => (
                <div
                  key={`${prop.title}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-white">
                      {prop.title}:
                    </span>{' '}
                    <span className="text-slate-300">{prop.content}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => approveProposal(prop)}
                      className="inline-flex items-center gap-1 rounded-md bg-blue-600 hover:bg-blue-500 px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap"
                    >
                      <Check className="w-3 h-3" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMemoryProposals((prev) =>
                          prev.filter((p) => p !== prop)
                        )
                      }
                      className="px-2 py-1 text-xs text-slate-400 hover:text-white"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          {loadingMessages ? (
            <div className="max-w-3xl mx-auto space-y-5">
              <div className="h-14 rounded-2xl bg-[#111520] border border-white/[0.06]" />
              <div className="h-24 rounded-2xl bg-[#111520]/60 border border-white/[0.06]" />
            </div>
          ) : messages.length === 0 && !streaming ? (
            <div className="max-w-2xl mx-auto py-14 sm:py-20 text-center space-y-6">
              <div className="space-y-2.5">
                <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-white">
                  Haan {prefs.displayName || 'Ansh'}, kya banayein aaj?
                </h1>
                <p className="text-[15px] text-slate-400 max-w-lg mx-auto leading-relaxed">
                  Chat naturally in Hinglish, Hindi, or English. Open the{' '}
                  <span className="text-slate-200 font-medium">+</span> menu
                  below for Live Voice, Web Research, Website Builder, or 3D
                  Studio.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left max-w-xl mx-auto pt-2">
                {[
                  {
                    label: 'Talk with SARA',
                    prompt:
                      'Hey SARA, let us brainstorm our next product roadmap in Hinglish',
                    mode: 'chat' as ChatToolMode,
                  },
                  {
                    label: 'Build a Website',
                    prompt:
                      'Build a sleek dark-mode portfolio website for Large Technology with interactive project cards and contact section',
                    mode: 'website' as ChatToolMode,
                  },
                  {
                    label: 'Grounded Web Research',
                    prompt:
                      'Latest advancements in on-device quantized LLM inference for Android in 2026',
                    mode: 'research' as ChatToolMode,
                  },
                  {
                    label: '3D Blender Concept',
                    prompt:
                      'Design a futuristic brushed-titanium smart AI speaker with subtle cyan ring lighting for Blender 4.x',
                    mode: 'studio3d' as ChatToolMode,
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setToolMode(item.mode);
                      setInput(item.prompt);
                    }}
                    className="rounded-xl border border-white/[0.08] bg-[#10131C] hover:bg-[#151926] hover:border-white/[0.15] p-3.5 transition-colors"
                  >
                    <p className="text-xs font-medium text-blue-400">
                      {item.label}
                    </p>
                    <p className="text-[13px] text-slate-300 mt-1 line-clamp-2 leading-snug">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-7 pb-6">
              {messages.map((msg, idx) => {
                const isLastAssistant =
                  msg.role === 'assistant' && idx === messages.length - 1;
                const linkedWebsite = msg.websiteProjectId
                  ? websiteProjects.find((w) => w.id === msg.websiteProjectId)
                  : null;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {editingMsgId === msg.id ? (
                      <div className="w-full max-w-2xl rounded-2xl border border-blue-500/40 bg-[#121622] p-3.5 space-y-2.5">
                        <textarea
                          value={editingMsgText}
                          onChange={(e) => setEditingMsgText(e.target.value)}
                          rows={3}
                          className="w-full rounded-xl border border-white/[0.1] bg-[#090B10] px-3.5 py-2.5 text-[15px] text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(null);
                              setEditingMsgText('');
                            }}
                            className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditedUserMessage(msg)}
                            className="rounded-lg bg-blue-600 hover:bg-blue-500 px-3.5 py-1.5 text-xs font-medium text-white"
                          >
                            Save & Re-send
                          </button>
                        </div>
                      </div>
                    ) : msg.role === 'user' ? (
                      <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl bg-[#1A2030] border border-white/[0.08] px-4 py-3 text-[15px] leading-relaxed text-slate-100">
                        {msg.attachmentName && (
                          <p className="text-xs font-mono text-blue-300 mb-1.5">
                            Attached: {msg.attachmentName}
                          </p>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    ) : (
                      <div className="w-full space-y-3">
                        <div className="flex items-center gap-2.5">
                          <img
                            src="/src/assets/images/sara_avatar_1797133182707.jpg"
                            alt="SARA"
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-full object-cover border border-white/15 shrink-0"
                          />
                          <span className="text-xs font-medium text-slate-300">
                            SARA
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {formatMessageTime(msg.createdAt)} · {msg.modelUsed}
                          </span>
                        </div>

                        <div className="pl-0 sm:pl-8 text-[15.5px] leading-[1.7] text-slate-100 prose prose-invert prose-p:my-2 prose-headings:font-display prose-headings:text-white prose-pre:bg-[#111520] prose-pre:border prose-pre:border-white/[0.08] prose-code:text-blue-300 prose-a:text-blue-400 max-w-none">
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        </div>

                        {/* Inline Grounded Web Research Citations */}
                        {msg.sources && msg.sources.length > 0 && (
                          <div className="pl-0 sm:pl-8 space-y-2.5 pt-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-medium text-slate-400">
                                Sources ({msg.sources.length})
                              </span>
                              <button
                                type="button"
                                disabled={Boolean(savedResearchIds[msg.id])}
                                onClick={() => handleSaveResearchFinding(msg)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#121622] hover:bg-white/[0.06] disabled:opacity-60 px-2.5 py-1 text-xs text-slate-200 transition-colors"
                              >
                                {savedResearchIds[msg.id] ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    Saved to HLM Memory
                                  </>
                                ) : (
                                  <>
                                    <BookmarkPlus className="w-3.5 h-3.5 text-blue-400" />
                                    Save Finding to HLM Memory
                                  </>
                                )}
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {msg.sources.map((src, sIdx) => (
                                <a
                                  key={`${src.uri}-${sIdx}`}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#10131C] hover:border-blue-500/40 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white transition-colors max-w-xs"
                                >
                                  <Globe className="w-3 h-3 text-blue-400 shrink-0" />
                                  <span className="truncate">{src.title}</span>
                                  <ExternalLink className="w-3 h-3 text-slate-500 shrink-0" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Inline Generated Website Card */}
                        {linkedWebsite && (
                          <div className="pl-0 sm:pl-8 pt-1">
                            <div className="rounded-xl border border-white/[0.1] bg-[#111520] p-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-display font-semibold text-white truncate">
                                  {linkedWebsite.projectName}
                                </p>
                                <p className="text-xs text-slate-400 tabular-nums">
                                  {linkedWebsite.files.length} generated project
                                  files · Ready for preview & ZIP export
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveWebsiteProjectId(linkedWebsite.id);
                                    setToolMode('website');
                                    setMobileWorkspaceView('builder');
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Preview & Code
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const blob = buildWebsiteZipBlob(
                                      linkedWebsite.projectName,
                                      linkedWebsite.files
                                    );
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    a.download = `${linkedWebsite.projectName
                                      .toLowerCase()
                                      .replace(/[^a-z0-9]+/g, '-')}.zip`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs text-slate-200 hover:bg-white/[0.05] whitespace-nowrap"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  ZIP
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Inline 3D Studio Project Link */}
                        {msg.blenderProjectId && (
                          <div className="pl-0 sm:pl-8 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                openBlenderProjectInStudio(msg.blenderProjectId!)
                              }
                              className="inline-flex items-center gap-2 rounded-xl border border-blue-500/30 bg-blue-600/15 hover:bg-blue-600/25 px-3.5 py-2 text-xs font-medium text-blue-200 transition-colors"
                            >
                              <Box className="w-4 h-4 text-blue-400" />
                              Open 3D Blueprint & Script in 3D Studio
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Message Action Bar */}
                    <div
                      className={`mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 ${
                        msg.role === 'assistant' ? 'pl-0 sm:pl-8' : ''
                      }`}
                    >
                      {msg.role === 'user' && (
                        <>
                          <span className="tabular-nums text-[11px]">
                            {formatMessageTime(msg.createdAt)}
                          </span>
                          {!streaming && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(msg.id);
                                setEditingMsgText(msg.content);
                              }}
                              className="inline-flex items-center gap-1 hover:text-slate-200 transition-colors"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                        </>
                      )}

                      {msg.role === 'assistant' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            className="inline-flex items-center gap-1 hover:text-slate-200 transition-colors"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy
                              </>
                            )}
                          </button>

                          {isLastAssistant && !streaming && (
                            <button
                              type="button"
                              onClick={() => handleRegenerate(msg)}
                              className="inline-flex items-center gap-1 hover:text-slate-200 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Regenerate
                            </button>
                          )}

                          {activeConversationId && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  updateMessageFeedback(
                                    activeConversationId,
                                    msg.id,
                                    'helpful'
                                  )
                                }
                                className={`inline-flex items-center gap-1 hover:text-slate-200 transition-colors ${
                                  msg.feedback === 'helpful'
                                    ? 'text-emerald-400'
                                    : ''
                                }`}
                              >
                                <ThumbsUp className="w-3.5 h-3.5" />
                                {msg.feedback === 'helpful' ? 'Helpful' : 'Good'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCorrectingMsgId(msg.id);
                                  setCorrectionText(msg.correctionNote || '');
                                }}
                                className={`inline-flex items-center gap-1 hover:text-slate-200 transition-colors ${
                                  msg.feedback === 'corrected'
                                    ? 'text-amber-300'
                                    : ''
                                }`}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                {msg.feedback === 'corrected'
                                  ? 'Corrected'
                                  : 'Correct'}
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>

                    {correctingMsgId === msg.id && (
                      <div className="mt-2 sm:ml-8 w-full max-w-lg rounded-xl border border-white/[0.1] bg-[#111520] p-3.5 space-y-2.5">
                        <p className="text-xs text-slate-300">
                          Teach SARA what to improve (saved to HLM Memory):
                        </p>
                        <textarea
                          value={correctionText}
                          onChange={(e) => setCorrectionText(e.target.value)}
                          rows={2}
                          placeholder="Example: Keep architecture explanations concise with code examples..."
                          className="w-full rounded-lg border border-white/[0.1] bg-[#090B10] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setCorrectingMsgId(null)}
                            className="px-3 py-1 text-xs text-slate-400 hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => submitCorrection(msg.id)}
                            className="rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1 text-xs font-medium text-white"
                          >
                            Save to HLM
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Streaming / Tool Progress Bubble */}
              {streaming && (
                <div className="w-full space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/src/assets/images/sara_avatar_1797133182707.jpg"
                      alt="SARA"
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover border border-blue-400/40 shrink-0"
                    />
                    <span className="text-xs font-medium text-blue-400">
                      {busyLabel || 'SARA is responding...'}
                    </span>
                  </div>
                  {streamingReply && (
                    <div className="pl-0 sm:pl-8 text-[15.5px] leading-[1.7] text-slate-100 prose prose-invert prose-p:my-2 prose-pre:bg-[#111520] prose-code:text-blue-300 max-w-none">
                      <ReactMarkdown>{streamingReply}</ReactMarkdown>
                    </div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Camera Capture Panel (Explicit Permission) */}
        {cameraOpen && (
          <div className="border-t border-white/[0.08] bg-[#10131C] p-4 shrink-0">
            <div className="max-w-md mx-auto space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Camera Capture (active with your permission)</span>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full rounded-xl border border-white/[0.1] bg-black max-h-56 object-cover"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={captureCameraFrame}
                  className="rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-1.5 text-xs font-medium text-white"
                >
                  Capture for SARA Vision
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ChatGPT-Style Floating Composer with Integrated Tools Menu */}
        <div className="px-4 sm:px-6 pb-4 pt-2 bg-[#090B10] shrink-0">
          <div className="max-w-3xl mx-auto space-y-2 relative">
            {(errorMsg || cameraError) && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
                <span>{errorMsg || cameraError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setCameraError(null);
                  }}
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {attachment && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.1] bg-[#131722] px-3 py-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  {attachment.previewUrl && (
                    <img
                      src={attachment.previewUrl}
                      alt={attachment.name}
                      className="w-9 h-9 rounded-lg object-cover border border-white/[0.12]"
                    />
                  )}
                  <span className="text-slate-200 truncate">
                    {attachment.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="text-slate-400 hover:text-white"
                  aria-label="Remove attachment"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Integrated Tools Popover Menu */}
            {toolsMenuOpen && (
              <div
                ref={toolsPopoverRef}
                className="absolute bottom-full left-0 mb-2 w-72 sm:w-80 rounded-2xl border border-white/[0.11] bg-[#131722] shadow-2xl p-2 z-30 space-y-0.5"
              >
                <p className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  SARA Chat Tools
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setLiveDrawerOpen(true);
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors"
                >
                  <Mic className="w-4 h-4 text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white">Live Mode</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Real-time ElevenLabs voice conversation
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolMode('research');
                    setToolsMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors ${
                    toolMode === 'research' ? 'bg-blue-500/15' : ''
                  }`}
                >
                  <Globe className="w-4 h-4 text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white">
                      Web Research
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Google Search grounding with citations
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolMode('website');
                    setToolsMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors ${
                    toolMode === 'website' ? 'bg-blue-500/15' : ''
                  }`}
                >
                  <Code2 className="w-4 h-4 text-violet-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white">
                      Website Builder
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Build, live-preview & export multi-file sites
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolMode('studio3d');
                    setToolsMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors ${
                    toolMode === 'studio3d' ? 'bg-blue-500/15' : ''
                  }`}
                >
                  <Box className="w-4 h-4 text-blue-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white">
                      3D Project Assistance
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Generate Blender 4.x blueprints & scripts
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors"
                >
                  <FileText className="w-4 h-4 text-slate-300 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white">
                      File Analysis
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Attach images, PDFs, or text documents
                    </p>
                  </div>
                </button>

                <div className="my-1 border-t border-white/[0.07]" />

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    openSettings('connectors');
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors"
                >
                  <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-200">
                      Connected Apps
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      Manage AI providers, Google & tools
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    openSettings('gguf');
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.06] transition-colors"
                >
                  <Cpu className="w-4 h-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-200">
                      Local GGUF Model
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {selectedGguf
                        ? `${selectedGguf.displayName} (Android JNI ready)`
                        : 'Configure LFM2.5-1.2B-Instruct GGUF'}
                    </p>
                  </div>
                </button>
              </div>
            )}

            <form
              onSubmit={handleSend}
              className="sara-composer rounded-2xl p-2.5 space-y-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.txt,.md,.json,.csv"
                onChange={handleFileSelect}
                className="hidden"
              />

              {/* Active Tool Mode Indicator */}
              {toolMode !== 'chat' && (
                <div className="flex items-center justify-between gap-2 px-2 pt-0.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-blue-300 font-medium">
                    {toolMode === 'research' && (
                      <>
                        <Globe className="w-3.5 h-3.5" />
                        Web Research · Google Search Grounding
                      </>
                    )}
                    {toolMode === 'website' && (
                      <>
                        <Code2 className="w-3.5 h-3.5 text-violet-400" />
                        Website Builder
                        {activeWebsiteProject
                          ? ` · Editing ${activeWebsiteProject.projectName}`
                          : ' · New Multi-File Site'}
                      </>
                    )}
                    {toolMode === 'studio3d' && (
                      <>
                        <Box className="w-3.5 h-3.5" />
                        3D Project Assistance · Blender 4.x
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => setToolMode('chat')}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                    Exit tool
                  </button>
                </div>
              )}

              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                rows={1}
                placeholder={toolPlaceholder}
                className="w-full resize-none bg-transparent px-2.5 py-1.5 text-[15px] text-slate-100 placeholder:text-slate-500 focus:outline-none max-h-40"
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setToolsMenuOpen((o) => !o)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      toolsMenuOpen || toolMode !== 'chat'
                        ? 'bg-blue-600/20 text-blue-300'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                    title="Open SARA Tools (Live Mode, Web Research, Website Builder, 3D)"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tools</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!systemStatus?.geminiConfigured || streaming}
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                    title="Attach image, PDF, or file"
                    aria-label="Attach file"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={openCamera}
                    disabled={!systemStatus?.geminiConfigured || streaming}
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                    title="Capture camera photo"
                    aria-label="Open camera"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLiveDrawerOpen(true)}
                    disabled={streaming}
                    className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                    title="Open Live Voice Mode"
                    aria-label="Open Live Voice Mode"
                  >
                    <Mic className="w-4 h-4" />
                  </button>

                  {streaming ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/25 border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-600/35 transition-colors whitespace-nowrap"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() && !attachment}
                      className="w-8 h-8 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-white/[0.08] disabled:text-slate-500 text-white flex items-center justify-center transition-colors shrink-0"
                      aria-label="Send message"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Integrated Website Builder Live Preview & Code Workspace */}
      {activeWebsiteProject && (
        <div
          className={`flex-1 min-w-0 min-h-0 ${
            mobileWorkspaceView === 'builder' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="w-full h-full">
            <WebsiteBuilderPane
              project={activeWebsiteProject}
              allProjects={websiteProjects}
              onSelectProject={(id) => setActiveWebsiteProjectId(id)}
              onDeleteProject={(id) => deleteWebsiteProject(id)}
              onClose={() => {
                setActiveWebsiteProjectId(null);
                setMobileWorkspaceView('chat');
              }}
            />
          </div>
        </div>
      )}

      {/* Integrated Live Voice Drawer inside Chat */}
      <LiveVoiceDrawer
        open={liveDrawerOpen}
        onClose={() => setLiveDrawerOpen(false)}
        onTurnComplete={handleVoiceTurnComplete}
      />
    </div>
  );
};
