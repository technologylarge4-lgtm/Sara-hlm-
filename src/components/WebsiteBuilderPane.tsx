import React, {useEffect, useMemo, useState} from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import {buildWebsitePreviewSrcDoc, buildWebsiteZipBlob} from '../lib/zipExporter';
import type {WebsiteProjectItem} from '../types/sara';

interface WebsiteBuilderPaneProps {
  project: WebsiteProjectItem;
  allProjects: WebsiteProjectItem[];
  onSelectProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onClose: () => void;
}

export const WebsiteBuilderPane: React.FC<WebsiteBuilderPaneProps> = ({
  project,
  allProjects,
  onSelectProject,
  onDeleteProject,
  onClose,
}) => {
  const [paneTab, setPaneTab] = useState<'preview' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>(
    'desktop'
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    project.files[0]?.path || 'index.html'
  );
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [copiedFile, setCopiedFile] = useState(false);

  useEffect(() => {
    if (!project.files.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(project.files[0]?.path || 'index.html');
    }
  }, [project, selectedFilePath]);

  const srcDoc = useMemo(
    () => buildWebsitePreviewSrcDoc(project.files),
    [project.files]
  );

  const selectedFile =
    project.files.find((f) => f.path === selectedFilePath) || project.files[0];

  const handleExportZip = () => {
    const blob = buildWebsiteZipBlob(project.projectName, project.files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName =
      project.projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'sara-website';
    a.href = url;
    a.download = `${safeName}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyFile = async () => {
    if (!selectedFile) return;
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopiedFile(true);
      setTimeout(() => setCopiedFile(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const previewWidthClass =
    viewport === 'mobile'
      ? 'w-[375px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  return (
    <div className="flex flex-col h-full bg-[#0C0F17] border-l border-white/[0.08] min-w-0">
      {/* Top Toolbar */}
      <div className="px-4 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {allProjects.length > 1 ? (
            <select
              aria-label="Generated website project"
              value={project.id}
              onChange={(e) => onSelectProject(e.target.value)}
              className="rounded-lg border border-white/[0.1] bg-[#131722] px-2.5 py-1.5 text-xs font-medium text-white max-w-[200px] truncate focus:outline-none focus:border-blue-500"
            >
              {allProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectName}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm font-display font-semibold text-white truncate">
              {project.projectName}
            </span>
          )}
          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
            {project.files.length} files
          </span>
        </div>

        {/* Mode Switcher & Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#111520] p-0.5">
            <button
              type="button"
              onClick={() => setPaneTab('preview')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                paneTab === 'preview'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Live Preview
            </button>
            <button
              type="button"
              onClick={() => setPaneTab('code')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                paneTab === 'code'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Code & Files
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportZip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.1] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
            title="Download complete website project as ZIP"
          >
            <Download className="w-3.5 h-3.5 text-blue-400" />
            Export ZIP
          </button>

          <button
            type="button"
            onClick={() => onDeleteProject(project.id)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-white/[0.05] transition-colors"
            title="Delete generated project"
            aria-label="Delete generated project"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Close Website Builder pane"
            aria-label="Close Website Builder pane"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preview Sub-toolbar */}
      {paneTab === 'preview' && (
        <div className="px-4 py-2 border-b border-white/[0.06] bg-[#0A0D14] flex items-center justify-between gap-2 shrink-0">
          <p className="text-xs text-slate-400 truncate">
            Sandboxed preview · Ask SARA in chat to edit layout, copy, or theme
          </p>
          <div className="flex items-center gap-1 shrink-0">
            {(
              [
                {id: 'desktop', icon: Monitor, label: 'Desktop'},
                {id: 'tablet', icon: Tablet, label: 'Tablet'},
                {id: 'mobile', icon: Smartphone, label: 'Mobile'},
              ] as const
            ).map((vp) => {
              const Icon = vp.icon;
              return (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => setViewport(vp.id)}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewport === vp.id
                      ? 'bg-white/[0.1] text-white'
                      : 'text-slate-500 hover:text-slate-200'
                  }`}
                  title={`${vp.label} viewport`}
                  aria-label={`${vp.label} viewport`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setRefreshNonce((n) => n + 1)}
              className="p-1.5 rounded-md text-slate-500 hover:text-white transition-colors ml-1"
              title="Reload preview"
              aria-label="Reload preview"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Body */}
      {paneTab === 'preview' ? (
        <div className="flex-1 min-h-0 bg-[#07090E] flex items-stretch justify-center p-3 overflow-auto">
          <iframe
            key={`${project.id}-${project.updatedAt}-${refreshNonce}`}
            title={project.projectName}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className={`${previewWidthClass} h-full min-h-[380px] rounded-xl border border-white/[0.1] bg-white shadow-xl transition-[width] duration-200`}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          {/* Project File Tree */}
          <div className="sm:w-48 shrink-0 border-b sm:border-b-0 sm:border-r border-white/[0.07] bg-[#0A0D14] overflow-y-auto p-2 space-y-0.5">
            <p className="px-2 py-1 text-[11px] uppercase tracking-wider text-slate-500">
              Project Files
            </p>
            {project.files.map((file) => {
              const active = file.path === selectedFile?.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedFilePath(file.path)}
                  className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-mono text-left transition-colors ${
                    active
                      ? 'bg-blue-500/18 text-white'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 text-blue-400" />
                  <span className="truncate">{file.path}</span>
                </button>
              );
            })}
          </div>

          {/* Code Viewer */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#090B10]">
            {selectedFile && (
              <>
                <div className="px-4 py-2 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-mono text-slate-300 truncate">
                    {selectedFile.path} · {selectedFile.language}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyFile}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] px-2.5 py-1 text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] whitespace-nowrap"
                  >
                    {copiedFile ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="flex-1 overflow-auto p-4 text-xs font-mono text-slate-200 leading-relaxed whitespace-pre">
                  <code>{selectedFile.content}</code>
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
