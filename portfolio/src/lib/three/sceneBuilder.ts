import * as THREE from "three";
import {
  OUTER_PILLAR_LANGUAGES,
  STACK_ITEMS,
  VfxThemeConfig,
} from "@/data/portfolio";
import { createPillarBadgeTexture, ProceduralTextureSet } from "./textures";
import {
  createCaptainCoreMaterial,
  createConduitMaterial,
  createDuskSkyMaterial,
  createShockwaveMaterial,
  createVortexParticlesMaterial,
} from "./shaders";

export interface ExplodablePart {
  object: THREE.Object3D;
  restPos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
}

export interface WorkerPodHandle {
  group: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  orbitRadius: number;
  orbitSpeed: number;
  orbitPhase: number;
  baseHeight: number;
  orbitTiltX: number;
  orbitTiltZ: number;
}

export interface ProjectStationHandle {
  group: THREE.Group;
  floatingAssembly: THREE.Group;
  rotorRing: THREE.Mesh;
  emissiveMat: THREE.MeshStandardMaterial;
}

export interface StackPylonHandle {
  group: THREE.Group;
  barMesh: THREE.Mesh;
  capRing: THREE.Mesh;
  emissiveMat: THREE.MeshStandardMaterial;
  baseScaleY: number;
  index: number;
}

export interface MonolithCrownTransform {
  x: number;
  baseY: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
}

export interface PortfolioWorld {
  root: THREE.Group;
  captainCoreMesh: THREE.Mesh;
  innerGimbal: THREE.Group;
  outerGimbal: THREE.Group;
  coreMaterial: THREE.ShaderMaterial;
  conduitMaterial: THREE.ShaderMaterial;
  vortexMaterial: THREE.ShaderMaterial;
  shockwaveMaterial: THREE.ShaderMaterial;
  skyMaterial: THREE.ShaderMaterial;
  accentGlowMat: THREE.MeshStandardMaterial;
  secondaryGlowMat: THREE.MeshStandardMaterial;
  edgeOutlineMat: THREE.LineBasicMaterial;
  explodableParts: ExplodablePart[];
  workerPods: WorkerPodHandle[];
  projectStations: Record<"wakii" | "portfolio", ProjectStationHandle>;
  stackPylons: StackPylonHandle[];
  monolithCrownInst: THREE.InstancedMesh;
  monolithCrownTransforms: MonolithCrownTransform[];
  interactables: THREE.Object3D[];
}

function createContactShadowMesh(
  tex: THREE.CanvasTexture,
  size: number,
  x: number,
  z: number,
  opacity = 0.7,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.02, z);
  return mesh;
}

function addEdgeOutline(
  mesh: THREE.Mesh,
  material: THREE.LineBasicMaterial,
  thresholdAngle = 26,
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const line = new THREE.LineSegments(edges, material);
  mesh.add(line);
  return line;
}

export function buildPortfolioWorld(
  textures: ProceduralTextureSet,
  theme: VfxThemeConfig,
  maxAnisotropy: number,
): PortfolioWorld {
  const root = new THREE.Group();
  const explodableParts: ExplodablePart[] = [];
  const interactables: THREE.Object3D[] = [];

  const darkAnodizedMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e28,
    metalness: 0.86,
    roughness: 0.34,
    roughnessMap: textures.brushedMetalRoughness,
    bumpMap: textures.brushedMetalBump,
    bumpScale: 0.014,
  });

  const titaniumTrimMat = new THREE.MeshStandardMaterial({
    color: 0x8d99ae,
    metalness: 0.94,
    roughness: 0.2,
    roughnessMap: textures.brushedMetalRoughness,
  });

  const monolithStoneMat = new THREE.MeshStandardMaterial({
    color: 0x262938,
    metalness: 0.38,
    roughness: 0.52,
    roughnessMap: textures.deckRoughness,
    bumpMap: textures.deckBump,
    bumpScale: 0.02,
  });

  const glassShellMat = new THREE.MeshPhysicalMaterial({
    color: 0xdce7ff,
    metalness: 0.05,
    roughness: 0.08,
    transparent: true,
    opacity: 0.22,
    ior: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    depthWrite: false,
  });

  const accentGlowMat = new THREE.MeshStandardMaterial({
    color: theme.accentHex,
    emissive: theme.accentHex,
    emissiveIntensity: 1.85,
    metalness: 0.15,
    roughness: 0.22,
    toneMapped: false,
  });

  const secondaryGlowMat = new THREE.MeshStandardMaterial({
    color: theme.secondaryHex,
    emissive: theme.secondaryHex,
    emissiveIntensity: 1.55,
    metalness: 0.15,
    roughness: 0.22,
    toneMapped: false,
  });

  const edgeOutlineMat = new THREE.LineBasicMaterial({
    color: theme.accentHex,
    transparent: true,
    opacity: 0.38,
  });

  const coreMaterial = createCaptainCoreMaterial(theme.accentHex, theme.secondaryHex);
  const conduitMaterial = createConduitMaterial(theme.accentHex, theme.secondaryHex);
  const vortexMaterial = createVortexParticlesMaterial(theme.accentHex, theme.secondaryHex);
  const shockwaveMaterial = createShockwaveMaterial(theme.accentHex);
  const skyMaterial = createDuskSkyMaterial(theme.accentHex);

  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(62, 48, 32), skyMaterial);
  root.add(skyDome);

  const deckGeo = new THREE.CylinderGeometry(18, 19, 0.3, 64);
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.deckAlbedo,
    bumpMap: textures.deckBump,
    bumpScale: 0.025,
    roughnessMap: textures.deckRoughness,
    metalness: 0.35,
    roughness: 0.72,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.y = -0.15;
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  for (const [r, w, op] of [
    [2.9, 0.03, 0.55],
    [6.1, 0.028, 0.35],
    [9.4, 0.035, 0.24],
  ]) {
    const ringGeo = new THREE.RingGeometry(r - w, r + w, 96);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: theme.accentHex,
      transparent: true,
      opacity: op,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.025;
    root.add(ringMesh);
  }

  const shockwaveMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), shockwaveMaterial);
  shockwaveMesh.rotation.x = -Math.PI / 2;
  shockwaveMesh.position.y = 0.06;
  root.add(shockwaveMesh);

  const monolithCount = OUTER_PILLAR_LANGUAGES.length;

  const plinthGeo = new THREE.CylinderGeometry(0.95, 1.25, 0.56, 8);
  const plinthInst = new THREE.InstancedMesh(plinthGeo, darkAnodizedMat, monolithCount);
  plinthInst.receiveShadow = true;
  plinthInst.castShadow = true;

  const shaftGeo = new THREE.CylinderGeometry(0.46, 0.72, 4.4, 8);
  const shaftInst = new THREE.InstancedMesh(shaftGeo, monolithStoneMat, monolithCount);
  shaftInst.castShadow = true;
  shaftInst.receiveShadow = true;

  const collarRingGeo = new THREE.TorusGeometry(0.66, 0.11, 14, 32);
  collarRingGeo.rotateX(Math.PI / 2);
  const monolithCollarInst = new THREE.InstancedMesh(collarRingGeo, titaniumTrimMat, monolithCount);

  const slitGeo = new THREE.BoxGeometry(0.11, 3.1, 0.14);
  const slitInst = new THREE.InstancedMesh(slitGeo, accentGlowMat, monolithCount);

  const crownGeo = new THREE.TorusGeometry(0.32, 0.08, 16, 32);
  crownGeo.rotateX(Math.PI / 2);
  const monolithCrownInst = new THREE.InstancedMesh(crownGeo, secondaryGlowMat, monolithCount);

  const monolithCrownTransforms: MonolithCrownTransform[] = [];
  const dummy = new THREE.Object3D();
  const outerArcCenter = new THREE.Vector3(0, 0, -1.2);
  const badgeAccentHex = theme.accentCss || "#34d399";
  const altAccentCss = "#38bdf8";

  for (let i = 0; i < monolithCount; i++) {
    const t = monolithCount > 1 ? i / (monolithCount - 1) : 0.5;
    const a = Math.PI * (1.06 + t * 0.88);
    const rad = 11.1 + (i % 2) * 1.25;
    const hScale = 0.84 + (i % 2) * 0.16;
    const mx = Math.cos(a) * rad;
    const mz = Math.sin(a) * rad;
    const yaw = Math.atan2(outerArcCenter.x - mx, outerArcCenter.z - mz);
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);

    dummy.position.set(mx, 0.28, mz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    plinthInst.setMatrixAt(i, dummy.matrix);

    const shaftH = 3.85 * hScale;
    const tiltRad = 0.08;
    const inwardOffset = Math.sin(tiltRad) * shaftH * 0.5;
    const inwardX = dirX * inwardOffset;
    const inwardZ = dirZ * inwardOffset;
    dummy.position.set(mx + inwardX, 0.5 + shaftH / 2, mz + inwardZ);
    dummy.rotation.set(tiltRad, yaw, 0, "YXZ");
    dummy.scale.set(1, shaftH / 4.4, 1);
    dummy.updateMatrix();
    shaftInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(mx + inwardX * 0.35, 0.5 + shaftH * 0.28, mz + inwardZ * 0.35);
    dummy.rotation.set(tiltRad, yaw, 0, "YXZ");
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    monolithCollarInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(
      mx + inwardX * 0.9 + dirX * 0.54,
      0.5 + shaftH * 0.48,
      mz + inwardZ * 0.9 + dirZ * 0.54,
    );
    dummy.rotation.set(tiltRad, yaw, 0, "YXZ");
    dummy.scale.set(1, (shaftH / 4.4) * 0.88, 1);
    dummy.updateMatrix();
    slitInst.setMatrixAt(i, dummy.matrix);

    const capY = 0.5 + shaftH + 0.52;
    const capX = mx + inwardX * 1.9;
    const capZ = mz + inwardZ * 1.9;
    dummy.position.set(capX, capY, capZ);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1.05, 1.05, 1.05);
    dummy.updateMatrix();
    monolithCrownInst.setMatrixAt(i, dummy.matrix);

    monolithCrownTransforms.push({
      x: capX,
      baseY: capY,
      z: capZ,
      rotY: yaw,
      scale: 0.96 + (i % 2) * 0.14,
      phase: i * 0.65,
    });

    const lang = OUTER_PILLAR_LANGUAGES[i];
    const badgeColor = i % 2 === 0 ? badgeAccentHex : altAccentCss;
    const badgeTex = createPillarBadgeTexture(
      lang.name,
      lang.category,
      maxAnisotropy,
      badgeColor,
    );

    const badgeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: badgeTex,
        transparent: true,
        opacity: 1.0,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    const badgeLift = i % 2 === 0 ? 0.62 : 1.28;
    badgeSprite.position.set(capX, capY + badgeLift, capZ);
    badgeSprite.scale.set(2.65, 1.12, 1);
    badgeSprite.renderOrder = 10;
    root.add(badgeSprite);

    const outerHit = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.45, shaftH + 2.2, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    outerHit.position.set(mx, (shaftH + 2.2) / 2, mz);
    const stackMatchIdx = STACK_ITEMS.findIndex(
      (sItem) => sItem.name.toLowerCase() === lang.name.toLowerCase(),
    );
    outerHit.userData = {
      targetView: "stack",
      stackIndex: stackMatchIdx >= 0 ? stackMatchIdx : null,
    };
    root.add(outerHit);
    interactables.push(outerHit);
  }

  plinthInst.instanceMatrix.needsUpdate = true;
  shaftInst.instanceMatrix.needsUpdate = true;
  monolithCollarInst.instanceMatrix.needsUpdate = true;
  slitInst.instanceMatrix.needsUpdate = true;
  monolithCrownInst.instanceMatrix.needsUpdate = true;

  root.add(plinthInst);
  root.add(shaftInst);
  root.add(monolithCollarInst);
  root.add(slitInst);
  root.add(monolithCrownInst);

  const reactorGroup = new THREE.Group();
  root.add(reactorGroup);
  root.add(createContactShadowMesh(textures.contactShadow, 5.4, 0, 0, 0.85));

  const baseStage1 = new THREE.Mesh(
    new THREE.CylinderGeometry(2.12, 2.42, 0.24, 48),
    darkAnodizedMat,
  );
  baseStage1.position.y = 0.12;
  baseStage1.receiveShadow = true;
  baseStage1.castShadow = true;
  reactorGroup.add(baseStage1);
  explodableParts.push({
    object: baseStage1,
    restPos: baseStage1.position.clone(),
    explodeOffset: new THREE.Vector3(0, -0.1, 0),
  });

  const baseStage2 = new THREE.Mesh(
    new THREE.CylinderGeometry(1.52, 1.88, 0.26, 48),
    titaniumTrimMat,
  );
  baseStage2.position.y = 0.37;
  baseStage2.castShadow = true;
  baseStage2.receiveShadow = true;
  reactorGroup.add(baseStage2);
  explodableParts.push({
    object: baseStage2,
    restPos: baseStage2.position.clone(),
    explodeOffset: new THREE.Vector3(0, 0.08, 0),
  });

  const baseAccentRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.74, 0.035, 16, 64),
    accentGlowMat,
  );
  baseAccentRing.rotation.x = Math.PI / 2;
  baseAccentRing.position.y = 0.49;
  reactorGroup.add(baseAccentRing);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.22), darkAnodizedMat);
    pylon.position.set(Math.cos(a) * 1.48, 1.38, Math.sin(a) * 1.48);
    pylon.rotation.y = -a;
    pylon.castShadow = true;
    addEdgeOutline(pylon, edgeOutlineMat, 30);
    reactorGroup.add(pylon);
    explodableParts.push({
      object: pylon,
      restPos: pylon.position.clone(),
      explodeOffset: new THREE.Vector3(Math.cos(a) * 0.72, 0.12, Math.sin(a) * 0.72),
    });
  }

  const captainCoreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68, 3), coreMaterial);
  captainCoreMesh.position.y = 2.05;
  reactorGroup.add(captainCoreMesh);

  const glassShell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.06, 1), glassShellMat);
  glassShell.position.y = 2.05;
  glassShell.renderOrder = 4;
  addEdgeOutline(glassShell, edgeOutlineMat, 12);
  reactorGroup.add(glassShell);
  explodableParts.push({
    object: glassShell,
    restPos: glassShell.position.clone(),
    explodeOffset: new THREE.Vector3(0, 0.58, 0),
  });

  const innerGimbal = new THREE.Group();
  innerGimbal.position.y = 2.05;
  const innerRingMesh = new THREE.Mesh(
    new THREE.TorusGeometry(1.24, 0.048, 18, 72),
    titaniumTrimMat,
  );
  innerGimbal.add(innerRingMesh);
  reactorGroup.add(innerGimbal);
  explodableParts.push({
    object: innerGimbal,
    restPos: innerGimbal.position.clone(),
    explodeOffset: new THREE.Vector3(0, 0.35, 0),
  });

  const outerGimbal = new THREE.Group();
  outerGimbal.position.y = 2.05;
  const outerRingMesh = new THREE.Mesh(
    new THREE.TorusGeometry(1.56, 0.055, 18, 72),
    darkAnodizedMat,
  );
  outerRingMesh.rotation.x = Math.PI / 2;
  outerGimbal.add(outerRingMesh);
  const outerGlowBead = new THREE.Mesh(
    new THREE.TorusGeometry(1.56, 0.018, 12, 72),
    secondaryGlowMat,
  );
  outerGlowBead.rotation.x = Math.PI / 2;
  outerGimbal.add(outerGlowBead);
  reactorGroup.add(outerGimbal);
  explodableParts.push({
    object: outerGimbal,
    restPos: outerGimbal.position.clone(),
    explodeOffset: new THREE.Vector3(0, 0.16, 0),
  });

  const crownAssembly = new THREE.Group();
  crownAssembly.position.y = 3.55;
  const crownRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.055, 16, 48),
    titaniumTrimMat,
  );
  crownRing.rotation.x = Math.PI / 2;
  crownAssembly.add(crownRing);
  const crownNode = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), accentGlowMat);
  crownNode.position.y = 0.25;
  crownAssembly.add(crownNode);
  reactorGroup.add(crownAssembly);
  explodableParts.push({
    object: crownAssembly,
    restPos: crownAssembly.position.clone(),
    explodeOffset: new THREE.Vector3(0, 1.05, 0),
  });

  const reactorHit = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 1.9, 4.0, 16),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  reactorHit.position.y = 2.0;
  reactorHit.userData = { targetView: "overview", stackIndex: null };
  reactorGroup.add(reactorHit);
  interactables.push(reactorHit);

  const workerPods: WorkerPodHandle[] = [];
  for (let i = 0; i < 6; i++) {
    const group = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.14, 0.22, 10, 18),
      darkAnodizedMat,
    );
    hull.rotation.x = Math.PI / 2;
    hull.castShadow = true;
    group.add(hull);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.025, 10, 24),
      titaniumTrimMat,
    );
    group.add(collar);

    const visorMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? theme.accentHex : theme.secondaryHex,
      emissive: i % 2 === 0 ? theme.accentHex : theme.secondaryHex,
      emissiveIntensity: 1.8,
      toneMapped: false,
    });
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), visorMat);
    visor.position.z = 0.16;
    group.add(visor);

    for (const side of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.2), titaniumTrimMat);
      fin.position.set(side * 0.19, 0, -0.04);
      group.add(fin);
    }

    root.add(group);
    workerPods.push({
      group,
      visorMat,
      orbitRadius: 2.85 + (i % 2) * 0.48,
      orbitSpeed: 0.42 + (i % 3) * 0.1,
      orbitPhase: (i / 6) * Math.PI * 2,
      baseHeight: 1.85 + ((i % 3) - 1) * 0.45,
      orbitTiltX: ((i % 2) * 2 - 1) * 0.12,
      orbitTiltZ: (i % 3 - 1) * 0.1,
    });
  }

  const buildProjectStation = (
    id: "wakii" | "portfolio",
    x: number,
    z: number,
  ): ProjectStationHandle => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    root.add(group);
    root.add(createContactShadowMesh(textures.contactShadow, 3.0, x, z, 0.78));

    const padBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.38, 0.22, 32),
      darkAnodizedMat,
    );
    padBase.position.y = 0.11;
    padBase.receiveShadow = true;
    padBase.castShadow = true;
    group.add(padBase);

    const emissiveMat = new THREE.MeshStandardMaterial({
      color: id === "wakii" ? theme.accentHex : theme.secondaryHex,
      emissive: id === "wakii" ? theme.accentHex : theme.secondaryHex,
      emissiveIntensity: 1.65,
      roughness: 0.25,
      toneMapped: false,
    });

    const padRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.14, 0.028, 14, 48),
      emissiveMat,
    );
    padRing.rotation.x = Math.PI / 2;
    padRing.position.y = 0.24;
    group.add(padRing);

    const floatingAssembly = new THREE.Group();
    floatingAssembly.position.y = 1.48;
    group.add(floatingAssembly);

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 1.36, 0.14),
      darkAnodizedMat,
    );
    screenFrame.castShadow = true;
    addEdgeOutline(screenFrame, edgeOutlineMat, 25);
    floatingAssembly.add(screenFrame);

    const screenFaceMat = new THREE.MeshStandardMaterial({
      map: textures.monolithScreen,
      emissive: id === "wakii" ? theme.accentHex : theme.secondaryHex,
      emissiveMap: textures.monolithScreen,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.2,
    });
    const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 1.2), screenFaceMat);
    screenFace.position.z = 0.075;
    floatingAssembly.add(screenFace);

    const screenBack = screenFace.clone();
    screenBack.position.z = -0.075;
    screenBack.rotation.y = Math.PI;
    floatingAssembly.add(screenBack);

    const rotorRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.94, 0.028, 14, 48),
      titaniumTrimMat,
    );
    floatingAssembly.add(rotorRing);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0.22, z),
      new THREE.Vector3(x * 0.62, 0.12, z * 0.62),
      new THREE.Vector3(x * 0.34, 0.28, z * 0.34),
      new THREE.Vector3(0, 0.45, 0),
    ]);
    const conduit = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 36, 0.055, 10, false),
      conduitMaterial,
    );
    root.add(conduit);

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.35, 2.8, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.y = 1.4;
    hitMesh.userData = { targetView: id, stackIndex: null };
    group.add(hitMesh);
    interactables.push(hitMesh);

    return { group, floatingAssembly, rotorRing, emissiveMat };
  };

  const projectStations: Record<"wakii" | "portfolio", ProjectStationHandle> = {
    wakii: buildProjectStation("wakii", -3.9, 2.0),
    portfolio: buildProjectStation("portfolio", 3.9, 2.0),
  };

  const stackPylons: StackPylonHandle[] = [];
  const arcRadius = 5.0;
  const arcCenterZ = -4.0;
  for (let i = 0; i < STACK_ITEMS.length; i++) {
    const t = STACK_ITEMS.length > 1 ? i / (STACK_ITEMS.length - 1) : 0.5;
    const angle = Math.PI * (0.14 + t * 0.72);
    const sx = Math.cos(angle) * arcRadius;
    const sz = arcCenterZ - Math.sin(angle) * 2.15;

    const group = new THREE.Group();
    group.position.set(sx, 0, sz);
    group.lookAt(0, 0, 0);
    root.add(group);
    root.add(createContactShadowMesh(textures.contactShadow, 1.4, sx, sz, 0.65));

    const footing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 0.24, 24),
      darkAnodizedMat,
    );
    footing.position.y = 0.12;
    footing.receiveShadow = true;
    footing.castShadow = true;
    group.add(footing);

    const baseScaleY = 0.9 + (i % 3) * 0.28;
    const emissiveMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? theme.accentHex : theme.secondaryHex,
      emissive: i % 2 === 0 ? theme.accentHex : theme.secondaryHex,
      emissiveIntensity: 1.5,
      metalness: 0.35,
      roughness: 0.22,
      toneMapped: false,
    });

    const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.3, 18), darkAnodizedMat);
    barMesh.position.y = 0.24 + (1.3 * baseScaleY) / 2;
    barMesh.scale.y = baseScaleY;
    barMesh.castShadow = true;
    group.add(barMesh);

    const coreStrip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.18, 12), emissiveMat);
    coreStrip.position.set(0, 0.24 + (1.3 * baseScaleY) / 2, 0.12);
    coreStrip.scale.y = baseScaleY;
    group.add(coreStrip);

    const capRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.032, 12, 24),
      titaniumTrimMat,
    );
    capRing.rotation.x = Math.PI / 2;
    capRing.position.y = 0.24 + 1.3 * baseScaleY + 0.18;
    group.add(capRing);

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 2.4, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitMesh.position.y = 1.2;
    hitMesh.userData = { targetView: "stack", stackIndex: i };
    group.add(hitMesh);
    interactables.push(hitMesh);

    stackPylons.push({ group, barMesh, capRing, emissiveMat, baseScaleY, index: i });
  }

  const particleCount = 650;
  const positions = new Float32Array(particleCount * 3);
  const scales = new Float32Array(particleCount);
  const mixes = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
    const r = 1.8 + Math.random() * 11.8;
    const a = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 0.4 + Math.random() * 7.5;
    positions[i * 3 + 2] = Math.sin(a) * r;
    scales[i] = 0.55 + Math.random() * 1.15;
    mixes[i] = Math.random();
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
  particleGeo.setAttribute("aMix", new THREE.BufferAttribute(mixes, 1));
  const particles = new THREE.Points(particleGeo, vortexMaterial);
  particles.frustumCulled = false;
  root.add(particles);

  return {
    root,
    captainCoreMesh,
    innerGimbal,
    outerGimbal,
    coreMaterial,
    conduitMaterial,
    vortexMaterial,
    shockwaveMaterial,
    skyMaterial,
    accentGlowMat,
    secondaryGlowMat,
    edgeOutlineMat,
    explodableParts,
    workerPods,
    projectStations,
    stackPylons,
    monolithCrownInst,
    monolithCrownTransforms,
    interactables,
  };
}
