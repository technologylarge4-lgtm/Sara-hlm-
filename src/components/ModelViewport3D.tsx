import React, {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {ChevronDown, ChevronUp, RotateCcw, Upload} from 'lucide-react';

interface ModelViewport3DProps {
  className?: string;
}

export const ModelViewport3D: React.FC<ModelViewport3DProps> = ({
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [meshStats, setMeshStats] = useState<{meshes: number; triangles: number} | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);

  const sceneApiRef = useRef<{
    loadFile: (file: File) => void;
    resetCamera: () => void;
    setWireframe: (w: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090f1d);
    scene.fog = new THREE.FogExp2(0x090f1d, 0.045);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    camera.position.set(3.2, 2.2, 4.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.6, 0);

    // 3-point studio lighting + cool hemisphere fill
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.85);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e6, 2.0);
    key.position.set(4, 6, 4);
    key.castShadow = !isSoftwareGl;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x3b82f6, 1.5);
    rim.position.set(-4, 3, -4);
    scene.add(rim);

    // Ground stage grid
    const grid = new THREE.GridHelper(12, 24, 0x1e293b, 0x111a2e);
    scene.add(grid);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);

    // Reference calibration plinth (multi-part composite stage marker shown when no user file is loaded)
    const stageGroup = new THREE.Group();
    const baseGeo = new THREE.CylinderGeometry(1.15, 1.25, 0.12, 48);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x162033,
      metalness: 0.82,
      roughness: 0.34,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = 0.06;
    stageGroup.add(baseMesh);

    const ringGeo = new THREE.TorusGeometry(1.12, 0.018, 16, 64);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 1.2,
      metalness: 0.4,
      roughness: 0.25,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = 0.125;
    stageGroup.add(ringMesh);

    const markerGeo = new THREE.OctahedronGeometry(0.28, 0);
    const markerMat = new THREE.MeshPhysicalMaterial({
      color: 0x94a3b8,
      metalness: 0.9,
      roughness: 0.16,
      clearcoat: 0.6,
    });
    const markerMesh = new THREE.Mesh(markerGeo, markerMat);
    markerMesh.position.y = 0.72;
    stageGroup.add(markerMesh);
    modelHolder.add(stageGroup);

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);

    const clearModelHolder = () => {
      while (modelHolder.children.length > 0) {
        const child = modelHolder.children[0];
        modelHolder.remove(child);
        child.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.geometry?.dispose();
            if (Array.isArray(m.material)) {
              m.material.forEach((mat) => mat.dispose());
            } else {
              m.material?.dispose();
            }
          }
        });
      }
    };

    const normalizeLoadedObject = (obj: THREE.Object3D, fileName: string) => {
      clearModelHolder();
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const scale = 2.2 / maxDim;
      obj.scale.setScalar(scale);
      obj.position.set(
        -center.x * scale,
        -box.min.y * scale,
        -center.z * scale
      );

      let meshes = 0;
      let triangles = 0;
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          meshes += 1;
          const mesh = child as THREE.Mesh;
          const geom = mesh.geometry;
          if (geom.index) {
            triangles += Math.round(geom.index.count / 3);
          } else if (geom.attributes.position) {
            triangles += Math.round(geom.attributes.position.count / 3);
          }
        }
      });

      modelHolder.add(obj);
      camera.position.set(3.2, 2.2, 4.2);
      controls.target.set(0, 0.9, 0);
      setLoadedFileName(fileName);
      setMeshStats({meshes, triangles});
      setLoadError(null);
      requestRender();
    };

    const gltfLoader = new GLTFLoader();
    const objLoader = new OBJLoader();

    sceneApiRef.current = {
      loadFile: (file: File) => {
        setLoadError(null);
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
          const url = URL.createObjectURL(file);
          gltfLoader.load(
            url,
            (gltf) => {
              URL.revokeObjectURL(url);
              normalizeLoadedObject(gltf.scene, file.name);
            },
            undefined,
            (err) => {
              URL.revokeObjectURL(url);
              setLoadError(
                `Failed to parse GLB/glTF file: ${err instanceof Error ? err.message : 'Invalid file'}`
              );
            }
          );
        } else if (lower.endsWith('.obj')) {
          file
            .text()
            .then((txt) => {
              const obj = objLoader.parse(txt);
              normalizeLoadedObject(obj, file.name);
            })
            .catch((err) => {
              setLoadError(
                `Failed to parse OBJ file: ${err instanceof Error ? err.message : 'Invalid OBJ'}`
              );
            });
        } else {
          setLoadError('Select a .glb, .gltf, or .obj file to inspect.');
        }
      },
      resetCamera: () => {
        camera.position.set(3.2, 2.2, 4.2);
        controls.target.set(0, 0.7, 0);
        requestRender();
      },
      setWireframe: (enabled: boolean) => {
        modelHolder.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            mats.forEach((mat) => {
              if ('wireframe' in mat) {
                (mat as THREE.MeshStandardMaterial).wireframe = enabled;
              }
            });
          }
        });
        requestRender();
      },
    };

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', handleResize);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      clearModelHolder();
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      sceneApiRef.current?.loadFile(file);
    }
  };

  return (
    <div
      className={`relative rounded-xl border border-slate-800 bg-[#090F1D] overflow-hidden ${className}`}
    >
      {/* Top-Left Minimal Spec Label */}
      <div className="absolute top-3 left-3 z-10 pointer-events-none bg-[#070B14]/85 border border-slate-800 rounded-lg px-3 py-1.5 text-xs">
        <p className="font-medium text-slate-100">
          {loadedFileName ? loadedFileName : 'Calibration Stage (No GLB Loaded)'}
        </p>
        {meshStats && (
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            {meshStats.meshes} meshes · {meshStats.triangles.toLocaleString()} tris
          </p>
        )}
      </div>

      {loadError && (
        <div className="absolute top-3 right-3 z-10 max-w-xs rounded-lg border border-red-500/40 bg-red-950/90 px-3 py-2 text-xs text-red-200">
          {loadError}
        </div>
      )}

      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-[420px]" />

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-t-lg border border-b-0 border-slate-700 bg-[#0E1525] px-3 py-1 text-[11px] text-slate-300 hover:text-white"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3 h-3" /> Hide Controls
            </>
          ) : (
            <>
              <ChevronUp className="w-3 h-3" /> Show Controls
            </>
          )}
        </button>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#0E1525]/95 px-3 py-2 text-xs">
            <label className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              Load Local GLB / OBJ
              <input
                type="file"
                accept=".glb,.gltf,.obj"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                const next = !wireframe;
                setWireframe(next);
                sceneApiRef.current?.setWireframe(next);
              }}
              className={`rounded-md border px-3 py-1.5 whitespace-nowrap ${
                wireframe
                  ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                  : 'border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Wireframe: {wireframe ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => sceneApiRef.current?.resetCamera()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset View
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
