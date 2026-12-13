import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { createDewMaterial } from './textures.js';
import {
  buildBasaltCliffGeometry,
  buildBiolumFishGeometry,
  buildCrystalClusterGeometry,
  buildGnarledTreeParts,
  buildMossBoulderGeometry,
  buildMushroomGillsGeometry,
  buildOrganicLotusParts,
  buildRuinColonnadeGeometry,
  buildSculptedKelpGeometry,
  buildSculptedMushroomParts,
  buildSeaAnemoneGeometry,
  buildSegmentedArchwayGeometry,
  buildStaghornCoralGeometry,
  buildStarLanternPillarGeometry,
  buildStarObeliskGeometry,
} from './procedural_assets.js';
import {
  patchBiolumSssMaterial,
  patchUnderwaterCausticsMaterial,
  patchWindSwayMaterial,
} from './shaders_fx.js';
import {
  buildAbyssalMantaLandmark,
  buildCelestialOrreryLandmark,
  buildMoonHaloAndMeteors,
  buildMotherTreeLandmark,
} from './landmarks.js';

export const REALMS = [
  {
    id: 'macro_leaf',
    name: '暗夜露叶林',
    en: 'MACRO NOCTURNE',
    sky: 0x02060c,
    fog: 0x02070f,
    fogDensity: 0.0096,
    hemiTop: 0x1a4a6e,
    moonColor: 0x6ec8ff,
    shaftColor: 0x2898d8,
    defaultWeather: 'rain',
    defaultMood: 0,
    spawn: [0, 6.2, 10],
  },
  {
    id: 'deep_forest',
    name: '幽光古深林',
    en: 'BIOLUMINESCENT WOODS',
    sky: 0x020b09,
    fog: 0x020e0b,
    fogDensity: 0.0102,
    hemiTop: 0x165e4c,
    moonColor: 0x52e0b8,
    shaftColor: 0x1fb890,
    defaultWeather: 'spores',
    defaultMood: 3,
    spawn: [0, 7.5, 16],
  },
  {
    id: 'biolum_ocean',
    name: '荧光深海',
    en: 'ABYSSAL LUMINESCENCE',
    sky: 0x010816,
    fog: 0x010a1a,
    fogDensity: 0.0108,
    hemiTop: 0x12487a,
    moonColor: 0x3ec8ff,
    shaftColor: 0x1ca4e8,
    defaultWeather: 'moonlight',
    defaultMood: 1,
    spawn: [0, 8.0, 18],
  },
  {
    id: 'starlit_ruins',
    name: '星河水晶谷',
    en: 'STARLIT CRYSTAL LAKE',
    sky: 0x040412,
    fog: 0x050516,
    fogDensity: 0.0072,
    hemiTop: 0x342c78,
    moonColor: 0x9aa8ff,
    shaftColor: 0x5b6ef5,
    defaultWeather: 'moonlight',
    defaultMood: 2,
    spawn: [0, 8.5, 20],
  },
];

const sharedDropGeo = new THREE.SphereGeometry(1, 20, 14);
const sharedPingGeo = new THREE.RingGeometry(1.4, 2.1, 32);

/** Organically displace vertices of rocks, outcrops, and floating crags using 3D trig-fBm noise. */
export function displaceRockGeometry(geo, amp = 0.25, freq = 1.6, seed = 1.0) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * freq + seed) * Math.cos(y * freq * 1.13 + seed * 1.7) * Math.sin(z * freq * 0.91 - seed);
    const n2 = Math.sin(x * freq * 2.3 + y * freq * 1.9 + seed * 2.3) * 0.45;
    const n3 = Math.cos(z * freq * 3.1 - x * freq * 2.1 + seed * 0.7) * 0.22;
    const d = 1.0 + amp * (n1 + n2 + n3);
    pos.setXYZ(i, x * d, y * d, z * d);
  }
  geo.computeVertexNormals();
  return geo;
}

let waterReflectionStride = 1;

/** Control planar Water reflection update frequency (1 = every frame, 2 = alternate frames). */
export function setWaterReflectionStride(stride) {
  waterReflectionStride = Math.max(1, Math.round(stride || 1));
}

/** Build real-time planar-reflective rippling nocturnal Water surface (NaN-safe shader). */
function createReflectiveWater(geometry, opts) {
  const water = new Water(geometry, {
    textureWidth: 256,
    textureHeight: 256,
    waterNormals: opts.waterNormals,
    sunDirection: opts.sunDirection,
    sunColor: opts.sunColor,
    waterColor: opts.waterColor,
    distortionScale: opts.distortionScale ?? 1.6,
    clipBias: 0.003,
    fog: true,
    alpha: 1.0,
  });
  water.material.uniforms.size.value = opts.size ?? 1.8;

  const rf0Val = (opts.rf0 ?? 0.12).toFixed(3);
  water.material.fragmentShader = water.material.fragmentShader
    .replace('pow( direction, shiny )', 'pow( max( 0.0001, direction ), shiny )')
    .replace('float theta = max( dot( eyeDirection, surfaceNormal ), 0.0 );', 'float theta = clamp( dot( eyeDirection, surfaceNormal ), 0.0, 0.9999 );')
    .replace('float rf0 = 0.02;', `float rf0 = ${rf0Val};`)
    .replace('pow( ( 1.0 - theta ), 5.0 )', 'pow( max( 0.0001, 1.0 - theta ), 5.0 )')
    .replace(
      'sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );',
      'sunLight( surfaceNormal, eyeDirection, 110.0, 0.75, 0.35, diffuseLight, specularLight );',
    );

  const baseOnBeforeRender = water.onBeforeRender;
  let reflFrame = 0;
  water.onBeforeRender = function (renderer, scene, camera, ...rest) {
    const shouldRender = waterReflectionStride <= 1 || (reflFrame % waterReflectionStride === 0);
    reflFrame += 1;
    if (shouldRender && baseOnBeforeRender) {
      baseOnBeforeRender.call(this, renderer, scene, camera, ...rest);
    }
  };
  return water;
}

let sharedAoTex = null;
function getContactAoTexture() {
  if (sharedAoTex) return sharedAoTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size * 2 - 1;
      const dy = (y + 0.5) / size * 2 - 1;
      const r = Math.hypot(dx, dy);
      const a = r >= 1 ? 0 : Math.pow(Math.max(0, 1 - r * r), 2.2);
      const idx = (y * size + x) * 4;
      data[idx] = 2;
      data[idx + 1] = 4;
      data[idx + 2] = 8;
      data[idx + 3] = Math.round(a * 175);
    }
  }
  sharedAoTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  sharedAoTex.needsUpdate = true;
  return sharedAoTex;
}

/** Single-draw-call InstancedMesh contact AO ground shadows for trees, rocks, coral & ruins. */
export function buildContactAoDecals(group, placements) {
  if (!placements || placements.length === 0) return null;
  const geo = new THREE.PlaneGeometry(2, 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactAoTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const inst = new THREE.InstancedMesh(geo, mat, placements.length);
  inst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < placements.length; i++) {
    const [x, y, z, rad, shade = 0.5] = placements[i];
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(rad, 1, rad);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    col.setRGB(shade, shade, shade);
    inst.setColorAt(i, col);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  group.add(inst);
  return inst;
}

/** 3-layer staggered parallax horizon ridge silhouettes melting softly into sky & mist. */
export function buildHorizonSilhouette(group, radius, baseY, maxHeight, colorHex, seed = 1.0) {
  const segs = 128;
  const layerSpecs = [
    { rMul: 0.94, hMul: 0.92, seedOff: 0.0, topAlpha: 0.92, mistMul: 0.30 },
    { rMul: 1.12, hMul: 1.48, seedOff: 2.4, topAlpha: 0.72, mistMul: 0.52 },
    { rMul: 1.34, hMul: 2.18, seedOff: 5.1, topAlpha: 0.48, mistMul: 0.76 },
  ];
  const baseCol = new THREE.Color(colorHex);
  const mistCol = baseCol.clone().lerp(new THREE.Color(0x1b3058), 0.32);
  const meshes = [];

  for (let li = 0; li < layerSpecs.length; li++) {
    const sp = layerSpecs[li];
    const r = radius * sp.rMul;
    const hMax = maxHeight * sp.hMul;
    const sd = seed + sp.seedOff;
    const geo = new THREE.CylinderGeometry(r, r, 1, segs, 1, true);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0) {
        const ang = Math.atan2(pos.getZ(i), pos.getX(i));
        const h = (
          0.48
          + 0.28 * Math.sin(ang * (4.0 + li) + sd)
          + 0.16 * Math.cos(ang * (11.0 + li * 2) + sd * 2.1)
          + 0.09 * Math.sin(ang * 23.0 + sd * 0.7)
          + 0.05 * Math.cos(ang * 39.0 - sd * 1.4)
        );
        pos.setY(i, baseY + hMax * Math.max(0.14, h));
      } else {
        pos.setY(i, baseY - 12);
      }
    }
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
      uniforms: {
        uBaseColor: { value: baseCol.clone() },
        uMistColor: { value: mistCol.clone() },
        uMistMix: { value: sp.mistMul },
        uAlpha: { value: sp.topAlpha },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uBaseColor;
        uniform vec3 uMistColor;
        uniform float uMistMix;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float h = clamp(vUv.y, 0.0, 1.0);
          vec3 col = mix(uBaseColor, uMistColor, pow(max(0.0001, h), 1.35) * uMistMix);
          float crestFade = 1.0 - smoothstep(0.76, 1.0, h);
          float baseFade = smoothstep(0.0, 0.12, h);
          float a = uAlpha * (0.28 + 0.72 * baseFade) * (0.22 + 0.78 * crestFade);
          gl_FragColor = vec4(col, a);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -8 + li;
    group.add(mesh);
    meshes.push(mesh);
  }
  return meshes[0];
}

/** Glowing moon disc, halo corona, drifting wispy night clouds, and starry sky dome. */
export function buildMoonAndSky(group, moonPos, moonColorHex, starCount, withMilkyWay, textures, rng) {
  // Glowing moon sphere + layered corona sprite
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(7.2, 24, 18),
    new THREE.MeshBasicMaterial({ color: 0xf4fbff, fog: false }),
  );
  moonMesh.position.set(moonPos[0], moonPos[1], moonPos[2]);
  group.add(moonMesh);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: moonColorHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  halo.position.copy(moonMesh.position);
  halo.scale.setScalar(56);
  group.add(halo);

  // Starfield sky dome (optional diagonal Milky Way density boost)
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  const palette = [
    new THREE.Color(0xeaf6ff),
    new THREE.Color(moonColorHex),
    new THREE.Color(0xb8a8ff),
    new THREE.Color(0xffe6ba),
  ];
  for (let i = 0; i < starCount; i++) {
    let theta = rng() * Math.PI * 2;
    let phi = Math.acos(0.06 + rng() * 0.94);
    if (withMilkyWay && i < starCount * 0.48) {
      // Cluster 48% of stars along a tilted diagonal galactic band
      const tBand = (rng() - 0.5) * Math.PI * 1.9;
      const spread = (rng() - 0.5) * 0.24;
      theta = tBand;
      phi = Math.max(0.08, Math.min(1.48, Math.PI * 0.34 + 0.35 * Math.sin(tBand) + spread));
    }
    const r = 198 + rng() * 26;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi) - 6;
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const c = palette[i % palette.length];
    const br = 0.45 + rng() * 0.55;
    starCol[i * 3] = c.r * br;
    starCol[i * 3 + 1] = c.g * br;
    starCol[i * 3 + 2] = c.b * br;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const baseStarOpacity = withMilkyWay ? 0.68 : 0.48;
  const starMat = new THREE.PointsMaterial({
    map: textures.glowTex,
    size: withMilkyWay ? 1.45 : 1.08,
    transparent: true,
    opacity: baseStarOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexColors: true,
    sizeAttenuation: true,
    fog: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  group.add(starPoints);

  // Subtle drifting high-altitude night cloud wisps
  const clouds = [];
  const cloudGeo = new THREE.PlaneGeometry(52, 22);
  cloudGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const cMat = new THREE.MeshBasicMaterial({
      map: textures.glowTex,
      color: moonColorHex,
      transparent: true,
      opacity: 0.055 + rng() * 0.045,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const cm = new THREE.Mesh(cloudGeo, cMat);
    cm.position.set((rng() - 0.5) * 160, 48 + rng() * 14, (rng() - 0.5) * 160);
    cm.rotation.y = rng() * Math.PI;
    group.add(cm);
    clouds.push({ mesh: cm, speed: 0.35 + rng() * 0.45 });
  }

  const skyFx = buildMoonHaloAndMeteors(group, moonPos, moonColorHex, textures, rng);

  return {
    starPoints,
    update(dt, t, spectrum = null) {
      const chorus = spectrum ? Math.max(0, Math.min(1, spectrum.chorusLevel || 0)) : 0;
      starPoints.rotation.y = t * 0.004;
      starMat.opacity = Math.min(0.98, baseStarOpacity + chorus * 0.24);
      skyFx.update(dt, t, spectrum);
      for (const cl of clouds) {
        cl.mesh.position.x += cl.speed * dt;
        if (cl.mesh.position.x > 95) cl.mesh.position.x = -95;
      }
    },
  };
}

/** GPU vertex-shader animated lush curved botanical fern clumps with player proximity push. */
export function buildInstancedFerns(group, placements, fernTex) {
  if (placements.length === 0) return null;
  const frondGeo = new THREE.PlaneGeometry(1.15, 2.35, 2, 6);
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 1.175;
    const frac = y / 2.35;
    pos.setY(i, y);
    pos.setZ(i, pos.getZ(i) + Math.pow(frac, 1.8) * 0.72);
  }
  frondGeo.computeVertexNormals();

  const fernUniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3(0, 999, 0) },
  };
  const mat = new THREE.MeshStandardMaterial({
    map: fernTex,
    color: 0x76948a,
    roughness: 0.72,
    metalness: 0.04,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => 'gpu-ferns-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = fernUniforms.uTime;
    shader.uniforms.uPlayerPos = fernUniforms.uPlayerPos;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uPlayerPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_BATCHING
          mvPosition = batchingMatrix * mvPosition;
        #endif
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        float fracH = clamp(transformed.y / 2.35, 0.0, 1.0);
        float tipW = pow(max(0.0001, fracH), 1.45);
        float ph = mvPosition.x * 0.37 + mvPosition.z * 0.43;
        mvPosition.x += sin(uTime * 1.15 + ph) * 0.14 * tipW;
        mvPosition.z += cos(uTime * 0.95 + ph) * 0.12 * tipW;
        vec3 dP = mvPosition.xyz - uPlayerPos;
        float distP = length(dP);
        if (distP < 5.2) {
          float push = smoothstep(5.2, 0.6, distP) * 0.95 * tipW;
          vec2 dirXZ = dP.xz / max(0.08, length(dP.xz));
          mvPosition.xz += dirXZ * push;
          mvPosition.y -= push * 0.32;
        }
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };

  const totalInst = placements.length * 3;
  const inst = new THREE.InstancedMesh(frondGeo, mat, totalInst);
  inst.frustumCulled = false;

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let p = 0; p < placements.length; p++) {
    const [fx, fy, fz, fScale] = placements[p];
    const yawBase = (p * 2.39996) % (Math.PI * 2);
    for (let k = 0; k < 3; k++) {
      const a = yawBase + k * ((Math.PI * 2) / 3);
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0.38, a, 0);
      dummy.scale.setScalar(fScale);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  group.add(inst);

  return {
    inst,
    update(t, playerPos) {
      fernUniforms.uTime.value = t;
      if (playerPos) fernUniforms.uPlayerPos.value.copy(playerPos);
    },
  };
}

/** 3D Celestial Sanctuary Mirror Portal enabling seamless spatial realm warps on fly-through. */
export function buildRealmPortal(group, pos, colorHex, glowTex) {
  const portalGroup = new THREE.Group();
  portalGroup.position.set(pos[0], pos[1], pos[2]);
  group.add(portalGroup);

  const frameCol = new THREE.Color(colorHex).lerp(new THREE.Color(0x0b1224), 0.72);
  const ringMat = new THREE.MeshPhysicalMaterial({
    color: frameCol,
    emissive: colorHex,
    emissiveIntensity: 0.48,
    roughness: 0.14,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.05, 0.105, 14, 64), ringMat);
  portalGroup.add(ring);

  // Twin tilted counter-rotating astrolabe filigree rings
  const orbitOuterMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcf6ff,
    emissive: colorHex,
    emissiveIntensity: 0.52,
    roughness: 0.16,
    metalness: 0.45,
    transparent: true,
    opacity: 0.88,
  });
  const orbitOuter = new THREE.Mesh(new THREE.TorusGeometry(4.48, 0.036, 8, 64), orbitOuterMat);
  orbitOuter.rotation.x = 0.24;
  portalGroup.add(orbitOuter);

  const orbitInnerMat = new THREE.MeshPhysicalMaterial({
    color: 0xffe6aa,
    emissive: 0xffd078,
    emissiveIntensity: 0.42,
    roughness: 0.18,
    metalness: 0.55,
    transparent: true,
    opacity: 0.82,
  });
  const orbitInner = new THREE.Mesh(new THREE.TorusGeometry(3.68, 0.028, 8, 56), orbitInnerMat);
  orbitInner.rotation.y = 0.21;
  portalGroup.add(orbitInner);

  // 8 Levitating carved crystal keystone shards orbiting the gate crown
  const shardGeo = new THREE.OctahedronGeometry(0.24, 0);
  shardGeo.scale(0.55, 1.75, 0.45);
  const shardMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f8ff,
    emissive: colorHex,
    emissiveIntensity: 0.78,
    roughness: 0.10,
    metalness: 0.22,
    clearcoat: 1.0,
    flatShading: true,
  });
  const shards = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const isCard = i % 2 === 0;
    const rad = isCard ? 4.54 : 4.38;
    const sm = new THREE.Mesh(shardGeo, shardMat);
    sm.position.set(Math.cos(a) * rad, Math.sin(a) * rad, 0);
    sm.rotation.z = a - Math.PI * 0.5;
    sm.scale.setScalar(isCard ? 1.18 : 0.82);
    portalGroup.add(sm);
    shards.push({ mesh: sm, angle: a, baseRad: rad, phase: i * 0.85 });
  }

  // Top & bottom gilded crown diamond crests
  const crestMat = new THREE.MeshPhysicalMaterial({
    color: 0xffebb8,
    emissive: 0xffcf70,
    emissiveIntensity: 0.58,
    roughness: 0.20,
    metalness: 0.70,
    flatShading: true,
  });
  for (const sy of [-4.48, 4.48]) {
    const crest = new THREE.Mesh(shardGeo, crestMat);
    crest.position.set(0, sy, 0);
    crest.scale.set(1.45, 1.25, 1.35);
    portalGroup.add(crest);
  }

  // Deep cosmic nebula mirror membrane (transparent dark depth + twinkling stars + rim caustic)
  const vortexMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float a = atan(vUv.y, vUv.x);
        float spiral1 = 0.5 + 0.5 * sin(r * 11.0 - uTime * 2.1 + a * 3.0);
        float spiral2 = 0.5 + 0.5 * cos(r * 7.5 + uTime * 1.4 - a * 2.0);
        float nebula = smoothstep(0.18, 0.96, spiral1 * 0.58 + spiral2 * 0.42);
        float rimCaustic = pow(max(0.0001, r), 4.5) * (1.0 - smoothstep(0.92, 1.0, r));
        vec2 starUv = (vUv + vec2(cos(uTime * 0.08), sin(uTime * 0.08)) * 0.12) * 18.0;
        vec2 cell = floor(starUv);
        vec2 f = fract(starUv) - 0.5;
        float h = hash21(cell);
        float star = step(0.86, h) * smoothstep(0.28, 0.02, length(f)) * (0.5 + 0.5 * sin(uTime * 3.2 + h * 40.0));
        vec3 deepVoid = vec3(0.015, 0.024, 0.068);
        vec3 col = mix(deepVoid, uColor * 0.85, nebula * 0.48 + rimCaustic * 0.85);
        col += vec3(0.92, 0.97, 1.0) * (star * 0.85 + rimCaustic * 0.65);
        float alpha = clamp(0.42 + nebula * 0.24 + rimCaustic * 0.52 + star * 0.35, 0.0, 0.92) * (1.0 - smoothstep(0.95, 1.0, r));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.96, 64), vortexMat);
  portalGroup.add(disc);

  // 64 Swirling stardust motes orbiting the gate perimeter
  const MOTE_COUNT = 64;
  const motePos = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    const ma = (i / MOTE_COUNT) * Math.PI * 2;
    const mr = 3.55 + ((i * 11) % 7) * 0.24;
    motePos[i * 3] = Math.cos(ma) * mr;
    motePos[i * 3 + 1] = Math.sin(ma) * mr;
    motePos[i * 3 + 2] = Math.sin(ma * 4.0) * 0.55;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0xb6f4ff,
    size: 0.34,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  portalGroup.add(motes);

  // Subtle outer aura halo (kept restrained so gate frame & starry depths read crisply)
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: colorHex,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.setScalar(10.6);
  portalGroup.add(halo);

  const pLight = new THREE.PointLight(colorHex, 1.9, 26, 1.5);
  portalGroup.add(pLight);

  return {
    group: portalGroup,
    pos: new THREE.Vector3(pos[0], pos[1], pos[2]),
    update(dt, t) {
      vortexMat.uniforms.uTime.value = t;
      portalGroup.rotation.y = Math.sin(t * 0.35) * 0.14;
      ring.rotation.z = t * 0.18;
      orbitOuter.rotation.z = -t * 0.36;
      orbitOuter.rotation.x = 0.24 + Math.sin(t * 0.45) * 0.08;
      orbitInner.rotation.z = t * 0.52;
      orbitInner.rotation.y = 0.21 + Math.cos(t * 0.40) * 0.08;
      motes.rotation.z = -t * 0.26;
      for (const sh of shards) {
        const rr = sh.baseRad + Math.sin(t * 1.8 + sh.phase) * 0.12;
        sh.mesh.position.set(Math.cos(sh.angle) * rr, Math.sin(sh.angle) * rr, Math.sin(t * 1.4 + sh.phase) * 0.12);
      }
    },
  };
}

function createSanctuaryCluster(
  group,
  centerPt,
  normal,
  dropSpecs,
  textures,
  cIdx,
  isHero,
  defaultColor,
  defaultEmissive,
  defaultGlow,
  allDrops,
) {
  const clusterLight = {
    intensity: 0,
    position: centerPt.clone().addScaledVector(normal, 3.2),
    color: new THREE.Color(defaultGlow),
  };

  const pingMat = new THREE.MeshBasicMaterial({
    color: defaultGlow,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pingMesh = new THREE.Mesh(sharedPingGeo, pingMat);
  pingMesh.position.copy(centerPt).addScaledVector(normal, 0.7);
  pingMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  group.add(pingMesh);

  const cluster = {
    id: cIdx,
    isHero,
    center: centerPt.clone(),
    normal: normal.clone(),
    light: clusterLight,
    lightTarget: 0,
    pingMesh,
    pingMat,
    pingTimer: 0,
    awakened: false,
    drops: [],
  };

  dropSpecs.forEach(([ox, oy, oz, rad, noteIdx], dIdx) => {
    const dropMat = createDewMaterial(defaultColor, defaultEmissive, 0.28);
    const mesh = new THREE.Mesh(sharedDropGeo, dropMat);
    mesh.position.set(centerPt.x + ox, centerPt.y + oy + rad * 0.40, centerPt.z + oz);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    mesh.scale.set(rad, rad * 0.62, rad);
    mesh.castShadow = true;
    group.add(mesh);

    const haloMat = new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: defaultGlow,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.copy(mesh.position).addScaledVector(normal, rad * 0.2);
    halo.scale.setScalar(rad * 3.4);
    group.add(halo);

    const drop = {
      id: allDrops.length,
      clusterId: cIdx,
      isClusterHero: dIdx === 0,
      noteIdx,
      radius: rad,
      pos: mesh.position.clone(),
      normal: normal.clone(),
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

  return cluster;
}

/** 2. Bioluminescent Woods: gnarled bark trees with canopy boughs, ferns, real-time reflective stream & giant glowing mushrooms. */
export function buildDeepForestRealm(group, textures, rng, assetRegistry = null) {
  const clusters = [];
  const allDrops = [];
  const dropSurfaces = [];

  buildHorizonSilhouette(group, 158, -14, 16, 0x020c0a, 1.3);
  const sky = buildMoonAndSky(group, [-45, 80, -105], 0x52e0b8, 900, false, textures, rng);

  // Rolling mossy forest terrain with bowl perimeter banks & photogrammetry moss PBR normals
  const floorGeo = new THREE.PlaneGeometry(310, 310, 56, 56);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const z = fp.getZ(i);
    const valley = Math.min(1, Math.abs(x - Math.sin(z * 0.04) * 8) / 18);
    const r = Math.hypot(x, z);
    const rimRise = r > 54 ? Math.min(14.0, Math.pow((r - 54) / 96, 1.45) * 14.0) * (0.45 + 0.55 * valley) : 0.0;
    const h = -12.4 + valley * (2.2 + 1.6 * Math.sin(x * 0.05) * Math.cos(z * 0.05)) + rimRise;
    fp.setY(i, h);
  }
  floorGeo.computeVertexNormals();
  const groundPbr = textures.groundPbr;
  const floorMat = new THREE.MeshStandardMaterial({
    map: groundPbr ? groundPbr.map : textures.groundTex,
    normalMap: groundPbr ? groundPbr.normal : null,
    normalScale: new THREE.Vector2(0.88, 0.88),
    color: 0x3b584d,
    roughness: 0.90,
    metalness: 0.02,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Real-time Planar Reflective Forest Stream (XY-plane geometry rotated -PI/2 on mesh)
  const streamGeo = new THREE.PlaneGeometry(18, 280, 12, 56);
  const sp = streamGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const zWorld = -sp.getY(i);
    sp.setX(i, sp.getX(i) + Math.sin(zWorld * 0.04) * 8);
  }
  streamGeo.computeVertexNormals();
  const streamMesh = createReflectiveWater(streamGeo, {
    waterNormals: textures.waterNormal,
    sunDirection: new THREE.Vector3(-45, 80, -105).normalize(),
    sunColor: 0x52e0b8,
    waterColor: 0x031816,
    distortionScale: 2.1,
    size: 2.6,
    rf0: 0.11,
  });
  streamMesh.rotation.x = -Math.PI / 2;
  streamMesh.position.y = -11.55;
  group.add(streamMesh);

  // 30 Stratified mossy river boulders lining the stream banks (Blender .glb + procedural fallback)
  const rockPbr = textures.rockPbr || textures.rockTex;
  const boulderMat = new THREE.MeshStandardMaterial({
    map: rockPbr.map,
    normalMap: rockPbr.normal || null,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: rockPbr.roughness,
    color: 0x456256,
    roughness: 0.74,
    envMapIntensity: 1.1,
  });
  const baseBoulderGeo = buildMossBoulderGeometry(11);
  const forestAoPlacements = [];
  for (let i = 0; i < 30; i++) {
    const bz = -92 + (i / 30) * 184 + (rng() - 0.5) * 4;
    const streamX = Math.sin(bz * 0.04) * 8;
    const side = i % 2 === 0 ? -1 : 1;
    const bx = streamX + side * (5.8 + rng() * 4.0);
    const sc = 2.2 + rng() * 2.4;
    const bHost = new THREE.Group();
    bHost.position.set(bx, -11.85, bz);
    bHost.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    group.add(bHost);

    const bMesh = new THREE.Mesh(baseBoulderGeo, boulderMat);
    bMesh.scale.setScalar(sc);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('moss_boulder', bHost, bMesh, {
        batchRoot: group,
        targetScale: sc,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      bHost.add(bMesh);
    }
    forestAoPlacements.push([bx, -11.65, bz, sc * 0.9, 0.45]);
  }

  // 14 Gnarled ancient trees with buttressed roots, forked limbs & volumetric vertex-AO canopies
  const barkPbr = textures.barkPbr || textures.barkTex;
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkPbr.map,
    normalMap: barkPbr.normal || null,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: barkPbr.roughness,
    color: 0x8ea096,
    roughness: 0.88,
    metalness: 0.02,
  });
  const forestWindUniforms = { uWindTime: { value: 0 } };
  const canopyMat = patchWindSwayMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x24463c,
      emissive: 0x061b15,
      emissiveIntensity: 0.24,
      roughness: 0.82,
      metalness: 0.02,
      vertexColors: true,
    }),
    forestWindUniforms,
    { amp: 0.55, freq: 0.9, speed: 0.85, minY: 24.0, span: 36.0, power: 1.5, vertLift: 0.18, key: 'forest_canopy' },
  );
  const treeVariants = [
    buildGnarledTreeParts(58, 1.15, 2.75, 1),
    buildGnarledTreeParts(58, 1.10, 2.60, 2),
    buildGnarledTreeParts(58, 1.20, 2.90, 3),
  ];

  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const rad = 28 + (i % 3) * 18 + rng() * 14;
    const h = 52 + rng() * 20;
    const hScale = h / 58;
    const xzScale = 0.88 + rng() * 0.28;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;

    const variant = treeVariants[i % treeVariants.length];
    const treeHost = new THREE.Group();
    treeHost.position.set(tx, -12, tz);
    treeHost.rotation.y = ang + rng() * 1.2;
    group.add(treeHost);

    const procTree = new THREE.Group();
    const trunkMesh = new THREE.Mesh(variant.barkGeo, barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    const canopyMesh = new THREE.Mesh(variant.canopyGeo, canopyMat);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    procTree.add(trunkMesh, canopyMesh);
    procTree.scale.set(xzScale, hScale, xzScale);

    if (assetRegistry) {
      assetRegistry.registerSlot('ancient_tree', treeHost, procTree, {
        batchRoot: group,
        targetScale: h,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      treeHost.add(procTree);
    }
    forestAoPlacements.push([tx, -10.8, tz, 7.2 * xzScale, 0.38]);
  }

  // 42 Mid-ground enclosing towering ancient trees (r = 76..124m, batched with ancient_tree InstancedMesh)
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const rad = 76 + rng() * 48;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const h = 58 + rng() * 28;
    const hScale = h / 58;
    const xzScale = 0.95 + rng() * 0.35;
    const valley = Math.min(1, Math.abs(tx - Math.sin(tz * 0.04) * 8) / 18);
    const rimRise = Math.min(14.0, Math.pow((rad - 54) / 96, 1.45) * 14.0) * (0.45 + 0.55 * valley);
    const baseY = -12.4 + valley * 2.0 + rimRise;

    const variant = treeVariants[i % treeVariants.length];
    const outerHost = new THREE.Group();
    outerHost.position.set(tx, baseY, tz);
    outerHost.rotation.y = ang + rng() * 2.2;
    group.add(outerHost);

    const procOuter = new THREE.Group();
    procOuter.add(new THREE.Mesh(variant.barkGeo, barkMat), new THREE.Mesh(variant.canopyGeo, canopyMat));
    procOuter.scale.set(xzScale, hScale, xzScale);
    if (assetRegistry) {
      assetRegistry.registerSlot('ancient_tree', outerHost, procOuter, {
        batchRoot: group,
        targetScale: h,
      });
    } else {
      outerHost.add(procOuter);
    }
  }
  buildContactAoDecals(group, forestAoPlacements);

  // 120 Instanced lush understory ferns
  const fernPlacements = [];
  for (let i = 0; i < 120; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 10 + rng() * 55;
    const fx = Math.cos(ang) * dist;
    const fz = Math.sin(ang) * dist;
    const valley = Math.min(1, Math.abs(fx - Math.sin(fz * 0.04) * 8) / 18);
    if (valley < 0.35) continue; // keep out of stream center
    const fy = -12.4 + valley * (2.2 + 1.6 * Math.sin(fx * 0.05) * Math.cos(fz * 0.05));
    fernPlacements.push([fx, fy, fz, 0.85 + rng() * 1.1]);
  }
  const ferns = buildInstancedFerns(group, fernPlacements, textures.fernTex);
  if (ferns) ferns.inst.receiveShadow = true;

  // 16 Hanging bioluminescent spore vines
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x0b1f1a, roughness: 0.85 });
  const beadGeo = new THREE.SphereGeometry(0.20, 8, 6);
  const beadMat = new THREE.MeshBasicMaterial({ color: 0x45f5c2 });
  const vines = [];
  for (let i = 0; i < 16; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 16 + rng() * 44;
    const vx = Math.cos(ang) * dist;
    const vz = Math.sin(ang) * dist;
    const len = 12 + rng() * 14;
    const vGroup = new THREE.Group();
    vGroup.position.set(vx, 32, vz);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3((rng() - 0.5) * 1.8, -len * 0.5, (rng() - 0.5) * 1.8),
      new THREE.Vector3((rng() - 0.5) * 2.5, -len, (rng() - 0.5) * 2.5),
    ]);
    vGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.07, 5, false), vineMat));
    for (let b = 2; b <= 5; b++) {
      const pt = curve.getPoint(b / 5.5);
      const bead = new THREE.Mesh(beadGeo, beadMat);
      bead.position.copy(pt);
      vGroup.add(bead);
    }
    group.add(vGroup);
    vines.push({ mesh: vGroup, phase: rng() * Math.PI * 2 });
  }

  // 9 Giant Bioluminescent Mushroom Sanctuaries with organic mushroom PBR maps
  const capProfile = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    const r = Math.sin(u * Math.PI * 0.52);
    const y = Math.cos(u * Math.PI * 0.52) * 0.48 - 0.16;
    capProfile.push(new THREE.Vector2(r, y));
  }
  const capGeo = new THREE.LatheGeometry(capProfile, 28);
  const capMat = patchBiolumSssMaterial(
    new THREE.MeshPhysicalMaterial({
      map: textures.mushTex.map,
      bumpMap: textures.mushTex.bump,
      bumpScale: 0.35,
      emissiveMap: textures.mushTex.emissiveMap,
      emissive: 0x38f2c2,
      emissiveIntensity: 0.45,
      roughness: 0.42,
      clearcoat: 0.45,
      clearcoatRoughness: 0.32,
      side: THREE.DoubleSide,
    }),
    { color: 0x4effc8, rimStrength: 0.42, sssStrength: 0.30, rimPower: 2.3, key: 'mush_sss' },
  );
  const gillMat = new THREE.MeshStandardMaterial({
    color: 0x2de8b5,
    emissive: 0x2de8b5,
    emissiveIntensity: 0.72,
    transparent: true,
    opacity: 0.72,
    roughness: 0.38,
    side: THREE.DoubleSide,
  });
  const sanctuaryGillGeo = buildMushroomGillsGeometry(28, 0.15, 0.88, 0.22);
  const stalkMat = new THREE.MeshStandardMaterial({
    map: textures.mushTex.map,
    color: 0x62827a,
    roughness: 0.78,
  });

  const mushPos = [
    [0, 1.2, -12, 7.6, true],
    [-22, 4.5, -20, 6.0, false],
    [24, 6.8, -18, 5.8, false],
    [-34, 11.5, 6, 5.4, false],
    [35, 9.5, 10, 6.2, false],
    [-20, 15.5, 28, 5.2, false],
    [22, 18.0, 26, 5.6, false],
    [0, 19.5, -42, 6.6, false],
    [4, -2.0, 36, 5.8, false],
  ];
  const dropOffsets = [
    [0.0, 0.30, 0.0, 0.88, 0],
    [1.8, 0.14, 0.9, 0.52, 2],
    [-1.9, 0.14, -0.7, 0.48, 3],
    [0.9, 0.10, -2.1, 0.50, 4],
    [-1.1, 0.10, 1.8, 0.40, 5],
  ];

  const mushCaps = [];
  mushPos.forEach(([mx, my, mz, mScale, isHero], cIdx) => {
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(mx, my, mz);
    cap.scale.set(mScale, mScale * 0.72, mScale);
    cap.castShadow = true;
    cap.receiveShadow = true;
    group.add(cap);
    cap.updateMatrixWorld(true);
    dropSurfaces.push(cap);

    const gill = new THREE.Mesh(sanctuaryGillGeo, gillMat);
    gill.position.set(mx, my - mScale * 0.03, mz);
    gill.scale.set(mScale, mScale * 0.78, mScale);
    group.add(gill);

    const sCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(mx, my - mScale * 0.06, mz),
      new THREE.Vector3(mx + (rng() - 0.5) * 2.5, (my - 12) * 0.5, mz + (rng() - 0.5) * 2.5),
      new THREE.Vector3(mx + (rng() - 0.5) * 3.5, -12.5, mz + (rng() - 0.5) * 3.5),
    ]);
    const stalk = new THREE.Mesh(new THREE.TubeGeometry(sCurve, 12, mScale * 0.14, 8, false), stalkMat);
    stalk.castShadow = true;
    stalk.receiveShadow = true;
    group.add(stalk);

    const centerPt = new THREE.Vector3(mx, my + mScale * 0.24, mz);
    mushCaps.push({ pos: centerPt.clone(), radius: mScale * 0.94, cooldown: 0 });
    const normal = new THREE.Vector3(0, 1, 0);
    const scaledDrops = dropOffsets.map(([ox, oy, oz, rad, note]) => [
      ox * (mScale / 6.2),
      oy * (mScale / 6.2),
      oz * (mScale / 6.2),
      rad,
      note,
    ]);
    clusters.push(
      createSanctuaryCluster(
        group, centerPt, normal, scaledDrops, textures, cIdx, isHero,
        0x07382b, 0x20e5a0, 0x52ffca, allDrops,
      ),
    );
  });

  // 26 smaller ambient forest mushrooms (true 3D radial gills fallback + glow_mushroom.glb instanced swap)
  const ambMushParts = buildSculptedMushroomParts(24);
  for (let i = 0; i < 26; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 10 + rng() * 52;
    const sx = Math.cos(ang) * dist;
    const sz = Math.sin(ang) * dist;
    const sc = 1.1 + rng() * 1.8;

    const mHost = new THREE.Group();
    mHost.position.set(sx, -11.9, sz);
    mHost.rotation.y = rng() * Math.PI * 2;
    group.add(mHost);

    const procMush = new THREE.Group();
    const smCap = new THREE.Mesh(ambMushParts.capGeo, capMat);
    smCap.castShadow = true;
    smCap.receiveShadow = true;
    const smGills = new THREE.Mesh(ambMushParts.gillsGeo, gillMat);
    const smStalk = new THREE.Mesh(ambMushParts.stalkGeo, stalkMat);
    smStalk.castShadow = true;
    procMush.add(smCap, smGills, smStalk);
    procMush.scale.setScalar(sc * 2.0);

    if (assetRegistry) {
      assetRegistry.registerSlot('glow_mushroom', mHost, procMush, {
        batchRoot: group,
        targetScale: sc * 2.0,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      mHost.add(procMush);
    }
  }

  // Outer-ring transition scenery (r = 46..68m): 14 giant mushrooms + 16 floating spore orbs via InstancedMesh
  const OUTER_MUSH_COUNT = 14;
  const outerCapInst = new THREE.InstancedMesh(capGeo, capMat, OUTER_MUSH_COUNT);
  const outerStalkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.0, 6);
  const outerStalkInst = new THREE.InstancedMesh(outerStalkGeo, stalkMat, OUTER_MUSH_COUNT);
  const outerOrbGeo = new THREE.SphereGeometry(0.32, 8, 6);
  const outerOrbInst = new THREE.InstancedMesh(outerOrbGeo, beadMat, 16);
  const outerDummy = new THREE.Object3D();
  for (let i = 0; i < OUTER_MUSH_COUNT; i++) {
    const ang = (i / OUTER_MUSH_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const dist = 46 + rng() * 22;
    const mx = Math.cos(ang) * dist;
    const mz = Math.sin(ang) * dist;
    const sc = 3.2 + rng() * 2.2;
    const capY = -2 + rng() * 14;
    outerDummy.position.set(mx, capY, mz);
    outerDummy.rotation.set(0, rng() * Math.PI, 0);
    outerDummy.scale.set(sc, sc * 0.72, sc);
    outerDummy.updateMatrix();
    outerCapInst.setMatrixAt(i, outerDummy.matrix);

    const stalkH = capY + 12.5;
    outerDummy.position.set(mx, -12.5 + stalkH * 0.5, mz);
    outerDummy.rotation.set(0, 0, 0);
    outerDummy.scale.set(sc * 0.85, Math.max(2, stalkH), sc * 0.85);
    outerDummy.updateMatrix();
    outerStalkInst.setMatrixAt(i, outerDummy.matrix);
  }
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.3;
    const dist = 46 + rng() * 22;
    outerDummy.position.set(Math.cos(ang) * dist, 1 + rng() * 20, Math.sin(ang) * dist);
    outerDummy.rotation.set(0, 0, 0);
    outerDummy.scale.setScalar(0.8 + rng() * 0.9);
    outerDummy.updateMatrix();
    outerOrbInst.setMatrixAt(i, outerDummy.matrix);
  }
  outerCapInst.instanceMatrix.needsUpdate = true;
  outerStalkInst.instanceMatrix.needsUpdate = true;
  outerOrbInst.instanceMatrix.needsUpdate = true;
  group.add(outerCapInst, outerStalkInst, outerOrbInst);

  const motherTree = buildMotherTreeLandmark(group, textures, rng);
  const portal = buildRealmPortal(group, [0, 10.5, -52], 0x3ef0b4, textures.glowTex);

  // 4 Pre-allocated Resonant Spore Clouds (played by mushroom shockwaves + echoed by companion butterflies)
  const sporeCloudGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const sporeClouds = [];
  let sporeCloudCursor = 0;
  for (let i = 0; i < 4; i++) {
    const cloudGroup = new THREE.Group();
    cloudGroup.visible = false;
    const cMat = new THREE.MeshBasicMaterial({
      color: 0x48ffc4,
      transparent: true,
      opacity: 0,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cMesh = new THREE.Mesh(sporeCloudGeo, cMat);
    const sMat = new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: 0x52ffca,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(sMat);
    sprite.scale.set(6.5, 6.5, 1);
    cloudGroup.add(cMesh, sprite);
    group.add(cloudGroup);
    sporeClouds.push({
      group: cloudGroup,
      cMesh,
      cMat,
      sMat,
      pos: cloudGroup.position,
      active: false,
      age: 0,
      maxLife: 6.5,
      noteIdx: i,
      echoCd: 0,
    });
  }

  function update(dt, t, playerPos, spectrum = null) {
    forestWindUniforms.uWindTime.value = t;
    streamMesh.material.uniforms.time.value += dt * 0.48;
    sky.update(dt, t, spectrum);
    motherTree.update(dt, t, spectrum);
    portal.update(dt, t);
    if (ferns) ferns.update(t, playerPos);
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    const chorus = spectrum ? Math.max(0, Math.min(1, spectrum.chorusLevel || 0)) : 0;
    capMat.emissiveIntensity = 0.45 + bass * 0.55 + beat * 0.25 + chorus * 0.55;
    gillMat.opacity = Math.min(0.95, 0.56 + bass * 0.24 + chorus * 0.18);
    gillMat.emissiveIntensity = 0.68 + bass * 0.48 + beat * 0.25 + chorus * 0.62;
    for (const scCloud of sporeClouds) {
      if (scCloud.echoCd > 0) scCloud.echoCd = Math.max(0, scCloud.echoCd - dt);
      if (!scCloud.active) continue;
      scCloud.age += dt;
      if (scCloud.age >= scCloud.maxLife) {
        scCloud.active = false;
        scCloud.group.visible = false;
        continue;
      }
      const u = scCloud.age / scCloud.maxLife;
      const alpha = Math.min(1, scCloud.age / 0.45) * (u > 0.65 ? Math.max(0, (1.0 - u) / 0.35) : 1.0);
      scCloud.group.scale.setScalar(0.85 + u * 0.55);
      scCloud.cMesh.rotation.y += dt * 0.35;
      scCloud.cMat.opacity = 0.14 * alpha;
      scCloud.sMat.opacity = 0.36 * alpha;
    }
    for (const v of vines) {
      let pushZ = 0;
      let pushX = 0;
      if (playerPos) {
        const dx = v.mesh.position.x - playerPos.x;
        const dz = v.mesh.position.z - playerPos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 42 && playerPos.y > 4 && playerPos.y < 34) {
          const strength = (1.0 - Math.sqrt(d2) / 6.5) * 0.34;
          const len = Math.max(0.2, Math.hypot(dx, dz));
          pushZ = -(dx / len) * strength;
          pushX = (dz / len) * strength;
        }
      }
      v.mesh.rotation.z = 0.045 * Math.sin(t * 0.65 + v.phase) + pushZ;
      v.mesh.rotation.x = 0.035 * Math.cos(t * 0.50 + v.phase) + pushX;
    }
  }

  function interact(dt, _t, playerPos, playerVel, audio, stardust, worldApi, opts = {}) {
    for (const cap of mushCaps) {
      if (cap.cooldown > 0) cap.cooldown = Math.max(0, cap.cooldown - dt);
    }

    // Companion butterflies (or returning player) harmonize through active spore clouds
    const flockBoids = Array.isArray(opts.flockBoids) ? opts.flockBoids : [];
    for (const scCloud of sporeClouds) {
      if (!scCloud.active || scCloud.echoCd > 0) continue;
      let echoedBy = null;
      for (let bi = 0; bi < flockBoids.length; bi++) {
        const bp = flockBoids[bi] && flockBoids[bi].pos;
        if (bp && bp.distanceToSquared(scCloud.pos) < 30.25) {
          echoedBy = bp;
          break;
        }
      }
      if (!echoedBy && playerPos && scCloud.age > 1.2 && playerPos.distanceToSquared(scCloud.pos) < 30.25) {
        echoedBy = playerPos;
      }
      if (echoedBy) {
        scCloud.echoCd = 1.35;
        if (stardust && typeof stardust.emit === 'function') {
          for (let k = 0; k < 10; k++) {
            const ang = (k / 10) * Math.PI * 2;
            stardust.emit(
              new THREE.Vector3(scCloud.pos.x + Math.cos(ang) * 1.4, scCloud.pos.y, scCloud.pos.z + Math.sin(ang) * 1.4),
              new THREE.Vector3(Math.cos(ang) * 1.1, 1.8 + Math.random(), Math.sin(ang) * 1.1),
              0x68ffd8,
              1.2,
              1,
            );
          }
        }
        if (audio) {
          if (typeof audio.playInstrument === 'function') {
            audio.playInstrument('sporeEcho', scCloud.pos, scCloud.noteIdx + 2, { vel: 0.58 });
          } else if (typeof audio.chime === 'function') {
            const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25];
            audio.chime(scCloud.pos, sc[(scCloud.noteIdx + 2) % sc.length], 0.45);
          }
        }
      }
    }

    if (opts.perched || !playerPos) return null;
    for (let cIdx = 0; cIdx < mushCaps.length; cIdx++) {
      const cap = mushCaps[cIdx];
      if (cap.cooldown > 0) continue;
      const horiz = Math.hypot(playerPos.x - cap.pos.x, playerPos.z - cap.pos.z);
      const dy = playerPos.y - cap.pos.y;
      const triggerNormal = horiz < cap.radius * 1.1 && dy >= -0.45 && dy <= 3.8;
      const triggerLaunch = Boolean(opts.justUnperched) && horiz < cap.radius * 1.25 && dy >= -0.6 && dy <= 4.4;
      if (triggerNormal || triggerLaunch) {
        cap.cooldown = 3.2;
        if (playerVel) {
          playerVel.y = Math.max(playerVel.y, 7.6);
        }
        const cloud = sporeClouds[sporeCloudCursor];
        sporeCloudCursor = (sporeCloudCursor + 1) % sporeClouds.length;
        cloud.active = true;
        cloud.age = 0;
        cloud.echoCd = 0.7;
        cloud.noteIdx = cIdx % 7;
        cloud.pos.set(cap.pos.x, cap.pos.y + 2.8, cap.pos.z);
        cloud.group.visible = true;

        if (worldApi && typeof worldApi.spawnCausticRing === 'function') {
          worldApi.spawnCausticRing(cap.pos, new THREE.Vector3(0, 1, 0), cap.radius * 1.05, 0x44ffc8);
        }
        if (stardust && typeof stardust.emit === 'function') {
          for (let k = 0; k < 24; k++) {
            const ang = (k / 24) * Math.PI * 2;
            const rSp = 0.6 + Math.random() * (cap.radius * 0.55);
            const orig = new THREE.Vector3(cap.pos.x + Math.cos(ang) * rSp, cap.pos.y + 0.15, cap.pos.z + Math.sin(ang) * rSp);
            const vel = new THREE.Vector3(-Math.sin(ang) * 1.8, 3.2 + Math.random() * 2.8, Math.cos(ang) * 1.8);
            stardust.emit(orig, vel, 0x48ffc4, 1.35, 1);
          }
        }
        if (audio) {
          if (typeof audio.playInstrument === 'function') {
            audio.playInstrument('sporeEcho', cap.pos, cloud.noteIdx, { vel: 0.80 });
          } else if (typeof audio.chime === 'function') {
            const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25, 783.99];
            audio.chime(cap.pos, sc[cloud.noteIdx % sc.length], 0.65, { decay: 1.5, send: 0.94 });
          }
          if (typeof audio.swipeBreeze === 'function') audio.swipeBreeze(0.75);
        }
        return { type: 'spore_updraft', message: '✨ 翡翠菌盖和声云 · 伴飞夜蝶将延续尾音' };
      }
    }
    return null;
  }

  return { clusters, allDrops, dropSurfaces, portal, update, interact, sporeClouds };
}

/** 3. Abyssal Luminescence: sandy seabed, swaying kelp, schooling fish, craggy coral pearls & animated jellyfish. */
export function buildBiolumOceanRealm(group, textures, rng, assetRegistry = null) {
  const clusters = [];
  const allDrops = [];
  const dropSurfaces = [];

  buildHorizonSilhouette(group, 158, -14, 15, 0x010a1a, 4.7);

  // Undulating sapphire abyssal basin seabed curving gently upward at outer rim
  const bedGeo = new THREE.PlaneGeometry(310, 310, 48, 48);
  bedGeo.rotateX(-Math.PI / 2);
  const bp = bedGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const z = bp.getZ(i);
    const r = Math.hypot(x, z);
    const basin = r > 54 ? Math.min(18.0, Math.pow((r - 54) / 96, 1.45) * 18.0) : 0.0;
    bp.setY(i, -13.0 + basin + 1.2 * Math.sin(x * 0.06) * Math.cos(z * 0.06) + 0.6 * Math.sin(x * 0.14 + z * 0.1));
  }
  bedGeo.computeVertexNormals();
  const causticUniforms = {
    uCausticTime: { value: 0 },
    uCausticBoost: { value: 0 },
  };
  const groundPbr = textures.groundPbr;
  const rockPbr = textures.rockPbr || textures.rockTex;
  const bedMat = patchUnderwaterCausticsMaterial(
    new THREE.MeshStandardMaterial({
      map: groundPbr ? groundPbr.map : textures.groundTex,
      normalMap: groundPbr ? groundPbr.normal : null,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0x1e4466,
      roughness: 0.88,
      metalness: 0.04,
    }),
    causticUniforms,
    { intensity: 0.48, scale: 0.13, color: 0x28ceff, key: 'ocean_bed' },
  );
  const bedMesh = new THREE.Mesh(bedGeo, bedMat);
  bedMesh.receiveShadow = true;
  group.add(bedMesh);

  // Overhead animated ocean caustic surface + diffused underwater sun/moon disc at y = 35
  const surfaceGeo = new THREE.PlaneGeometry(310, 310, 40, 40);
  surfaceGeo.rotateX(Math.PI / 2);
  const surfaceMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.08 + uTime * 0.9) * 0.8 + cos(p.z * 0.07 + uTime * 0.7) * 0.8;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 18.0;
        float c1 = sin(p.x * 1.4 + uTime * 0.8 + cos(p.y * 1.2 - uTime * 0.5));
        float c2 = cos(p.y * 1.5 - uTime * 0.7 + sin(p.x * 1.1 + uTime * 0.6));
        float net = pow(max(0.0001, 0.5 + 0.5 * c1 * c2), 3.0);
        float distFade = max(0.0001, 1.0 - length(vUv - 0.5) * 1.6);
        vec3 col = vec3(0.08, 0.58, 0.88) * net * pow(max(0.0001, distFade), 1.4) * 0.42;
        gl_FragColor = vec4(col, net * distFade * 0.42);
      }
    `,
  });
  const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
  surfaceMesh.position.y = 35;
  group.add(surfaceMesh);

  // Shimmering underwater moon disc above water canopy
  const oceanMoon = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: 0x62d8ff,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  oceanMoon.position.set(-28, 52, -55);
  oceanMoon.scale.setScalar(54);
  group.add(oceanMoon);

  // Craggy coral reef & seabed outcrop material
  const coralMat = patchUnderwaterCausticsMaterial(
    new THREE.MeshPhysicalMaterial({
      map: rockPbr.map,
      normalMap: rockPbr.normal || null,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: rockPbr.roughness,
      color: 0x265e88,
      emissive: 0x063858,
      emissiveIntensity: 0.32,
      roughness: 0.54,
      clearcoat: 0.35,
      envMapIntensity: 1.2,
      side: THREE.DoubleSide,
    }),
    causticUniforms,
    { intensity: 0.42, scale: 0.16, color: 0x35d8ff, key: 'ocean_coral' },
  );
  const rockMat = patchUnderwaterCausticsMaterial(
    new THREE.MeshStandardMaterial({
      map: rockPbr.map,
      normalMap: rockPbr.normal || null,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: rockPbr.roughness,
      color: 0x203c58,
      roughness: 0.82,
    }),
    causticUniforms,
    { intensity: 0.36, scale: 0.14, color: 0x24c4f5, key: 'ocean_rock' },
  );

  // Sculpted displaced coral ledge geometry
  const coralGeo = displaceRockGeometry(new THREE.CylinderGeometry(1.0, 0.65, 0.55, 20, 4), 0.14, 2.2, 7.2);
  // Flatten top face gently for pearls
  const cp = coralGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    if (cp.getY(i) > 0.16) cp.setY(i, 0.18 + (cp.getY(i) - 0.18) * 0.25);
  }
  coralGeo.computeVertexNormals();

  // 9 Coral Sanctuary Platforms
  const coralPos = [
    [0, 0.8, -13, 6.8, true],
    [-24, 4.0, -22, 5.5, false],
    [25, 6.2, -20, 5.3, false],
    [-36, 10.8, 5, 5.1, false],
    [37, 8.8, 9, 5.7, false],
    [-22, 14.8, 29, 4.9, false],
    [23, 16.5, 27, 5.2, false],
    [0, 17.5, -44, 6.0, false],
    [3, -3.5, 36, 5.3, false],
  ];
  const pearlOffsets = [
    [0.0, 0.0, 0.0, 0.90, 0],
    [1.7, -0.04, 0.8, 0.50, 2],
    [-1.8, -0.04, -0.7, 0.48, 3],
    [0.9, -0.05, -1.9, 0.46, 4],
    [-1.0, -0.05, 1.7, 0.40, 5],
  ];

  const oceanWindUniforms = { uWindTime: { value: 0 } };
  const anemoneVariants = [
    buildSeaAnemoneGeometry(1),
    buildSeaAnemoneGeometry(2),
    buildSeaAnemoneGeometry(3),
  ];
  const anemoneMat = patchWindSwayMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x22d8ff,
      emissive: 0x1ee4ff,
      emissiveIntensity: 0.72,
      roughness: 0.34,
      metalness: 0.05,
    }),
    oceanWindUniforms,
    { amp: 0.11, freq: 2.2, speed: 1.55, minY: 0.05, span: 0.95, power: 1.6, vertLift: 0.06, key: 'ocean_anemone' },
  );
  const branchCoralVariants = [
    buildStaghornCoralGeometry(1),
    buildStaghornCoralGeometry(2),
    buildStaghornCoralGeometry(3),
  ];
  const branchCoralMat = patchUnderwaterCausticsMaterial(
    new THREE.MeshPhysicalMaterial({
      map: rockPbr.map,
      normalMap: rockPbr.normal || null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0x3082b8,
      emissive: 0x1278b8,
      emissiveIntensity: 0.42,
      roughness: 0.44,
      clearcoat: 0.42,
    }),
    causticUniforms,
    { intensity: 0.34, scale: 0.18, color: 0x45e4ff, key: 'ocean_branch' },
  );
  const anemones = [];

  coralPos.forEach(([cx, cy, cz, cScale, isHero], cIdx) => {
    const plat = new THREE.Mesh(coralGeo, coralMat);
    plat.position.set(cx, cy, cz);
    plat.scale.set(cScale, cScale * 0.65, cScale);
    plat.castShadow = true;
    plat.receiveShadow = true;
    group.add(plat);
    plat.updateMatrixWorld(true);
    dropSurfaces.push(plat);

    // Sculpted swaying bioluminescent sea-anemone crowns around coral rim
    for (let a = 0; a < 5; a++) {
      const ang = (a / 5) * Math.PI * 2 + rng() * 0.45;
      const anHost = new THREE.Group();
      const baseRx = -Math.sin(ang) * 0.14;
      const baseRz = Math.cos(ang) * 0.14;
      const anScale = 1.25 + rng() * 0.55;
      anHost.position.set(cx + Math.cos(ang) * cScale * 0.82, cy + cScale * 0.08, cz + Math.sin(ang) * cScale * 0.82);
      anHost.rotation.set(baseRx, ang, baseRz);
      group.add(anHost);

      const anMesh = new THREE.Mesh(anemoneVariants[(cIdx + a) % anemoneVariants.length], anemoneMat);
      anMesh.scale.setScalar(anScale);
      if (assetRegistry) {
        assetRegistry.registerSlot('sea_anemone', anHost, anMesh, {
          batchRoot: group,
          dynamic: true,
          targetScale: anScale,
          emissiveTint: 0x1ee4ff,
          emissiveIntensity: 0.72,
        });
      } else {
        anHost.add(anMesh);
      }
      anemones.push({ group: anHost, baseRx, baseRz, phase: rng() * Math.PI * 2 });
    }

    // Branching staghorn coral accents along coral shelf rim
    for (let b = 0; b < 3; b++) {
      const bang = (b / 3) * Math.PI * 2 + 0.52 + rng() * 0.45;
      const cHost = new THREE.Group();
      const bcScale = 1.65 + rng() * 0.85;
      cHost.position.set(cx + Math.cos(bang) * cScale * 0.88, cy + cScale * 0.04, cz + Math.sin(bang) * cScale * 0.88);
      cHost.rotation.set((rng() - 0.5) * 0.18, bang, (rng() - 0.5) * 0.18);
      group.add(cHost);

      const bcMesh = new THREE.Mesh(branchCoralVariants[(cIdx + b) % branchCoralVariants.length], branchCoralMat);
      bcMesh.scale.setScalar(bcScale);
      bcMesh.castShadow = true;
      bcMesh.receiveShadow = true;
      if (assetRegistry) {
        assetRegistry.registerSlot('branch_coral', cHost, bcMesh, {
          batchRoot: group,
          targetScale: bcScale,
          castShadow: true,
          receiveShadow: true,
        });
      } else {
        cHost.add(bcMesh);
      }
    }

    const colH = Math.max(4, cy + 13.5);
    const pillarGeo = displaceRockGeometry(new THREE.CylinderGeometry(cScale * 0.32, cScale * 0.62, colH, 10, 6), 0.16, 0.7, cIdx + 2.0);
    const pillar = new THREE.Mesh(pillarGeo, rockMat);
    pillar.position.set(cx, -13.0 + colH * 0.5, cz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);

    const centerPt = new THREE.Vector3(cx, cy + cScale * 0.16, cz);
    const normal = new THREE.Vector3(0, 1, 0);
    const scaledPearls = pearlOffsets.map(([ox, oy, oz, rad, note]) => [
      ox * (cScale / 6.0),
      oy,
      oz * (cScale / 6.0),
      rad,
      note,
    ]);
    clusters.push(
      createSanctuaryCluster(
        group, centerPt, normal, scaledPearls, textures, cIdx, isHero,
        0x062c4d, 0x00c8ff, 0x45eeff, allDrops,
      ),
    );
  });

  // 28 Mid-ground abyssal trench basalt cliffs + 16 towering outer reef spires (r = 58..122m)
  const oceanAoPlacements = [];
  const cliffFallbackGeo = buildBasaltCliffGeometry(9);
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    const dist = 74 + rng() * 48;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    const basin = Math.min(18.0, Math.pow(Math.max(0, dist - 54) / 96, 1.45) * 18.0);
    const baseY = -13.2 + basin;
    const hScale = 24 + rng() * 22;
    const cliffHost = new THREE.Group();
    cliffHost.position.set(cx, baseY, cz);
    cliffHost.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
    group.add(cliffHost);

    const cFallback = new THREE.Mesh(cliffFallbackGeo, rockMat);
    cFallback.scale.set(hScale * 0.72, hScale, hScale * 0.72);
    cFallback.castShadow = true;
    cFallback.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('basalt_cliff', cliffHost, cFallback, {
        batchRoot: group,
        targetScale: hScale,
      });
    } else {
      cliffHost.add(cFallback);
    }
  }
  const spireGeo = displaceRockGeometry(new THREE.ConeGeometry(3.2, 24, 9, 5), 0.20, 0.65, 11.4);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.2;
    const dist = 54 + rng() * 22;
    const hScale = 0.75 + rng() * 1.0;
    const sx = Math.cos(ang) * dist;
    const sz = Math.sin(ang) * dist;
    const spire = new THREE.Mesh(spireGeo, rockMat);
    spire.position.set(sx, -13 + 12 * hScale, sz);
    spire.scale.set(0.8 + rng() * 0.8, hScale, 0.8 + rng() * 0.8);
    spire.castShadow = true;
    spire.receiveShadow = true;
    group.add(spire);
    oceanAoPlacements.push([sx, -12.6, sz, 4.4, 0.42]);
  }
  buildContactAoDecals(group, oceanAoPlacements);

  // 58 Multi-blade ruffled underwater kelp clusters anchored on seabed
  const kelpGeo = buildSculptedKelpGeometry();
  const kelpMat = patchWindSwayMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x0b3a38,
      emissive: 0x062624,
      emissiveIntensity: 0.3,
      roughness: 0.65,
      side: THREE.DoubleSide,
    }),
    oceanWindUniforms,
    { amp: 0.72, freq: 0.45, speed: 1.15, minY: 0.0, span: 14.0, power: 1.75, vertLift: 0.04, key: 'ocean_kelp' },
  );
  const kelps = [];
  for (let i = 0; i < 58; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 10 + rng() * 68;
    const basin = dist > 54 ? Math.min(18.0, Math.pow((dist - 54) / 96, 1.45) * 18.0) : 0.0;
    const km = new THREE.Mesh(kelpGeo, kelpMat);
    km.position.set(Math.cos(ang) * dist, -13.0 + basin, Math.sin(ang) * dist);
    km.rotation.y = rng() * Math.PI;
    const sy = 0.65 + rng() * 1.15;
    km.scale.set(0.8 + rng() * 0.5, sy, 0.8 + rng() * 0.5);
    group.add(km);
    kelps.push({ mesh: km, phase: rng() * Math.PI * 2 });
  }

  // 60 Sculpted bioluminescent reef fish with GPU S-wave tail swim (InstancedMesh)
  const FISH_COUNT = 60;
  const fishGeo = buildBiolumFishGeometry();
  const fishUniforms = { uFishTime: { value: 0 } };
  const fishMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    emissive: 0x18bfff,
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.65,
    side: THREE.DoubleSide,
  });
  fishMat.customProgramCacheKey = () => 'biolum_fish_swim_v1';
  fishMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFishTime = fishUniforms.uFishTime;
    shader.vertexShader = `uniform float uFishTime;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float instPhase = 0.0;
      #ifdef USE_INSTANCING
        instPhase = instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.45;
      #endif
      float tailMask = smoothstep(0.24, -0.98, transformed.z);
      transformed.x += sin(uFishTime * 6.4 - transformed.z * 4.8 + instPhase) * tailMask * 0.13;`,
    );
  };
  const fishInst = new THREE.InstancedMesh(fishGeo, fishMat, FISH_COUNT);
  fishInst.frustumCulled = false;
  group.add(fishInst);
  const fishPalette = [0x9cf8ff, 0x7ae2ff, 0xc8f4ff, 0xb8b2ff];
  const fishTintCol = new THREE.Color();
  const fishDummy = new THREE.Object3D();
  const fishData = [];
  for (let i = 0; i < FISH_COUNT; i++) {
    const school = i % 3;
    fishTintCol.setHex(fishPalette[i % fishPalette.length]);
    fishInst.setColorAt(i, fishTintCol);
    fishData.push({
      cx: (school - 1) * 20,
      cz: school === 1 ? -14 : 12,
      baseY: 2 + school * 5 + (rng() - 0.5) * 3,
      radX: 12 + rng() * 12,
      radZ: 10 + rng() * 10,
      speed: 0.28 + rng() * 0.18,
      phase: (i / 20) * Math.PI * 2 + rng() * 0.5,
      scale: 0.60 + rng() * 0.35,
      vortexBlend: 0,
      vortexAngle: rng() * Math.PI * 2,
      vortexRad: 4.0 + rng() * 4.8,
      vortexYOff: (rng() - 0.5) * 4.6,
      vortexSpeed: (rng() < 0.5 ? 1 : -1) * (1.1 + rng() * 0.8),
    });
  }
  if (fishInst.instanceColor) fishInst.instanceColor.needsUpdate = true;

  // 22 Mid-ground towering outer coral canyon walls (r = 56..96m)
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + 0.12 + rng() * 0.18;
    const dist = 56 + rng() * 40;
    const basin = dist > 54 ? Math.min(18.0, Math.pow((dist - 54) / 96, 1.45) * 18.0) : 0.0;
    const hScale = 16 + rng() * 16;
    const cHost = new THREE.Group();
    cHost.position.set(Math.cos(ang) * dist, -13.0 + basin, Math.sin(ang) * dist);
    cHost.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI, (rng() - 0.5) * 0.14);
    group.add(cHost);

    const cMesh = new THREE.Mesh(branchCoralVariants[i % branchCoralVariants.length], branchCoralMat);
    cMesh.scale.setScalar(hScale);
    cMesh.castShadow = true;
    cMesh.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('branch_coral', cHost, cMesh, {
        batchRoot: group,
        targetScale: hScale,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      cHost.add(cMesh);
    }
  }

  // 22 Animated 3D Bioluminescent Jellyfish (14 inner + 8 outer ring)
  const jellyColors = [0x2ce8ff, 0xa86bff, 0x3ef0c4];
  const jellies = [];
  const domeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const jellyRingGeo = new THREE.RingGeometry(0.85, 1.18, 28);
  jellyRingGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 22; i++) {
    const colHex = jellyColors[i % jellyColors.length];
    const jMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(colHex) },
        uPulse: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uPulse;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(max(0.0001, 1.0 - ndv), 1.8);
          float pulse = clamp(uPulse, 0.0, 1.4);
          float a = clamp(0.16 + rim * 0.56 + pulse * (0.22 + rim * 0.28), 0.0, 0.96);
          vec3 col = mix(uColor, vec3(0.82, 0.98, 1.0), clamp(pulse * 0.42, 0.0, 0.48));
          gl_FragColor = vec4(col * a, a);
        }
      `,
    });

    const jGroup = new THREE.Group();
    const sc = 0.9 + rng() * 1.25;
    const dome = new THREE.Mesh(domeGeo, jMat);
    jGroup.add(dome);

    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pulseRingMesh = new THREE.Mesh(jellyRingGeo, pulseRingMat);
    pulseRingMesh.position.y = 0.15;
    pulseRingMesh.visible = false;
    jGroup.add(pulseRingMesh);

    const tentacles = [];
    const tMat = new THREE.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const RIBBON_SEGS = 7;
    const tIndices = [];
    for (let s = 0; s < RIBBON_SEGS - 1; s++) {
      const a = s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      tIndices.push(a, b, c, b, d, c);
    }
    for (let k = 0; k < 9; k++) {
      const isOral = k >= 6;
      const ta = isOral ? ((k - 6) / 3) * Math.PI * 2 + 0.4 : (k / 6) * Math.PI * 2;
      const baseR = isOral ? 0.14 : 0.44;
      const baseW = isOral ? 0.11 : 0.055;
      const stepY = isOral ? 0.34 : 0.44;
      const verts = new Float32Array(RIBBON_SEGS * 2 * 3);
      const pxDir = -Math.sin(ta);
      const pzDir = Math.cos(ta);
      for (let s = 0; s < RIBBON_SEGS; s++) {
        const taper = 1.0 - s / (RIBBON_SEGS + 0.6);
        const w = baseW * taper;
        const cx = Math.cos(ta) * (baseR - s * (isOral ? 0.01 : 0.025));
        const cy = -s * stepY;
        const cz = Math.sin(ta) * (baseR - s * (isOral ? 0.01 : 0.025));
        const i6 = s * 6;
        verts[i6] = cx - pxDir * w;
        verts[i6 + 1] = cy;
        verts[i6 + 2] = cz - pzDir * w;
        verts[i6 + 3] = cx + pxDir * w;
        verts[i6 + 4] = cy;
        verts[i6 + 5] = cz + pzDir * w;
      }
      const tGeo = new THREE.BufferGeometry();
      tGeo.setIndex(tIndices);
      tGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      const ribbon = new THREE.Mesh(tGeo, tMat);
      jGroup.add(ribbon);
      tentacles.push({ tGeo, angle: ta, baseR, baseW, stepY, isOral, segs: RIBBON_SEGS });
    }

    const ang = i >= 14 ? ((i - 14) / 8) * Math.PI * 2 + rng() * 0.3 : rng() * Math.PI * 2;
    const dist = i >= 14 ? 44 + rng() * 22 : 12 + rng() * 44;
    jGroup.position.set(Math.cos(ang) * dist, 1 + rng() * 20, Math.sin(ang) * dist);
    jGroup.scale.setScalar(sc);
    group.add(jGroup);
    jellies.push({
      group: jGroup,
      dome,
      jMat,
      tMat,
      pulseRingMesh,
      pulseRingMat,
      ringAge: 1.0,
      ringActive: false,
      tentacles,
      sc,
      playCd: 0,
      baseY: jGroup.position.y,
      baseX: jGroup.position.x,
      baseZ: jGroup.position.z,
      phase: rng() * Math.PI * 2,
      speed: 0.85 + rng() * 0.55,
    });
  }

  // 360 Rising underwater bubbles
  const BUBBLE_COUNT = 360;
  const bPos = new Float32Array(BUBBLE_COUNT * 3);
  const bSpeed = new Float32Array(BUBBLE_COUNT);
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    bPos[i * 3] = (rng() - 0.5) * 120;
    bPos[i * 3 + 1] = -12 + rng() * 45;
    bPos[i * 3 + 2] = (rng() - 0.5) * 120;
    bSpeed[i] = 1.6 + rng() * 2.6;
  }
  const bubbleGeo = new THREE.BufferGeometry();
  bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  const bubbleMat = new THREE.PointsMaterial({
    map: textures.glowTex,
    color: 0x7aeaff,
    size: 0.36,
    transparent: true,
    opacity: 0.40,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  group.add(new THREE.Points(bubbleGeo, bubbleMat));

  // 3 Helical Rising Ocean Current Pillars (fly inside for gentle buoyant lift)
  const currents = [];
  const currentCoords = [[-20, -14], [22, -8], [0, 22]];
  const curCylGeo = new THREE.CylinderGeometry(2.6, 3.6, 32, 24, 1, true);
  const curPts = [];
  for (let s = 0; s <= 40; s++) {
    const f = s / 40;
    const a = f * Math.PI * 6;
    curPts.push(new THREE.Vector3(Math.cos(a) * (2.6 - f * 0.5), -16 + f * 32, Math.sin(a) * (2.6 - f * 0.5)));
  }
  const curHelixGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curPts), 44, 0.08, 6, false);
  const curRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x62f4ff,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let c = 0; c < currentCoords.length; c++) {
    const [cx, cz] = currentCoords[c];
    const cMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x2ce8ff) },
        uBoost: { value: 0 },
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
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uBoost;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float vf = pow(max(0.0001, sin(vUv.y * 3.14159265)), 1.25);
          float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(max(0.0001, 1.0 - ndv), 1.4);
          float helix = 0.5 + 0.5 * sin(vUv.x * 18.84955 + vUv.y * 12.0 - uTime * 3.8);
          float a = vf * (0.08 + rim * 0.18) * (0.45 + 0.55 * helix) * (1.0 + clamp(uBoost, 0.0, 1.5) * 1.45);
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    const pillar = new THREE.Mesh(curCylGeo, cMat);
    pillar.position.set(cx, 6.0, cz);
    group.add(pillar);
    const ribbon = new THREE.Mesh(curHelixGeo, curRibbonMat);
    ribbon.position.set(cx, 6.0, cz);
    group.add(ribbon);
    currents.push({ x: cx, z: cz, minY: -10.5, maxY: 22.0, radius: 4.5, mat: cMat, ribbon, toastCooldown: 0, dustCd: 0 });
  }

  const abyssalManta = buildAbyssalMantaLandmark(group, textures, rng);
  const portal = buildRealmPortal(group, [0, 11.5, -54], 0x2ce8ff, textures.glowTex);
  let jellyFrame = 0;

  function update(dt, t, playerPos, spectrum = null) {
    oceanWindUniforms.uWindTime.value = t;
    fishUniforms.uFishTime.value = t;
    surfaceMat.uniforms.uTime.value = t;
    portal.update(dt, t);
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    const chorus = spectrum ? Math.max(0, Math.min(1, spectrum.chorusLevel || 0)) : 0;
    fishMat.emissiveIntensity = 0.42 + chorus * 0.34 + beat * 0.16;
    const beatHit = Boolean(spectrum && spectrum.beatHit);
    causticUniforms.uCausticTime.value = t;
    causticUniforms.uCausticBoost.value = bass + beat * 0.5 + chorus * 0.85;
    abyssalManta.update(dt, t, spectrum);
    curRibbonMat.opacity = Math.min(0.88, 0.44 + chorus * 0.36 + beat * 0.10);
    for (const cur of currents) {
      cur.mat.uniforms.uTime.value = t * (1.0 + chorus * 0.65);
      cur.mat.uniforms.uBoost.value = chorus * 0.9 + beat * 0.25;
      cur.ribbon.rotation.y += dt * (0.85 + chorus * 1.65);
    }
    for (const an of anemones) {
      an.group.rotation.x = an.baseRx + 0.08 * Math.sin(t * 1.45 + an.phase);
      an.group.rotation.z = an.baseRz + 0.08 * Math.cos(t * 1.25 + an.phase);
    }
    anemoneMat.emissiveIntensity = 0.68 + bass * 0.45 + beat * 0.25;
    branchCoralMat.emissiveIntensity = 0.38 + bass * 0.32;
    for (const kp of kelps) {
      let swayZ = 0;
      let swayX = 0;
      if (playerPos && playerPos.y < 4) {
        const dx = kp.mesh.position.x - playerPos.x;
        const dz = kp.mesh.position.z - playerPos.z;
        const d = Math.hypot(dx, dz);
        if (d < 6.5) {
          const str = (1.0 - d / 6.5) * 0.42;
          const len = Math.max(0.2, d);
          swayZ = -(dx / len) * str;
          swayX = (dz / len) * str;
        }
      }
      kp.mesh.rotation.z = 0.03 * Math.sin(t * 0.95 + kp.phase) + swayZ;
      kp.mesh.rotation.x = 0.02 * Math.cos(t * 0.75 + kp.phase) + swayX;
    }

    for (let i = 0; i < FISH_COUNT; i++) {
      const f = fishData[i];
      const ang = t * f.speed + f.phase;
      const baseFx = f.cx + Math.cos(ang) * f.radX;
      const baseFz = f.cz + Math.sin(ang * 2.0) * f.radZ * 0.55;
      const baseFy = f.baseY + Math.sin(t * 1.4 + f.phase) * 0.9;
      const baseVx = -Math.sin(ang) * f.radX * f.speed;
      const baseVz = Math.cos(ang * 2.0) * f.radZ * 0.55 * 2.0 * f.speed;

      const nearPlayer = Boolean(
        playerPos &&
        Math.hypot(playerPos.x - baseFx, playerPos.y - baseFy, playerPos.z - baseFz) < 18.0,
      );
      f.vortexBlend += ((nearPlayer ? 1.0 : 0.0) - f.vortexBlend) * Math.min(1, dt * (nearPlayer ? 1.45 : 0.75));
      f.vortexAngle += f.vortexSpeed * dt;

      let fx = baseFx;
      let fy = baseFy;
      let fz = baseFz;
      let vx = baseVx;
      let vz = baseVz;
      if (f.vortexBlend > 0.005 && playerPos) {
        const vorX = playerPos.x + Math.cos(f.vortexAngle) * f.vortexRad;
        const vorZ = playerPos.z + Math.sin(f.vortexAngle) * f.vortexRad;
        const vorY = playerPos.y + f.vortexYOff + Math.sin(t * 1.8 + f.phase) * 0.55;
        const vorVx = -Math.sin(f.vortexAngle) * f.vortexRad * f.vortexSpeed;
        const vorVz = Math.cos(f.vortexAngle) * f.vortexRad * f.vortexSpeed;
        fx = baseFx + (vorX - baseFx) * f.vortexBlend;
        fy = baseFy + (vorY - baseFy) * f.vortexBlend;
        fz = baseFz + (vorZ - baseFz) * f.vortexBlend;
        vx = baseVx + (vorVx - baseVx) * f.vortexBlend;
        vz = baseVz + (vorVz - baseVz) * f.vortexBlend;
      }

      fishDummy.position.set(fx, fy, fz);
      fishDummy.rotation.set(0, Math.atan2(vx, vz), Math.sin(t * 4.2 + i) * 0.08);
      fishDummy.scale.setScalar(f.scale);
      fishDummy.updateMatrix();
      fishInst.setMatrixAt(i, fishDummy.matrix);
    }
    fishInst.instanceMatrix.needsUpdate = true;

    const syncPulseWave = 0.5 + 0.5 * Math.sin(t * 2.8);
    const triggerJellyRipple = (beatHit && chorus > 0.32) || (chorus > 0.62 && syncPulseWave > 0.97);
    for (const j of jellies) {
      const p = t * j.speed + j.phase;
      const indPulse = Math.sin(p);
      const syncSine = Math.sin(t * 2.8);
      const pulse = indPulse * (1.0 - chorus * 0.72) + syncSine * (chorus * 0.72);
      const fftAmp = 0.14 + bass * 0.14 + beat * 0.08 + chorus * 0.12;
      j.dome.scale.set(1.0 + fftAmp * pulse + beat * 0.06, 1.0 - fftAmp * 1.12 * pulse, 1.0 + fftAmp * pulse + beat * 0.06);
      j.jMat.uniforms.uPulse.value = chorus * (0.45 + 0.55 * syncPulseWave) + beat * 0.42;
      j.tMat.opacity = Math.min(0.92, 0.48 + chorus * 0.34 + beat * 0.12);
      if (triggerJellyRipple && !j.ringActive) {
        j.ringActive = true;
        j.ringAge = 0;
        j.pulseRingMesh.visible = true;
        j.pulseRingMesh.scale.setScalar(1.0);
        j.pulseRingMat.opacity = 0.58;
      }
      if (j.ringActive) {
        j.ringAge += dt / 1.15;
        if (j.ringAge >= 1.0) {
          j.ringActive = false;
          j.pulseRingMesh.visible = false;
          j.pulseRingMat.opacity = 0;
        } else {
          const u = j.ringAge;
          j.pulseRingMesh.scale.setScalar(1.0 + u * 3.4);
          j.pulseRingMat.opacity = (0.48 + chorus * 0.20) * (1.0 - u) * (1.0 - u);
        }
      }
      let offX = 0;
      let offZ = 0;
      if (playerPos) {
        const dx = j.baseX - playerPos.x;
        const dy = j.baseY - playerPos.y;
        const dz = j.baseZ - playerPos.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < 6.5) {
          const push = (1.0 - d / 6.5) * 2.2;
          const lenXZ = Math.max(0.2, Math.hypot(dx, dz));
          offX = (dx / lenXZ) * push;
          offZ = (dz / lenXZ) * push;
        }
      }
      j.group.position.y = j.baseY + Math.sin(p * 0.5) * 2.4;
      j.group.position.x = j.baseX + Math.cos(t * 0.25 + j.phase) * 1.4 + offX;
      j.group.position.z = j.baseZ + Math.sin(t * 0.22 + j.phase) * 1.4 + offZ;

      const jDistSq = playerPos
        ? ((j.baseX - playerPos.x) * (j.baseX - playerPos.x) + (j.baseZ - playerPos.z) * (j.baseZ - playerPos.z))
        : 0;
      if ((jellyFrame & 1) === 0 && jDistSq < 3136) {
        for (const tn of j.tentacles) {
          const arr = tn.tGeo.attributes.position.array;
          const pxDir = -Math.sin(tn.angle);
          const pzDir = Math.cos(tn.angle);
          for (let s = 1; s < tn.segs; s++) {
            const sway = Math.sin(t * 2.5 - s * 0.62 + j.phase + tn.angle) * (0.075 * s) * (tn.isOral ? 0.65 : 1.0);
            const taper = 1.0 - s / (tn.segs + 0.6);
            const w = tn.baseW * taper * (tn.isOral ? (1.0 + 0.35 * Math.sin(s * 2.1 + t * 3.0)) : 1.0);
            const cx = Math.cos(tn.angle) * (tn.baseR - s * (tn.isOral ? 0.01 : 0.025)) + sway;
            const cy = -s * tn.stepY;
            const cz = Math.sin(tn.angle) * (tn.baseR - s * (tn.isOral ? 0.01 : 0.025)) + sway * 0.7;
            const i6 = s * 6;
            arr[i6] = cx - pxDir * w;
            arr[i6 + 1] = cy;
            arr[i6 + 2] = cz - pzDir * w;
            arr[i6 + 3] = cx + pxDir * w;
            arr[i6 + 4] = cy;
            arr[i6 + 5] = cz + pzDir * w;
          }
          tn.tGeo.attributes.position.needsUpdate = true;
        }
      }
    }
    jellyFrame += 1;

    const arr = bubbleGeo.attributes.position.array;
    const px = playerPos ? playerPos.x : 0;
    const py = playerPos ? playerPos.y : 8;
    const pz = playerPos ? playerPos.z : 0;
    const bubbleClimbMul = 1.0 + chorus * 1.45 + beat * 0.35;
    bubbleMat.opacity = Math.min(0.88, 0.40 + chorus * 0.36 + beat * 0.12);
    bubbleMat.size = 0.36 + chorus * 0.24;
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const i3 = i * 3;
      arr[i3] += Math.sin(t * 1.2 + i) * 0.35 * (1.0 + chorus * 0.6) * dt;
      arr[i3 + 1] += bSpeed[i] * bubbleClimbMul * dt;
      if (arr[i3] - px > 46) arr[i3] -= 92;
      else if (arr[i3] - px < -46) arr[i3] += 92;
      if (arr[i3 + 2] - pz > 46) arr[i3 + 2] -= 92;
      else if (arr[i3 + 2] - pz < -46) arr[i3 + 2] += 92;
      if (arr[i3 + 1] > py + 26) {
        arr[i3 + 1] = py - 18;
        arr[i3] = px + (rng() - 0.5) * 92;
        arr[i3 + 2] = pz + (rng() - 0.5) * 92;
      } else if (arr[i3 + 1] < py - 18) {
        arr[i3 + 1] += 44;
      }
    }
    bubbleGeo.attributes.position.needsUpdate = true;
  }

  function interact(dt, _t, playerPos, playerVel, audio, stardust, worldApi, opts = {}) {
    for (const cur of currents) {
      if (cur.toastCooldown > 0) cur.toastCooldown = Math.max(0, cur.toastCooldown - dt);
      if (cur.dustCd > 0) cur.dustCd = Math.max(0, cur.dustCd - dt);
    }
    for (const j of jellies) {
      if (j.playCd > 0) j.playCd = Math.max(0, j.playCd - dt);
    }
    if (opts.perched || !playerPos) return null;

    // Jellyfish underwater marimba bell wind-chime
    for (const j of jellies) {
      if (j.playCd > 0) continue;
      const trigRad = 3.5 * (j.sc || 1.0);
      if (j.group.position.distanceToSquared(playerPos) < trigRad * trigRad) {
        j.playCd = 1.6;
        j.jMat.uniforms.uPulse.value = 1.3;
        j.ringActive = true;
        j.ringAge = 0;
        j.pulseRingMesh.visible = true;
        j.pulseRingMesh.scale.setScalar(1.0);
        j.pulseRingMat.opacity = 0.72;
        if (playerVel) {
          playerVel.y = Math.max(playerVel.y, 2.8);
        }
        if (worldApi && typeof worldApi.spawnCausticRing === 'function') {
          worldApi.spawnCausticRing(j.group.position, new THREE.Vector3(0, 1, 0), 4.6, 0x62f4ff);
        }
        if (stardust && typeof stardust.emit === 'function') {
          for (let k = 0; k < 10; k++) {
            const ang = (k / 10) * Math.PI * 2;
            stardust.emit(
              new THREE.Vector3(j.group.position.x + Math.cos(ang) * 0.8, j.group.position.y + 0.3, j.group.position.z + Math.sin(ang) * 0.8),
              new THREE.Vector3(Math.cos(ang) * 1.2, 2.2 + Math.random() * 1.4, Math.sin(ang) * 1.2),
              0x72f8ff,
              1.15,
              1,
            );
          }
        }
        if (audio) {
          const noteIdx = Math.max(0, Math.min(6, Math.round((j.baseY - 1) / 3.2)));
          if (typeof audio.playInstrument === 'function') {
            audio.playInstrument('marimba', j.group.position, noteIdx, { vel: 0.85 });
          } else if (typeof audio.chime === 'function') {
            const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25];
            audio.chime(j.group.position, sc[noteIdx % sc.length], 0.5);
          }
        }
        return { type: 'jelly_marimba', message: '♪ 深海水母风铃 · 温润马林巴回声' };
      }
    }

    for (const cur of currents) {
      if (playerPos.y < cur.minY || playerPos.y > cur.maxY) continue;
      const dx = playerPos.x - cur.x;
      const dz = playerPos.z - cur.z;
      const horiz = Math.hypot(dx, dz);
      if (horiz < cur.radius) {
        if (playerVel) {
          playerVel.y = Math.min(9.2, playerVel.y + 13.5 * dt);
          const len = Math.max(0.5, horiz);
          playerVel.x += (-dz / len) * 2.2 * dt;
          playerVel.z += (dx / len) * 2.2 * dt;
        }
        if (cur.dustCd <= 0 && stardust && typeof stardust.emit === 'function') {
          cur.dustCd = 0.08;
          stardust.emit(
            new THREE.Vector3(playerPos.x + (Math.random() - 0.5) * 1.8, playerPos.y - 0.6, playerPos.z + (Math.random() - 0.5) * 1.8),
            new THREE.Vector3(0, 3.8 + Math.random() * 1.5, 0),
            0x62f4ff,
            1.1,
            1,
          );
        }
        if (cur.toastCooldown <= 0) {
          cur.toastCooldown = 4.5;
          if (audio) {
            const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25];
            if (typeof audio.chime === 'function') audio.chime(playerPos, sc[1 % sc.length], 0.45, { decay: 1.5, send: 0.92 });
            if (typeof audio.swipeBreeze === 'function') audio.swipeBreeze(0.42);
          }
          return { type: 'ocean_current', message: '🌊 乘上深海螺旋洋流 · 顺流上浮' };
        }
        return null;
      }
    }
    return null;
  }

  return { clusters, allDrops, dropSurfaces, portal, update, interact, jellies };
}

/** 4. Starlit Crystal Lake: real-time planar mirror lake, mountain horizon, Milky Way sky, craggy basalt crystal islands & lotuses. */
export function buildStarlitRuinsRealm(group, textures, rng, assetRegistry = null) {
  const clusters = [];
  const allDrops = [];
  const dropSurfaces = [];

  buildHorizonSilhouette(group, 168, -12, 16, 0x050618, 9.2);
  const sky = buildMoonAndSky(group, [-55, 82, -108], 0x9aa8ff, 2000, true, textures, rng);

  // Real-time Planar Mirror Starlit Lake reflecting Milky Way, mountains, islands & butterflies
  const lake = createReflectiveWater(new THREE.CircleGeometry(265, 64), {
    waterNormals: textures.waterNormal,
    sunDirection: new THREE.Vector3(-55, 78, -95).normalize(),
    sunColor: 0x9aa8ff,
    waterColor: 0x040718,
    distortionScale: 1.15,
    size: 1.5,
    rf0: 0.16,
  });
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = -10;
  group.add(lake);

  // 9 Craggy Displaced Floating Basalt Crystal Sanctuaries
  const rockPbr = textures.rockPbr || textures.rockTex;
  const basaltMat = new THREE.MeshStandardMaterial({
    map: rockPbr.map,
    normalMap: rockPbr.normal || null,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: rockPbr.roughness,
    color: 0x2c345c,
    roughness: 0.80,
    metalness: 0.08,
  });
  const crysCyanMat = new THREE.MeshPhysicalMaterial({
    map: textures.crystalTex.map,
    bumpMap: textures.crystalTex.bump,
    bumpScale: 0.25,
    color: 0x2a78a8,
    emissive: 0x1fc4ff,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    envMapIntensity: 1.6,
    flatShading: true,
  });
  const crysVioletMat = new THREE.MeshPhysicalMaterial({
    map: textures.crystalTex.map,
    bumpMap: textures.crystalTex.bump,
    bumpScale: 0.25,
    color: 0x4b2482,
    emissive: 0x9b5eff,
    emissiveIntensity: 0.44,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    envMapIntensity: 1.6,
    flatShading: true,
  });
  const crysVariants = [
    buildCrystalClusterGeometry(1),
    buildCrystalClusterGeometry(2),
    buildCrystalClusterGeometry(3),
  ];

  const islandConfigs = [
    [0, 1.5, -14, 6.8, true],
    [-24, 5.0, -24, 5.4, false],
    [25, 7.5, -22, 5.4, false],
    [-36, 12.0, 4, 5.0, false],
    [38, 10.0, 8, 5.6, false],
    [-22, 16.5, 30, 5.0, false],
    [24, 19.0, 28, 5.2, false],
    [0, 21.0, -46, 6.2, false],
    [3, -2.5, 38, 5.4, false],
  ];
  const starDropOffsets = [
    [0.0, 0.0, 0.0, 0.88, 0],
    [1.8, 0.0, 0.8, 0.48, 2],
    [-1.8, 0.0, -0.7, 0.46, 3],
    [0.8, 0.0, -1.9, 0.48, 4],
    [-0.9, 0.0, 1.8, 0.38, 5],
  ];

  const islands = [];
  islandConfigs.forEach(([ix, iy, iz, rad, isHero], cIdx) => {
    const islGroup = new THREE.Group();
    islGroup.position.set(ix, iy, iz);
    group.add(islGroup);

    // Sculpted craggy floating basalt rock + flat top landing ledge
    const cragGeo = displaceRockGeometry(new THREE.ConeGeometry(rad, rad * 1.4, 14, 5), 0.22, 0.9, cIdx + 5.0);
    cragGeo.rotateX(Math.PI);
    cragGeo.translate(0, -rad * 0.45, 0);
    const cragMesh = new THREE.Mesh(cragGeo, basaltMat);
    cragMesh.castShadow = true;
    cragMesh.receiveShadow = true;
    islGroup.add(cragMesh);

    const slabGeo = displaceRockGeometry(new THREE.CylinderGeometry(rad * 0.94, rad * 0.82, 1.3, 14, 2), 0.08, 1.4, cIdx + 1.2);
    const sp = slabGeo.attributes.position;
    for (let k = 0; k < sp.count; k++) {
      if (sp.getY(k) > 0.48) sp.setY(k, 0.55);
    }
    slabGeo.computeVertexNormals();
    const slab = new THREE.Mesh(slabGeo, basaltMat);
    slab.castShadow = true;
    slab.receiveShadow = true;
    islGroup.add(slab);
    slab.updateMatrixWorld(true);
    dropSurfaces.push(slab);

    // Clustered multi-prism faceted quartz crystal formations around island rim
    for (let k = 0; k < 5; k++) {
      const ca = (k / 5) * Math.PI * 2 + rng() * 0.38;
      const cScale = 1.9 + rng() * 1.9;
      const isCyan = k % 2 === 0;
      const crysHost = new THREE.Group();
      crysHost.position.set(Math.cos(ca) * (rad * 0.74), 0.42, Math.sin(ca) * (rad * 0.74));
      crysHost.rotation.set(Math.sin(ca) * 0.22, ca + rng() * 0.8, -Math.cos(ca) * 0.22);
      islGroup.add(crysHost);

      const cr = new THREE.Mesh(
        crysVariants[(cIdx + k) % crysVariants.length],
        isCyan ? crysCyanMat : crysVioletMat,
      );
      cr.scale.setScalar(cScale);
      cr.castShadow = true;
      cr.receiveShadow = true;
      if (assetRegistry) {
        assetRegistry.registerSlot('crystal_cluster', crysHost, cr, {
          batchRoot: group,
          dynamic: true,
          targetScale: cScale,
          castShadow: true,
          receiveShadow: true,
          emissiveTint: isCyan ? 0x1fc4ff : 0x9b5eff,
          emissiveIntensity: 0.45,
        });
      } else {
        crysHost.add(cr);
      }
    }

    const topCenter = new THREE.Vector3(ix, iy + 0.58, iz);
    const normal = new THREE.Vector3(0, 1, 0);
    const scaledStarDrops = starDropOffsets.map(([ox, oy, oz, r, note]) => [
      ox * (rad / 6.0),
      0.0,
      oz * (rad / 6.0),
      r,
      note,
    ]);
    clusters.push(
      createSanctuaryCluster(
        group, topCenter, normal, scaledStarDrops, textures, cIdx, isHero,
        0x221048, 0x8f66ff, 0xa89eff, allDrops,
      ),
    );
    islands.push({ group: islGroup, baseY: iy, phase: cIdx * 0.9 });
  });

  // 6 Segmented weathered ancient stone archways rising from the mirror lake (resonant fly-through portals)
  const archGeo = buildSegmentedArchwayGeometry(9.5, 0.72, 1);
  const archMat = new THREE.MeshStandardMaterial({
    map: rockPbr.map,
    normalMap: rockPbr.normal || null,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: rockPbr.roughness,
    color: 0x2c3664,
    emissive: 0x263274,
    emissiveIntensity: 0.22,
    roughness: 0.80,
  });
  const archRuneGeo = new THREE.TorusGeometry(8.6, 0.09, 6, 32, Math.PI);
  const archways = [];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.4;
    const dist = 38 + (i % 2) * 10;
    const ax = Math.cos(ang) * dist;
    const az = Math.sin(ang) * dist;
    const rotY = -ang + Math.PI * 0.5;

    const archHost = new THREE.Group();
    archHost.position.set(ax, -10.2, az);
    archHost.rotation.y = rotY;
    group.add(archHost);

    const arch = new THREE.Mesh(archGeo, archMat);
    arch.castShadow = true;
    arch.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('ancient_arch', archHost, arch, {
        batchRoot: group,
        targetScale: 19.8,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      archHost.add(arch);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x9aa8ff,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const rune = new THREE.Mesh(archRuneGeo, ringMat);
    rune.position.set(ax, -7.3, az);
    rune.rotation.y = rotY;
    group.add(rune);

    archways.push({
      center: new THREE.Vector3(ax, -3.5, az),
      normal: new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY)).normalize(),
      ringMat,
      cooldown: 0,
      flash: 0,
      idx: i,
    });
  }

  // 6 Monumental Starlit Obelisks & 6 Cutaway Starlit Lantern Pillars (Sculta .glb + InstancedMesh)
  const obeliskFallbackGeo = buildStarObeliskGeometry();
  const lanternFallbackGeo = buildStarLanternPillarGeometry();
  for (let i = 0; i < 6; i++) {
    const obAng = (i / 6) * Math.PI * 2 + 0.4 + Math.PI / 6;
    const obDist = 44.0;
    const obHost = new THREE.Group();
    obHost.position.set(Math.cos(obAng) * obDist, -10.2, Math.sin(obAng) * obDist);
    obHost.rotation.y = -obAng + Math.PI * 0.5;
    group.add(obHost);

    const obFallback = new THREE.Mesh(obeliskFallbackGeo, archMat);
    obFallback.castShadow = true;
    obFallback.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('star_obelisk', obHost, obFallback, {
        batchRoot: group,
        targetScale: 16.5,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      obFallback.scale.setScalar(16.5);
      obHost.add(obFallback);
    }

    const lnAng = (i / 6) * Math.PI * 2 + 0.65;
    const lnDist = 28.0;
    const lnHost = new THREE.Group();
    lnHost.position.set(Math.cos(lnAng) * lnDist, -10.1, Math.sin(lnAng) * lnDist);
    lnHost.rotation.y = -lnAng + Math.PI * 0.5;
    group.add(lnHost);

    const lnFallback = new THREE.Mesh(lanternFallbackGeo, archMat);
    lnFallback.castShadow = true;
    lnFallback.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('star_lantern_pillar', lnHost, lnFallback, {
        batchRoot: group,
        targetScale: 8.2,
        castShadow: true,
        receiveShadow: true,
      });
    } else {
      lnFallback.scale.setScalar(8.2);
      lnHost.add(lnFallback);
    }
  }

  // 24 Lakeshore basalt mountain crag outcrops & 10 weathered ruined colonnades (r = 76..126m, batched)
  const starBasaltGeo = buildBasaltCliffGeometry(19);
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dist = 78 + rng() * 48;
    const hScale = 22 + rng() * 24;
    const cHost = new THREE.Group();
    cHost.position.set(Math.cos(ang) * dist, -10.4, Math.sin(ang) * dist);
    cHost.rotation.set((rng() - 0.5) * 0.10, rng() * Math.PI * 2, (rng() - 0.5) * 0.10);
    group.add(cHost);

    const cFallback = new THREE.Mesh(starBasaltGeo, basaltMat);
    cFallback.scale.set(hScale * 0.75, hScale, hScale * 0.75);
    cFallback.receiveShadow = true;
    if (assetRegistry) {
      assetRegistry.registerSlot('basalt_cliff', cHost, cFallback, {
        batchRoot: group,
        targetScale: hScale,
      });
    } else {
      cHost.add(cFallback);
    }
  }

  const colonnadeFallbackGeo = buildRuinColonnadeGeometry();
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + 0.25 + (rng() - 0.5) * 0.18;
    const dist = 74 + rng() * 34;
    const hScale = 14 + rng() * 8;
    const rHost = new THREE.Group();
    rHost.position.set(Math.cos(ang) * dist, -10.2, Math.sin(ang) * dist);
    rHost.rotation.y = -ang + Math.PI * 0.5 + (rng() - 0.5) * 0.35;
    group.add(rHost);

    const rFallback = new THREE.Mesh(colonnadeFallbackGeo, archMat);
    rFallback.scale.setScalar(hScale);
    if (assetRegistry) {
      assetRegistry.registerSlot('ruin_colonnade', rHost, rFallback, {
        batchRoot: group,
        targetScale: hScale,
      });
    } else {
      rHost.add(rFallback);
    }
  }

  // Pre-allocated 4.2s glowing starlight wake pool over mirror lake
  const WAKE_COUNT = 28;
  const wakeGeo = new THREE.PlaneGeometry(3.0, 3.0);
  wakeGeo.rotateX(-Math.PI / 2);
  const lakeWakes = [];
  let wakeCursor = 0;
  let wakeSpawnTimer = 0;
  for (let i = 0; i < WAKE_COUNT; i++) {
    const wMat = new THREE.MeshBasicMaterial({
      map: textures.glowTex,
      color: 0xaad8ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wMesh = new THREE.Mesh(wakeGeo, wMat);
    wMesh.visible = false;
    group.add(wMesh);
    lakeWakes.push({ mesh: wMesh, mat: wMat, active: false, age: 0, maxLife: 4.2 });
  }

  // 18 Sculpted notched lily pads + double-tier curved spoon lotus crowns resting on the lake (clickable dropSurfaces)
  const { padGeo, petalsGeo, coreGeo } = buildOrganicLotusParts();
  const padMat = new THREE.MeshPhysicalMaterial({
    color: 0x122640,
    roughness: 0.35,
    clearcoat: 0.5,
    side: THREE.DoubleSide,
  });
  const petalMat = patchBiolumSssMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0x5aa6ff,
      emissive: 0x3b8eff,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      clearcoat: 0.8,
      side: THREE.DoubleSide,
    }),
    { color: 0x7cb8ff, rimStrength: 0.44, sssStrength: 0.34, rimPower: 2.2, key: 'lotus_sss' },
  );
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffdf9a });

  for (let i = 0; i < 18; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 10 + rng() * 48;
    const sc = 0.72 + rng() * 0.78;
    const lGroup = new THREE.Group();
    lGroup.position.set(Math.cos(ang) * dist, -9.95, Math.sin(ang) * dist);
    lGroup.rotation.y = rng() * Math.PI * 2;
    lGroup.scale.setScalar(sc);
    group.add(lGroup);

    const pad = new THREE.Mesh(padGeo, padMat);
    pad.receiveShadow = true;
    lGroup.add(pad);
    pad.updateMatrixWorld(true);
    dropSurfaces.push(pad);

    const lotusHost = new THREE.Group();
    lotusHost.position.y = 0.04;
    lGroup.add(lotusHost);

    const flowerGroup = new THREE.Group();
    flowerGroup.add(new THREE.Mesh(petalsGeo, petalMat));
    flowerGroup.add(new THREE.Mesh(coreGeo, coreMat));
    if (assetRegistry) {
      assetRegistry.registerSlot('star_lotus', lotusHost, flowerGroup, {
        batchRoot: group,
        targetScale: 2.3,
      });
    } else {
      lotusHost.add(flowerGroup);
    }
  }

  // 28 Floating outer star-ring crystal clusters orbiting slowly in r = 46..70m (InstancedMesh)
  const outerCrystalGroup = new THREE.Group();
  const outerCrysGeo = crysVariants[0];
  const outerCrysInst = new THREE.InstancedMesh(outerCrysGeo, crysCyanMat, 28);
  const crysDummy = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const dist = 46 + rng() * 24;
    crysDummy.position.set(Math.cos(ang) * dist, -2 + rng() * 26, Math.sin(ang) * dist);
    crysDummy.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI, (rng() - 0.5) * 0.45);
    crysDummy.scale.setScalar(2.8 + rng() * 2.4);
    crysDummy.updateMatrix();
    outerCrysInst.setMatrixAt(i, crysDummy.matrix);
  }
  outerCrysInst.instanceMatrix.needsUpdate = true;
  outerCrystalGroup.add(outerCrysInst);
  group.add(outerCrystalGroup);

  const orrery = buildCelestialOrreryLandmark(group, textures, rng);
  const portal = buildRealmPortal(group, [0, 11.0, -56], 0x9aa8ff, textures.glowTex);

  // 7 Ascending Crystal Harp Pillars over the mirror lake (pentatonic interactive harp arc)
  const crystalHarps = [];
  const harpRingGeo = new THREE.TorusGeometry(1.15, 0.045, 6, 24);
  harpRingGeo.rotateX(Math.PI / 2);
  const harpColors = [0x42efff, 0x9b7aff, 0xffe49c];
  for (let i = 0; i < 7; i++) {
    const ang = -0.96 + (i / 6) * 1.92;
    const rad = 21.0;
    const baseY = -2.2 + i * 1.25;
    const h = 3.2 + i * 0.55;
    const colHex = harpColors[i % harpColors.length];
    const pGeo = new THREE.CylinderGeometry(0.18, 0.34, h, 6);
    const pMat = new THREE.MeshPhysicalMaterial({
      color: colHex,
      emissive: colHex,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.86,
      clearcoat: 0.9,
    });
    const mesh = new THREE.Mesh(pGeo, pMat);
    mesh.position.set(Math.sin(ang) * rad, baseY, -Math.cos(ang) * rad);
    group.add(mesh);

    const rMat = new THREE.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(harpRingGeo, rMat);
    mesh.add(ringMesh);

    crystalHarps.push({
      mesh,
      mat: pMat,
      ringMesh,
      ringMat: rMat,
      baseY,
      noteIdx: i,
      colorHex: colHex,
      cooldown: 0,
      flash: 0,
    });
  }

  function update(dt, t, _playerPos, spectrum = null) {
    lake.material.uniforms.time.value += dt * 0.22;
    sky.update(dt, t, spectrum);
    orrery.update(dt, t, spectrum);
    portal.update(dt, t);
    const high = spectrum ? spectrum.high : 0;
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    const chorus = spectrum ? Math.max(0, Math.min(1, spectrum.chorusLevel || 0)) : 0;
    outerCrystalGroup.rotation.y += dt * (0.025 + chorus * 0.085);
    crysCyanMat.emissiveIntensity = 0.45 + high * 0.52 + bass * 0.22 + chorus * 0.78 + beat * 0.28;
    crysVioletMat.emissiveIntensity = 0.44 + bass * 0.48 + high * 0.24 + chorus * 0.78 + beat * 0.28;
    for (const isl of islands) {
      isl.group.position.y = isl.baseY + Math.sin(t * 0.55 + isl.phase) * 0.22;
    }
    for (const harp of crystalHarps) {
      harp.mesh.position.y = harp.baseY + Math.sin(t * 1.4 + harp.noteIdx * 0.6) * 0.26;
      if (harp.flash > 0) {
        harp.flash = Math.max(0, harp.flash - dt * 1.4);
      }
      harp.mat.emissiveIntensity = 0.55 + chorus * 0.55 + harp.flash * 1.35;
      harp.ringMat.opacity = Math.min(0.95, 0.25 + chorus * 0.25 + harp.flash * 0.72);
      harp.ringMesh.scale.setScalar(1.0 + harp.flash * 0.65);
    }
    const baseArchOp = 0.26 + chorus * 0.36 + beat * 0.14;
    for (const arch of archways) {
      if (arch.flash > 0) {
        arch.flash = Math.max(0, arch.flash - dt * 1.15);
      }
      arch.ringMat.opacity = Math.min(0.95, baseArchOp + arch.flash * 0.68);
    }
    for (const wk of lakeWakes) {
      if (!wk.active) continue;
      wk.age += dt;
      if (wk.age >= wk.maxLife) {
        wk.active = false;
        wk.mesh.visible = false;
        continue;
      }
      const u = wk.age / wk.maxLife;
      const s = 0.85 + u * 2.15;
      wk.mesh.scale.setScalar(s);
      wk.mat.opacity = 0.58 * (1.0 - u) * (1.0 - u);
    }
  }

  function interact(dt, _t, playerPos, playerVel, audio, stardust, worldApi, opts = {}) {
    for (const arch of archways) {
      if (arch.cooldown > 0) arch.cooldown = Math.max(0, arch.cooldown - dt);
    }
    for (const harp of crystalHarps) {
      if (harp.cooldown > 0) harp.cooldown = Math.max(0, harp.cooldown - dt);
    }
    if (wakeSpawnTimer > 0) wakeSpawnTimer = Math.max(0, wakeSpawnTimer - dt);
    if (opts.perched || !playerPos) return null;

    // Crystal Harp Arc sweeping strings
    for (const harp of crystalHarps) {
      if (harp.cooldown > 0) continue;
      if (harp.mesh.position.distanceToSquared(playerPos) < 17.64) {
        harp.cooldown = 1.1;
        harp.flash = 1.0;
        if (worldApi && typeof worldApi.spawnCausticRing === 'function') {
          worldApi.spawnCausticRing(harp.mesh.position, new THREE.Vector3(0, 1, 0), 4.8, harp.colorHex);
        }
        if (stardust && typeof stardust.emit === 'function') {
          for (let k = 0; k < 14; k++) {
            const ang = (k / 14) * Math.PI * 2;
            stardust.emit(
              new THREE.Vector3(harp.mesh.position.x + Math.cos(ang) * 0.5, harp.mesh.position.y + (Math.random() - 0.5) * 2.0, harp.mesh.position.z + Math.sin(ang) * 0.5),
              new THREE.Vector3(Math.cos(ang) * 1.4, 2.2 + Math.random() * 1.4, Math.sin(ang) * 1.4),
              harp.colorHex,
              1.35,
              1,
            );
          }
        }
        if (audio) {
          if (typeof audio.playInstrument === 'function') {
            audio.playInstrument('crystalHarp', harp.mesh.position, harp.noteIdx, { vel: 0.85 });
          } else if (typeof audio.chime === 'function') {
            const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25];
            audio.chime(harp.mesh.position, sc[harp.noteIdx % sc.length], 0.55);
          }
        }
        return { type: 'crystal_harp', message: '♪ 星河水晶竖琴 · 澄澈泛音流淌' };
      }
    }

    // Starlight lake luminous wake when skimming low over mirror lake
    const horizSpeed = playerVel ? Math.hypot(playerVel.x, playerVel.z) : 0;
    if (playerPos.y < -6.8 && playerPos.y > -10.5 && horizSpeed > 1.4 && wakeSpawnTimer <= 0) {
      wakeSpawnTimer = 0.14;
      const wk = lakeWakes[wakeCursor];
      wakeCursor = (wakeCursor + 1) % lakeWakes.length;
      wk.active = true;
      wk.age = 0;
      wk.mesh.position.set(playerPos.x, -9.93, playerPos.z);
      wk.mesh.scale.setScalar(0.85);
      wk.mat.opacity = 0.58;
      wk.mesh.visible = true;
    }

    // Ancient archway harp echo
    for (const arch of archways) {
      if (arch.cooldown > 0) continue;
      const dx = playerPos.x - arch.center.x;
      const dy = playerPos.y - arch.center.y;
      const dz = playerPos.z - arch.center.z;
      const planeDist = Math.abs(dx * arch.normal.x + dz * arch.normal.z);
      const radialDist = Math.hypot(dx, dy, dz);
      if (planeDist < 2.6 && radialDist < 8.6 && playerPos.y > -10.0 && playerPos.y < 1.5) {
        arch.cooldown = 4.0;
        arch.flash = 1.0;
        if (worldApi && typeof worldApi.spawnCausticRing === 'function') {
          worldApi.spawnCausticRing(arch.center, arch.normal, 9.2, 0xffe09a);
        }
        if (stardust && typeof stardust.emit === 'function') {
          for (let k = 0; k < 22; k++) {
            const ang = (k / 22) * Math.PI * 2;
            const o = new THREE.Vector3(
              arch.center.x + Math.cos(ang) * 4.5,
              arch.center.y + (Math.random() - 0.5) * 3.0,
              arch.center.z + Math.sin(ang) * 4.5,
            );
            stardust.emit(o, new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.2 + Math.random(), (Math.random() - 0.5) * 2.2), 0xffe09a, 1.5, 1);
          }
        }
        if (audio && typeof audio.chime === 'function') {
          const sc = Array.isArray(audio.scale) && audio.scale.length > 0 ? audio.scale : [523.25, 659.25, 783.99, 1046.5];
          const f1 = sc[arch.idx % sc.length];
          const f2 = sc[(arch.idx + 2) % sc.length] * 1.5;
          audio.chime(arch.center, f1, 0.65, { decay: 2.6, send: 1.0 });
          audio.chime(arch.center, f2, 0.52, { decay: 2.6, send: 1.0 });
        }
        return { type: 'arch_chime', message: '✦ 飞穿古老星石拱门 · 长混响竖琴回响' };
      }
    }
    return null;
  }

  return { clusters, allDrops, dropSurfaces, portal, update, interact, crystalHarps };
}
