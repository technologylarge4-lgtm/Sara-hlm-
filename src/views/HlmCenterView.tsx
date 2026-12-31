import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileText,
  History,
  Layers,
  MessageSquareWarning,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import {useSaraStore} from '../lib/store';
import {formatBytes} from '../lib/ggufParser';
import type {MemoryCategory} from '../types/sara';

type HlmTab =
  | 'memories'
  | 'teach'
  | 'documents'
  | 'context'
  | 'history'
  | 'feedback'
  | 'manage';

const CATEGORIES: Array<{id: 'all' | MemoryCategory; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'fact', label: 'Facts'},
  {id: 'preference', label: 'Preferences'},
  {id: 'project', label: 'Projects'},
  {id: 'correction', label: 'Corrections'},
  {id: 'person', label: 'People'},
  {id: 'workflow', label: 'Workflows'},
];

export const HlmCenterView: React.FC = () => {
  const {
    memories,
    checkDuplicateMemory,
    addMemory,
    updateMemory,
    deleteMemory,
    knowledgeSources,
    addKnowledgeSource,
    toggleKnowledgeSource,
    deleteKnowledgeSource,
    conversations,
    activeConversationId,
    messages,
    allMessagesMap,
    prefs,
    updatePrefs,
  } = useSaraStore();

  const [tab, setTab] = useState<HlmTab>('memories');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>(
    'all'
  );

  // Teach SARA form state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('fact');
  const [tagsText, setTagsText] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [manageNotice, setManageNotice] = useState<string | null>(null);

  const duplicateCheck = useMemo(() => {
    if (title.trim().length < 3 && content.trim().length < 10) {
      return {isDuplicate: false};
    }
    return checkDuplicateMemory(title, content);
  }, [title, content, checkDuplicateMemory]);

  const filteredMemories = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [memories, search, categoryFilter]);

  const activeMemories = useMemo(
    () => memories.filter((m) => m.approved),
    [memories]
  );
  const enabledDocs = useMemo(
    () => knowledgeSources.filter((d) => d.enabled),
    [knowledgeSources]
  );

  const learningTimeline = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'memory' | 'document';
      title: string;
      detail: string;
      source: string;
      at: number;
    }> = [];

    for (const m of memories) {
      items.push({
        id: m.id,
        kind: 'memory',
        title: m.title,
        detail: m.content,
        source: `${m.category} · ${m.source.replace(/_/g, ' ')}`,
        at: m.updatedAt || m.createdAt,
      });
    }
    for (const d of knowledgeSources) {
      items.push({
        id: d.id,
        kind: 'document',
        title: d.title,
        detail: d.summary || d.fileName,
        source: `knowledge file · ${formatBytes(d.sizeBytes)}`,
        at: d.updatedAt || d.createdAt,
      });
    }
    return items.sort((a, b) => b.at - a.at);
  }, [memories, knowledgeSources]);

  const feedbackMessages = useMemo(() => {
    const out: Array<{
      id: string;
      convTitle: string;
      feedback: 'helpful' | 'corrected';
      content: string;
      correctionNote?: string;
      createdAt: number;
    }> = [];
    const convTitleMap = new Map(conversations.map((c) => [c.id, c.title]));
    for (const [convId, list] of Object.entries(allMessagesMap)) {
      for (const m of list) {
        if (m.feedback === 'helpful' || m.feedback === 'corrected') {
          out.push({
            id: m.id,
            convTitle: convTitleMap.get(convId) || 'Conversation',
            feedback: m.feedback,
            content: m.content,
            correctionNote: m.correctionNote,
            createdAt: m.createdAt,
          });
        }
      }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }, [allMessagesMap, conversations]);

  const correctionMemories = useMemo(
    () =>
      memories.filter(
        (m) => m.category === 'correction' || m.source === 'correction'
      ),
    [memories]
  );

  const handleTeachSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    await addMemory({
      category,
      title: title.trim(),
      content: content.trim(),
      source: 'user_taught',
      approved: true,
      confidence: 1,
      tags,
    });
    setTitle('');
    setContent('');
    setTagsText('');
    setSaveNotice(
      'Saved to HLM long-term memory and activated for SARA retrieval.'
    );
    setTimeout(() => setSaveNotice(null), 4000);
  };

  const handleDocumentUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const cleaned = text.slice(0, 50000);
    const summary = cleaned.replace(/\s+/g, ' ').slice(0, 260);
    await addKnowledgeSource({
      title: file.name.replace(/\.[^.]+$/, ''),
      fileName: file.name,
      mimeType: file.type || 'text/plain',
      content: cleaned,
      summary,
      sizeBytes: file.size,
    });
  };

  const exportHlmBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      system: 'SARA HLM — Large Technology',
      memories,
      knowledgeSources: knowledgeSources.map((k) => ({
        title: k.title,
        fileName: k.fileName,
        mimeType: k.mimeType,
        sizeBytes: k.sizeBytes,
        enabled: k.enabled,
        summary: k.summary,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sara_hlm_memory_backup_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setManageNotice('Exported HLM memory backup JSON.');
  };

  const setAllMemoriesApproval = async (approved: boolean) => {
    const targets = memories.filter((m) => m.approved !== approved);
    await Promise.all(targets.map((m) => updateMemory(m.id, {approved})));
    setManageNotice(
      approved
        ? `Activated ${targets.length} paused memories.`
        : `Paused ${targets.length} active memories.`
    );
  };

  const deletePausedMemories = async () => {
    const paused = memories.filter((m) => !m.approved);
    await Promise.all(paused.map((m) => deleteMemory(m.id)));
    setManageNotice(`Removed ${paused.length} paused memories.`);
  };

  const TABS: Array<{id: HlmTab; label: string}> = [
    {id: 'memories', label: `Memory Library (${memories.length})`},
    {id: 'teach', label: 'Teach SARA'},
    {id: 'documents', label: `Knowledge Files (${knowledgeSources.length})`},
    {id: 'context', label: 'Conversation Context'},
    {id: 'history', label: 'Learning History'},
    {
      id: 'feedback',
      label: `Feedback & Corrections (${feedbackMessages.length + correctionMemories.length})`,
    },
    {id: 'manage', label: 'Memory Management'},
  ];

  const activeConv = conversations.find((c) => c.id === activeConversationId);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6 pb-24 lg:pb-10">
      <div className="space-y-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-bold text-white">
            HLM Memory & Learning Center
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Manage SARA&apos;s structured long-term memory, teach persistent facts, inspect live retrieval context, review corrections, and attach knowledge files.
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0C101A] p-1.5"
          role="tablist"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Explicit Architectural Honesty Note */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0C101A] p-4 text-xs text-slate-300 leading-relaxed">
        <strong className="text-white">HLM Architecture Distinction:</strong>{' '}
        Saving or editing items here updates SARA&apos;s structured retrieval memory and contextual adaptation layer. It does{' '}
        <strong>not</strong> retrain or modify underlying LLM neural weights (fine-tuning / pretraining requires an external training pipeline).
      </div>

      {/* 1. MEMORY LIBRARY */}
      {tab === 'memories' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search memories by title, content, or tag..."
                className="w-full rounded-xl border border-white/[0.08] bg-[#0C101A] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0C101A] p-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat.id
                      ? 'bg-white/[0.1] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {filteredMemories.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-10 text-center space-y-3">
              <p className="text-sm font-medium text-white">
                No memories match this view yet
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Teach SARA your active projects, communication preferences, or key facts so she stays consistent across conversations.
              </p>
              <button
                type="button"
                onClick={() => setTab('teach')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Teach First Memory
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#0C101A]">
              {filteredMemories.map((mem) => (
                <div key={mem.id} className="p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-semibold text-white">
                        {mem.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="capitalize text-slate-300">
                          {mem.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{mem.source.replace(/_/g, ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            mem.approved ? 'text-emerald-400' : 'text-amber-300'
                          }
                        >
                          {mem.approved ? 'Active in retrieval' : 'Paused'}
                        </span>
                        {mem.tags.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px]">
                              {mem.tags.join(', ')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateMemory(mem.id, {approved: !mem.approved})
                        }
                        className="rounded-lg border border-white/[0.1] px-2.5 py-1 text-xs text-slate-200 hover:bg-white/[0.05] whitespace-nowrap"
                      >
                        {mem.approved ? 'Pause' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(mem.id);
                          setEditContent(mem.content);
                        }}
                        className="rounded-lg border border-white/[0.1] px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.05] whitespace-nowrap"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMemory(mem.id)}
                        className="p-1.5 text-slate-500 hover:text-red-400"
                        aria-label={`Delete memory ${mem.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {mem.contradictsId && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Flagged as potentially contradicting an earlier memory (
                        {mem.contradictsId}).
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateMemory(mem.id, {contradictsId: ''})
                        }
                        className="underline whitespace-nowrap shrink-0"
                      >
                        Mark resolved
                      </button>
                    </div>
                  )}

                  {editingId === mem.id ? (
                    <div className="space-y-2 pt-1">
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        rows={3}
                        className="w-full rounded-xl border border-white/[0.1] bg-[#05070D] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1 text-xs text-slate-400 hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateMemory(mem.id, {
                              content: editContent.trim(),
                            });
                            setEditingId(null);
                          }}
                          className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-500"
                        >
                          Save Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {mem.content}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. TEACH SARA */}
      {tab === 'teach' && (
        <form
          onSubmit={handleTeachSubmit}
          className="max-w-2xl rounded-2xl border border-white/[0.08] bg-[#0C101A] p-6 space-y-5"
        >
          <div>
            <h2 className="text-base font-display font-semibold text-white">
              Teach SARA New Information
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Explicitly store project decisions, communication preferences, or facts. Duplicate detection runs automatically as you type.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Memory Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Active Project: SARA HLM Android"
                className="w-full rounded-xl border border-white/[0.1] bg-[#05070D] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                className="w-full rounded-xl border border-white/[0.1] bg-[#05070D] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="fact">Important Fact</option>
                <option value="preference">User Preference</option>
                <option value="project">Project Memory</option>
                <option value="correction">Correction</option>
                <option value="person">Person / Contact Context</option>
                <option value="workflow">Workflow Rule</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              Information SARA Should Remember
            </label>
            <textarea
              required
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write clearly what SARA should remember and how she should apply it..."
              className="w-full rounded-xl border border-white/[0.1] bg-[#05070D] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">
              Tags (comma-separated, optional)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="android, gguf, hinglish, blender"
              className="w-full rounded-xl border border-white/[0.1] bg-[#05070D] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
            />
          </div>

          {duplicateCheck.isDuplicate && duplicateCheck.existingMemory && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-200 space-y-1">
              <p className="font-medium flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Possible duplicate memory detected
              </p>
              <p className="text-amber-100/80">
                Existing entry &ldquo;{duplicateCheck.existingMemory.title}&rdquo;:{' '}
                {duplicateCheck.existingMemory.content.slice(0, 140)}
              </p>
            </div>
          )}

          {saveNotice && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300 flex items-center gap-2">
              <Check className="w-3.5 h-3.5" />
              {saveNotice}
            </div>
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Save to HLM Memory
          </button>
        </form>
      )}

      {/* 3. KNOWLEDGE FILES */}
      {tab === 'documents' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Add Knowledge Documents
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Upload `.txt`, `.md`, `.json`, `.csv`, or source code files. Enabled documents are retrieved into SARA&apos;s context during chat.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 cursor-pointer transition-colors whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              Add Knowledge File
              <input
                type="file"
                accept=".txt,.md,.json,.csv,.py,.ts,.tsx,.js"
                onChange={handleDocumentUpload}
                className="hidden"
              />
            </label>
          </div>

          {knowledgeSources.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-10 text-center text-xs text-slate-400">
              No knowledge files attached yet. Add a text or markdown specification to make it retrievable by SARA.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#0C101A]">
              {knowledgeSources.map((doc) => (
                <div
                  key={doc.id}
                  className="p-4 flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <FileText className="w-4 h-4 text-blue-400 mt-0.5 shrink-0" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-white">
                        {doc.title}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {doc.fileName} · {formatBytes(doc.sizeBytes)} ·{' '}
                        {doc.enabled ? 'Enabled in retrieval' : 'Disabled'}
                      </p>
                      <p className="text-xs text-slate-400 line-clamp-2">
                        {doc.summary}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleKnowledgeSource(doc.id, !doc.enabled)}
                      className="rounded-lg border border-white/[0.1] px-3 py-1 text-xs text-slate-200 hover:bg-white/[0.05] whitespace-nowrap"
                    >
                      {doc.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteKnowledgeSource(doc.id)}
                      className="p-1.5 text-slate-500 hover:text-red-400"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. CONVERSATION CONTEXT */}
      {tab === 'context' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">
                Active Prompt Context Window
              </h2>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              This is the exact live context SARA injects into her Personality Core on every online message:
            </p>
            <div className="divide-y divide-white/[0.06] text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">Active Thread</span>
                <span className="text-white font-medium truncate max-w-[60%]">
                  {activeConv ? activeConv.title : 'None selected'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">Recent Turns Injected</span>
                <span className="text-slate-200 font-mono tabular-nums">
                  {Math.min(16, messages.length)} of {messages.length} turns
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">Approved HLM Memories</span>
                <span className="text-emerald-400 font-mono tabular-nums">
                  {Math.min(30, activeMemories.length)} active
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">Enabled Knowledge Docs</span>
                <span className="text-blue-300 font-mono tabular-nums">
                  {Math.min(6, enabledDocs.length)} active
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">Personality Layer</span>
                <span className="text-slate-200 capitalize">
                  {prefs.languagePreference} · {prefs.playfulnessLevel}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">
              Currently Retrieved Memories ({activeMemories.length})
            </h2>
            {activeMemories.length === 0 ? (
              <p className="text-xs text-slate-400">
                No approved memories are active yet. Teach SARA in the Teach tab or approve proposals in Chat.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {activeMemories.slice(0, 15).map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-white/[0.06] bg-[#080B13] px-3.5 py-2.5 space-y-1"
                  >
                    <p className="text-xs font-medium text-white">
                      [{m.category}] {m.title}
                    </p>
                    <p className="text-xs text-slate-400 line-clamp-2">
                      {m.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. LEARNING HISTORY */}
      {tab === 'history' && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center gap-2">
            <History className="w-4 h-4 text-violet-400" />
            <h2 className="text-sm font-semibold text-white">
              Chronological Learning History ({learningTimeline.length})
            </h2>
          </div>
          {learningTimeline.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No HLM learning entries recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {learningTimeline.map((entry) => (
                <div
                  key={`${entry.kind}-${entry.id}`}
                  className="px-5 py-3.5 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium text-white">
                      {entry.title}
                    </p>
                    <p className="text-xs text-slate-400 line-clamp-2">
                      {entry.detail}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-slate-300 capitalize">
                      {entry.source}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                      {new Date(entry.at).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. FEEDBACK & CORRECTIONS */}
      {tab === 'feedback' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquareWarning className="w-4 h-4 text-amber-300" />
              <h2 className="text-sm font-semibold text-white">
                Correction Rules Learned ({correctionMemories.length})
              </h2>
            </div>
            {correctionMemories.length === 0 ? (
              <p className="text-xs text-slate-400">
                No user corrections stored yet. Click &ldquo;Correct SARA&rdquo; on any reply in Chat to teach SARA how to improve.
              </p>
            ) : (
              <div className="space-y-3">
                {correctionMemories.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-white/[0.06] bg-[#080B13] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-white">
                        {m.title}
                      </p>
                      <span className="text-[11px] text-emerald-400">
                        {m.approved ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{m.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">
              Message Feedback Log ({feedbackMessages.length})
            </h2>
            {feedbackMessages.length === 0 ? (
              <p className="text-xs text-slate-400">
                Rate SARA&apos;s responses in Chat with Good or Correct SARA to see feedback signals here.
              </p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {feedbackMessages.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-white/[0.06] bg-[#080B13] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 truncate">
                        {fb.convTitle}
                      </span>
                      <span
                        className={
                          fb.feedback === 'helpful'
                            ? 'text-emerald-400'
                            : 'text-amber-300'
                        }
                      >
                        {fb.feedback === 'helpful'
                          ? 'Marked Helpful'
                          : 'Corrected'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2">
                      {fb.content}
                    </p>
                    {fb.correctionNote && (
                      <p className="text-xs text-amber-200 pt-1">
                        Correction: {fb.correctionNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. MEMORY MANAGEMENT */}
      {tab === 'manage' && (
        <div className="max-w-3xl space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0C101A] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-semibold text-white">
                Memory Lifecycle & Extraction Controls
              </h2>
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={prefs.autoExtractMemories}
                onChange={(e) =>
                  updatePrefs({autoExtractMemories: e.target.checked})
                }
                className="mt-0.5 rounded border-slate-700 bg-[#05070D]"
              />
              <span className="text-xs text-slate-300 leading-relaxed">
                Automatically propose new HLM memories during Chat (always requires your explicit approval before saving).
              </span>
            </label>

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                onClick={exportHlmBackup}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export HLM Memory JSON
              </button>
              <button
                type="button"
                onClick={() => setAllMemoriesApproval(true)}
                className="rounded-xl border border-white/[0.1] bg-[#080B13] px-3.5 py-2 text-xs text-slate-200 hover:bg-white/[0.05] transition-colors"
              >
                Activate All ({memories.filter((m) => !m.approved).length} paused)
              </button>
              <button
                type="button"
                onClick={() => setAllMemoriesApproval(false)}
                className="rounded-xl border border-white/[0.1] bg-[#080B13] px-3.5 py-2 text-xs text-slate-200 hover:bg-white/[0.05] transition-colors"
              >
                Pause All ({activeMemories.length} active)
              </button>
              <button
                type="button"
                onClick={deletePausedMemories}
                disabled={memories.filter((m) => !m.approved).length === 0}
                className="rounded-xl border border-red-500/30 bg-red-950/30 px-3.5 py-2 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-40 transition-colors"
              >
                Delete Paused Memories
              </button>
            </div>

            {manageNotice && (
              <p className="text-xs text-emerald-300">{manageNotice}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
