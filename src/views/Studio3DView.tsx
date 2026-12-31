import {apiFetch} from '../lib/api';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Box,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  KeyRound,
  Layers,
  Move,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Maximize2,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  BlenderWorkspace3D,
  type BlenderWorkspace3DHandle,
  type CameraPreset,
  type GizmoMode,
  type PrimitiveKind,
  type SceneKeyframe,
  type StudioSceneObject,
  type ViewportShading,
} from '../components/BlenderWorkspace3D';
import {useSaraStore} from '../lib/store';

const MAX_FRAME = 120;

function createStarterScene(): StudioSceneObject[] {
  return [
    {
      id: 'obj_core',
      name: 'SARA Core Sphere',
      primitive: 'sphere',
      visible: true,
      position: [0, 1.45, 0],
      rotation: [0, 0, 0],
      scale: [0.85, 0.85, 0.85],
      color: '#3b82f6',
      metalness: 0.72,
      roughness: 0.22,
      emissive: '#1d4ed8',
      emissiveIntensity: 0.45,
      wireframe: false,
      keyframes: [
        {frame: 0, position: [0, 1.45, 0], rotation: [0, 0, 0], scale: [0.85, 0.85, 0.85]},
        {frame: 60, position: [0, 1.78, 0], rotation: [0, Math.PI, 0], scale: [0.9, 0.9, 0.9]},
        {frame: 120, position: [0, 1.45, 0], rotation: [0, Math.PI * 2, 0], scale: [0.85, 0.85, 0.85]},
      ],
    },
    {
      id: 'obj_ring',
      name: 'Orbital Ring',
      primitive: 'torus',
      visible: true,
      position: [0, 1.45, 0],
      rotation: [1.1, 0.35, 0],
      scale: [1, 1, 1],
      color: '#8b5cf6',
      metalness: 0.85,
      roughness: 0.18,
      emissive: '#4c1d95',
      emissiveIntensity: 0.35,
      wireframe: false,
      keyframes: [
        {frame: 0, position: [0, 1.45, 0], rotation: [1.1, 0, 0], scale: [1, 1, 1]},
        {frame: 120, position: [0, 1.45, 0], rotation: [1.1, Math.PI * 2, 0], scale: [1, 1, 1]},
      ],
    },
    {
      id: 'obj_pedestal',
      name: 'Studio Pedestal',
      primitive: 'cylinder',
      visible: true,
      position: [0, 0.2, 0],
      rotation: [0, 0, 0],
      scale: [1.5, 0.24, 1.5],
      color: '#1e2536',
      metalness: 0.4,
      roughness: 0.55,
      emissive: '#000000',
      emissiveIntensity: 0,
      wireframe: false,
      keyframes: [],
    },
  ];
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function evaluateObjectAtFrame(
  obj: StudioSceneObject,
  frame: number
): StudioSceneObject {
  if (!obj.keyframes || obj.keyframes.length === 0) return obj;
  const sorted = [...obj.keyframes].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0].frame) {
    return {
      ...obj,
      position: sorted[0].position,
      rotation: sorted[0].rotation,
      scale: sorted[0].scale,
    };
  }
  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) {
    return {
      ...obj,
      position: last.position,
      rotation: last.rotation,
      scale: last.scale,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const k1 = sorted[i];
    const k2 = sorted[i + 1];
    if (frame >= k1.frame && frame <= k2.frame) {
      const span = Math.max(1, k2.frame - k1.frame);
      const t = (frame - k1.frame) / span;
      return {
        ...obj,
        position: lerp3(k1.position, k2.position, t),
        rotation: lerp3(k1.rotation, k2.rotation, t),
        scale: lerp3(k1.scale, k2.scale, t),
      };
    }
  }
  return obj;
}

function radToDeg(r: number): number {
  return Math.round(((r * 180) / Math.PI) * 10) / 10;
}

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

const PRIMITIVE_OPTIONS: Array<{kind: PrimitiveKind; label: string}> = [
  {kind: 'box', label: 'Cube'},
  {kind: 'sphere', label: 'Sphere'},
  {kind: 'cylinder', label: 'Cylinder'},
  {kind: 'cone', label: 'Cone'},
  {kind: 'torus', label: 'Torus'},
  {kind: 'icosahedron', label: 'IcoSphere'},
  {kind: 'plane', label: 'Plane'},
];

export const Studio3DView: React.FC = () => {
  const {
    blenderProjects,
    activeBlenderProjectId,
    setActiveBlenderProjectId,
    saveBlenderProject,
    systemStatus,
  } = useSaraStore();

  const viewportRef = useRef<BlenderWorkspace3DHandle | null>(null);
  const importModelInputRef = useRef<HTMLInputElement | null>(null);
  const openSceneInputRef = useRef<HTMLInputElement | null>(null);

  const [objects, setObjects] = useState<StudioSceneObject[]>(() =>
    createStarterScene()
  );
  const [undoStack, setUndoStack] = useState<StudioSceneObject[][]>([]);
  const [redoStack, setRedoStack] = useState<StudioSceneObject[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>('obj_core');

  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [shading, setShading] = useState<ViewportShading>('rendered');
  const [keyLightIntensity, setKeyLightIntensity] = useState(2.2);
  const [ambientIntensity, setAmbientIntensity] = useState(0.45);
  const [cameraFov, setCameraFov] = useState(45);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);

  const [inspectorTab, setInspectorTab] = useState<
    'transform' | 'material' | 'scene' | 'script'
  >('transform');
  const [mobilePanel, setMobilePanel] = useState<
    'viewport' | 'outliner' | 'inspector'
  >('viewport');

  // Animation Timeline
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);

  // AI Blender Prompt state
  const [aiPrompt, setAiPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const activeBlenderProject = useMemo(
    () =>
      blenderProjects.find((p) => p.id === activeBlenderProjectId) ||
      blenderProjects[0] ||
      null,
    [activeBlenderProjectId, blenderProjects]
  );

  // Playback timer (24 fps)
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setFrame((prev) => (prev >= MAX_FRAME ? 0 : prev + 1));
    }, 1000 / 24);
    return () => window.clearInterval(timer);
  }, [playing]);

  const evaluatedObjects = useMemo(
    () =>
      playing || frame > 0
        ? objects.map((obj) => evaluateObjectAtFrame(obj, frame))
        : objects,
    [frame, objects, playing]
  );

  const selectedObject = useMemo(
    () => evaluatedObjects.find((o) => o.id === selectedId) || null,
    [evaluatedObjects, selectedId]
  );

  const rawSelectedObject = useMemo(
    () => objects.find((o) => o.id === selectedId) || null,
    [objects, selectedId]
  );

  const commitObjectsChange = useCallback(
    (updater: (prev: StudioSceneObject[]) => StudioSceneObject[]) => {
      setObjects((prev) => {
        setUndoStack((u) => [...u.slice(-24), prev]);
        setRedoStack([]);
        return updater(prev);
      });
    },
    []
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r.slice(-24), objects]);
    setObjects(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u.slice(-24), objects]);
    setObjects(next);
  };

  const handleAddPrimitive = (kind: PrimitiveKind) => {
    const id = `obj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const count = objects.filter((o) => o.primitive === kind).length + 1;
    const label =
      PRIMITIVE_OPTIONS.find((p) => p.kind === kind)?.label || 'Mesh';
    const newObj: StudioSceneObject = {
      id,
      name: `${label} ${count}`,
      primitive: kind,
      visible: true,
      position: [
        Number(((Math.random() - 0.5) * 2.5).toFixed(2)),
        kind === 'plane' ? 0 : 1.0,
        Number(((Math.random() - 0.5) * 2.5).toFixed(2)),
      ],
      rotation: kind === 'plane' ? [-Math.PI / 2, 0, 0] : [0, 0, 0],
      scale: [1, 1, 1],
      color: '#60a5fa',
      metalness: 0.35,
      roughness: 0.42,
      emissive: '#000000',
      emissiveIntensity: 0,
      wireframe: false,
      keyframes: [],
    };
    commitObjectsChange((prev) => [...prev, newObj]);
    setSelectedId(id);
  };

  const handleDeleteObject = (id: string) => {
    commitObjectsChange((prev) => prev.filter((o) => o.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleTransformCommit = useCallback(
    (
      id: string,
      patch: {
        position: [number, number, number];
        rotation: [number, number, number];
        scale: [number, number, number];
      }
    ) => {
      commitObjectsChange((prev) =>
        prev.map((o) => (o.id === id ? {...o, ...patch} : o))
      );
    },
    [commitObjectsChange]
  );

  const updateSelectedProp = (patch: Partial<StudioSceneObject>) => {
    if (!selectedId) return;
    commitObjectsChange((prev) =>
      prev.map((o) => (o.id === selectedId ? {...o, ...patch} : o))
    );
  };

  const handleInsertKeyframe = () => {
    if (!selectedObject) return;
    const kf: SceneKeyframe = {
      frame,
      position: [...selectedObject.position],
      rotation: [...selectedObject.rotation],
      scale: [...selectedObject.scale],
    };
    commitObjectsChange((prev) =>
      prev.map((o) => {
        if (o.id !== selectedObject.id) return o;
        const filtered = o.keyframes.filter((k) => k.frame !== frame);
        return {...o, keyframes: [...filtered, kf].sort((a, b) => a.frame - b.frame)};
      })
    );
    setStatusBanner(
      `Inserted keyframe for "${selectedObject.name}" at frame ${frame}.`
    );
  };

  const handleDeleteKeyframe = () => {
    if (!rawSelectedObject) return;
    commitObjectsChange((prev) =>
      prev.map((o) =>
        o.id === rawSelectedObject.id
          ? {...o, keyframes: o.keyframes.filter((k) => k.frame !== frame)}
          : o
      )
    );
  };

  const handleSaveSceneJson = () => {
    const payload = {
      format: 'sara-3d-studio-scene-v1',
      savedAt: new Date().toISOString(),
      objects,
      lighting: {keyLightIntensity, ambientIntensity},
      cameraFov,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sara-studio-scene-${Date.now()}.sara3d.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusBanner('Saved scene file (.sara3d.json).');
  };

  const handleOpenSceneJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.objects)) {
        commitObjectsChange(() => parsed.objects);
        setSelectedId(parsed.objects[0]?.id || null);
        setStatusBanner(`Loaded scene "${file.name}".`);
      } else {
        setStatusBanner('Invalid .sara3d.json scene file.');
      }
    } catch {
      setStatusBanner('Could not parse scene JSON file.');
    }
  };

  const handleImport3dModel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !viewportRef.current) return;
    try {
      const imported = await viewportRef.current.importModelFile(file);
      if (imported) {
        const newNode: StudioSceneObject = {
          id: imported.id,
          name: imported.name,
          primitive: 'imported',
          visible: true,
          position: [0, 1, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#ffffff',
          metalness: 0.3,
          roughness: 0.4,
          emissive: '#000000',
          emissiveIntensity: 0,
          wireframe: false,
          keyframes: [],
        };
        commitObjectsChange((prev) => [...prev, newNode]);
        setSelectedId(imported.id);
        setStatusBanner(`Imported 3D model "${file.name}" into viewport.`);
      }
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Failed to import 3D model.'
      );
    }
  };

  const handleExportGlb = async () => {
    if (!viewportRef.current) return;
    try {
      await viewportRef.current.exportGlb('sara-3d-studio-scene.glb');
      setStatusBanner('Exported real binary .GLB from the 3D viewport.');
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'GLB export failed.'
      );
    }
  };

  const handleGenerateAiBlueprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || generating) return;
    setGenerating(true);
    setStatusBanner('Generating Blender 4.x specification and bpy script...');
    try {
      const res = await apiFetch('/api/blender/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({prompt: aiPrompt.trim(), targetFormat: 'glb'}),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Generation failed.');
      }
      const saved = await saveBlenderProject({
        title: String(data.title || '3D Concept'),
        prompt: aiPrompt.trim(),
        specification: String(data.specification || ''),
        pythonScript: String(data.pythonScript || ''),
        targetFormat: 'glb',
        executionStatus: data.executionStatus || 'script_ready_no_blender_agent',
      });
      setActiveBlenderProjectId(saved.id);
      setInspectorTab('script');
      setAiPrompt('');
      setStatusBanner(
        String(
          data.executionNotice ||
            `Generated "${saved.title}" Blender 4.x script.`
        )
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'AI 3D generation failed.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleDispatchBlenderAgent = async () => {
    try {
      const res = await apiFetch('/api/blender/execute', {method: 'POST'});
      const data = await res.json();
      setStatusBanner(
        data.error ||
          'Blender execution agent is not connected. Download the .py script to run in local Blender 4.x.'
      );
    } catch {
      setStatusBanner('Could not contact server Blender execution endpoint.');
    }
  };

  const downloadTextFile = (name: string, text: string) => {
    const blob = new Blob([text], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasKeyframeAtCurrentFrame = Boolean(
    rawSelectedObject?.keyframes.some((k) => k.frame === frame)
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0A0C12] text-slate-200 overflow-hidden">
      {/* Hidden File Inputs */}
      <input
        ref={importModelInputRef}
        type="file"
        accept=".glb,.gltf,.obj"
        onChange={handleImport3dModel}
        className="hidden"
      />
      <input
        ref={openSceneInputRef}
        type="file"
        accept=".json,.sara3d.json"
        onChange={handleOpenSceneJson}
        className="hidden"
      />

      {/* TOP BLENDER-STYLE WORKSPACE TOOLBAR */}
      <div className="px-3 py-2 border-b border-white/[0.08] bg-[#10131C] flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
        {/* File & History Actions */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              commitObjectsChange(() => createStarterScene());
              setSelectedId('obj_core');
              setFrame(0);
              setPlaying(false);
              setStatusBanner('Created fresh studio scene.');
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.06] text-slate-300 hover:text-white whitespace-nowrap"
            title="New Scene"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            New
          </button>
          <button
            type="button"
            onClick={() => openSceneInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.06] text-slate-300 hover:text-white whitespace-nowrap"
            title="Open .sara3d.json Scene"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open
          </button>
          <button
            type="button"
            onClick={handleSaveSceneJson}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.06] text-slate-300 hover:text-white whitespace-nowrap"
            title="Save Scene JSON"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            type="button"
            onClick={() => importModelInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-white/[0.06] text-slate-300 hover:text-white whitespace-nowrap"
            title="Import .GLB, .GLTF, or .OBJ"
          >
            <Upload className="w-3.5 h-3.5 text-blue-400" />
            Import
          </button>
          <button
            type="button"
            onClick={handleExportGlb}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600/20 border border-blue-500/35 hover:bg-blue-600/30 px-2.5 py-1.5 text-blue-200 font-medium whitespace-nowrap"
            title="Export live Three.js scene as binary .GLB"
          >
            <Download className="w-3.5 h-3.5" />
            Export .GLB
          </button>

          <span className="mx-1 h-4 w-px bg-white/[0.1]" />

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] disabled:opacity-35 text-slate-300"
            title="Undo"
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] disabled:opacity-35 text-slate-300"
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Transform Gizmo Modes & Shading */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#0A0C12] p-0.5">
            {(
              [
                {id: 'translate', label: 'Move', icon: Move},
                {id: 'rotate', label: 'Rotate', icon: RotateCw},
                {id: 'scale', label: 'Scale', icon: Maximize2},
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setGizmoMode(m.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                    gizmoMode === m.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#0A0C12] p-0.5">
            {(['rendered', 'solid', 'wireframe'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setShading(mode)}
                className={`rounded-md px-2.5 py-1 capitalize transition-colors whitespace-nowrap ${
                  shading === mode
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="hidden xl:inline-flex rounded-lg border border-white/[0.1] bg-[#0A0C12] p-0.5">
            {(['persp', 'front', 'top', 'side'] as CameraPreset[]).map(
              (preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => viewportRef.current?.setCameraPreset(preset)}
                  className="rounded-md px-2 py-1 capitalize text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  {preset}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Mobile Panel Switcher */}
      <div className="lg:hidden px-3 py-1.5 border-b border-white/[0.08] bg-[#0C0F17] flex items-center gap-1 text-xs shrink-0">
        {(
          [
            {id: 'viewport', label: 'Viewport'},
            {id: 'outliner', label: 'Outliner & AI'},
            {id: 'inspector', label: 'Inspector'},
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobilePanel(tab.id)}
            className={`flex-1 rounded-lg py-1.5 font-medium ${
              mobilePanel === tab.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 bg-white/[0.03]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Status Banner (non-overlay, never blurs WebGL canvas) */}
      {statusBanner && (
        <div className="px-4 py-1.5 bg-[#121726] border-b border-blue-500/20 text-xs text-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-slate-400 hover:text-white text-[11px] shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* MAIN 3-COLUMN BLENDER-STYLE WORKSPACE */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* LEFT PANEL: Outliner, Add Primitives & AI Blender Generator */}
        <aside
          className={`${
            mobilePanel === 'outliner' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#0D1018] overflow-y-auto`}
        >
          {/* Scene Hierarchy / Outliner */}
          <div className="p-3 border-b border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                Scene Outliner
              </span>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {objects.length}
              </span>
            </div>

            <div className="space-y-0.5 max-h-48 overflow-y-auto">
              {objects.map((obj) => {
                const selected = obj.id === selectedId;
                return (
                  <div
                    key={obj.id}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                      selected
                        ? 'bg-blue-600/22 text-white border border-blue-500/30'
                        : 'text-slate-300 hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(obj.id)}
                      className="flex-1 text-left truncate flex items-center gap-1.5 min-w-0"
                    >
                      <Box className="w-3 h-3 text-blue-400 shrink-0" />
                      <span className="truncate">{obj.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitObjectsChange((prev) =>
                          prev.map((o) =>
                            o.id === obj.id ? {...o, visible: !o.visible} : o
                          )
                        )
                      }
                      className="p-1 text-slate-500 hover:text-white"
                      aria-label={`Toggle visibility for ${obj.name}`}
                    >
                      {obj.visible ? (
                        <Eye className="w-3 h-3" />
                      ) : (
                        <EyeOff className="w-3 h-3 text-slate-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteObject(obj.id)}
                      className="p-1 text-slate-500 hover:text-rose-400"
                      aria-label={`Delete ${obj.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Mesh Primitives */}
          <div className="p-3 border-b border-white/[0.07] space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <Plus className="w-3.5 h-3.5 text-blue-400" />
              Add Object
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {PRIMITIVE_OPTIONS.map((opt) => (
                <button
                  key={opt.kind}
                  type="button"
                  onClick={() => handleAddPrimitive(opt.kind)}
                  className="rounded-lg border border-white/[0.08] bg-[#121622] hover:bg-white/[0.07] hover:border-white/[0.16] px-2.5 py-1.5 text-xs text-slate-200 text-left transition-colors"
                >
                  + {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* AI 3D Blueprint & Blender 4.x Script Generator */}
          <div className="p-3 space-y-2.5 flex-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              AI Blender 4.x Generator
            </span>
            <form onSubmit={handleGenerateAiBlueprint} className="space-y-2">
              <textarea
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                rows={3}
                placeholder="Describe a 3D asset or scene for Blender 4.x bpy script..."
                className="w-full rounded-xl border border-white/[0.1] bg-[#090B10] p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none"
              />
              <button
                type="submit"
                disabled={!aiPrompt.trim() || generating}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 py-2 text-xs font-medium text-white transition-colors"
              >
                {generating ? 'Generating Script...' : 'Generate bpy Script'}
              </button>
            </form>

            {blenderProjects.length > 0 && (
              <div className="pt-2 border-t border-white/[0.07] space-y-1">
                <p className="text-[11px] text-slate-500">
                  Saved Blender Scripts ({blenderProjects.length})
                </p>
                {blenderProjects.slice(0, 6).map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      setActiveBlenderProjectId(bp.id);
                      setInspectorTab('script');
                      setMobilePanel('inspector');
                    }}
                    className={`w-full text-left rounded-lg px-2 py-1.5 text-xs truncate transition-colors ${
                      activeBlenderProject?.id === bp.id
                        ? 'bg-violet-500/20 text-white'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                    }`}
                  >
                    {bp.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER INTERACTIVE 3D VIEWPORT */}
        <div
          className={`${
            mobilePanel === 'viewport' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 relative bg-[#0C0F16] flex-col`}
        >
          <div className="flex-1 min-h-0 relative">
            <BlenderWorkspace3D
              ref={viewportRef}
              objects={evaluatedObjects}
              selectedId={selectedId}
              onSelectObject={(id) => setSelectedId(id)}
              onTransformCommit={handleTransformCommit}
              gizmoMode={gizmoMode}
              shading={shading}
              keyLightIntensity={keyLightIntensity}
              ambientIntensity={ambientIntensity}
              cameraFov={cameraFov}
              showGrid={showGrid}
              showAxes={showAxes}
            />

            {/* Minimal Non-Blurred Corner HUD */}
            <div className="pointer-events-none absolute top-3 left-3 text-[11px] font-mono text-slate-400 bg-[#0C0F16]/85 border border-white/[0.08] rounded-lg px-2.5 py-1 tabular-nums">
              Three.js Interactive Viewport ·{' '}
              {selectedObject ? selectedObject.name : 'No selection'} · Frame{' '}
              {frame}/{MAX_FRAME}
            </div>
          </div>
        </div>

        {/* RIGHT INSPECTOR PANEL */}
        <aside
          className={`${
            mobilePanel === 'inspector' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-76 shrink-0 flex-col border-l border-white/[0.08] bg-[#0D1018] overflow-hidden`}
        >
          {/* Inspector Tabs */}
          <div className="grid grid-cols-4 border-b border-white/[0.08] bg-[#10131C] text-[11px] font-medium shrink-0">
            {(
              [
                {id: 'transform', label: 'Transform', icon: Sliders},
                {id: 'material', label: 'Material', icon: Box},
                {id: 'scene', label: 'Lighting', icon: Sun},
                {id: 'script', label: 'Script', icon: Code2},
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setInspectorTab(t.id)}
                className={`py-2.5 border-b-2 transition-colors ${
                  inspectorTab === t.id
                    ? 'border-blue-500 text-white bg-white/[0.03]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {inspectorTab === 'transform' && (
              <>
                {!selectedObject ? (
                  <p className="text-slate-500">
                    Click any object in the 3D viewport or Scene Outliner to
                    edit its transform.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">
                        Object Name
                      </label>
                      <input
                        type="text"
                        value={selectedObject.name}
                        onChange={(e) =>
                          updateSelectedProp({name: e.target.value})
                        }
                        className="w-full rounded-lg border border-white/[0.1] bg-[#090B10] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    {/* Position */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-400">
                        Location (m)
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                          <label key={axis} className="space-y-0.5">
                            <span className="text-[10px] font-mono text-slate-500">
                              {axis}
                            </span>
                            <input
                              type="number"
                              step="0.1"
                              value={Number(
                                selectedObject.position[idx].toFixed(2)
                              )}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 0;
                                const next: [number, number, number] = [
                                  ...selectedObject.position,
                                ];
                                next[idx] = val;
                                updateSelectedProp({position: next});
                              }}
                              className="w-full rounded-lg border border-white/[0.1] bg-[#090B10] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums focus:outline-none focus:border-blue-500"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Rotation (Degrees) */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-400">
                        Rotation (deg)
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                          <label key={axis} className="space-y-0.5">
                            <span className="text-[10px] font-mono text-slate-500">
                              {axis}
                            </span>
                            <input
                              type="number"
                              step="5"
                              value={radToDeg(selectedObject.rotation[idx])}
                              onChange={(e) => {
                                const deg = Number(e.target.value) || 0;
                                const next: [number, number, number] = [
                                  ...selectedObject.rotation,
                                ];
                                next[idx] = degToRad(deg);
                                updateSelectedProp({rotation: next});
                              }}
                              className="w-full rounded-lg border border-white/[0.1] bg-[#090B10] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums focus:outline-none focus:border-blue-500"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Scale */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-400">
                        Scale
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                          <label key={axis} className="space-y-0.5">
                            <span className="text-[10px] font-mono text-slate-500">
                              {axis}
                            </span>
                            <input
                              type="number"
                              step="0.1"
                              min="0.05"
                              value={Number(
                                selectedObject.scale[idx].toFixed(2)
                              )}
                              onChange={(e) => {
                                const val = Math.max(
                                  0.05,
                                  Number(e.target.value) || 0.05
                                );
                                const next: [number, number, number] = [
                                  ...selectedObject.scale,
                                ];
                                next[idx] = val;
                                updateSelectedProp({scale: next});
                              }}
                              className="w-full rounded-lg border border-white/[0.1] bg-[#090B10] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums focus:outline-none focus:border-blue-500"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedProp({
                          position: [0, 1, 0],
                          rotation: [0, 0, 0],
                          scale: [1, 1, 1],
                        })
                      }
                      className="w-full rounded-lg border border-white/[0.1] bg-[#121622] hover:bg-white/[0.06] py-1.5 text-xs text-slate-300"
                    >
                      Reset Transform
                    </button>
                  </div>
                )}
              </>
            )}

            {inspectorTab === 'material' && (
              <>
                {!selectedObject ? (
                  <p className="text-slate-500">
                    Select an object to adjust its PBR material.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-slate-300">Base Color</label>
                      <input
                        type="color"
                        value={selectedObject.color}
                        onChange={(e) =>
                          updateSelectedProp({color: e.target.value})
                        }
                        className="w-10 h-7 rounded bg-transparent cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-slate-400">
                        <span>Metalness</span>
                        <span className="font-mono tabular-nums">
                          {selectedObject.metalness.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.02"
                        value={selectedObject.metalness}
                        onChange={(e) =>
                          updateSelectedProp({
                            metalness: Number(e.target.value),
                          })
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-slate-400">
                        <span>Roughness</span>
                        <span className="font-mono tabular-nums">
                          {selectedObject.roughness.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.02"
                        value={selectedObject.roughness}
                        onChange={(e) =>
                          updateSelectedProp({
                            roughness: Number(e.target.value),
                          })
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                      <label className="text-slate-300">Emissive Tint</label>
                      <input
                        type="color"
                        value={selectedObject.emissive}
                        onChange={(e) =>
                          updateSelectedProp({emissive: e.target.value})
                        }
                        className="w-10 h-7 rounded bg-transparent cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-slate-400">
                        <span>Emission Strength</span>
                        <span className="font-mono tabular-nums">
                          {selectedObject.emissiveIntensity.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.05"
                        value={selectedObject.emissiveIntensity}
                        onChange={(e) =>
                          updateSelectedProp({
                            emissiveIntensity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-blue-500"
                      />
                    </div>

                    <label className="flex items-center justify-between pt-2 border-t border-white/[0.07] cursor-pointer">
                      <span className="text-slate-300">Wireframe Overlay</span>
                      <input
                        type="checkbox"
                        checked={selectedObject.wireframe}
                        onChange={(e) =>
                          updateSelectedProp({wireframe: e.target.checked})
                        }
                        className="accent-blue-500"
                      />
                    </label>
                  </div>
                )}
              </>
            )}

            {inspectorTab === 'scene' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>Key Light Intensity</span>
                    <span className="font-mono tabular-nums">
                      {keyLightIntensity.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="5"
                    step="0.1"
                    value={keyLightIntensity}
                    onChange={(e) =>
                      setKeyLightIntensity(Number(e.target.value))
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>Ambient Fill</span>
                    <span className="font-mono tabular-nums">
                      {ambientIntensity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="2"
                    step="0.05"
                    value={ambientIntensity}
                    onChange={(e) =>
                      setAmbientIntensity(Number(e.target.value))
                    }
                    className="w-full accent-blue-500"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>Camera FOV</span>
                    <span className="font-mono tabular-nums">{cameraFov}°</span>
                  </div>
                  <input
                    type="range"
                    min="25"
                    max="85"
                    step="1"
                    value={cameraFov}
                    onChange={(e) => setCameraFov(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-300">Show Floor Grid</span>
                    <input
                      type="checkbox"
                      checked={showGrid}
                      onChange={(e) => setShowGrid(e.target.checked)}
                      className="accent-blue-500"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-slate-300">Show World Axes</span>
                    <input
                      type="checkbox"
                      checked={showAxes}
                      onChange={(e) => setShowAxes(e.target.checked)}
                      className="accent-blue-500"
                    />
                  </label>
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-400">
                    Camera Views
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['persp', 'front', 'top', 'side'] as CameraPreset[]).map(
                      (p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() =>
                            viewportRef.current?.setCameraPreset(p)
                          }
                          className="rounded-lg border border-white/[0.08] bg-[#121622] hover:bg-white/[0.06] py-1.5 capitalize text-slate-200"
                        >
                          {p}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}

            {inspectorTab === 'script' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3 text-[11px] text-amber-200 leading-relaxed">
                  Browser viewport edits &amp; .GLB exports run natively via
                  Three.js. Headless Blender execution requires a paired{' '}
                  <span className="font-mono">BLENDER_AGENT_URL</span> (
                  {systemStatus?.blenderAgentConfigured
                    ? 'configured'
                    : 'not connected'}
                  ).
                </div>

                {!activeBlenderProject ? (
                  <p className="text-slate-500">
                    Use the AI Blender Generator on the left panel to create a
                    3D specification and runnable Blender 4.x Python (bpy)
                    script.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <h3 className="font-display font-semibold text-sm text-white">
                        {activeBlenderProject.title}
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-3">
                        {activeBlenderProject.prompt}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard
                            .writeText(activeBlenderProject.pythonScript)
                            .catch(() => {});
                          setCopiedScript(true);
                          setTimeout(() => setCopiedScript(false), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.05]"
                      >
                        {copiedScript ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedScript ? 'Copied' : 'Copy .py'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${activeBlenderProject.title
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '_')}.py`,
                            activeBlenderProject.pythonScript
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.05]"
                      >
                        <Download className="w-3 h-3" />
                        .py
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${activeBlenderProject.title
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '_')}_spec.md`,
                            activeBlenderProject.specification
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/[0.05]"
                      >
                        <Download className="w-3 h-3" />
                        .md
                      </button>
                      <button
                        type="button"
                        onClick={handleDispatchBlenderAgent}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600/20 border border-blue-500/35 px-2.5 py-1 text-[11px] text-blue-200 hover:bg-blue-600/30"
                      >
                        Run Agent
                      </button>
                    </div>

                    <pre className="rounded-xl border border-white/[0.08] bg-[#090B10] p-3 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-64 whitespace-pre">
                      {activeBlenderProject.pythonScript}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* BOTTOM ANIMATION TIMELINE */}
      <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#10131C] flex flex-wrap items-center gap-3 shrink-0 text-xs">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1.5 font-medium text-white whitespace-nowrap"
          >
            {playing ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Play
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setFrame(0);
            }}
            className="p-1.5 rounded-lg border border-white/[0.1] text-slate-300 hover:text-white"
            title="Reset to frame 0"
            aria-label="Reset timeline"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-slate-300 tabular-nums px-1.5">
            {String(frame).padStart(3, '0')} / {MAX_FRAME}
          </span>
        </div>

        {/* Scrubber with Keyframe Diamonds */}
        <div className="flex-1 min-w-[160px] flex flex-col gap-1">
          <input
            type="range"
            min={0}
            max={MAX_FRAME}
            value={frame}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
            aria-label="Animation timeline frame scrubber"
            className="w-full accent-blue-500 cursor-pointer"
          />
          {rawSelectedObject && rawSelectedObject.keyframes.length > 0 && (
            <div className="relative h-2 w-full">
              {rawSelectedObject.keyframes.map((kf) => (
                <button
                  key={kf.frame}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setFrame(kf.frame);
                  }}
                  style={{left: `${(kf.frame / MAX_FRAME) * 100}%`}}
                  title={`Keyframe at frame ${kf.frame}`}
                  className="absolute -translate-x-1/2 w-2 h-2 rotate-45 bg-amber-400 hover:bg-amber-300"
                />
              ))}
            </div>
          )}
        </div>

        {/* Insert / Remove Keyframe */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!selectedObject}
            onClick={handleInsertKeyframe}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#161B28] hover:bg-white/[0.08] disabled:opacity-40 px-2.5 py-1.5 text-slate-200 whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-400" />
            Insert Keyframe
          </button>
          {hasKeyframeAtCurrentFrame && (
            <button
              type="button"
              onClick={handleDeleteKeyframe}
              className="rounded-lg border border-rose-500/30 px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/10 whitespace-nowrap"
            >
              Remove Key
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
