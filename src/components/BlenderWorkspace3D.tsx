import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';

export type PrimitiveKind =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'icosahedron'
  | 'plane'
  | 'imported';

export interface SceneKeyframe {
  frame: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface StudioSceneObject {
  id: string;
  name: string;
  primitive: PrimitiveKind;
  visible: boolean;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  wireframe: boolean;
  keyframes: SceneKeyframe[];
}

export type GizmoMode = 'translate' | 'rotate' | 'scale';
export type ViewportShading = 'rendered' | 'solid' | 'wireframe';
export type CameraPreset = 'persp' | 'front' | 'top' | 'side';

export interface BlenderWorkspace3DHandle {
  exportGlb: (fileName?: string) => Promise<void>;
  importModelFile: (file: File) => Promise<{id: string; name: string} | null>;
  setCameraPreset: (preset: CameraPreset) => void;
}

interface BlenderWorkspace3DProps {
  objects: StudioSceneObject[];
  selectedId: string | null;
  onSelectObject: (id: string | null) => void;
  onTransformCommit: (
    id: string,
    patch: {
      position: [number, number, number];
      rotation: [number, number, number];
      scale: [number, number, number];
    }
  ) => void;
  gizmoMode: GizmoMode;
  shading: ViewportShading;
  keyLightIntensity: number;
  ambientIntensity: number;
  cameraFov: number;
  showGrid: boolean;
  showAxes: boolean;
}

function buildGeometry(kind: PrimitiveKind): THREE.BufferGeometry {
  switch (kind) {
    case 'box':
      return new THREE.BoxGeometry(1.4, 1.4, 1.4);
    case 'sphere':
      return new THREE.SphereGeometry(0.95, 36, 28);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.9, 0.9, 1.6, 32);
    case 'cone':
      return new THREE.ConeGeometry(0.95, 1.8, 32);
    case 'torus':
      return new THREE.TorusGeometry(1.35, 0.16, 20, 64);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(1.0, 1);
    case 'plane':
      return new THREE.PlaneGeometry(8, 8);
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

export const BlenderWorkspace3D = forwardRef<
  BlenderWorkspace3DHandle,
  BlenderWorkspace3DProps
>(
  (
    {
      objects,
      selectedId,
      onSelectObject,
      onTransformCommit,
      gizmoMode,
      shading,
      keyLightIntensity,
      ambientIntensity,
      cameraFov,
      showGrid,
      showAxes,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const exportGroupRef = useRef<THREE.Group | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const transformRef = useRef<TransformControls | null>(null);
    const meshMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
    const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
    const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
    const gridRef = useRef<THREE.GridHelper | null>(null);
    const axesRef = useRef<THREE.AxesHelper | null>(null);
    const requestRenderRef = useRef<() => void>(() => {});
    const isDraggingGizmoRef = useRef(false);

    const onSelectRef = useRef(onSelectObject);
    onSelectRef.current = onSelectObject;
    const onTransformRef = useRef(onTransformCommit);
    onTransformRef.current = onTransformCommit;

    // Initialize WebGL Scene once
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#0c0f16');
      sceneRef.current = scene;

      const exportGroup = new THREE.Group();
      exportGroup.name = 'SARA_Scene_Root';
      scene.add(exportGroup);
      exportGroupRef.current = exportGroup;

      const width = container.clientWidth || 800;
      const height = container.clientHeight || 500;

      const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
      camera.position.set(5.2, 3.8, 6.2);
      cameraRef.current = camera;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'high-performance',
        });
      } catch {
        return;
      }

      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const glRenderer = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
        : '';
      const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(glRenderer);

      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFShadowMap;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // PBR Studio Environment
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;

      // Studio Lighting
      const ambient = new THREE.AmbientLight('#b8c7e0', 0.45);
      scene.add(ambient);
      ambientLightRef.current = ambient;

      const keyLight = new THREE.DirectionalLight('#ffffff', 2.2);
      keyLight.position.set(6, 9, 6);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      scene.add(keyLight);
      keyLightRef.current = keyLight;

      const rimLight = new THREE.DirectionalLight('#60a5fa', 0.9);
      rimLight.position.set(-6, 4, -5);
      scene.add(rimLight);

      // Blender-style Grid & Axes
      const grid = new THREE.GridHelper(16, 16, '#334155', '#1e2536');
      scene.add(grid);
      gridRef.current = grid;

      const axes = new THREE.AxesHelper(2.5);
      scene.add(axes);
      axesRef.current = axes;

      // OrbitControls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.target.set(0, 1.0, 0);
      controls.update();
      controlsRef.current = controls;

      // TransformControls (Three.js r169+ requires getHelper())
      const transform = new TransformControls(camera, renderer.domElement);
      transform.setSize(0.85);
      scene.add(transform.getHelper());
      transformRef.current = transform;

      let dirty = true;
      let disposed = false;
      let rafId = 0;

      const requestRender = () => {
        dirty = true;
      };
      requestRenderRef.current = requestRender;

      controls.addEventListener('change', requestRender);
      transform.addEventListener('change', requestRender);
      transform.addEventListener('dragging-changed', (ev) => {
        const dragging = Boolean(ev.value);
        isDraggingGizmoRef.current = dragging;
        controls.enabled = !dragging;
        if (!dragging && transform.object) {
          const obj = transform.object;
          const id = obj.userData.saraId as string | undefined;
          if (id) {
            onTransformRef.current(id, {
              position: [
                Number(obj.position.x.toFixed(3)),
                Number(obj.position.y.toFixed(3)),
                Number(obj.position.z.toFixed(3)),
              ],
              rotation: [
                Number(obj.rotation.x.toFixed(4)),
                Number(obj.rotation.y.toFixed(4)),
                Number(obj.rotation.z.toFixed(4)),
              ],
              scale: [
                Number(obj.scale.x.toFixed(3)),
                Number(obj.scale.y.toFixed(3)),
                Number(obj.scale.z.toFixed(3)),
              ],
            });
          }
        }
        requestRender();
      });

      // Pointer Raycaster Selection
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let pointerDownPos = {x: 0, y: 0};

      const onPointerDown = (e: PointerEvent) => {
        pointerDownPos = {x: e.clientX, y: e.clientY};
      };

      const onPointerUp = (e: PointerEvent) => {
        if (isDraggingGizmoRef.current) return;
        const dist = Math.hypot(
          e.clientX - pointerDownPos.x,
          e.clientY - pointerDownPos.y
        );
        if (dist > 6) return;

        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);

        const targets = Array.from(meshMapRef.current.values()).filter(
          (o) => o.visible
        );
        const hits = raycaster.intersectObjects(targets, true);
        if (hits.length > 0) {
          let curr: THREE.Object3D | null = hits[0].object;
          while (curr && !curr.userData.saraId) {
            curr = curr.parent;
          }
          if (curr?.userData.saraId) {
            onSelectRef.current(String(curr.userData.saraId));
          }
        } else {
          onSelectRef.current(null);
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // ResizeObserver for full viewport responsiveness
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(100, entry.contentRect.width);
          const h = Math.max(100, entry.contentRect.height);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          requestRender();
        }
      });
      resizeObserver.observe(container);

      // Render Loop (coalesced / software-GL safe)
      let lastSoftwareDraw = 0;
      const tick = (now: number) => {
        if (disposed) return;
        rafId = requestAnimationFrame(tick);
        if (controls.enableDamping) {
          controls.update();
        }
        if (dirty) {
          if (isSoftwareGl && now - lastSoftwareDraw < 34) {
            return;
          }
          lastSoftwareDraw = now;
          dirty = false;
          renderer.render(scene, camera);
        }
      };
      rafId = requestAnimationFrame(tick);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        transform.detach();
        transform.dispose();
        controls.dispose();
        envTex.dispose();
        pmrem.dispose();
        renderer.dispose();
        meshMapRef.current.clear();
      };
    }, []);

    // Synchronize scene objects & materials
    useEffect(() => {
      const group = exportGroupRef.current;
      if (!group) return;

      const activeIds = new Set(objects.map((o) => o.id));
      // Remove deleted objects
      for (const [id, obj3d] of meshMapRef.current.entries()) {
        if (!activeIds.has(id)) {
          if (transformRef.current?.object === obj3d) {
            transformRef.current.detach();
          }
          group.remove(obj3d);
          meshMapRef.current.delete(id);
        }
      }

      // Create or update objects
      for (const item of objects) {
        let obj3d = meshMapRef.current.get(item.id);
        if (!obj3d && item.primitive !== 'imported') {
          const geo = buildGeometry(item.primitive);
          const mat = new THREE.MeshStandardMaterial({
            color: item.color,
            metalness: item.metalness,
            roughness: item.roughness,
            emissive: item.emissive,
            emissiveIntensity: item.emissiveIntensity,
            wireframe: item.wireframe,
            side:
              item.primitive === 'plane'
                ? THREE.DoubleSide
                : THREE.FrontSide,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = item.primitive !== 'plane';
          mesh.receiveShadow = true;
          mesh.name = item.name;
          mesh.userData.saraId = item.id;
          group.add(mesh);
          meshMapRef.current.set(item.id, mesh);
          obj3d = mesh;
        }

        if (!obj3d) continue;

        obj3d.name = item.name;
        obj3d.visible = item.visible;
        if (!isDraggingGizmoRef.current || selectedId !== item.id) {
          obj3d.position.set(...item.position);
          obj3d.rotation.set(...item.rotation);
          obj3d.scale.set(...item.scale);
        }

        obj3d.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const mats = Array.isArray(mesh.material)
              ? mesh.material
              : [mesh.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                if (item.primitive !== 'imported') {
                  m.color.set(item.color);
                  m.emissive.set(item.emissive);
                  m.emissiveIntensity =
                    shading === 'rendered' ? item.emissiveIntensity : 0;
                }
                m.metalness = shading === 'solid' ? 0.05 : item.metalness;
                m.roughness = shading === 'solid' ? 0.78 : item.roughness;
                m.wireframe = shading === 'wireframe' || item.wireframe;
                m.needsUpdate = true;
              }
            }
          }
        });
      }

      // Attach TransformControls to selected object
      const transform = transformRef.current;
      if (transform) {
        const selectedObj = selectedId
          ? meshMapRef.current.get(selectedId)
          : undefined;
        if (selectedObj && selectedObj.visible) {
          transform.attach(selectedObj);
        } else {
          transform.detach();
        }
      }

      requestRenderRef.current();
    }, [objects, selectedId, shading]);

    // Sync Gizmo, Lights, Camera FOV, Grid & Axes
    useEffect(() => {
      if (transformRef.current) {
        transformRef.current.setMode(gizmoMode);
      }
      if (keyLightRef.current) {
        keyLightRef.current.intensity = keyLightIntensity;
      }
      if (ambientLightRef.current) {
        ambientLightRef.current.intensity = ambientIntensity;
      }
      if (cameraRef.current) {
        cameraRef.current.fov = cameraFov;
        cameraRef.current.updateProjectionMatrix();
      }
      if (gridRef.current) {
        gridRef.current.visible = showGrid;
      }
      if (axesRef.current) {
        axesRef.current.visible = showAxes;
      }
      requestRenderRef.current();
    }, [
      ambientIntensity,
      cameraFov,
      gizmoMode,
      keyLightIntensity,
      showAxes,
      showGrid,
    ]);

    // Imperative Export / Import / Camera Presets
    useImperativeHandle(ref, () => ({
      exportGlb: async (fileName = 'sara-3d-scene.glb') => {
        const group = exportGroupRef.current;
        if (!group) return;
        const exporter = new GLTFExporter();
        const arrayBuffer = await new Promise<ArrayBuffer>(
          (resolve, reject) => {
            exporter.parse(
              group,
              (res) => {
                if (res instanceof ArrayBuffer) {
                  resolve(res);
                } else {
                  const enc = new TextEncoder().encode(JSON.stringify(res));
                  resolve(enc.buffer as ArrayBuffer);
                }
              },
              (err) => reject(err),
              {binary: true}
            );
          }
        );
        const blob = new Blob([arrayBuffer], {type: 'model/gltf-binary'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName.endsWith('.glb') ? fileName : `${fileName}.glb`;
        a.click();
        URL.revokeObjectURL(url);
      },

      importModelFile: async (file: File) => {
        const group = exportGroupRef.current;
        if (!group) return null;
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const id = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        let loadedRoot: THREE.Object3D | null = null;

        if (ext === 'glb' || ext === 'gltf') {
          const buf = await file.arrayBuffer();
          const loader = new GLTFLoader();
          const gltf = await new Promise<{scene: THREE.Group}>(
            (resolve, reject) => {
              loader.parse(buf, '', resolve, reject);
            }
          );
          loadedRoot = gltf.scene;
        } else if (ext === 'obj') {
          const text = await file.text();
          const loader = new OBJLoader();
          loadedRoot = loader.parse(text);
          loadedRoot.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              (child as THREE.Mesh).material = new THREE.MeshStandardMaterial({
                color: '#cbd5e1',
                metalness: 0.25,
                roughness: 0.5,
              });
            }
          });
        } else {
          throw new Error('Only .glb, .gltf, and .obj 3D models can be imported.');
        }

        if (!loadedRoot) return null;

        // Auto-normalize imported model size so it fits cleanly inside the viewport
        const box = new THREE.Box3().setFromObject(loadedRoot);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scaleFactor = 2.4 / maxDim;
        loadedRoot.scale.setScalar(scaleFactor);

        const wrapper = new THREE.Group();
        wrapper.name = file.name.replace(/\.[^.]+$/, '');
        wrapper.userData.saraId = id;
        wrapper.add(loadedRoot);
        wrapper.position.set(0, 1.0, 0);

        group.add(wrapper);
        meshMapRef.current.set(id, wrapper);
        requestRenderRef.current();
        return {id, name: wrapper.name};
      },

      setCameraPreset: (preset: CameraPreset) => {
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!camera || !controls) return;
        controls.target.set(0, 1.0, 0);
        if (preset === 'front') {
          camera.position.set(0, 1.2, 7.5);
        } else if (preset === 'top') {
          camera.position.set(0, 9.5, 0.01);
        } else if (preset === 'side') {
          camera.position.set(7.5, 1.2, 0);
        } else {
          camera.position.set(5.2, 3.8, 6.2);
        }
        controls.update();
        requestRenderRef.current();
      },
    }));

    return (
      <div
        ref={containerRef}
        className="w-full h-full min-h-[260px] select-none cursor-grab active:cursor-grabbing"
      />
    );
  }
);

BlenderWorkspace3D.displayName = 'BlenderWorkspace3D';
