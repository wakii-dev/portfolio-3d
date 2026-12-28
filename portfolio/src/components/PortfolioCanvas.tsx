"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import {
  CAMERA_PRESETS,
  FocusView,
  VFX_THEMES,
  VfxThemeId,
} from "@/data/portfolio";
import { createProceduralTextures } from "@/lib/three/textures";
import { buildPortfolioWorld } from "@/lib/three/sceneBuilder";
import { soundEngine } from "@/lib/audio/soundEngine";

interface PortfolioCanvasProps {
  focusView: FocusView;
  themeId: VfxThemeId;
  explodeAmount: number;
  autoOrbit: boolean;
  pulseSeq: number;
  cameraResetSeq: number;
  selectedStackIndex: number | null;
  onSelectView: (view: FocusView, stackIndex?: number | null) => void;
}

const _monolithDummy = new THREE.Object3D();

export default function PortfolioCanvas({
  focusView,
  themeId,
  explodeAmount,
  autoOrbit,
  pulseSeq,
  cameraResetSeq,
  selectedStackIndex,
  onSelectView,
}: PortfolioCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const onSelectViewRef = useRef(onSelectView);
  useEffect(() => {
    onSelectViewRef.current = onSelectView;
  }, [onSelectView]);

  const liveStateRef = useRef({
    focusView,
    themeId,
    explodeAmount,
    autoOrbit,
    pulseSeq,
    cameraResetSeq,
    selectedStackIndex,
    lastPulseSeq: pulseSeq,
    lastResetSeq: cameraResetSeq,
    lastFocusView: focusView,
    cameraTransitionActive: false,
  });

  useEffect(() => {
    const s = liveStateRef.current;
    if (focusView !== s.lastFocusView || cameraResetSeq !== s.lastResetSeq) {
      s.cameraTransitionActive = true;
      s.lastFocusView = focusView;
      s.lastResetSeq = cameraResetSeq;
    }
    s.focusView = focusView;
    s.themeId = themeId;
    s.explodeAmount = explodeAmount;
    s.autoOrbit = autoOrbit;
    s.pulseSeq = pulseSeq;
    s.cameraResetSeq = cameraResetSeq;
    s.selectedStackIndex = selectedStackIndex;
  }, [focusView, themeId, explodeAmount, autoOrbit, pulseSeq, cameraResetSeq, selectedStackIndex]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        alpha: false,
      });
    } catch {
      queueMicrotask(() => setWebglUnavailable(true));
      return;
    }

    const gl = renderer.getContext();
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const glRenderer = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : "";
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(glRenderer);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";

    container.appendChild(renderer.domElement);

    const initialTheme = VFX_THEMES[liveStateRef.current.themeId];

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialTheme.fogHex);
    scene.fog = new THREE.FogExp2(initialTheme.fogHex, 0.017);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 100);
    const initialPreset = CAMERA_PRESETS[liveStateRef.current.focusView];
    camera.position.set(...initialPreset.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(...initialPreset.target);
    controls.minDistance = 4.2;
    controls.maxDistance = 28;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.enablePan = false;
    controls.autoRotateSpeed = 0.52;

    const handleControlStart = () => {
      liveStateRef.current.cameraTransitionActive = false;
    };
    controls.addEventListener("start", handleControlStart);

    const hemiLight = new THREE.HemisphereLight(0x5268ad, 0x160f1d, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialTheme.keyLightHex, 2.6);
    keyLight.position.set(-11, 6.8, -14);
    keyLight.castShadow = true;
    const shadowSize = isSoftwareGl ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0002;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const coolFillLight = new THREE.DirectionalLight(0x96b3f0, 0.95);
    coolFillLight.position.set(8, 7.5, 11);
    scene.add(coolFillLight);

    const corePointLight = new THREE.PointLight(initialTheme.accentHex, 4.5, 14, 1.8);
    corePointLight.position.set(0, 2.1, 0);
    scene.add(corePointLight);

    const rimPointLight = new THREE.PointLight(initialTheme.secondaryHex, 3.2, 16, 1.6);
    rimPointLight.position.set(-4.5, 3.4, -4.5);
    scene.add(rimPointLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    const world = buildPortfolioWorld(textures, initialTheme, maxAniso);
    scene.add(world.root);

    let composer: EffectComposer | null = null;
    let composerTarget: THREE.WebGLRenderTarget | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      const pr = renderer.getPixelRatio();
      if (renderer.capabilities.isWebGL2) {
        const msaaSamples = Math.min(
          4,
          (renderer.capabilities as { maxSamples?: number }).maxSamples ?? 4,
        );
        composerTarget = new THREE.WebGLRenderTarget(
          Math.max(1, Math.floor(width * pr)),
          Math.max(1, Math.floor(height * pr)),
          {
            type: THREE.HalfFloatType,
            samples: msaaSamples,
          },
        );
      }
      composer = composerTarget
        ? new EffectComposer(renderer, composerTarget)
        : new EffectComposer(renderer);
      composer.setPixelRatio(pr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(
          Math.max(1, Math.floor(width * pr)),
          Math.max(1, Math.floor(height * pr)),
        ),
        initialTheme.bloomStrength * 0.52,
        0.4,
        1.05,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);
    let hoveredView: FocusView | null = null;
    let hoveredStackIdx: number | null = null;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
      soundEngine.unlock();
    };

    const onPointerMove = (ev: PointerEvent) => {
      updatePointer(ev);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(world.interactables, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData as {
          targetView: FocusView;
          stackIndex: number | null;
        };
        if (data.targetView !== hoveredView || data.stackIndex !== hoveredStackIdx) {
          hoveredView = data.targetView;
          hoveredStackIdx = data.stackIndex;
          renderer.domElement.style.cursor = "pointer";
          soundEngine.playHover();
        }
      } else if (hoveredView !== null) {
        hoveredView = null;
        hoveredStackIdx = null;
        renderer.domElement.style.cursor = "grab";
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dx = ev.clientX - pointerDownPos.x;
      const dy = ev.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(world.interactables, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData as {
          targetView: FocusView;
          stackIndex: number | null;
        };
        onSelectViewRef.current(data.targetView, data.stackIndex);
      }
    };

    renderer.domElement.style.cursor = "grab";
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const pr = Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2);
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
      if (composer && bloomPass) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
        bloomPass.resolution.set(
          Math.max(1, Math.floor(w * pr)),
          Math.max(1, Math.floor(h * pr)),
        );
      }
      world.vortexMaterial.uniforms.uPixelRatio.value = pr;
    });
    resizeObserver.observe(container);
    world.vortexMaterial.uniforms.uPixelRatio.value = renderer.getPixelRatio();

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      renderer.setSize(
        Math.max(1, container.clientWidth),
        Math.max(1, container.clientHeight),
        false,
      );
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    const timer = new THREE.Timer();
    const _desiredCamPos = new THREE.Vector3();
    const _desiredTarget = new THREE.Vector3();
    const _targetAccent = new THREE.Color();
    const _targetSecondary = new THREE.Color();
    const _targetFog = new THREE.Color();
    const _targetKey = new THREE.Color();
    const _currentAccent = new THREE.Color(initialTheme.accentHex);
    const _currentSecondary = new THREE.Color(initialTheme.secondaryHex);

    let rafId = 0;
    let disposed = false;
    let shockwaveProgress = 1.0;
    let pulseValue = 0.0;
    let smoothExplode = liveStateRef.current.explodeAmount;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const tick = (timestamp: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(tick);

      timer.update(timestamp);
      const dt = Math.min(timer.getDelta(), 0.05);
      const elapsed = timer.getElapsed();
      const st = liveStateRef.current;
      const theme = VFX_THEMES[st.themeId];

      if (st.pulseSeq !== st.lastPulseSeq) {
        st.lastPulseSeq = st.pulseSeq;
        shockwaveProgress = 0.0;
        pulseValue = 1.0;
      }

      if (shockwaveProgress < 1.0) {
        shockwaveProgress = Math.min(1.0, shockwaveProgress + dt * 0.72);
      }
      pulseValue = THREE.MathUtils.lerp(pulseValue, 0.0, 1 - Math.exp(-3.4 * dt));

      const colorDamp = 1 - Math.exp(-4.0 * dt);
      _targetAccent.setHex(theme.accentHex);
      _targetSecondary.setHex(theme.secondaryHex);
      _targetFog.setHex(theme.fogHex);
      _targetKey.setHex(theme.keyLightHex);
      _currentAccent.lerp(_targetAccent, colorDamp);
      _currentSecondary.lerp(_targetSecondary, colorDamp);

      world.accentGlowMat.color.copy(_currentAccent);
      world.accentGlowMat.emissive.copy(_currentAccent);
      world.accentGlowMat.emissiveIntensity = 1.8 + pulseValue * 1.4;
      world.secondaryGlowMat.color.copy(_currentSecondary);
      world.secondaryGlowMat.emissive.copy(_currentSecondary);
      world.secondaryGlowMat.emissiveIntensity = 1.5 + pulseValue * 1.1;
      world.edgeOutlineMat.color.copy(_currentAccent);

      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(_targetFog, colorDamp);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(_targetFog, colorDamp);
      }
      keyLight.color.lerp(_targetKey, colorDamp);
      corePointLight.color.copy(_currentAccent);
      corePointLight.intensity = 4.2 + pulseValue * 4.0 + Math.sin(elapsed * 2.4) * 0.35;
      rimPointLight.color.copy(_currentSecondary);

      if (bloomPass) {
        bloomPass.strength = THREE.MathUtils.lerp(
          bloomPass.strength,
          theme.bloomStrength * 0.52 + pulseValue * 0.16,
          colorDamp,
        );
      }

      world.skyMaterial.uniforms.uTime.value = elapsed;
      world.skyMaterial.uniforms.uAccent.value.copy(_currentAccent);

      for (let i = 0; i < world.monolithCrownTransforms.length; i++) {
        const crown = world.monolithCrownTransforms[i];
        _monolithDummy.position.set(
          crown.x,
          crown.baseY + Math.sin(elapsed * 1.4 + crown.phase) * 0.16,
          crown.z,
        );
        _monolithDummy.rotation.set(0, crown.rotY + elapsed * 0.55, 0);
        _monolithDummy.scale.set(crown.scale, crown.scale * 1.45, crown.scale);
        _monolithDummy.updateMatrix();
        world.monolithCrownInst.setMatrixAt(i, _monolithDummy.matrix);
      }
      world.monolithCrownInst.instanceMatrix.needsUpdate = true;

      world.coreMaterial.uniforms.uTime.value = elapsed;
      world.coreMaterial.uniforms.uPulse.value = pulseValue;
      world.coreMaterial.uniforms.uAccent.value.copy(_currentAccent);
      world.coreMaterial.uniforms.uSecondary.value.copy(_currentSecondary);

      world.conduitMaterial.uniforms.uTime.value = elapsed;
      world.conduitMaterial.uniforms.uPulse.value = pulseValue;
      world.conduitMaterial.uniforms.uAccent.value.copy(_currentAccent);
      world.conduitMaterial.uniforms.uSecondary.value.copy(_currentSecondary);

      world.vortexMaterial.uniforms.uTime.value = elapsed;
      world.vortexMaterial.uniforms.uPulse.value = pulseValue;
      world.vortexMaterial.uniforms.uAccent.value.copy(_currentAccent);
      world.vortexMaterial.uniforms.uSecondary.value.copy(_currentSecondary);

      world.shockwaveMaterial.uniforms.uProgress.value = shockwaveProgress;
      world.shockwaveMaterial.uniforms.uAccent.value.copy(_currentAccent);

      const damp = 1 - Math.exp(-5.0 * dt);
      if (st.cameraTransitionActive) {
        const preset = CAMERA_PRESETS[st.focusView];
        _desiredCamPos.set(...preset.position);
        _desiredTarget.set(...preset.target);
        camera.position.lerp(_desiredCamPos, damp);
        controls.target.lerp(_desiredTarget, damp);
        if (
          camera.position.distanceTo(_desiredCamPos) < 0.04 &&
          controls.target.distanceTo(_desiredTarget) < 0.04
        ) {
          st.cameraTransitionActive = false;
        }
      }

      controls.autoRotate =
        !reducedMotion &&
        st.autoOrbit &&
        st.focusView === "overview" &&
        !st.cameraTransitionActive;
      controls.update();

      smoothExplode = THREE.MathUtils.lerp(smoothExplode, st.explodeAmount, damp);
      for (let i = 0; i < world.explodableParts.length; i++) {
        const part = world.explodableParts[i];
        part.object.position.set(
          part.restPos.x + part.explodeOffset.x * smoothExplode,
          part.restPos.y + part.explodeOffset.y * smoothExplode,
          part.restPos.z + part.explodeOffset.z * smoothExplode,
        );
      }

      world.captainCoreMesh.rotation.y += dt * (0.48 + pulseValue * 1.1);
      world.captainCoreMesh.rotation.x = Math.sin(elapsed * 0.6) * 0.22;
      world.innerGimbal.rotation.y += dt * 0.55;
      world.innerGimbal.rotation.x += dt * 0.32;
      world.outerGimbal.rotation.y -= dt * 0.36;
      world.outerGimbal.rotation.z = Math.sin(elapsed * 0.42) * 0.28;

      for (let i = 0; i < world.workerPods.length; i++) {
        const pod = world.workerPods[i];
        const radiusScale = 1 + smoothExplode * 0.35 + pulseValue * 0.14;
        const a = pod.orbitPhase + elapsed * pod.orbitSpeed;
        const r = pod.orbitRadius * radiusScale;
        const px = Math.cos(a) * r;
        const pz = Math.sin(a) * r;
        const py =
          pod.baseHeight +
          Math.sin(a * 2 + i) * 0.24 +
          Math.cos(a) * pod.orbitTiltX * 1.2 +
          Math.sin(a) * pod.orbitTiltZ * 1.2;

        pod.group.position.set(px, py, pz);
        pod.group.lookAt(0, 2.05, 0);
        pod.visorMat.emissiveIntensity =
          st.focusView === "wakii" || hoveredView === "wakii"
            ? 2.8 + Math.sin(elapsed * 4 + i) * 0.5
            : 1.7 + pulseValue * 1.2;
      }

      (["wakii", "portfolio"] as const).forEach((id, idx) => {
        const station = world.projectStations[id];
        const isActive = st.focusView === id || hoveredView === id;
        station.floatingAssembly.position.y =
          1.48 + Math.sin(elapsed * 1.45 + idx * 1.7) * 0.08 + (isActive ? 0.12 : 0);
        station.floatingAssembly.rotation.y += dt * (isActive ? 0.85 : 0.32);
        station.rotorRing.rotation.z += dt * (isActive ? 1.25 : 0.45);
        station.emissiveMat.emissiveIntensity = isActive ? 2.85 : 1.55 + pulseValue * 0.9;
      });

      for (let i = 0; i < world.stackPylons.length; i++) {
        const pylon = world.stackPylons[i];
        const isFocused =
          (st.focusView === "stack" && st.selectedStackIndex === i) ||
          (hoveredView === "stack" && hoveredStackIdx === i);
        const pulseBoost = Math.sin(elapsed * 2.2 + i * 0.65) * 0.06;
        const targetScaleY = pylon.baseScaleY + (isFocused ? 0.42 : pulseBoost);
        pylon.barMesh.scale.y = THREE.MathUtils.lerp(pylon.barMesh.scale.y, targetScaleY, damp);
        pylon.barMesh.position.y = 0.24 + (1.3 * pylon.barMesh.scale.y) / 2;
        pylon.capRing.position.y = 0.24 + 1.3 * pylon.barMesh.scale.y + 0.18;
        pylon.capRing.rotation.z += dt * (isFocused ? 1.8 : 0.65);
        pylon.emissiveMat.emissiveIntensity = isFocused ? 2.9 : 1.45 + pulseValue * 0.85;
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener("start", handleControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);

      const disposedMaterials = new Set<THREE.Material>();
      const disposedTextures = new Set<THREE.Texture>();
      world.root.traverse((obj) => {
        const renderable = obj as THREE.Mesh & THREE.LineSegments & THREE.Sprite;
        if (renderable.geometry) {
          renderable.geometry.dispose();
        }
        if (renderable.material) {
          const mats = Array.isArray(renderable.material)
            ? renderable.material
            : [renderable.material];
          mats.forEach((mat) => {
            if (!mat || disposedMaterials.has(mat)) return;
            disposedMaterials.add(mat);
            const std = mat as THREE.MeshStandardMaterial;
            [
              std.map,
              std.bumpMap,
              std.roughnessMap,
              std.emissiveMap,
              std.normalMap,
            ].forEach((tex) => {
              if (tex && !disposedTextures.has(tex)) {
                disposedTextures.add(tex);
                tex.dispose();
              }
            });
            mat.dispose();
          });
        }
      });

      Object.values(textures).forEach((tex) => {
        if (!disposedTextures.has(tex)) {
          disposedTextures.add(tex);
          tex.dispose();
        }
      });

      envTarget.dispose();
      composer?.dispose();
      composerTarget?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-zinc-950 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-white/20 bg-zinc-900 p-6">
          <p className="font-mono text-xs uppercase tracking-widest text-emerald-400">
            WebGL Unavailable
          </p>
          <p className="mt-2 text-sm text-zinc-300">
            This 3D interactive portfolio requires hardware or software WebGL acceleration.
          </p>
        </div>
      </div>
    );
  }

  return <div ref={mountRef} className="absolute inset-0 h-full w-full select-none" />;
}
