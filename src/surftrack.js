import * as THREE from 'three';

export const SURF_TRACK_KEY = 'lumina_surf_track_v1';

const SEGMENTS = 96;
const RING_SAMPLES = SEGMENTS + 1;
const NOTE_COUNT = 18;
const APPROX_TRACK_LEN = 205.0;

/**
 * Dynamic FFT-modulated 3D aurora surf track ("音律冲浪滑道") circling each sanctuary.
 * Players can press U or fly close to ride the melody rail with gentle left/right note-scooping.
 */
export class SonicSurfTrack {
  constructor(scene, glowTex, callbacks = {}) {
    this.scene = scene;
    this.glowTex = glowTex;
    this.callbacks = callbacks || {};

    this.enabled = this._loadEnabledPref();
    this.surfing = false;
    this.surfU = 0;
    this.lateralOffset = 0;
    this.surfCombo = 0;
    this.detachCooldown = 0;
    this._edgeDetachTimer = 0;
    this.trackOpacity = 0;

    this._tmpPos = new THREE.Vector3();
    this._tmpNext = new THREE.Vector3();
    this._tmpTan = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
    this._tmpDiff = new THREE.Vector3();
    this._tmpColorA = new THREE.Color(0x36eeff);
    this._tmpColorB = new THREE.Color(0x9b7cff);
    this._purpleTint = new THREE.Color(0xc48aff);
    this._whiteTint = new THREE.Color(0xffffff);
    this._tmpDustPos = new THREE.Vector3();
    this._tmpDustVel = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);

    // Pre-allocated closed aurora ribbon geometry (SEGMENTS + 1 vertex pairs so UV wraps cleanly at 1.0)
    const vertCount = RING_SAMPLES * 2;
    this.positions = new Float32Array(vertCount * 3);
    const aU = new Float32Array(vertCount);
    const aSide = new Float32Array(vertCount);
    const indices = [];

    for (let i = 0; i < RING_SAMPLES; i++) {
      const u = i / SEGMENTS;
      aU[i * 2] = u;
      aU[i * 2 + 1] = u;
      aSide[i * 2] = -1;
      aSide[i * 2 + 1] = 1;
      if (i < SEGMENTS) {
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
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color(0x32eeff) },
        uColorB: { value: new THREE.Color(0xa67dff) },
        uOpacity: { value: 0 },
        uChorus: { value: 0 },
        uSurfing: { value: 0 },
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
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        uniform float uChorus;
        uniform float uSurfing;
        varying float vU;
        varying float vSide;
        void main() {
          float edgeDist = abs(vSide);
          float rail = smoothstep(0.62, 0.92, edgeDist) * (1.0 - smoothstep(0.92, 1.0, edgeDist));
          float core = pow(max(0.0001, 1.0 - edgeDist), 2.2) * 0.45;
          float chev = 0.5 + 0.5 * sin((vU * 36.0 - uTime * 2.2) * 6.2831853 + edgeDist * 2.4);
          float pulse = 0.78 + 0.22 * sin(uTime * 3.0 + vU * 12.56637);
          float a = (rail * 0.72 + core * (0.45 + 0.55 * chev)) * uOpacity * pulse * (1.0 + uSurfing * 0.35 + uChorus * 0.25);
          vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vU * 6.2831853 * 2.0 - uTime * 0.6));
          col += vec3(0.35, 0.55, 0.65) * rail * 0.65;
          gl_FragColor = vec4(col * a, clamp(a, 0.0, 0.95));
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
    if (this.scene && typeof this.scene.add === 'function') {
      this.scene.add(this.mesh);
    }

    // 18 Pre-allocated glowing surf notes ("光音露珠") gliding above the aurora lanes
    this.notesGroup = new THREE.Group();
    this.notesGroup.visible = false;
    if (this.scene && typeof this.scene.add === 'function') {
      this.scene.add(this.notesGroup);
    }
    this.noteGeo = new THREE.IcosahedronGeometry(0.38, 1);
    this.notes = [];
    for (let i = 0; i < NOTE_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9cf7ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.noteGeo, mat);
      const haloMat = new THREE.SpriteMaterial({
        map: glowTex || null,
        color: 0x5ceeff,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(2.1, 2.1, 1);
      mesh.add(halo);
      this.notesGroup.add(mesh);
      this.notes.push({
        mesh,
        mat,
        haloMat,
        pos: mesh.position,
        u: i / NOTE_COUNT,
        lane: (i % 3) - 1,
        collected: false,
        respawnTimer: 0,
      });
    }
  }

  _loadEnabledPref() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(SURF_TRACK_KEY);
        if (raw === '0' || raw === 'false') return false;
      }
    } catch (_) { /* ignore */ }
    return true;
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SURF_TRACK_KEY, this.enabled ? '1' : '0');
      }
    } catch (_) { /* ignore */ }
    if (!this.enabled) {
      this.clear();
    }
  }

  isSurfing() {
    return this.surfing;
  }

  getSurfState() {
    return {
      active: this.surfing,
      combo: this.surfCombo,
      flowBoost: this.surfing ? Math.max(0.25, Math.min(1, this.surfCombo / 10)) : 0,
      u: this.surfU,
    };
  }

  clear() {
    this.surfing = false;
    this.lateralOffset = 0;
    this.surfCombo = 0;
    this.detachCooldown = 0;
    this.trackOpacity = 0;
    this.mesh.visible = false;
    this.notesGroup.visible = false;
    for (const n of this.notes) {
      n.collected = false;
      n.respawnTimer = 0;
      n.mesh.visible = true;
    }
  }

  detach(playerVel = null, lateralPushDir = 0) {
    if (!this.surfing) return false;
    this.surfing = false;
    this.detachCooldown = 3.2;
    this._edgeDetachTimer = 0;
    if (playerVel) {
      if (lateralPushDir !== 0) {
        playerVel.addScaledVector(this._tmpRight, lateralPushDir * 5.2);
      } else {
        playerVel.y = Math.max(playerVel.y, 4.2);
      }
    }
    if (typeof this.callbacks.onSurfStateChange === 'function') {
      this.callbacks.onSurfStateChange({ attached: false });
    }
    return true;
  }

  _evalSpline(u, t, realmId, energy, centroid, outPos, outTan = null, outRight = null) {
    const groundY = realmId === 'starlit_ruins' ? -9.15 : (realmId === 'deep_forest' ? -10.35 : -8.5);
    const minY = groundY + 2.6;
    const calcPt = (uu, dst) => {
      const th = uu * Math.PI * 2;
      const r = 31.0 + 6.5 * Math.sin(2.0 * th) + 3.2 * Math.cos(3.0 * th);
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      const wave = Math.sin(th * 5.0 - t * 1.65) * 0.5 + Math.cos(th * 3.0 + t * 1.1) * 0.5;
      const yRaw = 7.6 + 5.2 * Math.sin(2.0 * th + 0.4) + 2.8 * Math.cos(3.0 * th) + centroid * 2.2 + wave * (1.0 + energy * 2.6);
      const y = Math.max(minY, Math.min(22.0, yRaw));
      dst.set(x, y, z);
    };
    calcPt(u, outPos);
    if (outTan || outRight) {
      calcPt((u + 0.004) % 1.0, this._tmpNext);
      this._tmpTan.subVectors(this._tmpNext, outPos);
      if (this._tmpTan.lengthSq() < 1e-6) this._tmpTan.set(1, 0, 0);
      else this._tmpTan.normalize();
      if (outTan) outTan.copy(this._tmpTan);
      if (outRight) {
        outRight.crossVectors(this._tmpTan, this._up);
        if (outRight.lengthSq() < 1e-6) outRight.set(1, 0, 0);
        else outRight.normalize();
      }
    }
  }

  _findClosestU(pos, t, realmId, energy, centroid) {
    let bestU = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < SEGMENTS; i++) {
      const u = i / SEGMENTS;
      this._evalSpline(u, t, realmId, energy, centroid, this._tmpPos);
      const dSq = this._tmpPos.distanceToSquared(pos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestU = u;
      }
    }
    return { u: bestU, dist: Math.sqrt(bestDistSq) };
  }

  toggleSurf(playerPos, realmId = 'macro_leaf', playerVel = null, t = 0) {
    if (!this.enabled || !playerPos) return { attached: false };
    if (this.surfing) {
      this.detach(playerVel);
      return { attached: false };
    }
    const nearest = this._findClosestU(playerPos, t, realmId, 0.35, 0);
    this.surfU = nearest.u;
    this.lateralOffset = 0;
    this.surfing = true;
    this.detachCooldown = 0;
    this._edgeDetachTimer = 0;
    return { attached: true, u: this.surfU };
  }

  _updateRibbonGeometry(t, realmId, energy, centroid, chorus, accentColor) {
    const halfWidth = 2.6 + chorus * 0.65 + (this.surfing ? 0.35 : 0);
    for (let i = 0; i < RING_SAMPLES; i++) {
      const u = (i % SEGMENTS) / SEGMENTS;
      this._evalSpline(u, t, realmId, energy, centroid, this._tmpPos, this._tmpTan, this._tmpRight);
      const base = i * 6;
      this.positions[base] = this._tmpPos.x - this._tmpRight.x * halfWidth;
      this.positions[base + 1] = this._tmpPos.y - this._tmpRight.y * halfWidth;
      this.positions[base + 2] = this._tmpPos.z - this._tmpRight.z * halfWidth;
      this.positions[base + 3] = this._tmpPos.x + this._tmpRight.x * halfWidth;
      this.positions[base + 4] = this._tmpPos.y + this._tmpRight.y * halfWidth;
      this.positions[base + 5] = this._tmpPos.z + this._tmpRight.z * halfWidth;
    }
    this.posAttr.needsUpdate = true;

    this._tmpColorA.setHex(typeof accentColor === 'number' ? accentColor : 0x32eeff);
    this._tmpColorB.copy(this._tmpColorA).lerp(this._purpleTint, 0.55);
    this.material.uniforms.uTime.value = t;
    this.material.uniforms.uColorA.value.copy(this._tmpColorA);
    this.material.uniforms.uColorB.value.copy(this._tmpColorB);
    this.material.uniforms.uOpacity.value = this.trackOpacity;
    this.material.uniforms.uChorus.value = chorus;
    this.material.uniforms.uSurfing.value = this.surfing ? 1.0 : 0.0;
  }

  update(dt, t, playerPos, playerVel, state = {}) {
    if (this.detachCooldown > 0) {
      this.detachCooldown = Math.max(0, this.detachCooldown - dt);
    }
    const sp = state.spectrum || null;
    const energy = sp ? (sp.energy || 0) : 0;
    const bass = sp ? (sp.bass || 0) : 0;
    const high = sp ? (sp.high || 0) : 0;
    const centroid = Math.max(-1, Math.min(1, (high - bass) * 1.4));
    const chorus = sp ? Math.max(0, Math.min(1, sp.chorusLevel || 0)) : 0;
    const realmId = state.realmId || 'macro_leaf';

    const showTrack = Boolean(this.enabled && state.musicActive && state.isPlaying && !state.perched && !state.autopilotActive);
    const targetOp = showTrack ? (0.48 + chorus * 0.25 + (this.surfing ? 0.22 : 0)) : 0.0;
    this.trackOpacity += (targetOp - this.trackOpacity) * Math.min(1, dt * (showTrack ? 3.5 : 5.0));

    if (!showTrack && this.surfing) {
      this.detach(playerVel);
    }

    if (this.trackOpacity <= 0.01) {
      this.mesh.visible = false;
      this.notesGroup.visible = false;
      return null;
    }

    this.mesh.visible = true;
    this.notesGroup.visible = true;
    this._updateRibbonGeometry(t, realmId, energy, centroid, chorus, state.accentColor);

    // Update note orbs along track lanes
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.collected) {
        n.respawnTimer -= dt;
        if (n.respawnTimer <= 0) {
          n.collected = false;
          n.mesh.visible = true;
        }
        continue;
      }
      this._evalSpline(n.u, t, realmId, energy, centroid, this._tmpPos, this._tmpTan, this._tmpRight);
      n.pos.copy(this._tmpPos)
        .addScaledVector(this._tmpRight, n.lane * 1.85)
        .addScaledVector(this._up, 0.72 + Math.sin(t * 2.8 + i) * 0.16);
      n.mesh.rotation.y = t * 1.4 + i;
      n.mat.color.copy(this._tmpColorA).lerp(this._whiteTint, 0.35);
      n.haloMat.color.copy(this._tmpColorA);
    }

    if (!showTrack || !playerPos) return null;

    if (state.detachRequested && this.surfing) {
      this.detach(playerVel);
      return { surfing: false, detached: true };
    }

    // Natural magnetic pull & auto-attach when flying within 3.0m of aurora track centerline
    if (!this.surfing) {
      if (this.detachCooldown <= 0 && !state.perched && !state.buildMode && !state.autopilotActive) {
        const nearest = this._findClosestU(playerPos, t, realmId, energy, centroid);
        if (nearest.dist <= 5.2) {
          this._evalSpline(nearest.u, t, realmId, energy, centroid, this._tmpPos, this._tmpTan, this._tmpRight);
          this._tmpDiff.subVectors(this._tmpPos, playerPos);
          // Gentle horizontal/vertical attraction pull between 5.2m and 3.0m
          if (nearest.dist > 3.0) {
            const pullStrength = (1.0 - (nearest.dist - 3.0) / 2.2) * 4.5 * dt;
            if (playerVel) {
              playerVel.addScaledVector(this._tmpDiff, pullStrength);
            } else {
              playerPos.addScaledVector(this._tmpDiff, pullStrength * 0.25);
            }
          } else {
            // Smoothly auto-attach onto the rail preserving initial lateral offset
            this._tmpDiff.subVectors(playerPos, this._tmpPos);
            this.surfU = nearest.u;
            this.lateralOffset = Math.max(-2.1, Math.min(2.1, this._tmpDiff.dot(this._tmpRight)));
            this.surfing = true;
            this._edgeDetachTimer = 0;
            if (state.audio && typeof state.audio.playInstrument === 'function') {
              state.audio.playInstrument('crystalHarp', playerPos, 2, { vel: 0.56 });
            }
            if (typeof this.callbacks.onSurfStateChange === 'function') {
              this.callbacks.onSurfStateChange({ attached: true, auto: true });
            }
          }
        }
      }
      if (!this.surfing) return null;
    }

    const speed = (state.surging ? 9.2 : 6.4) + chorus * 1.1 + Math.min(1.0, this.surfCombo * 0.10);
    this.surfU = (this.surfU + (speed / APPROX_TRACK_LEN) * dt) % 1.0;
    const strafe = Number(state.strafeIn) || 0;
    this.lateralOffset = Math.max(-2.3, Math.min(2.3, this.lateralOffset + strafe * dt * 3.8));

    // Sustained lateral push past rail boundary smoothly peels off the track
    if (Math.abs(strafe) > 0.1 && Math.abs(this.lateralOffset) >= 2.18 && Math.sign(strafe) === Math.sign(this.lateralOffset)) {
      this._edgeDetachTimer += dt;
      if (this._edgeDetachTimer >= 0.45) {
        this._evalSpline(this.surfU, t, realmId, energy, centroid, this._tmpPos, this._tmpTan, this._tmpRight);
        this.detach(playerVel, Math.sign(strafe));
        return { surfing: false, detached: true };
      }
    } else {
      this._edgeDetachTimer = Math.max(0, this._edgeDetachTimer - dt * 2.0);
    }

    this._evalSpline(this.surfU, t, realmId, energy, centroid, this._tmpPos, this._tmpTan, this._tmpRight);
    this._tmpTarget.copy(this._tmpPos)
      .addScaledVector(this._tmpRight, this.lateralOffset)
      .addScaledVector(this._up, 0.72);
    playerPos.lerp(this._tmpTarget, Math.min(1, dt * 7.5));
    if (playerVel) {
      playerVel.copy(this._tmpTan).multiplyScalar(speed);
    }

    // Scoop notes along the rail
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.collected) continue;
      if (playerPos.distanceTo(n.pos) < 2.35) {
        n.collected = true;
        n.respawnTimer = 8.0;
        n.mesh.visible = false;
        this.surfCombo += 1;
        if (state.stardust && typeof state.stardust.emit === 'function') {
          for (let k = 0; k < 10; k++) {
            const ang = (k / 10) * Math.PI * 2;
            this._tmpDustPos.copy(n.pos);
            this._tmpDustVel.set(Math.cos(ang) * 2.6, 1.4 + Math.random(), Math.sin(ang) * 2.6);
            state.stardust.emit(this._tmpDustPos, this._tmpDustVel, state.accentColor ?? 0x5ceeff, 1.1, 1);
          }
        }
        if (state.world && typeof state.world.spawnCausticRing === 'function') {
          state.world.spawnCausticRing(n.pos, this._up, 3.6, state.accentColor ?? 0x5ceeff);
        }
        if (state.audio && typeof state.audio.playInstrument === 'function') {
          const kind = realmId === 'biolum_ocean' ? 'marimba' : (realmId === 'starlit_ruins' ? 'crystalHarp' : 'kalimba');
          state.audio.playInstrument(kind, n.pos, this.surfCombo, { vel: 0.72 });
        }
        if (typeof this.callbacks.onSurfNote === 'function') {
          this.callbacks.onSurfNote({ combo: this.surfCombo, pos: n.pos });
        }
      }
    }

    const yaw = Math.atan2(-this._tmpTan.x, -this._tmpTan.z);
    const pitch = Math.asin(Math.max(-0.55, Math.min(0.55, this._tmpTan.y)));
    const bankRoll = -strafe * 0.28;
    return {
      surfing: true,
      yaw,
      pitch,
      bankRoll,
      speed,
      combo: this.surfCombo,
    };
  }
}
