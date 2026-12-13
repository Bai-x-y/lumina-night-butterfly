import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function asymFlap(phase, ampUp = 1.05, ampDown = -0.38) {
  const twoPi = Math.PI * 2;
  const p = (((phase % twoPi) + twoPi) % twoPi) / twoPi;
  // Languid 58% upstroke lift followed by an elastic 42% downstroke sweep
  const s = p < 0.58
    ? 0.5 - 0.5 * Math.cos(Math.PI * (p / 0.58))
    : 0.5 + 0.5 * Math.cos(Math.PI * ((p - 0.58) / 0.42));
  return ampDown + (ampUp - ampDown) * s;
}

function mergeSimpleGeos(list) {
  const prepped = [];
  for (const raw of list) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.position || g.attributes.position.count === 0) continue;
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
    }
    prepped.push(g);
  }
  const merged = mergeGeometries(prepped, false);
  for (const g of prepped) g.dispose();
  return merged;
}

function makeWingHalfGeo(isLeft, isFore) {
  const w = isFore ? 1.06 : 0.96;
  const h = isFore ? 0.62 : 0.56;
  const segX = isFore ? 12 : 10;
  const segY = 8;
  const geo = new THREE.PlaneGeometry(w, h, segX, segY);
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;

  const vMin = isFore ? 0.44 : 0.0;
  const vMax = isFore ? 1.0 : 0.56;

  for (let i = 0; i < pos.count; i++) {
    const rawU = uv.getX(i); // 0..1 across width before mirroring
    const rawV = uv.getY(i); // 0..1 across height (0 = trailing, 1 = leading)
    const uFrac = isLeft ? (1.0 - rawU) : rawU; // 0 at hinge, 1 at outer tip
    uv.setXY(i, uFrac, vMin + rawV * (vMax - vMin));

    const px = pos.getX(i);
    let py = pos.getY(i);
    let pz = 0;
    if (isFore) {
      // Sweeping falcate costal arc + airfoil camber + subtle tip dihedral curl
      py += Math.pow(uFrac, 1.45) * 0.085 * rawV - (1.0 - rawV) * Math.sin(uFrac * Math.PI) * 0.025;
      const arch = Math.sin(uFrac * Math.PI) * 0.072;
      const tipCurl = Math.pow(uFrac, 2.2) * 0.032;
      const chordCurve = Math.sin(rawV * Math.PI) * 0.024 * Math.sin(uFrac * Math.PI);
      pz = arch + tipCurl + chordCurve + 0.014;
    } else {
      // Gently cupped hindwing resting tucked underneath forewing trailing margin
      const arch = Math.sin(uFrac * Math.PI) * 0.048;
      const cup = -Math.sin(rawV * Math.PI) * 0.016;
      pz = arch + cup - 0.008;
    }
    pos.setXYZ(i, px, py, pz);
  }

  const xOff = isLeft ? -(w * 0.5) : (w * 0.5);
  const yOff = isFore ? 0.21 : -0.24;
  geo.translate(xOff, yOff, 0);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeClubAntennaGeo(side) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.018, 0.024, -0.235),
    new THREE.Vector3(side * 0.075, 0.080, -0.345),
    new THREE.Vector3(side * 0.148, 0.128, -0.445),
  ]);
  const stem = new THREE.TubeGeometry(curve, 10, 0.0065, 5, false);
  const tipClub = new THREE.SphereGeometry(0.015, 7, 5);
  tipClub.scale(0.85, 0.85, 1.55);
  tipClub.rotateY(-side * 0.35);
  tipClub.translate(side * 0.153, 0.131, -0.452);
  const merged = mergeSimpleGeos([stem, tipClub]);
  stem.dispose();
  tipClub.dispose();
  return merged;
}

let _morphoGeoCache = null;

function getSharedMorphoGeos() {
  if (_morphoGeoCache) return _morphoGeoCache;

  const rightForeGeo = makeWingHalfGeo(false, true);
  const leftForeGeo = makeWingHalfGeo(true, true);
  const rightHindGeo = makeWingHalfGeo(false, false);
  const leftHindGeo = makeWingHalfGeo(true, false);

  // Sculpted 3-part body facing -Z (head at -0.225, thorax -0.07, tapered segmented abdomen to +0.41)
  const headGeo = new THREE.SphereGeometry(0.040, 10, 8);
  headGeo.scale(1.05, 0.92, 1.0);
  headGeo.translate(0, 0.014, -0.222);

  const eyeL = new THREE.SphereGeometry(0.024, 8, 6);
  eyeL.translate(-0.030, 0.019, -0.236);
  const eyeR = new THREE.SphereGeometry(0.024, 8, 6);
  eyeR.translate(0.030, 0.019, -0.236);

  const proboscisGeo = new THREE.TorusGeometry(0.017, 0.0045, 5, 10, Math.PI * 1.45);
  proboscisGeo.rotateY(Math.PI / 2);
  proboscisGeo.translate(0, -0.015, -0.252);

  const thoraxGeo = new THREE.SphereGeometry(1.0, 12, 10);
  thoraxGeo.scale(0.056, 0.056, 0.132);
  thoraxGeo.translate(0, 0.008, -0.072);

  const abdCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.004, 0.03),
    new THREE.Vector3(0, -0.012, 0.16),
    new THREE.Vector3(0, -0.026, 0.29),
    new THREE.Vector3(0, -0.016, 0.41),
  ]);
  const abdomenGeo = new THREE.TubeGeometry(abdCurve, 14, 0.038, 8, false);
  const ap = abdomenGeo.attributes.position;
  for (let i = 0; i < ap.count; i++) {
    const z = ap.getZ(i);
    const t = Math.max(0, Math.min(1, (z - 0.03) / 0.38));
    const taper = Math.sin(t * Math.PI * 0.85 + 0.28) * (1.0 - t * 0.48);
    const ring = 1.0 + 0.08 * Math.sin(t * Math.PI * 12.0);
    const s = Math.max(0.22, taper * ring);
    ap.setX(i, ap.getX(i) * s * 0.92);
    const cy = -0.016 * Math.sin(t * Math.PI * 0.85);
    ap.setY(i, cy + (ap.getY(i) - cy) * s);
  }
  abdomenGeo.computeVertexNormals();

  const bodyGeo = mergeSimpleGeos([headGeo, eyeL, eyeR, proboscisGeo, thoraxGeo, abdomenGeo]);
  headGeo.dispose();
  eyeL.dispose();
  eyeR.dispose();
  proboscisGeo.dispose();
  thoraxGeo.dispose();
  abdomenGeo.dispose();

  _morphoGeoCache = {
    rightForeGeo,
    leftForeGeo,
    rightHindGeo,
    leftHindGeo,
    bodyGeo,
    antLeftGeo: makeClubAntennaGeo(-1),
    antRightGeo: makeClubAntennaGeo(1),
  };
  return _morphoGeoCache;
}

/** Build an articulated 4-wing iridescent Morpho helena butterfly with cleanly mirrored UVs. */
export function createMorphoMesh(wingTex, scale = 1.0, opacity = 1.0, opts = {}) {
  const group = new THREE.Group();
  const geos = getSharedMorphoGeos();

  const wingMat = opts.wingMat || (opts.unlitFp
    ? new THREE.MeshBasicMaterial({
        map: wingTex,
        color: 0x8beeff,
        transparent: true,
        opacity,
        alphaTest: 0.04,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        map: wingTex,
        emissiveMap: wingTex,
        emissive: 0x1ee6ff,
        emissiveIntensity: 0.46,
        transparent: true,
        opacity,
        alphaTest: 0.04,
        side: THREE.DoubleSide,
        roughness: 0.26,
        metalness: 0.14,
        iridescence: 0.92,
        iridescenceIOR: 1.46,
        iridescenceThicknessMinimum: 200,
        iridescenceThicknessMaximum: 540,
        clearcoat: 0.38,
        clearcoatRoughness: 0.22,
        depthWrite: opacity >= 0.99,
      }));

  const rightPivot = new THREE.Group();
  rightPivot.position.set(0.028 * scale, 0.015 * scale, -0.05 * scale);
  const rightForeGroup = new THREE.Group();
  const rightForeMesh = new THREE.Mesh(geos.rightForeGeo, wingMat);
  rightForeMesh.scale.setScalar(scale);
  rightForeGroup.add(rightForeMesh);
  const rightHindGroup = new THREE.Group();
  const rightHindMesh = new THREE.Mesh(geos.rightHindGeo, wingMat);
  rightHindMesh.scale.setScalar(scale);
  rightHindGroup.add(rightHindMesh);
  rightPivot.add(rightForeGroup, rightHindGroup);

  const leftPivot = new THREE.Group();
  leftPivot.position.set(-0.028 * scale, 0.015 * scale, -0.05 * scale);
  const leftForeGroup = new THREE.Group();
  const leftForeMesh = new THREE.Mesh(geos.leftForeGeo, wingMat);
  leftForeMesh.scale.setScalar(scale);
  leftForeGroup.add(leftForeMesh);
  const leftHindGroup = new THREE.Group();
  const leftHindMesh = new THREE.Mesh(geos.leftHindGeo, wingMat);
  leftHindMesh.scale.setScalar(scale);
  leftHindGroup.add(leftHindMesh);
  leftPivot.add(leftForeGroup, leftHindGroup);

  // Sculpted dark-cyan body & clubbed antennae
  const bodyMat = opts.bodyMat || new THREE.MeshStandardMaterial({
    color: 0x06162c,
    emissive: 0x1095c8,
    emissiveIntensity: 0.45,
    roughness: 0.36,
    transparent: opacity < 1.0,
    opacity,
  });
  const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
  bodyMesh.scale.setScalar(scale);

  const antMat = (opts.antMat && !opts.antMat.isLineBasicMaterial)
    ? opts.antMat
    : new THREE.MeshStandardMaterial({
        color: 0x0b223a,
        emissive: 0x45deff,
        emissiveIntensity: 0.42,
        roughness: 0.35,
        transparent: opacity < 1.0,
        opacity: 0.88 * opacity,
      });
  const antL = new THREE.Mesh(geos.antLeftGeo, antMat);
  antL.scale.setScalar(scale);
  const antR = new THREE.Mesh(geos.antRightGeo, antMat);
  antR.scale.setScalar(scale);

  group.add(rightPivot, leftPivot, bodyMesh, antL, antR);

  const tipLocalL = new THREE.Vector3(-1.02 * scale, 0.04 * scale, -0.44 * scale);
  const tipLocalR = new THREE.Vector3(1.02 * scale, 0.04 * scale, -0.44 * scale);
  const tipL = new THREE.Vector3();
  const tipR = new THREE.Vector3();

  function setFlap(phase, ampUp = 1.05, ampDown = -0.38, glideBlend = 0.0) {
    const g = Math.max(0, Math.min(1, Number(glideBlend) || 0));
    const rawFore = asymFlap(phase, ampUp, ampDown);
    const foreAng = rawFore * (1.0 - g) + 0.30 * g;

    // Hindwing follows with subtle aeroelastic phase lag and softer stroke
    const rawHind = asymFlap(phase - 0.34, ampUp * 0.88, ampDown * 0.84);
    const hindAng = rawHind * (1.0 - g) + 0.24 * g;

    rightPivot.rotation.z = foreAng;
    leftPivot.rotation.z = -foreAng;

    const lagZ = hindAng - foreAng;
    rightHindGroup.rotation.z = lagZ;
    leftHindGroup.rotation.z = -lagZ;

    // Aeroelastic chordwise twist (pronation/supination across stroke)
    const twist = -Math.sin(phase) * 0.13 * (1.0 - g);
    rightForeGroup.rotation.x = twist;
    leftForeGroup.rotation.x = twist;
    rightHindGroup.rotation.x = twist * 0.62;
    leftHindGroup.rotation.x = twist * 0.62;

    return foreAng;
  }

  function getWingTips(outL = tipL, outR = tipR) {
    leftForeGroup.localToWorld(outL.copy(tipLocalL));
    rightForeGroup.localToWorld(outR.copy(tipLocalR));
    return [outL, outR];
  }

  return {
    group,
    rightPivot,
    leftPivot,
    rightForeGroup,
    rightHindGroup,
    leftForeGroup,
    leftHindGroup,
    setFlap,
    getWingTips,
  };
}

const _trDir = new THREE.Vector3();
const _trToCam = new THREE.Vector3();
const _trSide = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();

/** Smooth camera-facing glowing ribbon trail attached to a butterfly wingtip. */
class WingRibbonTrail {
  constructor(scene, segments = 42) {
    this.segments = segments;
    this.points = Array.from({ length: segments }, () => new THREE.Vector3());
    this.initialized = false;
    this.sampleTimer = 0;

    const vertCount = segments * 2;
    this.positions = new Float32Array(vertCount * 3);
    const aU = new Float32Array(vertCount);
    const aSide = new Float32Array(vertCount);
    const indices = [];

    for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1);
      aU[i * 2] = u;
      aU[i * 2 + 1] = u;
      aSide[i * 2] = -1;
      aSide[i * 2 + 1] = 1;
      if (i < segments - 1) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setIndex(indices);
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    this.geometry.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(0x1ee6ff) },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uTailLen: { value: 0.54 },
        uIridescence: { value: 0.0 },
      },
      vertexShader: `
        attribute float aU;
        attribute float aSide;
        varying float vU;
        varying float vSide;
        void main() {
          vU = aU;
          vSide = aSide;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        uniform float uTailLen;
        uniform float uIridescence;
        varying float vU;
        varying float vSide;
        void main() {
          float edge = pow(max(0.0001, 1.0 - abs(vSide)), 1.45);
          float uEff = clamp(vU / max(0.18, uTailLen), 0.0, 1.0);
          float tail = pow(max(0.0001, 1.0 - uEff), 1.65) * smoothstep(0.0, 0.06, uEff) * (1.0 - smoothstep(0.92, 1.0, uEff));
          float shimmer = 0.85 + 0.15 * sin(vU * 14.0 - uTime * 9.0);
          float a = edge * tail * uOpacity * shimmer;
          vec3 irid = 0.5 + 0.5 * cos(vec3(0.0, 2.094, 4.188) + vU * 5.2 - uTime * 2.8);
          vec3 baseCol = mix(uColor, mix(uColor, irid, 0.55), clamp(uIridescence * 0.72, 0.0, 0.72));
          vec3 col = baseCol * (0.90 + 0.58 * edge);
          gl_FragColor = vec4(col * a, a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  reset(pos) {
    for (let i = 0; i < this.segments; i++) {
      this.points[i].copy(pos);
      const base = i * 6;
      this.positions[base] = pos.x;
      this.positions[base + 1] = pos.y;
      this.positions[base + 2] = pos.z;
      this.positions[base + 3] = pos.x;
      this.positions[base + 4] = pos.y;
      this.positions[base + 5] = pos.z;
    }
    this.posAttr.needsUpdate = true;
    this.initialized = true;
    this.sampleTimer = 0;
  }

  pushPoint(pos, cameraPos, halfWidth, dt) {
    if (!this.initialized || this.points[0].distanceToSquared(pos) > 64.0) {
      this.reset(pos);
      return;
    }

    this.sampleTimer += dt;
    if (this.sampleTimer >= 0.016 || this.points[0].distanceToSquared(this.points[1]) > 0.032) {
      for (let i = this.segments - 1; i >= 1; i--) {
        this.points[i].copy(this.points[i - 1]);
      }
      this.sampleTimer = 0;
    }
    this.points[0].copy(pos);

    const cam = cameraPos || _camWorldPos;
    const n = this.segments;
    for (let i = 0; i < n; i++) {
      const p = this.points[i];
      if (i === 0) _trDir.subVectors(this.points[0], this.points[1]);
      else if (i === n - 1) _trDir.subVectors(this.points[n - 2], this.points[n - 1]);
      else _trDir.subVectors(this.points[i - 1], this.points[i + 1]);

      if (_trDir.lengthSq() < 1e-8) _trDir.set(0, 0, 1);

      _trToCam.subVectors(cam, p);
      if (_trToCam.lengthSq() < 1e-8) _trToCam.set(0, 1, 0);

      _trSide.crossVectors(_trDir, _trToCam);
      if (_trSide.lengthSq() < 1e-8) _trSide.set(1, 0, 0);
      _trSide.normalize();

      const w = halfWidth * (1.0 - (i / (n - 1)) * 0.92);
      const base = i * 6;
      this.positions[base] = p.x - _trSide.x * w;
      this.positions[base + 1] = p.y - _trSide.y * w;
      this.positions[base + 2] = p.z - _trSide.z * w;
      this.positions[base + 3] = p.x + _trSide.x * w;
      this.positions[base + 4] = p.y + _trSide.y * w;
      this.positions[base + 5] = p.z + _trSide.z * w;
    }
    this.posAttr.needsUpdate = true;
  }

  setVisual(color, opacity, time, visible, tailLen = 0.54, iridescence = 0.0) {
    this.material.uniforms.uColor.value.copy(color);
    this.material.uniforms.uOpacity.value = opacity;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uTailLen.value = tailLen;
    this.material.uniforms.uIridescence.value = iridescence;
    this.mesh.visible = visible;
  }
}

/** First-person peripheral wingtips + Third-person full Morpho butterfly rig. */
export class PlayerWingRig {
  constructor(camera, scene, wingTex) {
    this._camera = camera;
    this.fpRig = createMorphoMesh(wingTex, 0.62, 0.36, { unlitFp: true });
    // Position softly in lower-outer peripheral field of view without glare
    this.fpRig.group.position.set(0, -0.54, -0.88);
    this.fpRig.group.rotation.set(0.28, 0, 0);
    camera.add(this.fpRig.group);

    this.tpRig = createMorphoMesh(wingTex, 0.92, 1.0);
    this.tpRig.group.visible = false;
    scene.add(this.tpRig.group);

    this.trailL = new WingRibbonTrail(scene, 42);
    this.trailR = new WingRibbonTrail(scene, 42);
    this._trailAlpha = 0;
    this._trailTime = 0;
    this._trailColor = new THREE.Color(0x1ee6ff);

    this.phase = 0;
    this.thirdPerson = false;
    this._glideTimer = 0;
    this._glideBlend = 0;
    this._prevY = null;
    this._visBobY = 0;
    this._visPitch = 0;
    this._visBank = 0;
    this._hoverClock = 0;
    this.targetWingColor = new THREE.Color(0x1ee6ff);
    this.specWingColor = new THREE.Color(0x1ee6ff);
    this.albumTintColor = null;
    this.currentWingColor = new THREE.Color(0x1ee6ff);
    this._fpTint = new THREE.Color(0x8beeff);
    this._white = new THREE.Color(0xffffff);
    this.dustColor = 0x45eeff;
    this._fpWingMats = [];
    this._tpWingMats = [];
    const fpMatSet = new Set();
    this.fpRig.group.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.map && !fpMatSet.has(obj.material)) {
        fpMatSet.add(obj.material);
        this._fpWingMats.push(obj.material);
      }
    });
    const tpMatSet = new Set();
    this.tpRig.group.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.emissive && obj.material.map && !tpMatSet.has(obj.material)) {
        tpMatSet.add(obj.material);
        this._tpWingMats.push(obj.material);
      }
    });
  }

  setSpectrum(tintHex, dustHex) {
    this.specWingColor.setHex(tintHex);
    this._refreshTargetWingColor();
    this.dustColor = dustHex;
  }

  /** Swap the player butterfly's wing texture and luminous tint to match any Codex species. */
  setSpeciesAppearance(texture, tintHex, dustHex) {
    if (texture) {
      for (const m of this._fpWingMats) {
        m.map = texture;
        m.needsUpdate = true;
      }
      for (const m of this._tpWingMats) {
        m.map = texture;
        if ('emissiveMap' in m) m.emissiveMap = texture;
        m.needsUpdate = true;
      }
    }
    if (typeof tintHex === 'number' && typeof dustHex === 'number') {
      this.setSpectrum(tintHex, dustHex);
    }
  }

  setAlbumTint(hexOrNull) {
    if (typeof hexOrNull === 'number' && Number.isFinite(hexOrNull)) {
      if (!this.albumTintColor) this.albumTintColor = new THREE.Color();
      this.albumTintColor.setHex(hexOrNull);
    } else {
      this.albumTintColor = null;
    }
    this._refreshTargetWingColor();
  }

  _refreshTargetWingColor() {
    this.targetWingColor.copy(this.specWingColor);
    if (this.albumTintColor) {
      this.targetWingColor.lerp(this.albumTintColor, 0.45);
    }
  }

  setMode(isThirdPerson) {
    this.thirdPerson = isThirdPerson;
    this.fpRig.group.visible = !isThirdPerson;
    this.tpRig.group.visible = isThirdPerson;
    this._trailAlpha = 0;
    this.trailL.initialized = false;
    this.trailR.initialized = false;
    this.trailL.mesh.visible = false;
    this.trailR.mesh.visible = false;
  }

  setActive(active) {
    if (!active) {
      this.fpRig.group.visible = false;
      this.tpRig.group.visible = false;
      this._trailAlpha = 0;
      this.trailL.initialized = false;
      this.trailR.initialized = false;
      this.trailL.mesh.visible = false;
      this.trailR.mesh.visible = false;
    } else {
      this.setMode(this.thirdPerson);
    }
  }

  update(dt, playerPos, yaw, pitch, bankRoll, speed, surging, stardust, perched = false, spectrum = null, flowState = null) {
    this.currentWingColor.lerp(this.targetWingColor, Math.min(1, dt * 5.0));
    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    const flow = flowState ? Math.max(0, Math.min(1, flowState.flowStrength || 0)) : 0;
    const coastFlare = flowState ? Math.max(0, Math.min(1, flowState.coastFlare || 0)) : 0;
    const tailLen = flowState ? Math.max(0.35, Math.min(1, flowState.trailLengthFactor || 0.54)) : 0.54;
    const iridBoost = flowState ? Math.max(0, Math.min(1, flowState.iridescenceBoost || 0)) : 0;
    this._trailTime += dt;
    this._fpTint.copy(this.currentWingColor).lerp(this._white, Math.min(0.68, 0.25 + bass * 0.22 + flow * 0.30));
    for (const m of this._fpWingMats) {
      m.color.copy(this._fpTint);
      m.opacity = Math.min(0.62, 0.36 + flow * 0.20);
    }
    const wingEmissiveInt = 0.46 + bass * 0.44 + beat * 0.24 + flow * 0.58;
    for (const m of this._tpWingMats) {
      m.emissive.copy(this.currentWingColor);
      m.emissiveIntensity = wingEmissiveInt;
      if ('iridescence' in m) {
        m.iridescence = Math.min(1.0, 0.85 + iridBoost * 0.15);
        m.iridescenceIOR = 1.42 + iridBoost * 0.34;
        m.clearcoat = Math.min(0.95, 0.32 + iridBoost * 0.58);
      }
    }

    const safeDt = Math.max(0.004, dt || 0.016);
    const velY = this._prevY !== null ? (playerPos.y - this._prevY) / safeDt : 0;
    this._prevY = playerPos.y;
    this._hoverClock += dt;

    const hovering = !perched && speed < 0.35;
    const freq = perched
      ? 0.48
      : (hovering ? 2.25 : (surging ? 4.35 : (2.25 + Math.min(1.55, speed * 0.14) + Math.max(0, Math.min(1.1, velY * 0.18)))));

    // Morpho helena natural bound-and-glide cadence when cruising effortlessly
    let targetGlide = 0;
    if (!perched && !surging && speed > 2.4 && velY < 1.2 && pitch < 0.22) {
      this._glideTimer = (this._glideTimer + dt) % 3.4;
      if (this._glideTimer > 2.45) {
        targetGlide = 1.0;
      }
    } else {
      this._glideTimer = 0;
    }
    targetGlide = Math.max(targetGlide, coastFlare * 0.62);
    this._glideBlend += (targetGlide - this._glideBlend) * Math.min(1, dt * (targetGlide > this._glideBlend ? 4.2 : 7.5));

    this.phase += dt * Math.PI * 2 * freq * (1.0 - this._glideBlend * 0.65);
    const ampUp = perched ? 0.78 : (surging ? 1.12 : 0.96);
    const ampDown = perched ? 0.10 : (surging ? -0.46 : -0.34);

    // Subtle lift-bob & body pitch pump synchronized to wing downstroke + gentle nose-up coast flare
    const flapLift = -Math.sin(this.phase - 0.55) * (1.0 - this._glideBlend);
    const targetBob = perched
      ? 0
      : (hovering ? Math.sin(this._hoverClock * 2.2) * 0.072 + flapLift * 0.045 : flapLift * (surging ? 0.095 : 0.072));
    const targetVisPitch = perched
      ? 0.08
      : (pitch * 0.72 + flapLift * 0.085 - this._glideBlend * 0.04 + coastFlare * 0.14);
    const bodyLerp = Math.min(1, dt * 9.0);
    this._visBobY += (targetBob - this._visBobY) * bodyLerp;
    this._visPitch += (targetVisPitch - this._visPitch) * bodyLerp;
    this._visBank += (bankRoll - this._visBank) * bodyLerp;

    if (!this.thirdPerson) {
      this.fpRig.setFlap(this.phase, ampUp, ampDown, this._glideBlend);
      this.fpRig.group.rotation.z = -this._visBank * 0.35;
      this.fpRig.group.position.y = -0.54 + (perched ? -Math.sin(this.phase) * 0.006 : this._visBobY * 0.24);
      this._trailAlpha = Math.max(0, this._trailAlpha - dt * 6.0);
      this.trailL.mesh.visible = false;
      this.trailR.mesh.visible = false;
      const fpDustProb = surging ? 0.65 : (flow > 0.18 ? Math.min(0.55, flow * 0.55) : 0);
      if (!perched && fpDustProb > 0 && Math.random() < fpDustProb) {
        const [tL, tR] = this.fpRig.getWingTips();
        stardust.emit(tL, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.3, (Math.random() - 0.5) * 1.2), this.dustColor, 0.9 + flow * 0.25, 1);
        stardust.emit(tR, new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.3, (Math.random() - 0.5) * 1.2), this.dustColor, 0.9 + flow * 0.25, 1);
      }
    } else {
      this.tpRig.group.position.set(playerPos.x, playerPos.y + this._visBobY, playerPos.z);
      this.tpRig.group.rotation.order = 'YXZ';
      this.tpRig.group.rotation.set(this._visPitch, yaw, perched ? 0 : this._visBank);
      this.tpRig.setFlap(this.phase, ampUp, ampDown, this._glideBlend);
      this.tpRig.group.updateMatrixWorld(true);
      const [tL, tR] = this.tpRig.getWingTips();
      if (this._camera && typeof this._camera.getWorldPosition === 'function') {
        this._camera.getWorldPosition(_camWorldPos);
      } else {
        _camWorldPos.copy(playerPos).add(new THREE.Vector3(0, 1.5, 4.0));
      }
      const trailActive = !perched && speed > 0.35;
      const targetAlpha = trailActive
        ? Math.min(0.98, (surging ? 0.82 : Math.min(0.58, 0.24 + speed * 0.045)) + beat * 0.14 + flow * 0.22)
        : 0.0;
      this._trailAlpha += (targetAlpha - this._trailAlpha) * Math.min(1, dt * (trailActive ? 7.5 : 4.5));
      const ribbonW = (surging ? 0.11 : 0.072) * (1.0 + flow * 0.48);
      this._trailColor.copy(this.currentWingColor).lerp(this._white, (surging ? 0.28 : 0.10) + flow * 0.16);
      if (trailActive || this._trailAlpha > 0.01) {
        this.trailL.pushPoint(tL, _camWorldPos, ribbonW, dt);
        this.trailR.pushPoint(tR, _camWorldPos, ribbonW, dt);
        const showRibbon = this._trailAlpha > 0.01;
        this.trailL.setVisual(this._trailColor, this._trailAlpha, this._trailTime, showRibbon, tailLen, iridBoost);
        this.trailR.setVisual(this._trailColor, this._trailAlpha, this._trailTime, showRibbon, tailLen, iridBoost);
      } else {
        this.trailL.mesh.visible = false;
        this.trailR.mesh.visible = false;
      }
      if (!perched && Math.random() < (surging ? 0.95 : (0.45 + flow * 0.40))) {
        stardust.emit(tL, new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.35, (Math.random() - 0.5) * 0.8), this.dustColor, 1.0 + flow * 0.2, 1);
        stardust.emit(tR, new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.35, (Math.random() - 0.5) * 0.8), this.dustColor, 1.0 + flow * 0.2, 1);
      }
    }
  }
}

/** Autonomous flocking Morpho butterflies that orbit the player and guide toward dormant clusters. */
export class FlockManager {
  constructor(scene, wingTex) {
    this.scene = scene;
    this.wingTex = wingTex;
    this.boids = [];
    this.finaleMode = false;
    this.formationMode = 'escort';
    this._skimRippleCd = 0;
    this._tmpDir = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
    this._tmpSide = new THREE.Vector3();
    this._tmpRipple = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  getFormationMode() {
    return this.formationMode;
  }

  spawnInitial(spawnPos = null) {
    let bx = 0;
    let by = 6.2;
    let bz = -8;
    if (Array.isArray(spawnPos)) {
      bx = Number(spawnPos[0] || 0);
      by = Number(spawnPos[1] || 6.2);
      bz = Number(spawnPos[2] || 10);
    } else if (spawnPos && typeof spawnPos.x === 'number') {
      bx = spawnPos.x;
      by = spawnPos.y;
      bz = spawnPos.z;
    }
    // 3 companion Morphos: 1 gentle pathfinder guide + 2 close wingmates
    const offsets = [
      { off: [-3.6, -1.0, -6.5], scale: 0.78, orbitRad: 3.4, isGuide: true, escortTight: true },
      { off: [4.2, -0.6, -7.8], scale: 0.70, orbitRad: 4.8, isGuide: false, escortTight: true },
      { off: [0.5, 1.5, -9.2], scale: 0.66, orbitRad: 6.0, isGuide: false, escortTight: true },
    ];
    if (this.boids.length >= offsets.length) {
      while (this.boids.length > offsets.length) {
        const extra = this.boids.pop();
        if (extra && extra.rig) this.scene.remove(extra.rig.group);
      }
      this.finaleMode = false;
      for (let i = 0; i < offsets.length; i++) {
        const o = offsets[i];
        const b = this.boids[i];
        b.pos.set(bx + o.off[0], by + o.off[1], bz + o.off[2]);
        b.vel.set((Math.random() - 0.5) * 4, 1.5, (Math.random() - 0.5) * 4);
        b.orbitRad = o.orbitRad;
        b.isGuide = o.isGuide;
        b.escortTight = o.escortTight;
        b.rig.group.visible = true;
      }
      return;
    }
    this.clear();
    for (const o of offsets) {
      this.spawn(
        new THREE.Vector3(bx + o.off[0], by + o.off[1], bz + o.off[2]),
        o.scale,
        { orbitRad: o.orbitRad, isGuide: o.isGuide, escortTight: o.escortTight },
      );
    }
  }

  spawn(pos, scale = 0.72, opts = {}) {
    if (this.boids.length >= 22) return null;
    const rig = createMorphoMesh(this.wingTex, scale, 1.0);
    rig.group.position.copy(pos);
    this.scene.add(rig.group);
    const boid = {
      rig,
      pos: rig.group.position,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, 1.5, (Math.random() - 0.5) * 4),
      phase: Math.random() * Math.PI * 2,
      freq: 2.55 + Math.random() * 1.05,
      glidePhase: Math.random() * 3.6,
      orbitAngle: Math.random() * Math.PI * 2,
      orbitRad: typeof opts.orbitRad === 'number' ? opts.orbitRad : (4.5 + Math.random() * 8.0),
      orbitHeight: -1.5 + Math.random() * 5.0,
      orbitSpeed: (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.45),
      isGuide: typeof opts.isGuide === 'boolean' ? opts.isGuide : (this.boids.length % 3 === 0),
      escortTight: Boolean(opts.escortTight),
    };
    this.boids.push(boid);
    return boid;
  }

  clear() {
    for (const b of this.boids) {
      this.scene.remove(b.rig.group);
    }
    this.boids.length = 0;
    this.finaleMode = false;
  }

  setVisible(visible) {
    for (const b of this.boids) {
      b.rig.group.visible = visible;
    }
  }

  update(dt, t, playerPos, nearestCluster, stardust, guideTargetPos = null, context = null) {
    const guideGoal = guideTargetPos || (nearestCluster ? nearestCluster.center : null);
    const sp = context && context.spectrum ? context.spectrum : null;
    const bands = sp && sp.bands ? sp.bands : null;
    const beat = sp ? (sp.beatPulse || 0) : 0;
    const chorus = sp ? (sp.chorusLevel || 0) : 0;
    const chorusActive = Boolean(sp && sp.chorusActive);
    const pVel = context && context.playerVel ? context.playerVel : null;
    const horizSpeed = pVel ? Math.hypot(pVel.x, pVel.z) : 0;
    const vertSpeed = pVel ? pVel.y : 0;
    const waterY = context && typeof context.waterY === 'number' ? context.waterY : null;
    const isPerched = Boolean(context && context.perched);

    let mode = 'escort';
    if (this.finaleMode) mode = 'finale';
    else if (isPerched) mode = 'perch_theater';
    else if (waterY !== null && (playerPos.y - waterY) < 3.5 && horizSpeed > 1.8) mode = 'water_skim';
    else if (context && (vertSpeed > 2.2 || chorusActive || chorus > 0.55)) mode = 'spiral_tornado';
    this.formationMode = mode;

    if (mode === 'water_skim' && context && context.world && typeof context.world.spawnCausticRing === 'function') {
      this._skimRippleCd -= dt;
      if (this._skimRippleCd <= 0 && this.boids.length > 0) {
        this._skimRippleCd = 0.38;
        const idx = Math.floor(Math.random() * this.boids.length);
        const bp = this.boids[idx].pos;
        this._tmpRipple.set(bp.x, waterY + 0.05, bp.z);
        context.world.spawnCausticRing(this._tmpRipple, this._up, 2.8, 0x62f4ff);
        if (context.audio && typeof context.audio.plip === 'function' && Math.random() < 0.45) {
          context.audio.plip(this._tmpRipple, 0.24);
        }
      }
    } else {
      this._skimRippleCd = Math.max(0, this._skimRippleCd - dt);
    }

    const totalCount = Math.max(1, this.boids.length);
    if (mode === 'water_skim' && pVel && horizSpeed > 0.05) {
      this._tmpSide.set(-pVel.z / horizSpeed, 0, pVel.x / horizSpeed);
    } else {
      this._tmpSide.set(1, 0, 0);
    }

    for (let i = 0; i < this.boids.length; i++) {
      const b = this.boids[i];
      b.orbitAngle += b.orbitSpeed * dt;
      let beckoning = false;

      if (mode === 'finale') {
        // Celebration aurora spiral around the Central Hero Leaf (0, 6, -14)
        const r = 6.0 + (i % 5) * 2.8;
        const a = t * 0.75 + i * 0.55;
        this._tmpTarget.set(Math.cos(a) * r, 4.5 + Math.sin(t * 1.1 + i) * 4.5, -14 + Math.sin(a) * r);
      } else if (mode === 'perch_theater') {
        // Intimate resting semicircular listening theater around the perched player
        const anchor = (context && context.perchPos) ? context.perchPos : playerPos;
        const frac = totalCount > 1 ? (i / (totalCount - 1)) : 0.5;
        const ang = -1.2 + frac * 2.4;
        const rad = 1.9 + (i % 3) * 0.65;
        this._tmpTarget.set(
          anchor.x + Math.sin(ang) * rad,
          anchor.y + 0.15 + (i % 2) * 0.45 + Math.sin(t * 1.2 + i) * 0.06,
          anchor.z - Math.cos(ang) * rad,
        );
      } else if (mode === 'spiral_tornado') {
        // Double-helix ascending FFT vortex ribbon around the player
        const bandVal = bands ? (bands[(i * 4) % 32] || 0) : 0;
        const rad = 3.2 + (i % 3) * 1.1 + bandVal * 2.6;
        const ang = t * 2.35 + i * ((Math.PI * 2) / totalCount);
        const yOff = -1.2 + (i / totalCount) * 4.4 + Math.sin(t * 3.0 + i) * (0.6 + beat * 0.5);
        this._tmpTarget.set(
          playerPos.x + Math.cos(ang) * rad,
          playerPos.y + yOff,
          playerPos.z + Math.sin(ang) * rad,
        );
      } else if (mode === 'water_skim') {
        // Graceful V-wingmate skim just above water surface
        const sideSign = (i % 2 === 0 ? 1 : -1);
        const tier = Math.floor(i / 2) + 1;
        const backDist = tier * 1.85;
        const sideDist = tier * 2.15 * sideSign;
        const fx = horizSpeed > 0.05 ? pVel.x / horizSpeed : 0;
        const fz = horizSpeed > 0.05 ? pVel.z / horizSpeed : -1;
        this._tmpTarget.set(
          playerPos.x - fx * backDist + this._tmpSide.x * sideDist,
          waterY + 0.65 + (i % 2) * 0.25 + Math.sin(t * 3.4 + i) * 0.14,
          playerPos.z - fz * backDist + this._tmpSide.z * sideDist,
        );
      } else if (b.isGuide && guideGoal && (playerPos.distanceTo(guideGoal) > 24.0 || Math.sin(t * 0.45 + i) > 0.25)) {
        // Gently beckon ahead toward nearest music landmark or unawakened cluster without stranding
        this._tmpDir.subVectors(guideGoal, playerPos);
        const distToGoal = this._tmpDir.length();
        if (distToGoal > 0.01) {
          this._tmpDir.divideScalar(distToGoal);
          const guideDist = Math.max(5.5, Math.min(12.0, distToGoal - 2.0));
          this._tmpTarget.copy(playerPos).addScaledVector(this._tmpDir, guideDist);
          this._tmpTarget.y += 1.4 + Math.sin(t * 1.8 + i) * 0.85;
          beckoning = true;
        } else {
          this._tmpTarget.copy(playerPos);
        }
      } else {
        // Intimate 3D wingmate orbit around player
        const rad = b.escortTight ? Math.min(b.orbitRad, 6.2) : b.orbitRad;
        this._tmpTarget.set(
          playerPos.x + Math.cos(b.orbitAngle) * rad,
          playerPos.y + (b.escortTight ? b.orbitHeight * 0.55 : b.orbitHeight) + Math.sin(t * 1.4 + i) * 1.1,
          playerPos.z + Math.sin(b.orbitAngle) * rad,
        );
      }

      if (mode !== 'water_skim' && mode !== 'perch_theater') {
        this._tmpTarget.y = Math.max(-8.5, Math.min(29, this._tmpTarget.y));
      }
      this._tmpDir.subVectors(this._tmpTarget, b.pos);
      const dist = this._tmpDir.length();
      const playerLag = b.pos.distanceTo(playerPos);
      if (mode === 'perch_theater' && dist < 0.45) {
        b.vel.multiplyScalar(Math.max(0, 1.0 - dt * 5.0));
        b.pos.lerp(this._tmpTarget, Math.min(1, dt * 3.5));
        const anchor = (context && context.perchPos) ? context.perchPos : playerPos;
        const lookYaw = Math.atan2(-(anchor.x - b.pos.x), -(anchor.z - b.pos.z));
        b.rig.group.rotation.order = 'YXZ';
        b.rig.group.rotation.set(0.06, lookYaw, 0);
        b.phase += dt * Math.PI * 2 * (0.72 + beat * 0.9);
        b.rig.setFlap(b.phase, 0.82 + beat * 0.22, 0.08);
      } else {
        if (dist > 0.05) {
          this._tmpDir.normalize();
          const boostMul = mode === 'spiral_tornado' ? 1.35 : 1.0;
          const maxSpd = (playerLag > 28 ? Math.min(18.5, 4.0 + dist * 0.72) : Math.min(9.8, 3.2 + dist * 0.45)) * boostMul;
          this._tmpDir.multiplyScalar(maxSpd);
          b.vel.lerp(this._tmpDir, Math.min(1, dt * (playerLag > 28 ? 4.2 : 2.8)));
        }
        b.pos.addScaledVector(b.vel, dt);

        // Orient along velocity with gentle banking & aerodynamic wingbeat lift-bob
        const spd = b.vel.length();
        const flapFreq = mode === 'spiral_tornado' ? b.freq * (1.15 + beat * 0.22) : b.freq;
        b.glidePhase = ((b.glidePhase || 0) + dt) % 3.8;
        const boidGlide = (mode === 'escort' || mode === 'water_skim') && b.glidePhase > 2.75
          ? Math.sin(((b.glidePhase - 2.75) / 1.05) * Math.PI)
          : 0;
        b.phase += dt * Math.PI * 2 * flapFreq * (1.0 - boidGlide * 0.55);
        const boidLift = -Math.sin(b.phase - 0.5) * (1.0 - boidGlide);
        b.pos.y += boidLift * 0.018;
        if (spd > 0.2) {
          const yaw = Math.atan2(-b.vel.x, -b.vel.z);
          const pitch = Math.asin(Math.max(-0.7, Math.min(0.7, b.vel.y / spd)));
          b.rig.group.rotation.order = 'YXZ';
          b.rig.group.rotation.set(pitch * 0.8 + boidLift * 0.075, yaw, Math.sin(t * 1.8 + i) * 0.22);
        }

        b.rig.setFlap(b.phase, 1.04, -0.42, boidGlide);
      }

      const dustProb = mode === 'spiral_tornado' ? 0.68 : (mode === 'perch_theater' ? 0.08 : (beckoning ? 0.48 : 0.28));
      if (Math.random() < dustProb) {
        const [tL, tR] = b.rig.getWingTips();
        stardust.emit(tL, new THREE.Vector3(0, 0.35, 0), 0x3be8ff, beckoning ? 1.05 : 0.85, 1);
        stardust.emit(tR, new THREE.Vector3(0, 0.35, 0), 0x3be8ff, beckoning ? 1.05 : 0.85, 1);
      }
    }
  }
}

/** Pre-allocated GPU Points ring buffer for wingtip trails and droplet bursts. */
export class StardustSystem {
  constructor(scene, glowTex, maxCount = 1800) {
    this.maxCount = maxCount;
    this.pos = new Float32Array(maxCount * 3);
    this.vel = new Float32Array(maxCount * 3);
    this.col = new Float32Array(maxCount * 3);
    this.baseCol = new Float32Array(maxCount * 3);
    this.age = new Float32Array(maxCount);
    this.life = new Float32Array(maxCount);
    this.cursor = 0;

    for (let i = 0; i < maxCount; i++) {
      this.pos[i * 3 + 1] = -9999;
      this.life[i] = 0;
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));

    const mat = new THREE.PointsMaterial({
      map: glowTex,
      size: 0.26,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this._tmpColor = new THREE.Color();
  }

  emit(origin, velocity, colorHex = 0x45eeff, life = 1.0, count = 1) {
    this._tmpColor.setHex(colorHex);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.maxCount;
      const i3 = i * 3;
      this.pos[i3] = origin.x + (Math.random() - 0.5) * 0.12;
      this.pos[i3 + 1] = origin.y + (Math.random() - 0.5) * 0.12;
      this.pos[i3 + 2] = origin.z + (Math.random() - 0.5) * 0.12;
      this.vel[i3] = velocity.x;
      this.vel[i3 + 1] = velocity.y;
      this.vel[i3 + 2] = velocity.z;
      this.baseCol[i3] = this._tmpColor.r;
      this.baseCol[i3 + 1] = this._tmpColor.g;
      this.baseCol[i3 + 2] = this._tmpColor.b;
      this.col[i3] = this._tmpColor.r;
      this.col[i3 + 1] = this._tmpColor.g;
      this.col[i3 + 2] = this._tmpColor.b;
      this.age[i] = 0;
      this.life[i] = life * (0.75 + Math.random() * 0.5);
    }
  }

  burst(origin, count = 20, speed = 4.5) {
    const palette = [0x00eaff, 0x9cf4ff, 0x2a9eff];
    const v = new THREE.Vector3();
    for (let k = 0; k < count; k++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.85);
      v.set(
        sp * Math.sin(phi) * Math.cos(theta),
        sp * Math.cos(phi) + 1.1,
        sp * Math.sin(phi) * Math.sin(theta),
      );
      this.emit(origin, v, palette[k % palette.length], 1.1, 1);
    }
  }

  update(dt) {
    for (let i = 0; i < this.maxCount; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.life[i] = 0;
        this.pos[i * 3 + 1] = -9999;
        continue;
      }
      const i3 = i * 3;
      this.vel[i3] *= 1 - Math.min(0.9, dt * 1.4);
      this.vel[i3 + 1] += 0.65 * dt; // gentle buoyant lift
      this.vel[i3 + 2] *= 1 - Math.min(0.9, dt * 1.4);
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;

      const fade = Math.pow(1 - this.age[i] / this.life[i], 1.4);
      this.col[i3] = this.baseCol[i3] * fade;
      this.col[i3 + 1] = this.baseCol[i3 + 1] * fade;
      this.col[i3 + 2] = this.baseCol[i3 + 2] * fade;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}
