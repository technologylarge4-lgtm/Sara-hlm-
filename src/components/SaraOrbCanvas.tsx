import React, {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

export type OrbVisualState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface SaraOrbCanvasProps {
  state?: OrbVisualState;
  size?: number;
  className?: string;
}

const _vecTargetScale = new THREE.Vector3(1, 1, 1);

export const SaraOrbCanvas: React.FC<SaraOrbCanvasProps> = ({
  state = 'idle',
  size = 240,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<OrbVisualState>(state);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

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

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.setSize(size, size);
    renderer.shadowMap.enabled = false;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(0, 0.32, 5.2);
    camera.lookAt(0, 0, 0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Multi-tone architectural studio lighting (warm key + cyan fill + violet rim)
    const hemi = new THREE.HemisphereLight(0x38bdf8, 0x090d16, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.9);
    keyLight.position.set(3.2, 4.2, 3.8);
    scene.add(keyLight);

    const cyanRim = new THREE.DirectionalLight(0x22d3ee, 2.2);
    cyanRim.position.set(-3.6, 1.4, -2.5);
    scene.add(cyanRim);

    const violetRim = new THREE.DirectionalLight(0x8b5cf6, 1.9);
    violetRim.position.set(2.8, -2.8, -3.2);
    scene.add(violetRim);

    // Composite 7-part luxury PBR SARA AI Orb
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Part 1: Brushed dark obsidian-graphite sphere core
    const coreGeo = new THREE.SphereGeometry(0.94, 48, 48);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x111726,
      metalness: 0.94,
      roughness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rootGroup.add(coreMesh);

    // Part 2: Subtle faceted cyan-blue neural lattice shell
    const nucleusGeo = new THREE.IcosahedronGeometry(0.985, 2);
    const nucleusMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
      roughness: 0.45,
      metalness: 0.25,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
    });
    const nucleusMesh = new THREE.Mesh(nucleusGeo, nucleusMat);
    rootGroup.add(nucleusMesh);

    // Part 3: Primary glowing sapphire-cyan equatorial halo ring
    const cyanHaloGeo = new THREE.TorusGeometry(1.38, 0.034, 20, 96);
    const cyanHaloMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.0,
      metalness: 0.3,
      roughness: 0.14,
    });
    const cyanHaloMesh = new THREE.Mesh(cyanHaloGeo, cyanHaloMat);
    cyanHaloMesh.rotation.x = Math.PI * 0.44;
    rootGroup.add(cyanHaloMesh);

    // Part 4: Secondary tilted violet-indigo luminous ring
    const violetRingGeo = new THREE.TorusGeometry(1.52, 0.022, 16, 96);
    const violetRingMat = new THREE.MeshStandardMaterial({
      color: 0xede9fe,
      emissive: 0x8b5cf6,
      emissiveIntensity: 1.45,
      metalness: 0.45,
      roughness: 0.2,
    });
    const violetRingMesh = new THREE.Mesh(violetRingGeo, violetRingMat);
    violetRingMesh.rotation.x = Math.PI * 0.62;
    violetRingMesh.rotation.y = 0.42;
    rootGroup.add(violetRingMesh);

    // Part 5: Outer precision-machined brushed titanium frame ring
    const outerRingGeo = new THREE.TorusGeometry(1.66, 0.018, 16, 96);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.96,
      roughness: 0.18,
    });
    const outerRingMesh = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRingMesh.rotation.x = Math.PI * 0.36;
    outerRingMesh.rotation.y = -0.35;
    rootGroup.add(outerRingMesh);

    // Part 6: Polar machined collars
    const collarGeo = new THREE.TorusGeometry(0.54, 0.018, 14, 64);
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.92,
      roughness: 0.3,
    });
    const topCollar = new THREE.Mesh(collarGeo, collarMat);
    topCollar.position.y = 0.85;
    topCollar.rotation.x = Math.PI / 2;
    rootGroup.add(topCollar);

    const bottomCollar = new THREE.Mesh(collarGeo, collarMat);
    bottomCollar.position.y = -0.85;
    bottomCollar.rotation.x = Math.PI / 2;
    rootGroup.add(bottomCollar);

    // Part 7: 6 luminous orbital micro-nodes
    const nodeGeo = new THREE.OctahedronGeometry(0.048, 0);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.7,
      metalness: 0.35,
      roughness: 0.2,
    });
    const nodeGroup = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const node = new THREE.Mesh(nodeGeo, nodeMat);
      node.position.set(Math.cos(angle) * 1.38, 0, Math.sin(angle) * 1.38);
      nodeGroup.add(node);
    }
    nodeGroup.rotation.x = Math.PI * 0.44;
    rootGroup.add(nodeGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const handleContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const t = clock.getElapsedTime();
      const mode = stateRef.current;

      const speedMult =
        mode === 'thinking'
          ? 2.8
          : mode === 'speaking'
            ? 2.0
            : mode === 'listening'
              ? 1.5
              : 0.6;

      if (!prefersReducedMotion) {
        coreMesh.rotation.y += dt * 0.24 * speedMult;
        nucleusMesh.rotation.y -= dt * 0.38 * speedMult;
        nucleusMesh.rotation.x += dt * 0.16 * speedMult;
        cyanHaloMesh.rotation.z += dt * 0.48 * speedMult;
        nodeGroup.rotation.z += dt * 0.48 * speedMult;
        violetRingMesh.rotation.z -= dt * 0.36 * speedMult;
        violetRingMesh.rotation.x =
          Math.PI * 0.62 + Math.sin(t * 0.85 * speedMult) * 0.12;
        outerRingMesh.rotation.y += dt * 0.28 * speedMult;
        rootGroup.position.y = Math.sin(t * 1.35) * 0.055;

        const targetScale =
          mode === 'speaking'
            ? 1.0 + Math.sin(t * 9.5) * 0.05
            : mode === 'listening'
              ? 1.0 + Math.sin(t * 4.8) * 0.028
              : 1.0;
        _vecTargetScale.set(targetScale, targetScale, targetScale);
        rootGroup.scale.lerp(_vecTargetScale, 1 - Math.exp(-8 * dt));
      }

      const targetCyanIntensity =
        mode === 'thinking'
          ? 3.0
          : mode === 'speaking'
            ? 2.5 + Math.sin(t * 10) * 0.7
            : mode === 'listening'
              ? 2.4
              : 1.75;
      cyanHaloMat.emissiveIntensity = THREE.MathUtils.damp(
        cyanHaloMat.emissiveIntensity,
        targetCyanIntensity,
        6,
        dt
      );
      violetRingMat.emissiveIntensity = THREE.MathUtils.damp(
        violetRingMat.emissiveIntensity,
        mode === 'thinking' ? 2.6 : mode === 'speaking' ? 2.0 : 1.35,
        6,
        dt
      );

      renderer.render(scene, camera);

      if (prefersReducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );
      coreGeo.dispose();
      coreMat.dispose();
      nucleusGeo.dispose();
      nucleusMat.dispose();
      cyanHaloGeo.dispose();
      cyanHaloMat.dispose();
      violetRingGeo.dispose();
      violetRingMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      collarGeo.dispose();
      collarMat.dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [size]);

  if (webglFailed) {
    return (
      <div
        style={{width: size, height: size}}
        className={`relative rounded-full overflow-hidden border border-slate-800 bg-[#0C101A] flex items-center justify-center ${className}`}
      >
        <img
          src="/src/assets/images/sara_avatar_1797133182707.jpg"
          alt="SARA AI Core"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      style={{width: size, height: size}}
      className={`relative select-none ${className}`}
      aria-label={`SARA 3D AI Core — ${state}`}
    />
  );
};
