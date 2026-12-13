import * as THREE from 'three';
import { buildGnarledTreeParts } from './procedural_assets.js';

/**
 * 1. Macro Leaf Realm Hero Landmark:
 *    Twin sweeping botanical canopy arch vines framing the vista behind the Hero Leaf
 *    with hanging luminous dew-blossom curtains.
 */
export function buildMacroCanopySanctuary(group, textures, rng) {
  const landmark = new THREE.Group();
  landmark.position.set(0, 0, -32);
  group.add(landmark);

  const barkPbr = textures.barkPbr || textures.barkTex;
  const vineMat = new THREE.MeshStandardMaterial({
    map: barkPbr ? barkPbr.map : null,
    normalMap: barkPbr && barkPbr.normal ? barkPbr.normal : null,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: 0x1a303c,
    roughness: 0.78,
    metalness: 0.04,
  });

  // Twin sweeping archway vines meeting overhead at (0, 29, 0)
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 27, -12.5, 4),
      new THREE.Vector3(side * 22, 5.5, 1),
      new THREE.Vector3(side * 12, 22.0, -1),
      new THREE.Vector3(0, 29.0, 0),
      new THREE.Vector3(-side * 7, 27.2, -1),
    ]);
    const archVine = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.78, 8, false), vineMat);
    archVine.castShadow = true;
    archVine.receiveShadow = true;
    landmark.add(archVine);

    // Secondary braided tendril wrapping the main arch
    const braidPts = [];
    for (let s = 0; s <= 16; s++) {
      const u = s / 16;
      const pt = curve.getPointAt(u);
      const ang = u * Math.PI * 5.0;
      braidPts.push(new THREE.Vector3(pt.x + Math.cos(ang) * 1.05, pt.y + Math.sin(ang) * 0.65, pt.z + Math.sin(ang) * 1.05));
    }
    const braid = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(braidPts), 22, 0.22, 6, false), vineMat);
    landmark.add(braid);
  }

  // 12 Hanging luminous blossom-lantern curtains along the arch span
  const blossomMat = new THREE.MeshBasicMaterial({ color: 0x62f4ff });
  const petalCupGeo = new THREE.ConeGeometry(0.45, 0.85, 6, 1, true);
  const petalCupMat = new THREE.MeshPhysicalMaterial({
    color: 0x1f628a,
    emissive: 0x1ee2ff,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    clearcoat: 0.7,
    side: THREE.DoubleSide,
  });
  const beadGeo = new THREE.SphereGeometry(0.24, 8, 6);
  const curtains = [];

  for (let i = 0; i < 12; i++) {
    const frac = (i / 11) * 2 - 1; // -1..1
    const vx = frac * 21.0;
    const archY = 29.0 - frac * frac * 16.5;
    const len = 5.5 + (1.0 - Math.abs(frac)) * 5.5 + rng() * 3.0;

    const cGroup = new THREE.Group();
    cGroup.position.set(vx, archY, (rng() - 0.5) * 2.4);
    landmark.add(cGroup);

    const dropCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3((rng() - 0.5) * 0.8, -len * 0.5, (rng() - 0.5) * 0.8),
      new THREE.Vector3((rng() - 0.5) * 1.2, -len, (rng() - 0.5) * 1.2),
    ]);
    cGroup.add(new THREE.Mesh(new THREE.TubeGeometry(dropCurve, 8, 0.07, 5, false), vineMat));

    const tipPt = dropCurve.getPoint(1);
    const cup = new THREE.Mesh(petalCupGeo, petalCupMat);
    cup.position.copy(tipPt);
    cGroup.add(cup);

    const core = new THREE.Mesh(beadGeo, blossomMat);
    core.position.copy(tipPt).add(new THREE.Vector3(0, -0.22, 0));
    cGroup.add(core);

    const midPt = dropCurve.getPoint(0.55);
    const midBead = new THREE.Mesh(beadGeo, blossomMat);
    midBead.scale.setScalar(0.62);
    midBead.position.copy(midPt);
    cGroup.add(midBead);

    curtains.push({ group: cGroup, phase: rng() * Math.PI * 2 });
  }

  // Crown sanctuary glow halo
  const crownGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: 0x35e8ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  crownGlow.position.set(0, 28, 0);
  crownGlow.scale.setScalar(26);
  landmark.add(crownGlow);

  function update(_dt, t, spectrum = null) {
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    petalCupMat.emissiveIntensity = 0.52 + bass * 0.55 + beat * 0.30;
    crownGlow.material.opacity = 0.20 + bass * 0.16 + beat * 0.08;
    for (const c of curtains) {
      c.group.rotation.z = 0.055 * Math.sin(t * 0.72 + c.phase);
      c.group.rotation.x = 0.04 * Math.cos(t * 0.58 + c.phase);
    }
  }

  return { group: landmark, update };
}

/**
 * 2. Deep Forest Hero Landmark:
 *    Colossal Luminous Mother Tree rising at the headwaters of the mirror stream
 *    with a glowing Heartwood Shrine crystal and swaying emerald willow curtains.
 */
export function buildMotherTreeLandmark(group, textures, rng) {
  const landmark = new THREE.Group();
  const streamHeadX = Math.sin(-76 * 0.04) * 8;
  landmark.position.set(streamHeadX, -12.4, -76);
  group.add(landmark);

  const barkPbr = textures.barkPbr || textures.barkTex;
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkPbr ? barkPbr.map : null,
    normalMap: barkPbr && barkPbr.normal ? barkPbr.normal : null,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: barkPbr ? barkPbr.roughness : null,
    color: 0x76988a,
    roughness: 0.86,
    metalness: 0.02,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x204d3e,
    emissive: 0x0b3226,
    emissiveIntensity: 0.32,
    roughness: 0.78,
    metalness: 0.02,
    vertexColors: true,
  });

  const parts = buildGnarledTreeParts(72, 2.2, 5.4, 77);
  const trunkMesh = new THREE.Mesh(parts.barkGeo, barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  const canopyMesh = new THREE.Mesh(parts.canopyGeo, canopyMat);
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;

  const treeScaleGroup = new THREE.Group();
  treeScaleGroup.scale.set(1.38, 1.12, 1.38);
  treeScaleGroup.add(trunkMesh, canopyMesh);
  landmark.add(treeScaleGroup);

  // Glowing Heartwood Shrine Crystal nestled in the front hollow
  const heartMat = new THREE.MeshPhysicalMaterial({
    color: 0x52ffca,
    emissive: 0x35f5bc,
    emissiveIntensity: 1.25,
    roughness: 0.12,
    metalness: 0.1,
    clearcoat: 1.0,
    flatShading: true,
  });
  const heartCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), heartMat);
  heartCrystal.scale.set(0.85, 1.45, 0.85);
  heartCrystal.position.set(0, 14.5, 6.2);
  landmark.add(heartCrystal);

  const heartHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: 0x45ffc4,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  heartHalo.position.copy(heartCrystal.position);
  heartHalo.scale.setScalar(22);
  landmark.add(heartHalo);

  const heartLight = new THREE.PointLight(0x45ffc4, 3.8, 36, 1.4);
  heartLight.position.set(0, 14.5, 9.0);
  landmark.add(heartLight);

  // 16 Cascading luminous willow-moss curtains hanging from the colossal boughs
  const willowMat = new THREE.MeshBasicMaterial({ color: 0x58ffd2 });
  const willowBeadGeo = new THREE.SphereGeometry(0.24, 8, 6);
  const willows = [];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.2;
    const rad = 12 + rng() * 14;
    const wy = 44 + rng() * 12;
    const len = 14 + rng() * 14;
    const wGroup = new THREE.Group();
    wGroup.position.set(Math.cos(ang) * rad, wy, Math.sin(ang) * rad);
    landmark.add(wGroup);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3((rng() - 0.5) * 1.4, -len * 0.5, (rng() - 0.5) * 1.4),
      new THREE.Vector3((rng() - 0.5) * 2.0, -len, (rng() - 0.5) * 2.0),
    ]);
    wGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.07, 5, false), barkMat));
    for (let k = 1; k <= 4; k++) {
      const b = new THREE.Mesh(willowBeadGeo, willowMat);
      b.position.copy(curve.getPoint(k / 4.2));
      b.scale.setScalar(0.75 + rng() * 0.5);
      wGroup.add(b);
    }
    willows.push({ group: wGroup, phase: rng() * Math.PI * 2 });
  }

  function update(_dt, t, spectrum = null) {
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    heartCrystal.rotation.y = t * 0.55;
    heartCrystal.position.y = 14.5 + Math.sin(t * 1.4) * 0.45;
    heartHalo.position.y = heartCrystal.position.y;
    heartMat.emissiveIntensity = 1.15 + bass * 0.85 + beat * 0.45;
    heartHalo.material.opacity = 0.46 + bass * 0.25 + beat * 0.14;
    heartLight.intensity = 3.6 + bass * 2.4 + beat * 1.2;
    canopyMat.emissiveIntensity = 0.30 + bass * 0.22;
    for (const w of willows) {
      w.group.rotation.z = 0.045 * Math.sin(t * 0.65 + w.phase);
      w.group.rotation.x = 0.035 * Math.cos(t * 0.52 + w.phase);
    }
  }

  return { group: landmark, update };
}

/**
 * 3. Bioluminescent Ocean Hero Landmark:
 *    Giant Bioluminescent Deep-Sea Manta soaring overhead with traveling vertex-shader
 *    wing waves, dorsal constellation patterns, Fresnel edge glow, and trailing wake motes.
 */
export function buildAbyssalMantaLandmark(group, textures, _rng) {
  const mantaRoot = new THREE.Group();
  group.add(mantaRoot);

  // Sculpted diamond-wing manta mesh (22m wingspan, 14m length)
  const wingGeo = new THREE.PlaneGeometry(22, 14, 28, 18);
  wingGeo.rotateX(-Math.PI / 2);
  const wp = wingGeo.attributes.position;
  for (let i = 0; i < wp.count; i++) {
    const x = wp.getX(i);
    const z = wp.getZ(i);
    const ax = Math.abs(x) / 11.0; // 0 center -> 1 wingtip
    const nz = z / 7.0; // -1 nose -> +1 tail

    // Swept diamond wing chord tapering sharply toward wingtips
    const zScale = Math.max(0.06, 1.0 - Math.pow(ax, 1.15) * 0.90);
    const sweepBack = Math.pow(ax, 1.35) * 4.4;
    const shapedZ = nz * 6.8 * zScale + sweepBack;

    // Rounded manta head & muscular central spine tapering to flanks
    const spineArch = Math.exp(-ax * ax * 9.5) * Math.max(0.0, 1.0 - nz * nz) * 1.15;
    const bellyCurve = -Math.exp(-ax * ax * 7.5) * 0.22;
    wp.setXYZ(i, x, spineArch + bellyCurve, shapedZ);
  }
  wingGeo.computeVertexNormals();

  const mantaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uColorCore: { value: new THREE.Color(0x0b4c7a) },
      uColorRim: { value: new THREE.Color(0x4ef2ff) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vWingSpan;
      void main() {
        vUv = uv;
        vec3 p = position;
        float span = clamp(abs(p.x) / 11.0, 0.0, 1.0);
        vWingSpan = span;
        float wave = sin(uTime * 1.85 - span * 3.1 - p.z * 0.14);
        p.y += wave * pow(max(0.0001, span), 1.35) * 1.95;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uBass;
      uniform vec3 uColorCore;
      uniform vec3 uColorRim;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vWingSpan;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float rim = pow(max(0.0001, 1.0 - ndv), 1.85);
        float pattern = 0.5 + 0.5 * sin(vUv.x * 28.0) * cos(vUv.y * 18.0 - uTime * 0.8);
        float spots = smoothstep(0.76, 0.96, pattern) * smoothstep(0.18, 0.55, vWingSpan) * (1.0 - smoothstep(0.75, 0.98, vWingSpan));
        float edgeGlow = smoothstep(0.55, 0.98, vWingSpan);
        vec3 col = mix(uColorCore, uColorRim, clamp(rim * 0.85 + edgeGlow * 0.45 + spots * 0.65, 0.0, 1.0));
        float alpha = clamp(0.18 + rim * 0.52 + spots * 0.34 + edgeGlow * 0.24 + uBass * 0.14, 0.0, 0.88);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });

  const mantaBody = new THREE.Mesh(wingGeo, mantaMat);
  mantaRoot.add(mantaBody);

  // Slender whip tail + twin cephalic horn fins
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.1, 6.2),
    new THREE.Vector3(0, -0.2, 11.5),
    new THREE.Vector3(0, 0.2, 17.5),
  ]);
  const tailMat = new THREE.MeshBasicMaterial({
    color: 0x52f2ff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mantaRoot.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.14, 5, false), tailMat));

  for (const side of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.1, 0.05, -5.8),
      new THREE.Vector3(side * 1.5, -0.15, -7.8),
      new THREE.Vector3(side * 1.1, -0.05, -9.2),
    ]);
    mantaRoot.add(new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 8, 0.18, 5, false), tailMat));
  }

  // Pre-allocated 20 wake glow sprites left along the manta's flight path
  const WAKE_COUNT = 20;
  const wakes = [];
  let wakeIdx = 0;
  let wakeTimer = 0;
  for (let i = 0; i < WAKE_COUNT; i++) {
    const wMat = new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: 0x4ef2ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(wMat);
    sp.visible = false;
    group.add(sp);
    wakes.push({ sprite: sp, mat: wMat, age: 0, life: 3.4, active: false });
  }

  const prevPos = new THREE.Vector3();
  const nextPos = new THREE.Vector3();
  const dirVec = new THREE.Vector3();
  const tipLocalL = new THREE.Vector3(-10.2, 0, 2.5);
  const tipLocalR = new THREE.Vector3(10.2, 0, 2.5);
  const tmpTip = new THREE.Vector3();

  function sampleOrbit(u, out) {
    out.set(
      Math.sin(u) * 34.0,
      20.5 + Math.sin(u * 2.0 + 0.6) * 3.4,
      Math.sin(u * 2.0) * 20.0 - 8.0,
    );
    return out;
  }

  function update(dt, t, spectrum = null) {
    const u = t * 0.11;
    sampleOrbit(u, prevPos);
    sampleOrbit(u + 0.015, nextPos);
    dirVec.subVectors(nextPos, prevPos).normalize();

    mantaRoot.position.copy(prevPos);
    const heading = Math.atan2(-dirVec.x, -dirVec.z);
    const pitch = Math.asin(Math.max(-0.5, Math.min(0.5, dirVec.y)));
    const bank = Math.cos(u * 2.0) * 0.24;
    mantaRoot.rotation.order = 'YXZ';
    mantaRoot.rotation.set(pitch, heading, bank);

    const bass = spectrum ? spectrum.bass : 0;
    mantaMat.uniforms.uTime.value = t;
    mantaMat.uniforms.uBass.value = bass;

    wakeTimer -= dt;
    if (wakeTimer <= 0) {
      wakeTimer = 0.18;
      for (const localTip of [tipLocalL, tipLocalR]) {
        const w = wakes[wakeIdx];
        wakeIdx = (wakeIdx + 1) % WAKE_COUNT;
        mantaRoot.localToWorld(tmpTip.copy(localTip));
        w.sprite.position.copy(tmpTip);
        w.sprite.scale.setScalar(1.8);
        w.mat.opacity = 0.34;
        w.age = 0;
        w.active = true;
        w.sprite.visible = true;
      }
    }

    for (const w of wakes) {
      if (!w.active) continue;
      w.age += dt;
      if (w.age >= w.life) {
        w.active = false;
        w.sprite.visible = false;
        continue;
      }
      const frac = w.age / w.life;
      w.sprite.scale.setScalar(1.8 + frac * 3.2);
      w.mat.opacity = 0.34 * (1.0 - frac) * (1.0 - frac);
    }
  }

  return { group: mantaRoot, update };
}

/**
 * 4. Starlit Crystal Lake Hero Landmark:
 *    Suspended Celestial Astrolabe Orrery with 3 counter-rotating runic rings,
 *    orbiting star-moons, central crystal core, and a gossamer beam toward the mirror lake.
 */
export function buildCelestialOrreryLandmark(group, textures, _rng) {
  const landmark = new THREE.Group();
  landmark.position.set(0, 26.5, -28);
  group.add(landmark);

  const ringFrameMat = new THREE.MeshStandardMaterial({
    color: 0x262e5c,
    emissive: 0x3b489a,
    emissiveIntensity: 0.36,
    roughness: 0.25,
    metalness: 0.78,
  });
  const runeGlowMat = new THREE.MeshBasicMaterial({
    color: 0xa4b4ff,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const rings = [];
  const ringConfigs = [
    { r: 12.2, tube: 0.18, tiltX: 0.42, tiltZ: 0.22, spdX: 0.11, spdY: 0.16, moons: 2 },
    { r: 8.8, tube: 0.15, tiltX: -0.58, tiltZ: 0.36, spdX: -0.15, spdY: 0.24, moons: 2 },
    { r: 5.8, tube: 0.12, tiltX: 0.28, tiltZ: -0.64, spdX: 0.22, spdY: -0.32, moons: 2 },
  ];
  const moonGeo = new THREE.SphereGeometry(0.42, 10, 8);
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xffe6aa });

  for (const cfg of ringConfigs) {
    const rGroup = new THREE.Group();
    rGroup.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    landmark.add(rGroup);

    rGroup.add(new THREE.Mesh(new THREE.TorusGeometry(cfg.r, cfg.tube, 10, 56), ringFrameMat));
    rGroup.add(new THREE.Mesh(new THREE.TorusGeometry(cfg.r - 0.34, 0.055, 6, 56), runeGlowMat));

    for (let m = 0; m < cfg.moons; m++) {
      const ma = (m / cfg.moons) * Math.PI * 2;
      const moonOrb = new THREE.Mesh(moonGeo, moonMat);
      moonOrb.position.set(Math.cos(ma) * cfg.r, Math.sin(ma) * cfg.r, 0);
      rGroup.add(moonOrb);
    }
    rings.push({ group: rGroup, spdX: cfg.spdX, spdY: cfg.spdY });
  }

  // Central Star-Core crystal + halo
  const coreMat = new THREE.MeshPhysicalMaterial({
    color: 0x9cd8ff,
    emissive: 0x7a96ff,
    emissiveIntensity: 1.15,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0,
    flatShading: true,
  });
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(2.1, 0), coreMat);
  coreMesh.scale.set(0.85, 1.5, 0.85);
  landmark.add(coreMesh);

  const coreHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowTex,
      color: 0xaab8ff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  coreHalo.scale.setScalar(18);
  landmark.add(coreHalo);

  // Gossamer vertical star-beam reaching toward the mirror lake below
  const beamGeo = new THREE.CylinderGeometry(0.45, 4.2, 36, 18, 1, true);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x8ea4ff) },
      uIntensity: { value: 0.16 },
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
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
        float soft = pow(max(0.0001, ndv), 1.4);
        float vFade = pow(max(0.0001, sin(vUv.y * 3.14159265)), 1.25);
        float pulse = 0.85 + 0.15 * sin(vUv.y * 10.0 - uTime * 2.4);
        float a = soft * vFade * pulse * uIntensity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = -18.0;
  landmark.add(beam);

  function update(dt, t, spectrum = null) {
    const high = spectrum ? spectrum.high : 0;
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;

    landmark.position.y = 26.5 + Math.sin(t * 0.55) * 0.55;
    coreMesh.rotation.y = t * 0.65;
    coreMesh.rotation.x = Math.sin(t * 0.4) * 0.18;
    coreMat.emissiveIntensity = 1.05 + high * 0.75 + beat * 0.40;
    coreHalo.material.opacity = 0.54 + high * 0.24 + beat * 0.12;
    runeGlowMat.opacity = 0.52 + bass * 0.28 + beat * 0.16;
    beamMat.uniforms.uTime.value = t;
    beamMat.uniforms.uIntensity.value = 0.14 + bass * 0.08 + beat * 0.05;

    for (const r of rings) {
      r.group.rotation.x += r.spdX * dt;
      r.group.rotation.y += r.spdY * dt;
    }
  }

  return { group: landmark, update };
}

/**
 * 5. Sky Atmosphere Enhancer:
 *    Soft luminous Moon Halo ring + 14 pre-allocated shooting star meteors (4 ambient + 10 chorus shower).
 */
export function buildMoonHaloAndMeteors(group, moonPos, moonColorHex, _textures, rng) {
  // Soft Moon Halo Corona Ring oriented toward the sanctuary center
  const haloRingGeo = new THREE.RingGeometry(15.0, 19.8, 48);
  const haloRingMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color(moonColorHex) },
      uTime: { value: 0 },
      uBoost: { value: 0 },
    },
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uBoost;
      varying vec2 vPos;
      void main() {
        float r = length(vPos);
        float u = clamp((r - 15.0) / 4.8, 0.0, 1.0);
        float ring = pow(max(0.0001, sin(u * 3.14159265)), 1.8);
        float shimmer = 0.90 + 0.10 * sin(uTime * 0.45);
        float a = ring * shimmer * (0.22 + clamp(uBoost, 0.0, 1.5) * 0.24);
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  const haloRing = new THREE.Mesh(haloRingGeo, haloRingMat);
  haloRing.position.set(moonPos[0], moonPos[1], moonPos[2]);
  haloRing.lookAt(0, 12, 0);
  group.add(haloRing);

  // 14 Pre-allocated Shooting Star Meteors in upper sky dome (4 ambient + 10 chorus shower slots)
  const METEOR_COUNT = 14;
  const meteors = [];
  for (let i = 0; i < METEOR_COUNT; i++) {
    const mGeo = new THREE.BufferGeometry();
    const arr = new Float32Array(6);
    mGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mMat = new THREE.LineBasicMaterial({
      color: i % 3 === 0 ? 0xeaf8ff : (i % 3 === 1 ? 0xbef6ff : 0xffe8ba),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const line = new THREE.Line(mGeo, mMat);
    line.visible = false;
    line.frustumCulled = false;
    group.add(line);
    meteors.push({
      line,
      mat: mMat,
      arr,
      geo: mGeo,
      active: false,
      age: 0,
      life: 1.0,
      tailSec: 0.16,
      peakOpacity: 0.86,
      cooldown: i < 4 ? (1.8 + rng() * 5.0 + i * 1.4) : (0.15 + (i - 4) * 0.22),
      start: new THREE.Vector3(),
      vel: new THREE.Vector3(),
    });
  }

  function spawnMeteor(m, chorusBoost = 0) {
    const az = rng() * Math.PI * 2;
    const dist = 146 + rng() * 20;
    const sy = 56 + rng() * 38;
    m.start.set(Math.cos(az) * dist, sy, Math.sin(az) * dist);
    const tangent = new THREE.Vector3(-Math.sin(az), -0.34 - rng() * 0.24, Math.cos(az)).normalize();
    const speed = (58 + rng() * 28) * (1.0 + chorusBoost * 0.22);
    m.vel.copy(tangent).multiplyScalar(speed);
    m.life = 0.85 + rng() * 0.55;
    m.tailSec = 0.16 + chorusBoost * 0.14;
    m.peakOpacity = 0.86 + Math.min(0.14, chorusBoost * 0.14);
    m.age = 0;
    m.active = true;
    m.line.visible = true;
  }

  function update(dt, t, spectrum = null) {
    const chorus = spectrum ? Math.max(0, Math.min(1, spectrum.chorusLevel || 0)) : 0;
    const beat = spectrum ? (spectrum.beatPulse || 0) : 0;
    const beatHit = Boolean(spectrum && spectrum.beatHit);
    haloRingMat.uniforms.uTime.value = t;
    haloRingMat.uniforms.uBoost.value = chorus * 0.85 + beat * 0.25;

    const allowedMeteors = 4 + Math.round(chorus * (METEOR_COUNT - 4));
    let beatWoken = 0;
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      if (!m.active) {
        if (i >= allowedMeteors) continue;
        if (beatHit && chorus > 0.35 && beatWoken < 2) {
          beatWoken += 1;
          spawnMeteor(m, chorus);
          continue;
        }
        m.cooldown -= dt * (1.0 + chorus * 2.2);
        if (m.cooldown <= 0) {
          spawnMeteor(m, chorus);
        }
        continue;
      }
      m.age += dt;
      if (m.age >= m.life) {
        m.active = false;
        m.line.visible = false;
        m.cooldown = chorus > 0.45 ? (0.24 + rng() * 0.78) : (3.2 + rng() * 6.5);
        continue;
      }
      const u = m.age / m.life;
      const headT = m.age;
      const tailT = Math.max(0, m.age - m.tailSec);
      m.arr[0] = m.start.x + m.vel.x * tailT;
      m.arr[1] = m.start.y + m.vel.y * tailT;
      m.arr[2] = m.start.z + m.vel.z * tailT;
      m.arr[3] = m.start.x + m.vel.x * headT;
      m.arr[4] = m.start.y + m.vel.y * headT;
      m.arr[5] = m.start.z + m.vel.z * headT;
      m.geo.attributes.position.needsUpdate = true;
      m.mat.opacity = Math.sin(u * Math.PI) * m.peakOpacity;
    }
  }

  return { update, meteors };
}
