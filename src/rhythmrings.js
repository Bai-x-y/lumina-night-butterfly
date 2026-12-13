import * as THREE from 'three';

const RHYTHM_RINGS_KEY = 'lumina_rhythm_rings_v1';

/** Safe sanctuary flight bounds keeping rings well inside the soft night-breeze wall & above floor/water. */
export function getSafeRingBounds(realmId) {
  const groundY = realmId === 'starlit_ruins' ? -9.15 : (realmId === 'deep_forest' ? -10.35 : -8.5);
  return {
    minY: groundY + 3.0,
    maxY: 23.0,
    maxRadius: 64.0,
  };
}

function createFlowingRingMaterial(glowColorHex = 0x5ceeff) {
  const baseCol = new THREE.Color(glowColorHex);
  const accentCol = baseCol.clone().lerp(new THREE.Color(0xffffff), 0.62);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: baseCol },
      uAccent: { value: accentCol },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uBeat: { value: 0 },
      uPass: { value: 0 },
    },
    vertexShader: `
      varying vec2 vLocalPos;
      void main() {
        vLocalPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uAccent;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBeat;
      uniform float uPass;
      varying vec2 vLocalPos;
      void main() {
        float r = length(vLocalPos);
        float band = clamp((r - 1.92) / 0.68, 0.0, 1.0);
        float centerDist = abs(band - 0.5) * 2.0;
        float filament = pow(max(0.0001, 1.0 - centerDist), 3.4);
        float veil = pow(max(0.0001, 1.0 - centerDist), 1.45) * 0.46;
        float ang = atan(vLocalPos.y, vLocalPos.x);
        float arc1 = pow(max(0.0001, 0.5 + 0.5 * sin(ang * 3.0 - uTime * 2.8)), 2.2);
        float arc2 = pow(max(0.0001, 0.5 + 0.5 * cos(ang * 2.0 + uTime * 1.9)), 2.5);
        float shimmer = 0.5 + 0.5 * sin(ang * 12.0 + band * 5.0 - uTime * 4.2);
        float flow = 0.24 + 0.76 * clamp(arc1 * 0.66 + arc2 * 0.46 + shimmer * 0.12, 0.0, 1.0);
        float edgeMask = smoothstep(0.0, 0.08, band) * (1.0 - smoothstep(0.92, 1.0, band));
        float lum = edgeMask * (filament * (0.72 + 0.78 * flow + uBeat * 0.35) + veil * (0.38 + 0.62 * flow));
        lum *= (1.0 + uPass * 0.95);
        float alpha = clamp(lum * uOpacity, 0.0, 0.98);
        vec3 col = mix(uColor, uAccent, clamp(arc1 * 0.55 + filament * 0.45 + uPass * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });
}

function buildRingStarCrownGeometry() {
  const positions = [];
  const count = 6;
  const radius = 2.34;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const isMajor = i % 2 === 0;
    const lenR = isMajor ? 0.24 : 0.16;
    const lenT = isMajor ? 0.068 : 0.048;
    const depthZ = isMajor ? 0.065 : 0.045;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const tx = -sa;
    const ty = ca;
    const cx = ca * radius;
    const cy = sa * radius;

    const top = [cx + ca * lenR, cy + sa * lenR, 0];
    const bot = [cx - ca * lenR * 0.75, cy - sa * lenR * 0.75, 0];
    const left = [cx - tx * lenT, cy - ty * lenT, 0];
    const right = [cx + tx * lenT, cy + ty * lenT, 0];
    const front = [cx, cy, depthZ];
    const back = [cx, cy, -depthZ];

    const tris = [
      top, right, front, top, front, left,
      bot, front, right, bot, left, front,
      top, back, right, top, left, back,
      bot, right, back, bot, back, left,
    ];
    for (const v of tris) {
      positions.push(v[0], v[1], v[2]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildRingOrbitMotesGeometry() {
  const count = 28;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = 2.04 + ((i * 7) % 5) * 0.11;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.sin(a) * r;
    pos[i * 3 + 2] = Math.sin(a * 3.0) * 0.14;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return geo;
}

/**
 * Zero-pressure luminous Music Ribbon Glide rings + golden memory orbs.
 * Spawns translucent flowing aurora-ribbon star rings ahead of the butterfly when music is active.
 */
export class RhythmRingManager {
  constructor(scene, world, audio, stardust, flock, glowTex, callbacks = {}) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.stardust = stardust;
    this.flock = flock;
    this.glowTex = glowTex;
    this.callbacks = callbacks || {};

    this.enabled = this._loadEnabledPref();
    this.combo = 0;
    this.totalPassed = 0;
    this.boostTimer = 0;
    this.comboDecayTimer = 0;
    this.spawnTimer = 0.9;
    this.minSpawnCd = 0;
    this.beatCounter = 0;
    this.flowStrength = 0;
    this.curvePhase = 0;
    this.chainYaw = 0;
    this.ringSeq = 0;

    this._tmpAnchor = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
    this._tmpDustPos = new THREE.Vector3();
    this._tmpDustVel = new THREE.Vector3();
    this._tmpU = new THREE.Vector3();
    this._tmpV = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._whiteColor = new THREE.Color(0xffffff);
    this._up = new THREE.Vector3(0, 1, 0);

    this.ribbonGeo = new THREE.RingGeometry(1.92, 2.60, 64, 1);
    this.ornamentGeo = buildRingStarCrownGeometry();
    this.motesGeo = buildRingOrbitMotesGeometry();

    this.slots = [];
    const POOL_SIZE = 12;
    for (let i = 0; i < POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const ribbonMat = createFlowingRingMaterial(0x5ceeff);
      const ribbonMesh = new THREE.Mesh(this.ribbonGeo, ribbonMat);

      const ornamentMat = new THREE.MeshBasicMaterial({
        color: 0xdff8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ornamentMesh = new THREE.Mesh(this.ornamentGeo, ornamentMat);

      const motesMat = new THREE.PointsMaterial({
        map: glowTex || null,
        color: 0x9cf4ff,
        size: 0.28,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      const motesMesh = new THREE.Points(this.motesGeo, motesMat);

      group.add(ribbonMesh, ornamentMesh, motesMesh);
      if (this.scene && typeof this.scene.add === 'function') {
        this.scene.add(group);
      }

      this.slots.push({
        group,
        ribbonMesh,
        ribbonMat,
        ornamentMesh,
        ornamentMat,
        motesMesh,
        motesMat,
        pos: group.position,
        normal: new THREE.Vector3(0, 0, -1),
        accentHex: 0x5ceeff,
        state: 'idle', // 'idle' | 'active' | 'passed'
        age: 0,
        maxLife: 15.0,
        passAnim: 0,
        seq: 0,
        yaw: 0,
        phase: i * 0.7,
      });
    }
  }

  _loadEnabledPref() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(RHYTHM_RINGS_KEY);
        if (raw === '0' || raw === 'false') return false;
      }
    } catch (_) {
      /* ignore storage errors */
    }
    return true;
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(RHYTHM_RINGS_KEY, this.enabled ? '1' : '0');
      }
    } catch (_) {
      /* ignore storage errors */
    }
    if (!this.enabled) {
      this.clear();
    } else {
      this.spawnTimer = 0.6;
    }
  }

  clear() {
    for (const s of this.slots) {
      s.state = 'idle';
      s.age = 0;
      s.passAnim = 0;
      s.seq = 0;
      s.ribbonMat.uniforms.uOpacity.value = 0;
      s.ribbonMat.uniforms.uPass.value = 0;
      s.ornamentMat.opacity = 0;
      s.motesMat.opacity = 0;
      s.ornamentMesh.scale.setScalar(1);
      s.motesMesh.scale.setScalar(1);
      s.group.visible = false;
      s.group.scale.setScalar(1);
    }
    this.combo = 0;
    this.boostTimer = 0;
    this.comboDecayTimer = 0;
    this.spawnTimer = 0.85;
    this.minSpawnCd = 0;
    this.beatCounter = 0;
    this.flowStrength = 0;
    this.curvePhase = 0;
  }

  getActiveCount() {
    let n = 0;
    for (const s of this.slots) {
      if (s.state === 'active') n += 1;
    }
    return n;
  }

  getBoostState() {
    const active = this.boostTimer > 0;
    const factor = active ? Math.max(0, Math.min(1, this.boostTimer / 1.85)) : 0;
    const flowLevel = Math.min(4, Math.floor(this.combo / 3));
    const flowStrength = Math.max(0, Math.min(1, this.flowStrength));
    return {
      active,
      factor,
      speedBonus: factor * (3.2 + Math.min(1.6, flowLevel * 0.4)),
      fovBonus: factor * 4.5,
      trailBoost: factor,
      flowStrength,
      trailLengthFactor: 0.52 + flowStrength * 0.48,
      iridescenceBoost: flowStrength,
      combo: this.combo,
      flowLevel,
      totalPassed: this.totalPassed,
    };
  }

  _findLatestActiveSlot() {
    let best = null;
    for (const s of this.slots) {
      if (s.state === 'active' && (!best || s.seq > best.seq)) {
        best = s;
      }
    }
    return best;
  }

  /** Spawn or return the first active starter ring ahead of the player for GuideFirefly onboarding. */
  spawnStarterRing(playerPos, fwdVec, realmId = 'macro_leaf', accentColor = 0xffd978) {
    for (const s of this.slots) {
      if (s.state === 'active') return s.pos.clone();
    }
    const ok = this._spawnNextRing(playerPos, fwdVec, accentColor, realmId, { chorusActive: false });
    if (!ok) return null;
    const latest = this._findLatestActiveSlot();
    if (latest) {
      latest.maxLife = Math.max(latest.maxLife, 26.0);
      return latest.pos.clone();
    }
    return null;
  }

  _spawnNextRing(playerPos, fwdVec, accentColor = 0x5ceeff, realmId = 'macro_leaf', opts = {}) {
    if (!playerPos) return null;
    const maxActive = opts.chorusActive ? 6 : 5;
    if (this.getActiveCount() >= maxActive) return null;

    let slot = null;
    for (const s of this.slots) {
      if (s.state === 'idle') {
        slot = s;
        break;
      }
    }
    if (!slot) return null;

    const bounds = getSafeRingBounds(realmId);
    const tail = this._findLatestActiveSlot();
    if (tail) {
      if (tail.pos.distanceTo(playerPos) > 64.0) {
        return null;
      }
      this._tmpAnchor.copy(tail.pos);
      this.chainYaw = tail.yaw;
    } else {
      this._tmpAnchor.copy(playerPos);
      const fx = fwdVec ? fwdVec.x : 0;
      const fz = fwdVec ? fwdVec.z : -1;
      const fLen = Math.hypot(fx, fz);
      if (fLen > 0.001) {
        this.chainYaw = Math.atan2(fx, fz);
      }
    }

    // Gentle meandering S-curve that bends smoothly back inward near sanctuary periphery
    this.curvePhase += 0.62;
    this.chainYaw += Math.sin(this.curvePhase) * 0.28 + (Math.random() - 0.5) * 0.14;
    const anchorR = Math.hypot(this._tmpAnchor.x, this._tmpAnchor.z);
    if (anchorR > 36.0) {
      const inwardYaw = Math.atan2(-this._tmpAnchor.x, -this._tmpAnchor.z);
      let diff = inwardYaw - this.chainYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const pull = Math.min(0.85, (anchorR - 36.0) / 18.0);
      this.chainYaw += diff * pull * 0.72;
    }

    const stepDist = 15.5 + Math.random() * 4.5;
    let nx = this._tmpAnchor.x + Math.sin(this.chainYaw) * stepDist;
    let nz = this._tmpAnchor.z + Math.cos(this.chainYaw) * stepDist;
    let ny = this._tmpAnchor.y + Math.cos(this.curvePhase * 0.8) * 1.35 + (Math.random() - 0.5) * 1.1;

    const rHoriz = Math.hypot(nx, nz);
    if (rHoriz > bounds.maxRadius) {
      const clampScale = bounds.maxRadius / rHoriz;
      nx *= clampScale;
      nz *= clampScale;
    }
    ny = Math.max(bounds.minY, Math.min(bounds.maxY, ny));

    for (const s of this.slots) {
      if (s.state === 'active') {
        const dx = nx - s.pos.x;
        const dy = ny - s.pos.y;
        const dz = nz - s.pos.z;
        if (dx * dx + dy * dy + dz * dz < 64.0) {
          return null;
        }
      }
    }

    slot.pos.set(nx, ny, nz);
    this._tmpDir.subVectors(slot.pos, this._tmpAnchor);
    if (this._tmpDir.lengthSq() < 0.001) {
      this._tmpDir.set(Math.sin(this.chainYaw), 0, Math.cos(this.chainYaw));
    } else {
      this._tmpDir.normalize();
    }
    slot.normal.copy(this._tmpDir);

    this._tmpTarget.copy(slot.pos).add(this._tmpDir);
    slot.group.lookAt(this._tmpTarget);

    this.ringSeq += 1;
    slot.seq = this.ringSeq;
    slot.yaw = this.chainYaw;
    slot.age = 0;
    slot.maxLife = 15.0;
    slot.passAnim = 0;
    slot.state = 'active';
    slot.accentHex = typeof accentColor === 'number' ? accentColor : 0x5ceeff;

    this._tmpColor.setHex(slot.accentHex);
    slot.ribbonMat.uniforms.uColor.value.copy(this._tmpColor);
    slot.ribbonMat.uniforms.uAccent.value.copy(this._tmpColor).lerp(this._whiteColor, 0.65);
    slot.ribbonMat.uniforms.uOpacity.value = 0;
    slot.ribbonMat.uniforms.uPass.value = 0;
    slot.ornamentMat.color.copy(this._tmpColor).lerp(this._whiteColor, 0.58);
    slot.motesMat.color.copy(this._tmpColor).lerp(this._whiteColor, 0.42);
    slot.ornamentMat.opacity = 0;
    slot.motesMat.opacity = 0;
    slot.ornamentMesh.scale.setScalar(1);
    slot.motesMesh.scale.setScalar(1);
    slot.group.scale.setScalar(0.35);
    slot.group.visible = true;
    return slot;
  }

  _passRing(slot, playerPos) {
    slot.state = 'passed';
    slot.passAnim = 0;

    this.combo += 1;
    this.totalPassed += 1;
    this.comboDecayTimer = 15.0;
    this.boostTimer = 1.85;
    this.flowStrength = Math.max(this.flowStrength, Math.min(1, (this.combo / 8) * 0.85 + 0.18));
    const flowLevel = Math.min(4, Math.floor(this.combo / 3));

    // Radial stardust burst around the ring circumference
    if (this.stardust && typeof this.stardust.emit === 'function') {
      this._tmpU.crossVectors(slot.normal, this._up);
      if (this._tmpU.lengthSq() < 0.001) this._tmpU.set(1, 0, 0);
      this._tmpU.normalize();
      this._tmpV.crossVectors(slot.normal, this._tmpU).normalize();
      const dustCount = 16 + flowLevel * 3;
      for (let k = 0; k < dustCount; k++) {
        const a = (k / dustCount) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        this._tmpDustPos
          .copy(slot.pos)
          .addScaledVector(this._tmpU, ca * 2.25)
          .addScaledVector(this._tmpV, sa * 2.25);
        this._tmpDustVel
          .set(0, 0.35, 0)
          .addScaledVector(this._tmpU, ca * 2.8)
          .addScaledVector(this._tmpV, sa * 2.8)
          .addScaledVector(slot.normal, 1.4);
        this.stardust.emit(this._tmpDustPos, this._tmpDustVel, slot.accentHex, 1.05, 1);
      }
    }

    if (this.world && typeof this.world.spawnCausticRing === 'function') {
      this.world.spawnCausticRing(slot.pos, slot.normal, 5.2, slot.accentHex);
    }

    if (this.audio) {
      const sc = Array.isArray(this.audio.scale) && this.audio.scale.length > 0
        ? this.audio.scale
        : [261.63, 293.66, 329.63, 392.0, 440.0];
      const baseIdx = (this.combo - 1) % sc.length;
      const liftMul = flowLevel >= 3 ? 1.5 : (flowLevel >= 1 ? 1.25 : 1.0);
      const pickNote = (offset, oct = 1.0) => Math.min(1760, sc[(baseIdx + offset) % sc.length] * liftMul * oct);
      let chordFreqs;
      if (this.combo >= 6) {
        const topWrap = sc[(baseIdx + 4) % sc.length] < sc[baseIdx] ? 1.5 : 1.0;
        chordFreqs = [pickNote(0), pickNote(2), pickNote(4, topWrap)];
      } else if (this.combo >= 2) {
        chordFreqs = [pickNote(0), pickNote(2)];
      } else {
        chordFreqs = [pickNote(0)];
      }
      if (typeof this.audio.chordChime === 'function') {
        this.audio.chordChime(slot.pos, chordFreqs, 0.36, { decay: 1.55, send: 0.95, stagger: 0.058 });
      } else if (typeof this.audio.chime === 'function') {
        this.audio.chime(slot.pos, chordFreqs[0], 0.42, { decay: 1.45, send: 0.92 });
      }
      if (typeof this.audio.swipeBreeze === 'function') {
        this.audio.swipeBreeze(0.28);
      }
    }

    let spawnedEscort = false;
    if (this.combo % 3 === 0 && this.flock && Array.isArray(this.flock.boids) && this.flock.boids.length < 14 && typeof this.flock.spawn === 'function') {
      this._tmpAnchor.copy(slot.pos);
      this._tmpAnchor.x += (Math.random() - 0.5) * 3.0;
      this._tmpAnchor.y += 1.0 + Math.random() * 1.2;
      this._tmpAnchor.z += (Math.random() - 0.5) * 3.0;
      const added = this.flock.spawn(this._tmpAnchor, 0.64 + Math.random() * 0.14, {
        orbitRad: 4.4 + Math.random() * 2.4,
        escortTight: true,
      });
      spawnedEscort = Boolean(added);
    }

    if (typeof this.callbacks.onRingPassed === 'function') {
      this.callbacks.onRingPassed({
        combo: this.combo,
        flowLevel,
        flowStrength: Math.min(1, this.combo / 8),
        totalPassed: this.totalPassed,
        spawnedEscort,
        pos: slot.pos,
        playerPos,
      });
    }
  }

  update(dt, t, playerPos, fwdVec, _rightVec, state = {}) {
    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
    }
    if (this.minSpawnCd > 0) {
      this.minSpawnCd = Math.max(0, this.minSpawnCd - dt);
    }
    if (this.combo > 0 && this.comboDecayTimer > 0) {
      this.comboDecayTimer -= dt;
      if (this.comboDecayTimer <= 0) {
        if (state.musicActive) {
          this.combo = Math.max(0, this.combo - 1);
          this.comboDecayTimer = this.combo > 0 ? 6.5 : 0;
        } else {
          this.combo = 0;
          this.comboDecayTimer = 0;
        }
      }
    }

    const targetFlow = Math.min(1, (this.combo / 8) * 0.85 + (this.boostTimer > 0 ? 0.18 : 0));
    const flowRate = targetFlow >= this.flowStrength ? 3.2 : 0.65;
    this.flowStrength += (targetFlow - this.flowStrength) * Math.min(1, dt * flowRate);

    const sp = state.spectrum || null;
    const chorusActive = Boolean(sp && (sp.chorusActive || (sp.chorusLevel || 0) > 0.5));
    const maxActive = chorusActive ? 6 : 5;
    const beatPulse = sp ? (sp.beatPulse || 0) : 0;
    const beatHit = Boolean(sp && sp.beatHit);

    const canSpawn = Boolean(this.enabled && state.musicActive && state.isPlaying && !state.perched && playerPos);
    if (canSpawn) {
      const activeCount = this.getActiveCount();
      this.spawnTimer -= dt;
      if (beatHit) {
        this.beatCounter += 1;
      }
      const beatReady = Boolean(
        beatHit &&
        this.minSpawnCd <= 0 &&
        (activeCount === 0 || this.beatCounter >= (chorusActive ? 2 : 3)),
      );
      if ((beatReady || this.spawnTimer <= 0) && activeCount < maxActive) {
        const spawned = this._spawnNextRing(
          playerPos,
          fwdVec,
          state.accentColor ?? 0x5ceeff,
          state.realmId || 'macro_leaf',
          { chorusActive },
        );
        if (spawned) {
          this.beatCounter = 0;
          this.minSpawnCd = chorusActive ? 0.85 : 1.15;
          this.spawnTimer = activeCount === 0 ? 1.05 : (chorusActive ? 1.75 : 2.35);
        } else {
          this.spawnTimer = 0.6;
        }
      }
    }

    for (const s of this.slots) {
      if (s.state === 'idle') continue;

      if (s.state === 'active') {
        s.age += dt;
        s.ornamentMesh.rotation.z += dt * (0.72 + beatPulse * 0.55);
        s.motesMesh.rotation.z -= dt * (0.95 + beatPulse * 0.45);

        const fadeIn = Math.min(1, s.age / 0.55);
        const fadeOut = s.age > s.maxLife - 2.5
          ? Math.max(0, (s.maxLife - s.age) / 2.5)
          : 1.0;
        const alpha = fadeIn * fadeOut;

        const breathe = 1.0 + Math.sin(t * 2.6 + s.phase) * 0.042 + beatPulse * 0.075;
        const enterScale = 0.35 + 0.65 * fadeIn;
        s.group.scale.setScalar(enterScale * breathe);
        s.ribbonMat.uniforms.uTime.value = t + s.phase;
        s.ribbonMat.uniforms.uBeat.value = beatPulse;
        s.ribbonMat.uniforms.uPass.value = 0;
        s.ribbonMat.uniforms.uOpacity.value = Math.min(0.95, (0.74 + beatPulse * 0.22) * alpha);
        s.ornamentMat.opacity = Math.min(0.92, (0.62 + beatPulse * 0.24) * alpha);
        s.motesMat.opacity = Math.min(0.88, (0.55 + 0.16 * Math.sin(t * 3.2 + s.phase) + beatPulse * 0.20) * alpha);

        if (state.isPlaying && !state.perched && playerPos) {
          const dist = playerPos.distanceTo(s.pos);
          if (dist < 3.25) {
            this._passRing(s, playerPos);
            continue;
          }
          // Quietly retire rings left far behind the butterfly (zero penalty)
          if (dist > 42.0 && fwdVec) {
            this._tmpDir.subVectors(s.pos, playerPos);
            if (this._tmpDir.dot(fwdVec) < -18.0) {
              s.state = 'idle';
              s.group.visible = false;
              continue;
            }
          }
        }

        if (s.age >= s.maxLife) {
          s.state = 'idle';
          s.group.visible = false;
        }
      } else if (s.state === 'passed') {
        s.passAnim += dt / 0.55;
        if (s.passAnim >= 1.0) {
          s.state = 'idle';
          s.group.visible = false;
          s.group.scale.setScalar(1);
          s.ornamentMesh.scale.setScalar(1);
          s.motesMesh.scale.setScalar(1);
          s.ribbonMat.uniforms.uOpacity.value = 0;
          s.ribbonMat.uniforms.uPass.value = 0;
          s.ornamentMat.opacity = 0;
          s.motesMat.opacity = 0;
        } else {
          const k = 1.0 - s.passAnim;
          s.group.scale.setScalar(1.0 + s.passAnim * 0.72);
          s.ornamentMesh.scale.setScalar(1.0 + s.passAnim * 0.45);
          s.motesMesh.scale.setScalar(1.0 + s.passAnim * 0.85);
          s.ornamentMesh.rotation.z += dt * 2.4;
          s.motesMesh.rotation.z -= dt * 3.1;
          s.ribbonMat.uniforms.uTime.value = t + s.phase;
          s.ribbonMat.uniforms.uPass.value = s.passAnim;
          s.ribbonMat.uniforms.uOpacity.value = 0.92 * k * k;
          s.ornamentMat.opacity = 0.85 * k * k;
          s.motesMat.opacity = 0.82 * k;
        }
      }
    }
  }
}

/** Pre-allocated golden memory orbs dropped gently into the air when catching a lyric quote. */
export class MemoryOrbManager {
  constructor(scene, glowTex) {
    this.scene = scene;
    this.geo = new THREE.IcosahedronGeometry(0.24, 2);
    this.slots = [];
    this.cursor = 0;
    const POOL_SIZE = 8;

    for (let i = 0; i < POOL_SIZE; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffe48c,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(this.geo, coreMat);

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex || null,
        color: 0xffd268,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(1.85, 1.85, 1);

      group.add(coreMesh, halo);
      if (this.scene && typeof this.scene.add === 'function') {
        this.scene.add(group);
      }

      this.slots.push({
        group,
        coreMesh,
        coreMat,
        halo,
        haloMat,
        baseY: 0,
        age: 0,
        maxLife: 42.0,
        active: false,
        phase: i * 1.1,
      });
    }
  }

  spawn(pos, colorHex = 0xffe48c) {
    if (!pos) return null;
    let slot = this.slots.find((s) => !s.active);
    if (!slot) {
      slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % this.slots.length;
    }
    slot.group.position.set(pos.x, pos.y, pos.z);
    slot.baseY = pos.y;
    slot.age = 0;
    slot.active = true;
    slot.coreMat.color.setHex(colorHex);
    slot.haloMat.color.setHex(colorHex);
    slot.coreMat.opacity = 0;
    slot.haloMat.opacity = 0;
    slot.group.scale.setScalar(0.3);
    slot.group.visible = true;
    return slot;
  }

  clear() {
    for (const s of this.slots) {
      s.active = false;
      s.age = 0;
      s.coreMat.opacity = 0;
      s.haloMat.opacity = 0;
      s.group.visible = false;
    }
  }

  update(dt, t) {
    for (const s of this.slots) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxLife) {
        s.active = false;
        s.group.visible = false;
        continue;
      }
      const fadeIn = Math.min(1, s.age / 0.45);
      const fadeOut = s.age > s.maxLife - 3.0 ? Math.max(0, (s.maxLife - s.age) / 3.0) : 1.0;
      const alpha = fadeIn * fadeOut;

      s.baseY -= dt * 0.05;
      s.group.position.y = s.baseY + Math.sin(t * 2.1 + s.phase) * 0.22;
      s.coreMesh.rotation.y += dt * 1.1;
      s.coreMesh.rotation.x += dt * 0.45;
      s.group.scale.setScalar(0.45 + 0.55 * fadeIn);
      s.coreMat.opacity = 0.85 * alpha;
      s.haloMat.opacity = (0.46 + 0.14 * Math.sin(t * 3.4 + s.phase)) * alpha;
    }
  }
}
