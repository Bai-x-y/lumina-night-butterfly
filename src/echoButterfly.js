import * as THREE from 'three';
import { createMorphoMesh } from './butterflies.js';

export const ECHO_BUTTERFLY_STORAGE_KEY = 'lumina_echo_butterflies_v1';

const MAX_ECHO_BUTTERFLIES = 3;
const MAX_RECORD_SEC = 8.0;
const SAMPLE_INTERVAL = 0.05; // 20Hz
const RETURN_GLIDE_SEC = 1.5;
const TRAIL_SEGMENTS = 30;

/** Lightweight pooled ribbon trail for each Echo Butterfly (zero per-frame allocations). */
class EchoRibbon {
  constructor(scene, colorHex = 0x8ef6ff) {
    this.segments = TRAIL_SEGMENTS;
    this.points = Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3());
    this.positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const aU = new Float32Array(TRAIL_SEGMENTS * 2);
    const aSide = new Float32Array(TRAIL_SEGMENTS * 2);
    const indices = [];

    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const u = i / (TRAIL_SEGMENTS - 1);
      aU[i * 2] = u;
      aU[i * 2 + 1] = u;
      aSide[i * 2] = -1;
      aSide[i * 2 + 1] = 1;
      if (i < TRAIL_SEGMENTS - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setIndex(indices);
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOpacity: { value: 0.65 },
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
        varying float vU;
        varying float vSide;
        void main() {
          float edge = pow(max(0.0001, 1.0 - abs(vSide)), 1.5);
          float tail = pow(max(0.0001, 1.0 - vU), 1.6) * smoothstep(0.0, 0.06, vU);
          float a = clamp(edge * tail * uOpacity, 0.0, 0.85);
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    if (scene && typeof scene.add === 'function') {
      scene.add(this.mesh);
    }

    this.initialized = false;
    this.sampleTimer = 0;
    this._dir = new THREE.Vector3();
    this._toCam = new THREE.Vector3();
    this._side = new THREE.Vector3();
  }

  reset(pos) {
    for (let i = 0; i < this.segments; i++) {
      this.points[i].copy(pos);
    }
    this.initialized = true;
    this.sampleTimer = 0;
  }

  step(pos, camPos, dt) {
    if (!this.initialized || this.points[0].distanceToSquared(pos) > 36.0) {
      this.reset(pos);
    }
    this.sampleTimer += dt;
    if (this.sampleTimer >= 0.022) {
      for (let i = this.segments - 1; i >= 1; i--) {
        this.points[i].copy(this.points[i - 1]);
      }
      this.sampleTimer = 0;
    }
    this.points[0].copy(pos);

    for (let i = 0; i < this.segments; i++) {
      const p = this.points[i];
      const next = this.points[Math.min(this.segments - 1, i + 1)];
      this._dir.subVectors(p, next);
      if (this._dir.lengthSq() < 1e-6) this._dir.set(0, 0, 1);
      else this._dir.normalize();
      this._toCam.subVectors(camPos, p).normalize();
      this._side.crossVectors(this._dir, this._toCam);
      if (this._side.lengthSq() < 1e-6) this._side.set(1, 0, 0);
      else this._side.normalize();

      const w = 0.22 * (1.0 - (i / this.segments) * 0.65);
      const base = i * 6;
      this.positions[base] = p.x - this._side.x * w;
      this.positions[base + 1] = p.y - this._side.y * w;
      this.positions[base + 2] = p.z - this._side.z * w;
      this.positions[base + 3] = p.x + this._side.x * w;
      this.positions[base + 4] = p.y + this._side.y * w;
      this.positions[base + 5] = p.z + this._side.z * w;
    }
    this.posAttr.needsUpdate = true;
    this.mesh.visible = true;
  }

  hide() {
    this.mesh.visible = false;
    this.initialized = false;
  }
}

const ECHO_PALETTES = [0x7cf5ff, 0xd89eff, 0xffd97d];

/**
 * EchoButterflyManager ("回声之蝶"):
 * Records up to 8 seconds of 20Hz 3D flight + triggered dew/string/instrument notes,
 * then hatches up to 3 translucent starlight Echo Butterflies per realm that loop
 * smoothly and play multi-part harmonic accompaniment.
 */
export class EchoButterflyManager {
  constructor(scene, wingTex, glowTex, callbacks = {}) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.activeRealmId = 'macro_leaf';
    this.savedByRealm = this._loadSaved();

    // Recording state
    this.recording = false;
    this.recordSource = null; // 'key' | 'radial'
    this.recDuration = 0;
    this.recSampleAccum = 0;
    this.recSamples = []; // flat [x, y, z, yaw, pitch, ...]
    this.recEvents = []; // [{ t, kind, noteIdx, pos: [x,y,z] }]

    // Pre-allocated pool of 3 Echo Butterfly 3D actors
    this.pool = [];
    for (let i = 0; i < MAX_ECHO_BUTTERFLIES; i++) {
      const col = ECHO_PALETTES[i % ECHO_PALETTES.length];
      const wingMat = new THREE.MeshStandardMaterial({
        map: wingTex || null,
        emissiveMap: wingTex || null,
        color: col,
        emissive: col,
        emissiveIntensity: 0.72,
        transparent: true,
        opacity: 0.76,
        alphaTest: 0.04,
        side: THREE.DoubleSide,
        roughness: 0.3,
        depthWrite: false,
      });
      const bodyMat = new THREE.MeshBasicMaterial({
        color: 0xe6fbff,
        transparent: true,
        opacity: 0.82,
      });
      const rig = createMorphoMesh(wingTex, 0.84, 0.78, { wingMat, bodyMat, antMat: bodyMat });
      const haloMat = new THREE.SpriteMaterial({
        map: glowTex || null,
        color: col,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.5, 2.5, 1);
      rig.group.add(halo);
      rig.group.visible = false;
      if (scene && typeof scene.add === 'function') {
        scene.add(rig.group);
      }

      const ribbon = new EchoRibbon(scene, col);
      this.pool.push({
        active: false,
        rig,
        wingMat,
        haloMat,
        ribbon,
        pos: new THREE.Vector3(),
        samples: [],
        sampleCount: 0,
        events: [],
        duration: 1,
        totalPeriod: 2.5,
        loopTime: 0,
        prevLoopTime: 0,
        flapPhase: i * 1.7,
        colorHex: col,
        createdAt: 0,
      });
    }

    this._livePositions = [];
    this._evPos = new THREE.Vector3();
    this._camFallback = new THREE.Vector3(0, 8, 12);
  }

  _loadSaved() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(ECHO_BUTTERFLY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      }
    } catch (_) { /* ignore */ }
    return {};
  }

  _saveCurrentRealm() {
    const active = this.pool
      .filter((b) => b.active && b.sampleCount >= 4)
      .sort((a, b) => a.createdAt - b.createdAt);
    this.savedByRealm[this.activeRealmId] = active.map((b) => ({
      samples: b.samples,
      events: b.events,
      duration: +b.duration.toFixed(3),
      colorHex: b.colorHex,
    }));
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ECHO_BUTTERFLY_STORAGE_KEY, JSON.stringify(this.savedByRealm));
      }
    } catch (_) { /* ignore */ }
  }

  isRecording() {
    return this.recording;
  }

  getRecordProgress() {
    return {
      recording: this.recording,
      elapsed: this.recDuration,
      max: MAX_RECORD_SEC,
      ratio: Math.max(0, Math.min(1, this.recDuration / MAX_RECORD_SEC)),
    };
  }

  getActiveCount() {
    let n = 0;
    for (const b of this.pool) {
      if (b.active) n++;
    }
    return n;
  }

  getActivePositions() {
    this._livePositions.length = 0;
    for (const b of this.pool) {
      if (b.active) this._livePositions.push(b.pos);
    }
    return this._livePositions;
  }

  _mountSlot(slot, rec, seqTime) {
    slot.samples = Array.isArray(rec.samples) ? rec.samples : [];
    slot.sampleCount = Math.floor(slot.samples.length / 5);
    if (slot.sampleCount < 2) return false;
    slot.events = Array.isArray(rec.events) ? rec.events : [];
    slot.duration = Math.max(0.5, Number(rec.duration) || (slot.sampleCount - 1) * SAMPLE_INTERVAL);
    slot.totalPeriod = slot.duration + RETURN_GLIDE_SEC;
    slot.loopTime = 0;
    slot.prevLoopTime = 0;
    slot.colorHex = rec.colorHex || slot.colorHex;
    slot.wingMat.color.setHex(slot.colorHex);
    slot.wingMat.emissive.setHex(slot.colorHex);
    slot.haloMat.color.setHex(slot.colorHex);
    slot.ribbon.mat.uniforms.uColor.value.setHex(slot.colorHex);
    slot.pos.set(slot.samples[0], slot.samples[1], slot.samples[2]);
    slot.rig.group.position.copy(slot.pos);
    slot.rig.group.visible = true;
    slot.ribbon.reset(slot.pos);
    slot.active = true;
    slot.createdAt = seqTime;
    return true;
  }

  setRealm(realmId) {
    if (this.recording) this.cancelRecording();
    this.activeRealmId = realmId;
    for (const b of this.pool) {
      b.active = false;
      b.rig.group.visible = false;
      b.ribbon.hide();
    }
    const list = Array.isArray(this.savedByRealm[realmId]) ? this.savedByRealm[realmId] : [];
    for (let i = 0; i < Math.min(MAX_ECHO_BUTTERFLIES, list.length); i++) {
      this._mountSlot(this.pool[i], list[i], i + 1);
    }
  }

  startRecording(playerPos, yaw, pitch, source = 'key') {
    if (this.recording || !playerPos) return false;
    this.recording = true;
    this.recordSource = source;
    this.recDuration = 0;
    this.recSampleAccum = 0;
    this.recSamples = [
      +playerPos.x.toFixed(3),
      +playerPos.y.toFixed(3),
      +playerPos.z.toFixed(3),
      +yaw.toFixed(3),
      +pitch.toFixed(3),
    ];
    this.recEvents = [];
    if (this.callbacks && typeof this.callbacks.onRecordState === 'function') {
      this.callbacks.onRecordState({ recording: true, ratio: 0, elapsed: 0 });
    }
    return true;
  }

  cancelRecording() {
    this.recording = false;
    this.recordSource = null;
    this.recDuration = 0;
    this.recSamples = [];
    this.recEvents = [];
    if (this.callbacks && typeof this.callbacks.onRecordState === 'function') {
      this.callbacks.onRecordState({ recording: false, ratio: 0, elapsed: 0 });
    }
  }

  /** Capture any musical note/pluck/dewdrop event triggered by the player during recording. */
  recordNoteEvent(kind, noteIdx, pos) {
    if (!this.recording || this.recEvents.length >= 48) return;
    this.recEvents.push({
      t: +this.recDuration.toFixed(3),
      kind: kind || 'kalimba',
      noteIdx: Number(noteIdx) || 0,
      pos: pos ? [+pos.x.toFixed(2), +pos.y.toFixed(2), +pos.z.toFixed(2)] : [0, 6, 0],
    });
  }

  stopAndHatch(playerPos, yaw, pitch, colorHex, audio, stardust) {
    if (!this.recording) return { hatched: false, reason: 'not_recording' };
    this.recording = false;
    const src = this.recordSource;
    this.recordSource = null;
    if (this.callbacks && typeof this.callbacks.onRecordState === 'function') {
      this.callbacks.onRecordState({ recording: false, ratio: 0, elapsed: 0 });
    }

    if (playerPos) {
      this.recSamples.push(
        +playerPos.x.toFixed(3),
        +playerPos.y.toFixed(3),
        +playerPos.z.toFixed(3),
        +yaw.toFixed(3),
        +pitch.toFixed(3),
      );
    }

    const sampleCount = Math.floor(this.recSamples.length / 5);
    if (this.recDuration < 0.65 || sampleCount < 4) {
      return { hatched: false, reason: 'too_short', source: src };
    }

    // Pick free slot or recycle oldest of the 3
    let slot = this.pool.find((b) => !b.active);
    let replacedOldest = false;
    if (!slot) {
      slot = this.pool[0];
      for (const b of this.pool) {
        if (b.createdAt < slot.createdAt) slot = b;
      }
      replacedOldest = true;
      if (stardust) stardust.burst(slot.pos, 18, 3.6);
    }

    const paletteCol = ECHO_PALETTES[this.getActiveCount() % ECHO_PALETTES.length];
    this._mountSlot(slot, {
      samples: this.recSamples,
      events: this.recEvents,
      duration: this.recDuration,
      colorHex: colorHex || paletteCol,
    }, performance.now());

    this._saveCurrentRealm();

    if (stardust) stardust.burst(slot.pos, 28, 5.0);
    if (audio && typeof audio.playHarpPluck === 'function') {
      audio.playHarpPluck(slot.pos, 4, { vel: 0.68 });
      audio.playHarpPluck(slot.pos, 7, { vel: 0.64, delay: 0.12 });
    }
    if (this.callbacks && typeof this.callbacks.onHatched === 'function') {
      this.callbacks.onHatched({
        count: this.getActiveCount(),
        duration: slot.duration,
        notes: slot.events.length,
        replacedOldest,
      });
    }
    return { hatched: true, count: this.getActiveCount(), replacedOldest };
  }

  releaseAllInRealm(stardust = null, audio = null) {
    let released = 0;
    for (const b of this.pool) {
      if (b.active) {
        if (stardust) stardust.burst(b.pos, 22, 4.4);
        b.active = false;
        b.rig.group.visible = false;
        b.ribbon.hide();
        released++;
      }
    }
    if (released > 0) {
      if (audio && typeof audio.swipeBreeze === 'function') audio.swipeBreeze(0.5);
      this._saveCurrentRealm();
    }
    return released;
  }

  _playRecordedEvent(ev, audio, stardust, colorHex) {
    if (!audio) return;
    this._evPos.set(ev.pos[0], ev.pos[1], ev.pos[2]);
    if (ev.kind === 'harp' && typeof audio.playHarpPluck === 'function') {
      audio.playHarpPluck(this._evPos, ev.noteIdx, { vel: 0.46 });
    } else if (typeof audio.playInstrument === 'function') {
      audio.playInstrument(ev.kind, this._evPos, ev.noteIdx, { vel: 0.46 });
    }
    if (stardust && typeof stardust.burst === 'function') {
      stardust.burst(this._evPos, 7, 2.2);
    }
  }

  update(dt, t, playerPos, yaw, pitch, cameraPos, ctx = {}) {
    const { playing = false, accentColor = 0x7cf5ff, audio = null, stardust = null } = ctx;

    // 1. Sample 20Hz flight trajectory when recording
    if (this.recording && playing && playerPos) {
      this.recDuration += dt;
      this.recSampleAccum += dt;
      while (this.recSampleAccum >= SAMPLE_INTERVAL) {
        this.recSampleAccum -= SAMPLE_INTERVAL;
        this.recSamples.push(
          +playerPos.x.toFixed(3),
          +playerPos.y.toFixed(3),
          +playerPos.z.toFixed(3),
          +yaw.toFixed(3),
          +pitch.toFixed(3),
        );
      }
      if (this.callbacks && typeof this.callbacks.onRecordState === 'function') {
        this.callbacks.onRecordState({
          recording: true,
          ratio: Math.min(1, this.recDuration / MAX_RECORD_SEC),
          elapsed: this.recDuration,
        });
      }
      if (this.recDuration >= MAX_RECORD_SEC) {
        this.stopAndHatch(playerPos, yaw, pitch, accentColor, audio, stardust);
      }
    }

    // 2. Step all active looping Echo Butterflies
    const camP = cameraPos || this._camFallback;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i];
      if (!b.active || b.sampleCount < 2) continue;

      b.prevLoopTime = b.loopTime;
      b.loopTime = (b.loopTime + dt) % b.totalPeriod;

      let x = 0;
      let y = 0;
      let z = 0;
      let bYaw = 0;
      let bPitch = 0;

      if (b.loopTime <= b.duration) {
        const fIdx = (b.loopTime / b.duration) * (b.sampleCount - 1);
        const i0 = Math.min(b.sampleCount - 1, Math.floor(fIdx));
        const i1 = Math.min(b.sampleCount - 1, i0 + 1);
        const frac = fIdx - i0;
        const o0 = i0 * 5;
        const o1 = i1 * 5;

        x = b.samples[o0] + (b.samples[o1] - b.samples[o0]) * frac;
        y = b.samples[o0 + 1] + (b.samples[o1 + 1] - b.samples[o0 + 1]) * frac;
        z = b.samples[o0 + 2] + (b.samples[o1 + 2] - b.samples[o0 + 2]) * frac;

        let dYaw = b.samples[o1 + 3] - b.samples[o0 + 3];
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        bYaw = b.samples[o0 + 3] + dYaw * frac;
        bPitch = b.samples[o0 + 4] + (b.samples[o1 + 4] - b.samples[o0 + 4]) * frac;
      } else {
        // Smooth cosine-eased return glide from end sample back to start sample
        const uRaw = (b.loopTime - b.duration) / RETURN_GLIDE_SEC;
        const u = 0.5 - 0.5 * Math.cos(Math.max(0, Math.min(1, uRaw)) * Math.PI);
        const oEnd = (b.sampleCount - 1) * 5;
        const arcLift = Math.sin(u * Math.PI) * 1.35;
        x = b.samples[oEnd] + (b.samples[0] - b.samples[oEnd]) * u;
        y = b.samples[oEnd + 1] + (b.samples[1] - b.samples[oEnd + 1]) * u + arcLift;
        z = b.samples[oEnd + 2] + (b.samples[2] - b.samples[oEnd + 2]) * u;
        const dx = b.samples[0] - b.samples[oEnd];
        const dz = b.samples[2] - b.samples[oEnd];
        bYaw = (dx * dx + dz * dz) > 0.01 ? Math.atan2(-dx, -dz) : b.samples[0 + 3];
        bPitch = 0;
      }

      b.pos.set(x, y, z);
      b.flapPhase += dt * Math.PI * 2 * 3.1;
      const liftBob = -Math.sin(b.flapPhase - 0.5) * 0.045;
      b.rig.group.position.set(x, y + liftBob, z);
      b.rig.group.rotation.order = 'YXZ';
      b.rig.group.rotation.set(bPitch * 0.75, bYaw, Math.sin(t * 1.7 + i) * 0.18);
      b.rig.setFlap(b.flapPhase, 0.98, -0.36, 0);
      b.haloMat.opacity = 0.42 + 0.18 * Math.sin(t * 3.2 + i);
      b.ribbon.step(b.pos, camP, dt);

      // Replay recorded musical events crossed during this frame
      if (playing && b.events.length > 0) {
        for (let k = 0; k < b.events.length; k++) {
          const ev = b.events[k];
          const crossed = b.loopTime >= b.prevLoopTime
            ? (ev.t > b.prevLoopTime && ev.t <= b.loopTime)
            : (ev.t > b.prevLoopTime || ev.t <= b.loopTime);
          if (crossed) {
            this._playRecordedEvent(ev, audio, stardust, b.colorHex);
          }
        }
      }
    }
  }
}
