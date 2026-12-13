import * as THREE from 'three';
import {
  REALMS,
  buildBiolumOceanRealm,
  buildContactAoDecals,
  buildDeepForestRealm,
  buildHorizonSilhouette,
  buildInstancedFerns,
  buildMoonAndSky,
  buildRealmPortal,
  buildStarlitRuinsRealm,
  displaceRockGeometry,
  setWaterReflectionStride,
} from './realms.js';
import { buildMossBoulderGeometry } from './procedural_assets.js';
import {
  createDewMaterial,
  loadPhotorealTextures,
  makeBarkTextures,
  makeCanopyTexture,
  makeCrystalTextures,
  makeFernTexture,
  makeMushroomTextures,
  makeNightEnvEquirect,
  makeRockCoralTextures,
  makeWaterNormalTexture,
} from './textures.js';
import { ALBUM_TINT_KEY } from './colortint.js';
import { createHybridAssetRegistry } from './assets_loader.js';
import { createHeightMistBand, patchBiolumSssMaterial, patchWindSwayMaterial } from './shaders_fx.js';
import { buildMacroCanopySanctuary } from './landmarks.js';

export const AURORA_SKY_KEY = 'lumina_aurora_sky_v1';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Parametric curved macro leaf surface point in local space. u in [-1,1], v in [0,1]. */
export function leafSurfacePoint(u, v, cfg, out = new THREE.Vector3()) {
  const vc = Math.max(0, Math.min(1, v));
  const w = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(vc, 0.78))), 0.85);
  const x = u * (cfg.width * 0.5) * w;
  const z = (0.5 - vc) * cfg.length; // v=0 stem base (+length/2), v=1 tip (-length/2)
  const arch = cfg.arch * Math.sin(Math.PI * Math.pow(vc, 0.85)) - cfg.droop * Math.pow(vc, 2.4);
  const cup = cfg.cup * Math.pow(Math.abs(u), 1.5) * Math.sin(Math.PI * vc);
  const y = arch + cup;
  return out.set(x, y, z);
}

export function leafSurfaceNormal(u, v, cfg, out = new THREE.Vector3()) {
  const eps = 0.015;
  const p = leafSurfacePoint(u, v, cfg, new THREE.Vector3());
  const pu = leafSurfacePoint(Math.min(1, u + eps), v, cfg, new THREE.Vector3());
  const pv = leafSurfacePoint(u, Math.min(1, v + eps), cfg, new THREE.Vector3());
  const tu = pu.sub(p);
  const tv = pv.sub(p);
  // Cross tv x tu so dorsal normal points +Y
  out.crossVectors(tv, tu).normalize();
  if (out.y < 0) out.negate();
  return out;
}

function buildLeafGeometry(cfg, segU = 18, segV = 30) {
  const geo = new THREE.BufferGeometry();
  const positions = [];
  const uvs = [];
  const indices = [];

  const pt = new THREE.Vector3();
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const edgeWaveEnv = Math.sin(Math.PI * v);
    for (let iu = 0; iu <= segU; iu++) {
      const u = (iu / segU) * 2 - 1;
      leafSurfacePoint(u, v, cfg, pt);
      // Sculpted central midrib ridge + radiating lateral vein ripples + organic leaf margin wave
      const midrib = Math.exp(-Math.abs(u) * 14.0) * 0.16 * (1.0 - v * 0.45);
      const lateralVein = Math.sin(v * 24.0 - Math.abs(u) * 6.0) * 0.036 * edgeWaveEnv * Math.min(1.0, Math.abs(u) * 2.2);
      const marginRipple = Math.sin(v * 13.0) * 0.055 * Math.pow(Math.abs(u), 1.4) * edgeWaveEnv;
      positions.push(pt.x, pt.y + midrib + lateralVein + marginRipple, pt.z);
      uvs.push(0.5 + 0.5 * u, v);
    }
  }
  const row = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * row + iu;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeShaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0x2898d8) },
      uIntensity: { value: 0.085 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float vertFade = sin(vUv.y * 3.14159265);
        vertFade = pow(max(0.0001, vertFade), 1.35);
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float edge = pow(max(0.0001, ndv), 1.8);
        float alpha = vertFade * edge * uIntensity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}

export function buildWorld(scene, renderer, textures) {
  const rng = mulberry32(42);
  const maxAniso = renderer.capabilities.getMaxAnisotropy ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const assetRegistry = createHybridAssetRegistry();

  // Photorealistic Sky Dome + PMREM Image-Based Lighting environment per realm
  // Sweeping slow Moon-Aurora atmospheric veil high overhead (skyDome height)
  let auroraEnabled = true;
  try {
    if (typeof localStorage !== 'undefined') {
      const rawAur = localStorage.getItem(AURORA_SKY_KEY);
      if (rawAur === '0' || rawAur === 'false') auroraEnabled = false;
    }
  } catch (_) { /* ignore */ }
  const auroraGeo = new THREE.PlaneGeometry(176, 36, 32, 4);
  const aurPos = auroraGeo.attributes.position;
  for (let i = 0; i < aurPos.count; i++) {
    const ax = aurPos.getX(i);
    const ay = aurPos.getY(i);
    const normX = ax / 88;
    aurPos.setZ(i, -(normX * normX) * 26 + ay * 0.35);
    aurPos.setY(i, Math.cos(normX * 1.1) * 8 + ay * 0.65);
  }
  auroraGeo.computeVertexNormals();
  const auroraMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(0x28d6ff) },
      uColorB: { value: new THREE.Color(0x74ffd2) },
      uIntensity: { value: 0.22 },
      uWaveAmp: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uIntensity;
      uniform float uWaveAmp;
      varying vec2 vUv;
      void main() {
        float xFade = pow(max(0.0001, sin(vUv.x * 3.14159265)), 1.35);
        float yFade = pow(max(0.0001, sin(vUv.y * 3.14159265)), 1.25);
        float wAmp = clamp(uWaveAmp, 0.5, 3.0);
        float ribbon1 = 0.5 + 0.5 * sin(vUv.x * 9.0 + uTime * (0.28 + 0.18 * (wAmp - 1.0)) + sin(vUv.y * 3.2 - uTime * 0.18) * wAmp);
        float ribbon2 = 0.5 + 0.5 * cos(vUv.x * 5.4 - uTime * (0.21 + 0.12 * (wAmp - 1.0)) + vUv.y * (2.5 + 0.7 * (wAmp - 1.0)));
        float curtain = smoothstep(0.22, 0.95, ribbon1 * 0.62 + ribbon2 * 0.38);
        vec3 col = mix(uColorA, uColorB, clamp(vUv.y * 0.7 + ribbon2 * 0.3, 0.0, 1.0));
        float a = xFade * yFade * curtain * uIntensity;
        gl_FragColor = vec4(col * a, a);
      }
    `,
  });
  const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
  auroraMesh.position.set(0, 56, -24);
  auroraMesh.visible = auroraEnabled;
  auroraMesh.renderOrder = -5;
  scene.add(auroraMesh);
  const _aurCycleA = new THREE.Color();
  const _aurCycleB = new THREE.Color();
  const _aurMint = new THREE.Color(0x52ffca);
  const _aurViolet = new THREE.Color(0x8e7aff);

  function setAuroraSkyEnabled(flag) {
    auroraEnabled = Boolean(flag);
    auroraMesh.visible = auroraEnabled;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AURORA_SKY_KEY, auroraEnabled ? '1' : '0');
      }
    } catch (_) { /* ignore */ }
  }

  function isAuroraSkyEnabled() {
    return auroraEnabled;
  }

  const skyDomeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(245, 48, 32), skyDomeMat);
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envCache = {};
  const pmremTargets = {};
  let activeRealmId = 'macro_leaf';

  const photoTex = loadPhotorealTextures(maxAniso, (realmId, loadedTex) => {
    const rt = pmrem.fromEquirectangular(loadedTex);
    if (pmremTargets[realmId]) pmremTargets[realmId].dispose();
    pmremTargets[realmId] = rt;
    envCache[realmId] = rt.texture;
    if (activeRealmId === realmId) {
      scene.environment = rt.texture;
      const prevSkyMap = skyDomeMat.map;
      skyDomeMat.map = loadedTex;
      if (Boolean(prevSkyMap) !== Boolean(loadedTex)) {
        skyDomeMat.needsUpdate = true;
      }
    }
  });
  skyDomeMat.map = photoTex.skies.macro_leaf;
  skyDomeMat.needsUpdate = true;

  // Lazy-build shared PBR texture maps for all 4 realms
  const pbrTextures = {
    ...textures,
    barkTex: makeBarkTextures(maxAniso),
    rockTex: makeRockCoralTextures(maxAniso),
    mushTex: makeMushroomTextures(maxAniso),
    waterNormal: makeWaterNormalTexture(),
    fernTex: makeFernTexture(),
    canopyTex: makeCanopyTexture(),
    crystalTex: makeCrystalTextures(),
    barkPbr: photoTex.barkTex,
    rockPbr: photoTex.rockTex,
    groundPbr: photoTex.groundTex,
    leafPbr: photoTex.leafPbr,
    skies: photoTex.skies,
  };

  function applyRealmEnv(meta) {
    if (!envCache[meta.id]) {
      const eq = makeNightEnvEquirect(meta);
      const rt = pmrem.fromEquirectangular(eq);
      eq.dispose();
      pmremTargets[meta.id] = rt;
      envCache[meta.id] = rt.texture;
    }
    scene.environment = envCache[meta.id];
  }
  applyRealmEnv(REALMS[0]);

  scene.background = new THREE.Color(0x02060c);
  scene.fog = new THREE.FogExp2(0x02070f, 0.0096);

  const hemi = new THREE.HemisphereLight(0x1a4a6e, 0x03060a, 0.58);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0x6ec8ff, 0.92);
  moon.position.set(-30, 65, -25);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 10;
  moon.shadow.camera.far = 210;
  moon.shadow.camera.left = -78;
  moon.shadow.camera.right = 78;
  moon.shadow.camera.top = 78;
  moon.shadow.camera.bottom = -78;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.04;
  scene.add(moon);

  // Macro Leaf Realm container
  const macroLeafGroup = new THREE.Group();
  scene.add(macroLeafGroup);

  buildHorizonSilhouette(macroLeafGroup, 162, -13, 15, 0x020810, 2.5);
  const macroSky = buildMoonAndSky(macroLeafGroup, [-48, 80, -108], 0x6ec8ff, 750, false, pbrTextures, rng);

  // Dark mossy bowl ground plane with gentle natural earth banks at outer rim
  const groundMat = new THREE.MeshStandardMaterial({
    map: pbrTextures.groundPbr.map,
    normalMap: pbrTextures.groundPbr.normal,
    normalScale: new THREE.Vector2(0.88, 0.88),
    color: 0x3b4d52,
    roughness: 0.90,
    metalness: 0.02,
  });
  const groundGeo = new THREE.PlaneGeometry(310, 310, 56, 56);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const gx = gp.getX(i);
    const gz = gp.getZ(i);
    const gr = Math.hypot(gx, gz);
    const bowl = gr > 52 ? Math.min(12.0, Math.pow((gr - 52) / 96, 1.45) * 12.0) : 0.0;
    const micro = 0.42 * Math.sin(gx * 0.08) * Math.cos(gz * 0.08) + 0.22 * Math.sin(gx * 0.17 + gz * 0.14);
    gp.setY(i, -12.0 + bowl + micro);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  macroLeafGroup.add(ground);

  // 22 Stratified mossy floor boulders (Blender .glb + procedural fallback) + contact AO
  const macroBoulderMat = new THREE.MeshStandardMaterial({
    map: pbrTextures.rockPbr.map,
    normalMap: pbrTextures.rockPbr.normal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: pbrTextures.rockPbr.roughness,
    color: 0x3a525c,
    roughness: 0.76,
    envMapIntensity: 1.05,
  });
  const macroBoulderGeo = buildMossBoulderGeometry(5);
  const macroAoPlacements = [];
  for (let i = 0; i < 22; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 12 + rng() * 58;
    const bx = Math.cos(ang) * dist;
    const bz = Math.sin(ang) * dist;
    const bowl = dist > 52 ? Math.min(12.0, Math.pow((dist - 52) / 96, 1.45) * 12.0) : 0.0;
    const by = -12.1 + bowl;
    const sc = 2.4 + rng() * 2.8;
    const bHost = new THREE.Group();
    bHost.position.set(bx, by, bz);
    bHost.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22);
    macroLeafGroup.add(bHost);

    const bm = new THREE.Mesh(macroBoulderGeo, macroBoulderMat);
    bm.scale.setScalar(sc);
    bm.castShadow = true;
    bm.receiveShadow = true;
    assetRegistry.registerSlot('moss_boulder', bHost, bm, {
      batchRoot: macroLeafGroup,
      targetScale: sc,
      castShadow: true,
      receiveShadow: true,
    });
    macroAoPlacements.push([bx, by + 0.06, bz, sc * 0.95, 0.48]);
  }

  // 65 Instanced understory ferns carpeting the night floor
  const macroFernPlaces = [];
  for (let i = 0; i < 65; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 9 + rng() * 50;
    macroFernPlaces.push([Math.cos(ang) * dist, -12.0, Math.sin(ang) * dist, 0.8 + rng() * 1.15]);
  }
  const macroFerns = buildInstancedFerns(macroLeafGroup, macroFernPlaces, pbrTextures.fernTex);
  if (macroFerns) macroFerns.inst.receiveShadow = true;

  // Volumetric moonlight shafts
  const shafts = [];
  const shaftSpecs = [
    [-22, 28, -28, 0.16, 0.22, 1.0],
    [18, 30, -14, -0.18, 0.20, 0.85],
    [-8, 32, 16, 0.12, -0.18, 0.78],
    [34, 28, 22, -0.22, -0.12, 0.72],
    [-38, 26, 8, 0.24, 0.10, 0.75],
  ];
  for (let i = 0; i < shaftSpecs.length; i++) {
    const [sx, sy, sz, rx, rz, scale] = shaftSpecs[i];
    const mat = makeShaftMaterial();
    const geo = new THREE.CylinderGeometry(2.2 * scale, 11.8 * scale, 92, 24, 1, true);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(sx, sy, sz);
    mesh.rotation.set(rx, 0, rz);
    scene.add(mesh);
    shafts.push({ mesh, mat, baseInt: 0.055 + i * 0.006, phase: i * 1.3 });
  }

  // Wet-cuticle physical leaf materials with photogrammetry PBR normals, roughness & backlit SSS
  const leafMatHero = patchBiolumSssMaterial(
    new THREE.MeshPhysicalMaterial({
      map: pbrTextures.leafPbr.map,
      normalMap: pbrTextures.leafPbr.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: pbrTextures.leafPbr.roughness,
      color: 0xc8d4dc,
      roughness: 0.56,
      metalness: 0.05,
      clearcoat: 0.42,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
    }),
    { color: 0x3ce8ff, rimStrength: 0.36, sssStrength: 0.28, rimPower: 2.5, key: 'leaf_sss' },
  );
  const macroWindUniforms = { uWindTime: { value: 0 } };
  const leafMatBg = patchWindSwayMaterial(
    new THREE.MeshStandardMaterial({
      map: pbrTextures.leafPbr.map,
      normalMap: pbrTextures.leafPbr.normal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      color: 0x8ea0ac,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    macroWindUniforms,
    { amp: 0.42, freq: 0.65, speed: 0.75, axis: 'uvY', power: 1.8, vertLift: 0.45, key: 'macro_bg_leaf' },
  );
  const stemMat = new THREE.MeshStandardMaterial({
    color: 0x0b1218,
    roughness: 0.85,
    metalness: 0.05,
  });

  // 9 Sanctuary leaves (1 Central Hero + 8 surrounding)
  const leafConfigs = [
    // Central Hero Leaf (echoes original photo right in front of player spawn)
    { pos: [0, 1.5, -14], rot: [0.16, 0.28, -0.14], length: 34, width: 15, arch: 2.2, droop: 1.8, cup: 1.15, isHero: true },
    // 8 surrounding sanctuary leaves in a 3D spiral
    { pos: [-26, 5.5, -24], rot: [0.22, 0.95, 0.16], length: 28, width: 12.5, arch: 2.0, droop: 1.6, cup: 1.0 },
    { pos: [28, 8.0, -22], rot: [0.14, -0.82, -0.18], length: 27, width: 12, arch: 1.8, droop: 1.5, cup: 0.95 },
    { pos: [-38, 13.5, 4], rot: [0.18, 1.75, 0.14], length: 26, width: 11.5, arch: 1.9, droop: 1.7, cup: 0.95 },
    { pos: [40, 11.0, 10], rot: [0.20, -1.65, -0.12], length: 29, width: 13, arch: 2.1, droop: 1.8, cup: 1.05 },
    { pos: [-24, 17.5, 32], rot: [0.12, 2.45, 0.16], length: 25, width: 11.2, arch: 1.7, droop: 1.4, cup: 0.9 },
    { pos: [26, 20.5, 30], rot: [0.16, -2.35, -0.15], length: 26, width: 11.8, arch: 1.9, droop: 1.5, cup: 1.0 },
    { pos: [0, 22.0, -48], rot: [0.24, 0.10, 0.08], length: 31, width: 14, arch: 2.4, droop: 2.0, cup: 1.1 },
    { pos: [4, -1.5, 42], rot: [0.14, 3.05, -0.10], length: 27, width: 12, arch: 1.8, droop: 1.5, cup: 0.95 },
  ];

  const clusters = [];
  const allDrops = [];
  const causticRings = [];
  const canopyLeaves = [];
  const leafMeshes = [];
  let heroLeafMesh = null;
  let heroLeafGroup = null;
  const heroLeafCfg = leafConfigs[0];

  // Shared geometries for drops & caustic rings
  const dropGeo = new THREE.SphereGeometry(1, 20, 14);
  const ringGeo = new THREE.RingGeometry(0.72, 1.0, 32);

  // Drop pattern on each sanctuary leaf: (u, v, radius, noteOffset)
  const dropLayout = [
    [-0.08, 0.58, 0.92, 0], // Cluster hero drop
    [0.24, 0.50, 0.56, 2],
    [-0.32, 0.44, 0.48, 3],
    [0.14, 0.72, 0.50, 4],
    [-0.18, 0.78, 0.38, 5],
  ];

  leafConfigs.forEach((cfg, cIdx) => {
    const group = new THREE.Group();
    group.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    group.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
    macroLeafGroup.add(group);

    const leafGeo = buildLeafGeometry(cfg);
    const leafMesh = new THREE.Mesh(leafGeo, leafMatHero);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    leafMesh.userData.leafCfg = cfg;
    leafMesh.userData.leafGroup = group;
    leafMesh.userData.leafClusterId = cIdx;
    group.add(leafMesh);
    group.updateMatrixWorld(true);
    leafMeshes.push(leafMesh);
    if (cIdx === 0) {
      heroLeafMesh = leafMesh;
      heroLeafGroup = group;
    }

    // Stem descending from base (u=0, v=0) toward ground
    const baseLocal = leafSurfacePoint(0, 0, cfg, new THREE.Vector3());
    const baseWorld = baseLocal.clone().applyMatrix4(group.matrixWorld);
    const midWorld = baseWorld.clone().add(new THREE.Vector3((rng() - 0.5) * 4, -5.5, (rng() - 0.5) * 4));
    const endWorld = new THREE.Vector3(baseWorld.x + (rng() - 0.5) * 6, -12.5, baseWorld.z + (rng() - 0.5) * 6);
    const stemCurve = new THREE.CatmullRomCurve3([baseWorld, midWorld, endWorld]);
    const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.28, 7, false), stemMat);
    stemMesh.castShadow = true;
    macroLeafGroup.add(stemMesh);
    macroAoPlacements.push([endWorld.x, -11.92, endWorld.z, 2.4, 0.42]);

    const centerPt = leafSurfacePoint(0, 0.56, cfg, new THREE.Vector3()).applyMatrix4(group.matrixWorld);
    const centerNrm = leafSurfaceNormal(0, 0.56, cfg, new THREE.Vector3())
      .transformDirection(group.matrixWorld)
      .normalize();
    const clusterLight = {
      intensity: 0,
      position: centerPt.clone().addScaledVector(centerNrm, 3.2),
      color: new THREE.Color(0x1ce6ff),
    };

    // Sonar ping beacon ring (invisible until player sends Resonance Pulse)
    const pingMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pingMesh = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.1, 32), pingMat);
    pingMesh.position.copy(centerPt).addScaledVector(centerNrm, 0.6);
    pingMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), centerNrm);
    macroLeafGroup.add(pingMesh);

    const cluster = {
      id: cIdx,
      isHero: Boolean(cfg.isHero),
      group,
      center: centerPt,
      normal: centerNrm,
      light: clusterLight,
      lightTarget: 0,
      pingMesh,
      pingMat,
      pingTimer: 0,
      awakened: false,
      drops: [],
    };

    dropLayout.forEach(([du, dv, rad, noteIdx], dIdx) => {
      const localPt = leafSurfacePoint(du, dv, cfg, new THREE.Vector3());
      const localNrm = leafSurfaceNormal(du, dv, cfg, new THREE.Vector3());
      const worldPt = localPt.clone().applyMatrix4(group.matrixWorld);
      const worldNrm = localNrm.clone().transformDirection(group.matrixWorld).normalize();

      const dropMat = createDewMaterial(0x062c4d, 0x0088cc, 0.28);
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      mesh.position.copy(worldPt).addScaledVector(worldNrm, rad * 0.40);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), worldNrm);
      mesh.scale.set(rad, rad * 0.62, rad);
      mesh.castShadow = true;
      macroLeafGroup.add(mesh);

      const haloMat = new THREE.SpriteMaterial({
        map: textures.glowTex,
        color: 0x1ee6ff,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.copy(mesh.position).addScaledVector(worldNrm, rad * 0.2);
      halo.scale.setScalar(rad * 3.4);
      macroLeafGroup.add(halo);

      const drop = {
        id: allDrops.length,
        clusterId: cIdx,
        isClusterHero: dIdx === 0,
        noteIdx,
        radius: rad,
        pos: mesh.position.clone(),
        normal: worldNrm.clone(),
        mesh,
        mat: dropMat,
        halo,
        haloMat,
        awakened: false,
        awakenedAt: -1,
        jiggleAmp: 0,
        jiggleTime: 0,
      };
      cluster.drops.push(drop);
      allDrops.push(drop);
    });

    clusters.push(cluster);
  });

  // 16 Outer background canopy leaves framing 360-degree forest horizon
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const dist = 52 + rng() * 24;
    const cfg = {
      length: 36 + rng() * 20,
      width: 15 + rng() * 7,
      arch: 2.4 + rng() * 1.6,
      droop: 2.0 + rng() * 1.4,
      cup: 1.2,
    };
    const m = new THREE.Mesh(buildLeafGeometry(cfg, 12, 18), leafMatBg);
    m.position.set(Math.cos(ang) * dist, -4 + rng() * 34, Math.sin(ang) * dist);
    m.rotation.set(0.18 + (rng() - 0.5) * 0.35, -ang + Math.PI * 0.5 + (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.45);
    macroLeafGroup.add(m);
    canopyLeaves.push({ mesh: m, baseRotX: m.rotation.x, baseRotZ: m.rotation.z, phase: rng() * Math.PI * 2 });
  }

  // 32 Mid-ground towering nocturnal canopy leaves & grass blades framing r = 74..122m (InstancedMesh)
  const ENCL_COUNT = 32;
  const enclLeafGeo = buildLeafGeometry({ length: 42, width: 17, arch: 3.4, droop: 2.8, cup: 1.4 }, 10, 16);
  const enclLeafInst = new THREE.InstancedMesh(enclLeafGeo, leafMatBg, ENCL_COUNT);
  const enclStemGeo = new THREE.CylinderGeometry(0.32, 0.52, 1.0, 6);
  const enclStemInst = new THREE.InstancedMesh(enclStemGeo, stemMat, ENCL_COUNT);
  const enclDummy = new THREE.Object3D();
  for (let i = 0; i < ENCL_COUNT; i++) {
    const ang = (i / ENCL_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    const dist = 76 + rng() * 44;
    const ex = Math.cos(ang) * dist;
    const ez = Math.sin(ang) * dist;
    const topY = 8 + rng() * 28;
    const sc = 0.82 + rng() * 0.52;
    enclDummy.position.set(ex, topY, ez);
    enclDummy.rotation.set(0.24 + (rng() - 0.5) * 0.26, -ang + Math.PI * 0.5 + (rng() - 0.5) * 0.45, (rng() - 0.5) * 0.25);
    enclDummy.scale.setScalar(sc);
    enclDummy.updateMatrix();
    enclLeafInst.setMatrixAt(i, enclDummy.matrix);

    const stemH = Math.max(8, topY + 14.0);
    enclDummy.position.set(ex, -12.0 + stemH * 0.5, ez);
    enclDummy.rotation.set(0, ang, 0);
    enclDummy.scale.set(1, stemH, 1);
    enclDummy.updateMatrix();
    enclStemInst.setMatrixAt(i, enclDummy.matrix);
  }
  enclLeafInst.instanceMatrix.needsUpdate = true;
  enclStemInst.instanceMatrix.needsUpdate = true;
  macroLeafGroup.add(enclLeafInst, enclStemInst);

  buildContactAoDecals(macroLeafGroup, macroAoPlacements);

  // Outer-ring transition curtain: 18 curved hanging luminous dew-vines framing r = 44..68m (2 InstancedMeshes)
  const OUTER_VINE_COUNT = 18;
  const outerVineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.5, 0),
    new THREE.Vector3(0.32, 0.16, 0.18),
    new THREE.Vector3(-0.22, -0.18, -0.14),
    new THREE.Vector3(0.14, -0.5, 0.10),
  ]);
  const outerVineGeo = new THREE.TubeGeometry(outerVineCurve, 10, 0.055, 5, false);
  const outerVineInst = new THREE.InstancedMesh(outerVineGeo, stemMat, OUTER_VINE_COUNT);
  const outerBeadGeo = new THREE.SphereGeometry(0.24, 8, 6);
  const outerBeadMat = new THREE.MeshBasicMaterial({ color: 0x52f2ff });
  const outerBeadInst = new THREE.InstancedMesh(outerBeadGeo, outerBeadMat, OUTER_VINE_COUNT * 3);
  const vineDummy = new THREE.Object3D();
  for (let i = 0; i < OUTER_VINE_COUNT; i++) {
    const ang = (i / OUTER_VINE_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.24;
    const dist = 44 + rng() * 24;
    const vx = Math.cos(ang) * dist;
    const vz = Math.sin(ang) * dist;
    const len = 14 + rng() * 14;
    const topY = 26 + rng() * 8;
    const rotY = rng() * Math.PI * 2;
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    vineDummy.position.set(vx, topY - len * 0.5, vz);
    vineDummy.rotation.set(0, rotY, 0);
    vineDummy.scale.set(1, len, 1);
    vineDummy.updateMatrix();
    outerVineInst.setMatrixAt(i, vineDummy.matrix);
    for (let k = 0; k < 3; k++) {
      const localPt = outerVineCurve.getPoint(0.32 + k * 0.26);
      const wx = vx + localPt.x * cosY + localPt.z * sinY;
      const wz = vz - localPt.x * sinY + localPt.z * cosY;
      vineDummy.position.set(wx, topY - (0.5 - localPt.y) * len, wz);
      vineDummy.rotation.set(0, 0, 0);
      vineDummy.scale.setScalar(0.85 + rng() * 0.45);
      vineDummy.updateMatrix();
      outerBeadInst.setMatrixAt(i * 3 + k, vineDummy.matrix);
    }
  }
  outerVineInst.instanceMatrix.needsUpdate = true;
  outerBeadInst.instanceMatrix.needsUpdate = true;
  macroLeafGroup.add(outerVineInst, outerBeadInst);

  // Nocturnal rain streaks around player
  const RAIN_COUNT = 550;
  const rainPos = new Float32Array(RAIN_COUNT * 6);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    const rx = (rng() - 0.5) * 90;
    const ry = (rng() - 0.5) * 60;
    const rz = (rng() - 0.5) * 90;
    const len = 0.75 + rng() * 0.7;
    rainPos[i * 6] = rx; rainPos[i * 6 + 1] = ry; rainPos[i * 6 + 2] = rz;
    rainPos[i * 6 + 3] = rx; rainPos[i * 6 + 4] = ry + len; rainPos[i * 6 + 5] = rz;
    rainSpeed[i] = 20 + rng() * 10;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0x62b8e8,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  scene.add(rainLines);

  // Rising bioluminescent forest spores
  const SPORE_COUNT = 420;
  const sporePos = new Float32Array(SPORE_COUNT * 3);
  const sporeSeed = new Float32Array(SPORE_COUNT * 3);
  for (let i = 0; i < SPORE_COUNT; i++) {
    sporePos[i * 3] = (rng() - 0.5) * 140;
    sporePos[i * 3 + 1] = -10 + rng() * 44;
    sporePos[i * 3 + 2] = (rng() - 0.5) * 140;
    sporeSeed[i * 3] = 0.7 + rng() * 1.6;
    sporeSeed[i * 3 + 1] = rng() * Math.PI * 2;
    sporeSeed[i * 3 + 2] = 0.4 + rng() * 0.9;
  }
  const sporeGeo = new THREE.BufferGeometry();
  sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePos, 3));
  const sporeMat = new THREE.PointsMaterial({
    map: textures.glowTex,
    color: 0x35e5ff,
    size: 0.75,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sporePoints = new THREE.Points(sporeGeo, sporeMat);
  sporePoints.frustumCulled = false;
  scene.add(sporePoints);

  // Close-range foreground bokeh motes continuously wrapping around playerPos
  const NEAR_MOTE_COUNT = 140;
  const nearMotePos = new Float32Array(NEAR_MOTE_COUNT * 3);
  const nearMoteSeed = new Float32Array(NEAR_MOTE_COUNT * 3);
  for (let i = 0; i < NEAR_MOTE_COUNT; i++) {
    nearMotePos[i * 3] = (rng() - 0.5) * 40;
    nearMotePos[i * 3 + 1] = 6 + (rng() - 0.5) * 22;
    nearMotePos[i * 3 + 2] = (rng() - 0.5) * 40;
    nearMoteSeed[i * 3] = 0.45 + rng() * 0.95;
    nearMoteSeed[i * 3 + 1] = rng() * Math.PI * 2;
    nearMoteSeed[i * 3 + 2] = 0.5 + rng() * 0.8;
  }
  const nearMoteGeo = new THREE.BufferGeometry();
  nearMoteGeo.setAttribute('position', new THREE.BufferAttribute(nearMotePos, 3));
  const nearMoteMat = new THREE.PointsMaterial({
    map: textures.glowTex,
    color: 0x6ec8ff,
    size: 0.42,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const nearMotePoints = new THREE.Points(nearMoteGeo, nearMoteMat);
  nearMotePoints.frustumCulled = false;
  scene.add(nearMotePoints);

  // Drifting low-altitude realm-tinted mist veils
  const mistGeo = new THREE.PlaneGeometry(58, 58);
  mistGeo.rotateX(-Math.PI / 2);
  const mistLayers = [];
  for (let i = 0; i < 6; i++) {
    const mMat = new THREE.MeshBasicMaterial({
      map: textures.glowTex,
      color: 0x2898d8,
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mm = new THREE.Mesh(mistGeo, mMat);
    mm.position.set((rng() - 0.5) * 90, -9.5 + (i % 3) * 1.4, (rng() - 0.5) * 90);
    scene.add(mm);
    mistLayers.push({ mesh: mm, mat: mMat, speedX: 0.4 + rng() * 0.45, speedZ: (rng() - 0.5) * 0.3, phase: rng() * Math.PI * 2 });
  }

  const heightMist = createHeightMistBand({ baseY: -11.8, colorHex: REALMS[0].shaftColor });
  scene.add(heightMist.group);

  const macroSanctuary = buildMacroCanopySanctuary(macroLeafGroup, pbrTextures, rng);
  const macroPortal = buildRealmPortal(macroLeafGroup, [0, 12.0, -56], 0x28e5ff, textures.glowTex);

  function spawnCausticRing(pos, normal, maxRadius, colorHex = 0x45eeff) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.copy(pos).addScaledVector(normal, 0.08);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    mesh.scale.setScalar(0.35);
    scene.add(mesh);
    causticRings.push({ mesh, mat, age: 0, life: 1.35, maxRadius });
  }

  let plipTimer = 0;
  let flightClustersVisible = true;
  let weatherMode = 'rain';
  const weatherCur = { rainOp: 0.22, sporeOp: 0.32, sporeSize: 0.62, shaftMul: 1.0, plipMul: 1.0 };
  const weatherTargets = {
    rain: { rainOp: 0.22, sporeOp: 0.32, sporeSize: 0.60, shaftMul: 1.0, plipMul: 1.0 },
    spores: { rainOp: 0.0, sporeOp: 0.68, sporeSize: 0.92, shaftMul: 1.15, plipMul: 0.0 },
    moonlight: { rainOp: 0.03, sporeOp: 0.40, sporeSize: 0.68, shaftMul: 1.65, plipMul: 0.15 },
  };

  let albumTintEnabled = true;
  try {
    if (typeof localStorage !== 'undefined') {
      const rawTint = localStorage.getItem(ALBUM_TINT_KEY);
      if (rawTint === '0' || rawTint === 'false') albumTintEnabled = false;
    }
  } catch (_) { /* ignore */ }
  let albumTintActive = false;
  let albumTintWeight = 0;
  let albumTintDirty = false;
  const albumTintTarget = new THREE.Color(0x5ceeff);
  const albumTintCur = new THREE.Color(0x5ceeff);
  const baseRealmColors = {
    moon: new THREE.Color(REALMS[0].moonColor),
    hemi: new THREE.Color(REALMS[0].hemiTop),
    shaft: new THREE.Color(REALMS[0].shaftColor),
    spore: new THREE.Color(REALMS[0].shaftColor).lerp(new THREE.Color(0xffffff), 0.35),
  };
  const _whiteCol = new THREE.Color(0xffffff);
  const _tmpCol = new THREE.Color();

  function setAlbumTint(hexOrNull) {
    if (typeof hexOrNull === 'number' && Number.isFinite(hexOrNull)) {
      albumTintTarget.setHex(hexOrNull);
      if (!albumTintActive) albumTintCur.copy(albumTintTarget);
      albumTintActive = true;
    } else {
      albumTintActive = false;
    }
  }

  function setAlbumTintEnabled(flag) {
    albumTintEnabled = Boolean(flag);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ALBUM_TINT_KEY, albumTintEnabled ? '1' : '0');
      }
    } catch (_) { /* ignore */ }
  }

  function isAlbumTintEnabled() {
    return albumTintEnabled;
  }

  // Lazy-cached multi-realm container
  const realmCache = {
    macro_leaf: {
      group: macroLeafGroup,
      clusters,
      allDrops,
      dropSurfaces: leafMeshes,
      portal: macroPortal,
      awakenedCount: 0,
      update: (dt, t, playerPos, spectrum = null) => {
        macroSky.update(dt, t, spectrum);
        macroSanctuary.update(dt, t, spectrum);
        macroPortal.update(dt, t);
        if (macroFerns) macroFerns.update(t, playerPos);
        for (const lf of canopyLeaves) {
          let gust = 0;
          if (playerPos && lf.mesh.position.distanceToSquared(playerPos) < 280) {
            gust = 0.045 * Math.sin(t * 2.4 + lf.phase);
          }
          lf.mesh.rotation.x = lf.baseRotX + 0.025 * Math.sin(t * 0.55 + lf.phase) + gust;
          lf.mesh.rotation.z = lf.baseRotZ + 0.02 * Math.cos(t * 0.42 + lf.phase) + gust * 0.6;
        }
      },
      interact: (dt, _t, playerPos, playerVel, audio, stardust, worldApi, opts = {}) => {
        for (const d of allDrops) {
          if (d.instCooldown > 0) d.instCooldown = Math.max(0, d.instCooldown - dt);
        }
        if (opts.perched || !playerPos) return null;
        const spd = playerVel ? playerVel.length() : 0;
        if (spd < 1.2) return null;
        for (const d of allDrops) {
          if (d.instCooldown > 0) continue;
          if (d.pos.distanceToSquared(playerPos) < 12.96) {
            d.instCooldown = 2.2;
            d.jiggleAmp = Math.max(d.jiggleAmp || 0, 0.28);
            d.jiggleTime = 0;
            if (worldApi && typeof worldApi.spawnCausticRing === 'function') {
              worldApi.spawnCausticRing(d.pos, new THREE.Vector3(0, 1, 0), 3.8, 0x62f4ff);
            }
            if (stardust && typeof stardust.emit === 'function') {
              for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2;
                stardust.emit(
                  new THREE.Vector3(d.pos.x + Math.cos(a) * 0.55, d.pos.y - 0.15, d.pos.z + Math.sin(a) * 0.55),
                  new THREE.Vector3(Math.cos(a) * 0.9, -2.2 - Math.random() * 1.4, Math.sin(a) * 0.9),
                  0x66f6ff,
                  1.05,
                  1,
                );
              }
            }
            if (audio) {
              const noteIdx = typeof d.noteIdx === 'number' ? d.noteIdx : (d.id || 0);
              if (typeof audio.playInstrument === 'function') {
                audio.playInstrument('kalimba', d.pos, noteIdx, { vel: 0.78 });
                audio.playInstrument('kalimba', d.pos, noteIdx + 2, { vel: 0.56, delay: 0.14 });
              } else if (typeof audio.chime === 'function') {
                const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25];
                audio.chime(d.pos, sc[noteIdx % sc.length], 0.45);
              }
            }
            return { type: 'kalimba_dew', message: '♪ 露叶滴鸣 · 雨滴卡林巴清音涟漪' };
          }
        }
        return null;
      },
    },
  };
  let activeRealm = realmCache.macro_leaf;

  function ensureRealmBuilt(realmId) {
    const meta = REALMS.find((r) => r.id === realmId) || REALMS[0];
    if (!realmCache[meta.id]) {
      const g = new THREE.Group();
      g.visible = meta.id === activeRealmId;
      scene.add(g);
      let built;
      if (meta.id === 'deep_forest') {
        built = buildDeepForestRealm(g, pbrTextures, mulberry32(101), assetRegistry);
      } else if (meta.id === 'biolum_ocean') {
        built = buildBiolumOceanRealm(g, pbrTextures, mulberry32(202), assetRegistry);
      } else {
        built = buildStarlitRuinsRealm(g, pbrTextures, mulberry32(303), assetRegistry);
      }
      realmCache[meta.id] = {
        group: g,
        clusters: built.clusters,
        allDrops: built.allDrops,
        dropSurfaces: built.dropSurfaces,
        portal: built.portal,
        awakenedCount: 0,
        update: built.update,
        interact: built.interact || null,
      };
    }
    return meta;
  }

  const uploadedTextures = new WeakSet();
  function uploadTextureOnce(tex) {
    if (!tex || !renderer || typeof renderer.initTexture !== 'function' || uploadedTextures.has(tex)) return;
    uploadedTextures.add(tex);
    try {
      renderer.initTexture(tex);
    } catch (_) { /* ignore texture pre-upload errors */ }
  }
  function uploadGroupTextures(root) {
    if (!root || !renderer || typeof renderer.initTexture !== 'function') return;
    const mapKeys = ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap'];
    root.traverse((obj) => {
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const m of mats) {
        if (!m) continue;
        for (const k of mapKeys) {
          if (m[k]) uploadTextureOnce(m[k]);
        }
      }
    });
  }

  let warmupRT = null;
  let lastCompileCamera = null;
  const warmupCamera = new THREE.PerspectiveCamera(68, 16 / 9, 0.12, 260);
  const pendingGlbWarmTimers = new Map();
  function getWarmupRT() {
    if (!warmupRT) {
      warmupRT = new THREE.WebGLRenderTarget(16, 16);
    }
    return warmupRT;
  }

  function prewarmRealm(realmId, compileCamera = null, phase = 'all') {
    if (compileCamera) lastCompileCamera = compileCamera;
    const doBuild = phase === 'all' || phase === 'build';
    const doGpu = phase === 'all' || phase === 'gpu';
    const meta = ensureRealmBuilt(realmId);
    if ((doBuild || !envCache[meta.id]) && !envCache[meta.id]) {
      const eq = makeNightEnvEquirect(meta);
      const rt = pmrem.fromEquirectangular(eq);
      eq.dispose();
      pmremTargets[meta.id] = rt;
      envCache[meta.id] = rt.texture;
    }
    const entry = realmCache[meta.id];
    const camSrc = compileCamera || lastCompileCamera;
    if (doGpu) {
      uploadTextureOnce(pbrTextures.skies[meta.id]);
      uploadTextureOnce(pbrTextures.waterNormal);
      if (entry && entry.group) uploadGroupTextures(entry.group);
      if (camSrc && renderer && entry && entry.group) {
        const sp = Array.isArray(meta.spawn) ? meta.spawn : [0, 6.2, 10];
        warmupCamera.fov = camSrc.fov || 68;
        warmupCamera.aspect = camSrc.aspect || (16 / 9);
        warmupCamera.near = camSrc.near || 0.12;
        warmupCamera.far = camSrc.far || 260;
        warmupCamera.position.set(sp[0], sp[1], sp[2]);
        warmupCamera.rotation.order = 'YXZ';
        warmupCamera.rotation.set(-0.18, 0, 0);
        warmupCamera.updateProjectionMatrix();
        warmupCamera.updateMatrixWorld(true);

        const prevEntryVis = entry.group.visible;
        const prevActiveVis = activeRealm ? activeRealm.group.visible : false;
        const prevSkyMap = skyDomeMat.map;
        const prevEnv = scene.environment;
        const canOffscreen = typeof renderer.setRenderTarget === 'function'
          && typeof renderer.getRenderTarget === 'function'
          && typeof renderer.render === 'function';
        const prevRT = canOffscreen ? renderer.getRenderTarget() : null;
        try {
          if (activeRealm && activeRealm !== entry) {
            activeRealm.group.visible = false;
          }
          entry.group.visible = true;
          if (pbrTextures.skies[meta.id]) skyDomeMat.map = pbrTextures.skies[meta.id];
          if (envCache[meta.id]) scene.environment = envCache[meta.id];
          if (typeof renderer.compile === 'function') {
            renderer.compile(scene, warmupCamera);
          }
          if (canOffscreen) {
            renderer.setRenderTarget(getWarmupRT());
            renderer.render(scene, warmupCamera);
          }
        } catch (_) { /* ignore shader or offscreen warmup errors */ } finally {
          if (canOffscreen) {
            try { renderer.setRenderTarget(prevRT); } catch (_) { /* ignore */ }
          }
          entry.group.visible = prevEntryVis;
          if (activeRealm && activeRealm !== entry) {
            activeRealm.group.visible = prevActiveVis;
          }
          skyDomeMat.map = prevSkyMap;
          scene.environment = prevEnv;
        }
      }
    }
    return meta;
  }

  function setRealm(realmId) {
    const meta = ensureRealmBuilt(realmId);
    if (activeRealm) {
      activeRealm.group.visible = false;
    }
    activeRealmId = meta.id;
    activeRealm = realmCache[meta.id];
    activeRealm.group.visible = true;

    applyRealmEnv(meta);
    const prevSkyMap = skyDomeMat.map;
    const nextSkyMap = pbrTextures.skies[meta.id] || null;
    skyDomeMat.map = nextSkyMap;
    if (Boolean(prevSkyMap) !== Boolean(nextSkyMap)) {
      skyDomeMat.needsUpdate = true;
    }
    scene.background.setHex(meta.sky);
    scene.fog.color.setHex(meta.fog);
    scene.fog.density = meta.fogDensity;
    hemi.color.setHex(meta.hemiTop);
    moon.color.setHex(meta.moonColor);
    baseRealmColors.moon.setHex(meta.moonColor);
    baseRealmColors.hemi.setHex(meta.hemiTop);
    baseRealmColors.shaft.setHex(meta.shaftColor);
    baseRealmColors.spore.setHex(meta.shaftColor).lerp(_whiteCol, 0.35);
    for (const sh of shafts) {
      sh.mat.uniforms.uColor.value.setHex(meta.shaftColor);
    }
    for (const ml of mistLayers) {
      ml.mat.color.setHex(meta.shaftColor);
    }
    nearMoteMat.color.setHex(meta.moonColor);
    sporeMat.color.copy(baseRealmColors.spore);
    heightMist.setColor(meta.shaftColor);
    const mistBaseYMap = {
      macro_leaf: -11.8,
      deep_forest: -12.0,
      biolum_ocean: -12.8,
      starlit_ruins: -10.2,
    };
    heightMist.setBaseY(mistBaseYMap[meta.id] ?? -11.8);
    return meta;
  }

  function getWaterSurfaceY(x, z) {
    if (activeRealmId === 'starlit_ruins') return -10.0;
    if (activeRealmId === 'deep_forest') {
      const streamCenter = Math.sin(z * 0.04) * 8;
      if (Math.abs(x - streamCenter) < 9.5) return -11.55;
    }
    return null;
  }

  function setShadowsEnabled(enabled) {
    moon.castShadow = Boolean(enabled);
  }

  function setFlightClustersVisible(visible) {
    flightClustersVisible = visible;
    for (const d of activeRealm.allDrops) {
      d.mesh.visible = visible;
      d.halo.visible = visible;
    }
    for (const cl of activeRealm.clusters) {
      cl.pingMesh.visible = visible;
      if (!visible) {
        cl.light.intensity = 0;
      } else if (cl.awakened) {
        cl.light.intensity = cl.lightTarget;
      }
    }
  }

  function setWeather(mode) {
    if (weatherTargets[mode]) {
      weatherMode = mode;
    }
  }

  function awakenDrop(drop, audio, stardust, onClusterAwaken, silentCascade = false) {
    if (!drop.awakened) {
      drop.awakened = true;
      drop.awakenedAt = performance.now() * 0.001;
      drop.mat.emissiveIntensity = 1.25;
      drop.haloMat.opacity = 0.34;
      if (stardust) {
        stardust.burst(drop.pos, drop.isClusterHero ? 22 : 12, drop.isClusterHero ? 5.0 : 3.5);
      }
      spawnCausticRing(drop.pos, drop.normal, drop.radius * 5.2);
      if (audio) {
        const sc = audio.scale;
        const freq = sc[drop.noteIdx % sc.length];
        audio.chime(drop.pos, freq, drop.isClusterHero ? 1.0 : 0.72);
      }
    }
    drop.jiggleAmp = 0.28;
    drop.jiggleTime = 0;

    if (!silentCascade) {
      const cl = activeRealm.clusters[drop.clusterId];
      if (cl && !cl.awakened) {
        const count = cl.drops.reduce((acc, d) => acc + (d.awakened ? 1 : 0), 0);
        if (drop.isClusterHero || count >= 3) {
          cl.awakened = true;
          cl.lightTarget = cl.isHero ? 3.2 : 2.6;
          activeRealm.awakenedCount += 1;
          let delayIdx = 1;
          for (const sib of cl.drops) {
            if (!sib.awakened) {
              const d = sib;
              setTimeout(() => awakenDrop(d, audio, stardust, onClusterAwaken, true), delayIdx * 120);
              delayIdx += 1;
            }
          }
          if (onClusterAwaken) onClusterAwaken(cl, activeRealm.awakenedCount);
        }
      }
    }
  }

  function triggerSonarPing() {
    for (const cl of activeRealm.clusters) {
      if (!cl.awakened) {
        cl.pingTimer = 2.4;
      }
    }
  }

  function getNearestUnawakenedCluster(pos) {
    let best = null;
    let bestDist = Infinity;
    for (const cl of activeRealm.clusters) {
      if (cl.awakened) continue;
      const d = cl.center.distanceTo(pos);
      if (d < bestDist) {
        bestDist = d;
        best = cl;
      }
    }
    return best;
  }

  // Shared 2-light cluster pool across all realms (replaces 9 per-cluster PointLights per realm)
  const clusterLightPool = [];
  for (let i = 0; i < 2; i++) {
    const pl = new THREE.PointLight(0x1ce6ff, 0, 26, 1.5);
    scene.add(pl);
    clusterLightPool.push(pl);
  }

  function update(dt, t, playerPos, audio, spectrum = null) {
    skyDome.position.set(playerPos.x, 0, playerPos.z);
    const chorus = spectrum ? Math.max(0, Math.min(1, spectrum.chorusLevel || 0)) : 0;
    const isForestRealm = activeRealmId === 'macro_leaf' || activeRealmId === 'deep_forest';
    if (auroraEnabled) {
      auroraMesh.visible = true;
      auroraMesh.position.set(playerPos.x, 56, playerPos.z - 22);
      auroraMat.uniforms.uTime.value = t;
      const phase = 0.5 + 0.5 * Math.sin(t * 0.085);
      _aurCycleA.copy(baseRealmColors.shaft).lerp(_aurViolet, phase * 0.38 + chorus * 0.16);
      _aurCycleB.copy(baseRealmColors.moon).lerp(_aurMint, (1.0 - phase) * 0.45 + chorus * 0.18);
      if (albumTintWeight > 0.002) {
        _aurCycleA.lerp(albumTintCur, albumTintWeight * 0.55);
        _aurCycleB.lerp(albumTintCur, albumTintWeight * 0.42);
      }
      auroraMat.uniforms.uColorA.value.copy(_aurCycleA);
      auroraMat.uniforms.uColorB.value.copy(_aurCycleB);
      const specBass = spectrum ? spectrum.bass : 0;
      const specHigh = spectrum ? spectrum.high : 0;
      const specBeat = spectrum ? spectrum.beatPulse : 0;
      auroraMat.uniforms.uWaveAmp.value = 1.0 + chorus * (isForestRealm ? 1.45 : 0.75) + specBeat * 0.25;
      auroraMat.uniforms.uIntensity.value = (
        0.18 +
        0.06 * Math.sin(t * 0.14) +
        specBass * 0.12 +
        specHigh * 0.06 +
        specBeat * 0.08 +
        chorus * (isForestRealm ? 0.30 : 0.14)
      ) * weatherCur.shaftMul;
    } else {
      auroraMesh.visible = false;
    }
    const progress = flightClustersVisible ? (activeRealm.awakenedCount / activeRealm.clusters.length) : 0.25;
    const bass = spectrum ? spectrum.bass : 0;
    const mid = spectrum ? spectrum.mid : 0;
    const high = spectrum ? spectrum.high : 0;
    const beatPulse = spectrum ? spectrum.beatPulse : 0;

    // Smoothly blend sanctuary atmosphere toward active album cover dominant color (when enabled)
    const targetTintW = (albumTintEnabled && albumTintActive) ? 1.0 : 0.0;
    albumTintWeight += (targetTintW - albumTintWeight) * Math.min(1, dt * 0.85);
    albumTintCur.lerp(albumTintTarget, Math.min(1, dt * 1.4));
    if (albumTintWeight > 0.002 || albumTintDirty) {
      const w = albumTintWeight > 0.002 ? albumTintWeight : 0;
      albumTintDirty = w > 0;
      moon.color.copy(baseRealmColors.moon).lerp(albumTintCur, w * 0.56);
      hemi.color.copy(baseRealmColors.hemi).lerp(albumTintCur, w * 0.38);
      _tmpCol.copy(baseRealmColors.shaft).lerp(albumTintCur, w * 0.65);
      for (const sh of shafts) sh.mat.uniforms.uColor.value.copy(_tmpCol);
      for (const ml of mistLayers) ml.mat.color.copy(_tmpCol);
      heightMist.setColor(_tmpCol);
      nearMoteMat.color.copy(baseRealmColors.moon).lerp(albumTintCur, w * 0.72);
      sporeMat.color.copy(baseRealmColors.spore).lerp(albumTintCur, w * 0.62);
    }

    const wt = weatherTargets[weatherMode];
    const wLerp = Math.min(1, dt * 2.2);
    weatherCur.rainOp += (wt.rainOp - weatherCur.rainOp) * wLerp;
    weatherCur.sporeOp += (wt.sporeOp - weatherCur.sporeOp) * wLerp;
    weatherCur.sporeSize += (wt.sporeSize - weatherCur.sporeSize) * wLerp;
    weatherCur.shaftMul += (wt.shaftMul - weatherCur.shaftMul) * wLerp;
    weatherCur.plipMul += (wt.plipMul - weatherCur.plipMul) * wLerp;

    macroWindUniforms.uWindTime.value = t;
    if (activeRealm.update) {
      activeRealm.update(dt, t, playerPos, spectrum);
    }
    assetRegistry.updateDynamicBatches(activeRealm.group);
    heightMist.update(dt, t, playerPos, weatherCur.shaftMul);

    if (flightClustersVisible) {
      for (const d of activeRealm.allDrops) {
        if (d.jiggleAmp > 0.002) {
          d.jiggleTime += dt;
          const decay = Math.exp(-d.jiggleTime * 6.0);
          const osc = Math.sin(d.jiggleTime * 34.0) * d.jiggleAmp * decay;
          d.mesh.scale.set(d.radius * (1 + osc), d.radius * 0.62 * (1 - osc * 0.8), d.radius * (1 + osc));
          if (decay < 0.01) {
            d.jiggleAmp = 0;
            d.mesh.scale.set(d.radius, d.radius * 0.62, d.radius);
          }
        }
        if (d.awakened) {
          const pulse = 0.86 + 0.14 * Math.sin(t * 2.6 + d.id * 0.8) + mid * 0.34;
          d.mat.emissiveIntensity = 1.18 * pulse;
          d.haloMat.opacity = Math.min(0.65, 0.32 * pulse);
        }
      }

      let bestCl0 = null;
      let bestCl1 = null;
      let bestD0 = Infinity;
      let bestD1 = Infinity;
      for (const cl of activeRealm.clusters) {
        cl.light.intensity += (cl.lightTarget - cl.light.intensity) * Math.min(1, dt * 3.0);
        if (cl.light.intensity > 0.02) {
          const d2 = playerPos ? cl.center.distanceToSquared(playerPos) : cl.id;
          if (d2 < bestD0) {
            bestD1 = bestD0; bestCl1 = bestCl0;
            bestD0 = d2; bestCl0 = cl;
          } else if (d2 < bestD1) {
            bestD1 = d2; bestCl1 = cl;
          }
        }
        if (cl.pingTimer > 0 && !cl.awakened) {
          cl.pingTimer = Math.max(0, cl.pingTimer - dt);
          const u = 1.0 - cl.pingTimer / 2.4;
          cl.pingMat.opacity = Math.sin(u * Math.PI) * 0.85;
          cl.pingMesh.scale.setScalar(1.0 + u * 2.6);
        } else {
          cl.pingMat.opacity = 0;
        }
      }
      const pickedCls = [bestCl0, bestCl1];
      for (let i = 0; i < clusterLightPool.length; i++) {
        const pl = clusterLightPool[i];
        const cl = pickedCls[i];
        if (cl) {
          pl.position.copy(cl.light.position);
          pl.color.copy(cl.light.color);
          pl.intensity = cl.light.intensity;
        } else {
          pl.intensity = 0;
        }
      }
    }

    // Caustic rings
    for (let i = causticRings.length - 1; i >= 0; i--) {
      const cr = causticRings[i];
      cr.age += dt;
      if (cr.age >= cr.life) {
        scene.remove(cr.mesh);
        cr.mat.dispose();
        causticRings.splice(i, 1);
        continue;
      }
      const u = cr.age / cr.life;
      const s = 0.35 + (cr.maxRadius - 0.35) * (1 - Math.pow(1 - u, 2.2));
      cr.mesh.scale.setScalar(s);
      cr.mat.opacity = 0.48 * Math.pow(1 - u, 1.5);
    }

    // Moonlight shafts breathing + weather & FFT bass resonance
    const shaftFft = 1.0 + bass * 0.55 + beatPulse * 0.30;
    for (const sh of shafts) {
      const breath = 0.82 + 0.18 * Math.sin(t * 0.45 + sh.phase);
      sh.mat.uniforms.uIntensity.value = sh.baseInt * breath * (1.0 + 0.9 * progress) * weatherCur.shaftMul * shaftFft;
    }

    // Drifting low-altitude realm mist veils wrapping smoothly around player
    const px = playerPos.x, py = playerPos.y, pz = playerPos.z;
    for (const ml of mistLayers) {
      ml.mesh.position.x += ml.speedX * dt;
      ml.mesh.position.z += ml.speedZ * dt;
      if (ml.mesh.position.x - px > 54) ml.mesh.position.x -= 108;
      else if (ml.mesh.position.x - px < -54) ml.mesh.position.x += 108;
      if (ml.mesh.position.z - pz > 54) ml.mesh.position.z -= 108;
      else if (ml.mesh.position.z - pz < -54) ml.mesh.position.z += 108;
      ml.mat.opacity = (0.055 + 0.02 * Math.sin(t * 0.35 + ml.phase)) * (0.8 + 0.3 * weatherCur.shaftMul);
    }

    // Rain centered around player
    rainMat.opacity = weatherCur.rainOp;
    rainLines.visible = weatherCur.rainOp > 0.008;
    if (rainLines.visible) {
      const rArr = rainGeo.attributes.position.array;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const idx = i * 6;
        const dy = rainSpeed[i] * dt;
        rArr[idx + 1] -= dy;
        rArr[idx + 4] -= dy;
        if (rArr[idx + 1] < py - 30) {
          const len = rArr[idx + 4] - rArr[idx + 1];
          rArr[idx] = px + (rng() - 0.5) * 90;
          rArr[idx + 2] = pz + (rng() - 0.5) * 90;
          rArr[idx + 1] = py + 30;
          rArr[idx + 3] = rArr[idx];
          rArr[idx + 5] = rArr[idx + 2];
          rArr[idx + 4] = rArr[idx + 1] + len;
        }
        if (Math.abs(rArr[idx] - px) > 46) {
          rArr[idx] += (rArr[idx] < px ? 90 : -90);
          rArr[idx + 3] = rArr[idx];
        }
        if (Math.abs(rArr[idx + 2] - pz) > 46) {
          rArr[idx + 2] += (rArr[idx + 2] < pz ? 90 : -90);
          rArr[idx + 5] = rArr[idx + 2];
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Occasional spatial raindrop plip
    if (audio && audio.ready && weatherCur.plipMul > 0.05) {
      plipTimer -= dt;
      if (plipTimer <= 0) {
        plipTimer = 0.25 + rng() * 0.55;
        const plipPos = new THREE.Vector3(px + (rng() - 0.5) * 26, py + (rng() - 0.5) * 8, pz + (rng() - 0.5) * 26);
        audio.plip(plipPos, (0.35 + rng() * 0.45) * weatherCur.plipMul);
      }
    }

    // Rising bioluminescent spores continuously wrapping around playerPos (amplifies into billowing firefly sea during chorus)
    const sporeClimbMul = 1.0 + 0.9 * progress + chorus * (isForestRealm ? 1.65 : 0.75) + beatPulse * 0.35;
    const sporeSwirlMul = 0.45 + chorus * (isForestRealm ? 1.15 : 0.45);
    const sArr = sporeGeo.attributes.position.array;
    for (let i = 0; i < SPORE_COUNT; i++) {
      const idx = i * 3;
      const spd = sporeSeed[idx] * sporeClimbMul;
      const ph = sporeSeed[idx + 1];
      sArr[idx] += Math.sin(t * 0.8 + ph) * sporeSwirlMul * dt;
      sArr[idx + 1] += spd * dt;
      sArr[idx + 2] += Math.cos(t * 0.7 + ph) * sporeSwirlMul * dt;
      if (sArr[idx] - px > 42) sArr[idx] -= 84;
      else if (sArr[idx] - px < -42) sArr[idx] += 84;
      if (sArr[idx + 2] - pz > 42) sArr[idx + 2] -= 84;
      else if (sArr[idx + 2] - pz < -42) sArr[idx + 2] += 84;
      if (sArr[idx + 1] > py + 26) {
        sArr[idx + 1] = py - 18;
        sArr[idx] = px + (rng() - 0.5) * 84;
        sArr[idx + 2] = pz + (rng() - 0.5) * 84;
      } else if (sArr[idx + 1] < py - 18) {
        sArr[idx + 1] += 44;
      }
    }
    sporeGeo.attributes.position.needsUpdate = true;
    sporeMat.opacity = Math.min(1.0, weatherCur.sporeOp + 0.25 * progress + chorus * (isForestRealm ? 0.38 : 0.16) + beatPulse * 0.08);
    sporeMat.size = weatherCur.sporeSize + 0.25 * progress + chorus * (isForestRealm ? 0.36 : 0.14);

    // Foreground bokeh motes wrapping tightly around playerPos
    const mArr = nearMoteGeo.attributes.position.array;
    const moteClimbMul = 0.55 + chorus * (isForestRealm ? 0.85 : 0.35);
    for (let i = 0; i < NEAR_MOTE_COUNT; i++) {
      const idx = i * 3;
      const spd = nearMoteSeed[idx];
      const ph = nearMoteSeed[idx + 1];
      mArr[idx] += Math.sin(t * 0.9 + ph) * (0.35 + chorus * 0.45) * dt;
      mArr[idx + 1] += spd * moteClimbMul * dt;
      mArr[idx + 2] += Math.cos(t * 0.85 + ph) * (0.35 + chorus * 0.45) * dt;
      if (mArr[idx] - px > 20) mArr[idx] -= 40;
      else if (mArr[idx] - px < -20) mArr[idx] += 40;
      if (mArr[idx + 2] - pz > 20) mArr[idx + 2] -= 40;
      else if (mArr[idx + 2] - pz < -20) mArr[idx + 2] += 40;
      if (mArr[idx + 1] - py > 11) mArr[idx + 1] -= 22;
      else if (mArr[idx + 1] - py < -11) mArr[idx + 1] += 22;
    }
    nearMoteGeo.attributes.position.needsUpdate = true;
    nearMoteMat.opacity = Math.min(0.95, 0.44 + high * 0.42 + beatPulse * 0.14 + chorus * (isForestRealm ? 0.22 : 0.10));
    nearMoteMat.size = 0.42 + high * 0.18 + chorus * (isForestRealm ? 0.16 : 0.06);
  }

  function reset() {
    activeRealm.awakenedCount = 0;
    for (const cl of activeRealm.clusters) {
      cl.awakened = false;
      cl.lightTarget = 0;
      cl.light.intensity = 0;
      cl.pingTimer = 0;
      cl.pingMat.opacity = 0;
    }
    for (const d of activeRealm.allDrops) {
      d.awakened = false;
      d.awakenedAt = -1;
      d.mat.emissiveIntensity = 0.28;
      d.haloMat.opacity = 0.24;
      d.jiggleAmp = 0;
      d.mesh.scale.set(d.radius, d.radius * 0.62, d.radius);
    }
  }

  function stepRealmInteractions(dt, t, playerPos, playerVel, audio, stardust, opts = {}) {
    if (activeRealm && typeof activeRealm.interact === 'function') {
      return activeRealm.interact(dt, t, playerPos, playerVel, audio, stardust, apiRef, opts);
    }
    return null;
  }

  if (typeof assetRegistry.setOnBatchRebuilt === 'function') {
    assetRegistry.setOnBatchRebuilt((batchRoot) => {
      if (!batchRoot) return;
      for (const [rId, entry] of Object.entries(realmCache)) {
        if (entry && entry.group === batchRoot && rId !== activeRealmId) {
          if (pendingGlbWarmTimers.has(rId)) {
            clearTimeout(pendingGlbWarmTimers.get(rId));
          }
          pendingGlbWarmTimers.set(rId, setTimeout(() => {
            pendingGlbWarmTimers.delete(rId);
            if (rId !== activeRealmId) {
              prewarmRealm(rId, lastCompileCamera || warmupCamera, 'gpu');
            }
          }, 80));
          break;
        }
      }
    });
  }

  void assetRegistry.loadAllAvailable();

  const apiRef = {
    get activeRealmId() { return activeRealmId; },
    get clusters() { return activeRealm.clusters; },
    get allDrops() { return activeRealm.allDrops; },
    get leafMeshes() { return activeRealm.dropSurfaces; },
    assetRegistry,
    heroLeafMesh,
    heroLeafGroup,
    heroLeafCfg,
    get awakenedCount() { return activeRealm.awakenedCount; },
    get totalClusters() { return activeRealm.clusters.length; },
    get activePortal() { return activeRealm.portal || null; },
    setRealm,
    prewarmRealm,
    awakenDrop,
    spawnCausticRing,
    triggerSonarPing,
    getNearestUnawakenedCluster,
    getWaterSurfaceY,
    stepRealmInteractions,
    setFlightClustersVisible,
    setWeather,
    setAlbumTint,
    setAlbumTintEnabled,
    isAlbumTintEnabled,
    setAuroraSkyEnabled,
    isAuroraSkyEnabled,
    setShadowsEnabled,
    setWaterReflectionStride,
    update,
    reset,
  };
  return apiRef;
}
