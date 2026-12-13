import * as THREE from 'three';

export const LIGHT_PAINT_KEY = 'lumina_light_paint_v1';

const STROKE_COUNT = 4;
const MAX_POINTS = 140;
const BLOSSOM_COUNT = 4;

/**
 * Sky Light-Painting Ribbons & Closed-Loop Starlight Blossoms ("空灵光绘丝带").
 * Flying while active leaves breathing luminous trails in the night sky;
 * closing a loop crystallizes the ribbon into a rising 3D Starlight Blossom.
 */
export class LightPaintManager {
  constructor(scene, glowTex, callbacks = {}) {
    this.scene = scene;
    this.glowTex = glowTex;
    this.callbacks = callbacks || {};

    this.enabled = this._loadEnabledPref();
    this.strokeCursor = 0;
    this.blossomCursor = 0;
    this.totalBlossoms = 0;

    this._tmpDir = new THREE.Vector3();
    this._tmpToCam = new THREE.Vector3();
    this._tmpSide = new THREE.Vector3();
    this._tmpCentroid = new THREE.Vector3();
    this._tmpDustVel = new THREE.Vector3();
    this._tmpColor = new THREE.Color(0x5ceeff);
    this._up = new THREE.Vector3(0, 1, 0);

    // 4 Pre-allocated stroke ribbons
    this.strokes = [];
    for (let s = 0; s < STROKE_COUNT; s++) {
      const vertCount = MAX_POINTS * 2;
      const positions = new Float32Array(vertCount * 3);
      const aU = new Float32Array(vertCount);
      const aSide = new Float32Array(vertCount);
      const indices = [];

      for (let i = 0; i < MAX_POINTS; i++) {
        const u = i / (MAX_POINTS - 1);
        aU[i * 2] = u;
        aU[i * 2 + 1] = u;
        aSide[i * 2] = -1;
        aSide[i * 2 + 1] = 1;
        if (i < MAX_POINTS - 1) {
          const a = i * 2;
          const b = i * 2 + 1;
          const c = (i + 1) * 2;
          const d = (i + 1) * 2 + 1;
          indices.push(a, b, c, b, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setIndex(indices);
      const posAttr = new THREE.BufferAttribute(positions, 3);
      const uAttr = new THREE.BufferAttribute(aU, 1);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('aU', uAttr);
      geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
      geo.setDrawRange(0, 0);

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uColor: { value: new THREE.Color(0x5ceeff) },
          uTime: { value: 0 },
          uEnergy: { value: 0 },
          uBeat: { value: 0 },
          uOpacity: { value: 1.0 },
          uIridescence: { value: 0.6 },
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
          uniform float uTime;
          uniform float uEnergy;
          uniform float uBeat;
          uniform float uOpacity;
          uniform float uIridescence;
          varying float vU;
          varying float vSide;
          void main() {
            float edge = pow(max(0.0001, 1.0 - abs(vSide)), 1.35);
            float ends = smoothstep(0.0, 0.06, vU) * (1.0 - smoothstep(0.94, 1.0, vU));
            float breath = 0.80 + 0.20 * sin(vU * 16.0 - uTime * 3.2) + clamp(uBeat, 0.0, 1.0) * 0.22;
            float a = edge * ends * breath * uOpacity * (0.72 + clamp(uEnergy, 0.0, 1.0) * 0.35);
            vec3 irid = 0.5 + 0.5 * cos(vec3(0.0, 2.094, 4.188) + vU * 6.2831853 * 2.0 - uTime * 1.4);
            vec3 col = mix(uColor, mix(uColor, irid, 0.6), clamp(uIridescence, 0.0, 1.0));
            gl_FragColor = vec4(col * a, clamp(a, 0.0, 0.95));
          }
        `,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;
      if (this.scene && typeof this.scene.add === 'function') {
        this.scene.add(mesh);
      }

      this.strokes.push({
        mesh,
        geo,
        mat,
        posAttr,
        uAttr,
        positions,
        aU,
        points: Array.from({ length: MAX_POINTS }, () => new THREE.Vector3()),
        widths: new Float32Array(MAX_POINTS),
        count: 0,
        state: 'idle', // 'idle' | 'drawing' | 'fading'
        age: 0,
        maxLife: 24.0,
        sealed: false,
        pathLength: 0,
        colorHex: 0x5ceeff,
      });
    }

    // 4 Pre-allocated 3D Starlight Blossoms
    this.petalGeo = new THREE.PlaneGeometry(0.95, 2.1, 1, 3);
    this.petalGeo.translate(0, 1.05, 0);
    this.coreGeo = new THREE.IcosahedronGeometry(0.42, 1);
    this.ringGeo = new THREE.RingGeometry(0.85, 1.45, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.blossoms = [];
    for (let b = 0; b < BLOSSOM_COUNT; b++) {
      const group = new THREE.Group();
      group.visible = false;

      const petalMat = new THREE.MeshBasicMaterial({
        map: glowTex || null,
        color: 0x8beeff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      for (let p = 0; p < 6; p++) {
        const pm = new THREE.Mesh(this.petalGeo, petalMat);
        pm.rotation.y = (p / 6) * Math.PI * 2;
        pm.rotation.x = 0.72;
        group.add(pm);
      }

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(this.coreGeo, coreMat);
      group.add(coreMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x8beeff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
      group.add(ringMesh);

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex || null,
        color: 0x8beeff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.set(4.5, 4.5, 1);
      group.add(halo);

      if (this.scene && typeof this.scene.add === 'function') {
        this.scene.add(group);
      }

      this.blossoms.push({
        group,
        petalMat,
        coreMat,
        ringMat,
        haloMat,
        active: false,
        age: 0,
        maxLife: 26.0,
      });
    }
  }

  _loadEnabledPref() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(LIGHT_PAINT_KEY);
        if (raw === '1' || raw === 'true') return true;
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(flag) {
    const next = Boolean(flag);
    if (next === this.enabled) return;
    this.enabled = next;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LIGHT_PAINT_KEY, this.enabled ? '1' : '0');
      }
    } catch (_) { /* ignore */ }

    if (!this.enabled) {
      // Seal any active drawing stroke gracefully into fading
      for (const s of this.strokes) {
        if (s.state === 'drawing') {
          s.state = s.count >= 2 ? 'fading' : 'idle';
          s.age = 0;
          if (s.state === 'idle') s.mesh.visible = false;
        }
      }
    }
  }

  getActiveStrokeCount() {
    let n = 0;
    for (const s of this.strokes) {
      if (s.state !== 'idle' && s.count >= 2) n += 1;
    }
    return n;
  }

  getActiveBlossomCount() {
    let n = 0;
    for (const b of this.blossoms) {
      if (b.active) n += 1;
    }
    return n;
  }

  clear() {
    for (const s of this.strokes) {
      s.state = 'idle';
      s.count = 0;
      s.age = 0;
      s.pathLength = 0;
      s.sealed = false;
      s.mesh.visible = false;
      s.geo.setDrawRange(0, 0);
    }
    for (const b of this.blossoms) {
      b.active = false;
      b.age = 0;
      b.group.visible = false;
    }
  }

  _allocateStrokeSlot(colorHex) {
    let slot = this.strokes.find((s) => s.state === 'idle');
    if (!slot) {
      slot = this.strokes[this.strokeCursor];
      this.strokeCursor = (this.strokeCursor + 1) % this.strokes.length;
    }
    slot.state = 'drawing';
    slot.count = 0;
    slot.age = 0;
    slot.maxLife = 24.0;
    slot.sealed = false;
    slot.pathLength = 0;
    slot.colorHex = typeof colorHex === 'number' ? colorHex : 0x5ceeff;
    slot.geo.setDrawRange(0, 0);
    slot.mesh.visible = true;
    return slot;
  }

  _spawnBlossom(pos, colorHex) {
    let b = this.blossoms.find((item) => !item.active);
    if (!b) {
      b = this.blossoms[this.blossomCursor];
      this.blossomCursor = (this.blossomCursor + 1) % this.blossoms.length;
    }
    b.active = true;
    b.age = 0;
    b.maxLife = 26.0;
    b.group.position.copy(pos);
    b.group.scale.setScalar(0.35);
    b.group.visible = true;
    this._tmpColor.setHex(typeof colorHex === 'number' ? colorHex : 0x8beeff);
    b.petalMat.color.copy(this._tmpColor);
    b.ringMat.color.copy(this._tmpColor);
    b.haloMat.color.copy(this._tmpColor);
    this.totalBlossoms += 1;
    return b;
  }

  _rebuildStrokeMesh(s, cameraPos) {
    const n = s.count;
    if (n < 2) {
      s.geo.setDrawRange(0, 0);
      return;
    }
    const cam = cameraPos || s.points[n - 1];
    for (let i = 0; i < n; i++) {
      const p = s.points[i];
      if (i === 0) this._tmpDir.subVectors(s.points[1], s.points[0]);
      else if (i === n - 1) this._tmpDir.subVectors(s.points[n - 1], s.points[n - 2]);
      else this._tmpDir.subVectors(s.points[i + 1], s.points[i - 1]);
      if (this._tmpDir.lengthSq() < 1e-8) this._tmpDir.set(0, 0, 1);

      this._tmpToCam.subVectors(cam, p);
      if (this._tmpToCam.lengthSq() < 1e-8) this._tmpToCam.set(0, 1, 0);
      this._tmpSide.crossVectors(this._tmpDir, this._tmpToCam);
      if (this._tmpSide.lengthSq() < 1e-8) this._tmpSide.set(1, 0, 0);
      this._tmpSide.normalize();

      const w = s.widths[i] || 0.24;
      const base = i * 6;
      s.positions[base] = p.x - this._tmpSide.x * w;
      s.positions[base + 1] = p.y - this._tmpSide.y * w;
      s.positions[base + 2] = p.z - this._tmpSide.z * w;
      s.positions[base + 3] = p.x + this._tmpSide.x * w;
      s.positions[base + 4] = p.y + this._tmpSide.y * w;
      s.positions[base + 5] = p.z + this._tmpSide.z * w;

      const u = i / (n - 1);
      s.aU[i * 2] = u;
      s.aU[i * 2 + 1] = u;
    }
    s.posAttr.needsUpdate = true;
    s.uAttr.needsUpdate = true;
    s.geo.setDrawRange(0, (n - 1) * 6);
  }

  update(dt, t, playerPos, cameraPos, state = {}) {
    const sp = state.spectrum || null;
    const energy = sp ? (sp.energy || 0) : 0;
    const beat = sp ? (sp.beatPulse || 0) : 0;
    const colorHex = state.accentColor ?? 0x5ceeff;

    // 1. Append points & detect closed-loop blossoms while actively painting
    const canPaint = Boolean(
      this.enabled &&
      !state.photoMode &&
      state.isPlaying &&
      !state.perched &&
      playerPos &&
      (state.speed === undefined || state.speed > 0.7),
    );
    if (canPaint) {
      let activeStroke = this.strokes.find((s) => s.state === 'drawing');
      if (!activeStroke) {
        activeStroke = this._allocateStrokeSlot(colorHex);
      }
      const lastPt = activeStroke.count > 0 ? activeStroke.points[activeStroke.count - 1] : null;
      const distMoved = lastPt ? lastPt.distanceTo(playerPos) : 999;
      if (distMoved >= 0.72) {
        if (lastPt && activeStroke.count > 0) {
          activeStroke.pathLength += distMoved;
        }
        if (activeStroke.count >= MAX_POINTS) {
          activeStroke.state = 'fading';
          activeStroke.age = 0;
          activeStroke = this._allocateStrokeSlot(colorHex);
        }
        const idx = activeStroke.count;
        activeStroke.points[idx].copy(playerPos);
        activeStroke.widths[idx] = 0.22 + energy * 0.22 + beat * 0.10 + (state.surging ? 0.08 : 0);
        activeStroke.count += 1;
        activeStroke.colorHex = colorHex;

        // Closed-loop constellation check -> crystallize into Starlight Blossom
        if (activeStroke.count >= 16 && activeStroke.pathLength >= 14.0) {
          let loopStartIdx = -1;
          for (let j = 0; j < activeStroke.count - 12; j++) {
            if (activeStroke.points[j].distanceTo(playerPos) < 4.5) {
              loopStartIdx = j;
              break;
            }
          }
          if (loopStartIdx !== -1) {
            this._tmpCentroid.set(0, 0, 0);
            const span = activeStroke.count - loopStartIdx;
            for (let k = loopStartIdx; k < activeStroke.count; k++) {
              this._tmpCentroid.add(activeStroke.points[k]);
            }
            this._tmpCentroid.divideScalar(span);

            activeStroke.state = 'fading';
            activeStroke.sealed = true;
            activeStroke.age = 0;
            activeStroke.maxLife = 26.0;

            this._spawnBlossom(this._tmpCentroid, activeStroke.colorHex);
            if (state.stardust && typeof state.stardust.emit === 'function') {
              for (let k = 0; k < 24; k++) {
                const a = (k / 24) * Math.PI * 2;
                this._tmpDustVel.set(Math.cos(a) * 3.0, 1.2 + Math.random() * 1.4, Math.sin(a) * 3.0);
                state.stardust.emit(this._tmpCentroid, this._tmpDustVel, activeStroke.colorHex, 1.4, 1);
              }
            }
            if (state.audio) {
              if (typeof state.audio.playInstrument === 'function') {
                state.audio.playInstrument('crystalHarp', this._tmpCentroid, 0, { vel: 0.72, delay: 0 });
                state.audio.playInstrument('crystalHarp', this._tmpCentroid, 2, { vel: 0.62, delay: 0.07 });
                state.audio.playInstrument('crystalHarp', this._tmpCentroid, 4, { vel: 0.54, delay: 0.14 });
              } else if (typeof state.audio.chordChime === 'function') {
                state.audio.chordChime(this._tmpCentroid, [523.25, 659.25, 783.99], 0.36);
              }
            }
            if (typeof this.callbacks.onBlossomFormed === 'function') {
              this.callbacks.onBlossomFormed({
                pos: this._tmpCentroid.clone(),
                count: this.totalBlossoms,
              });
            }
          }
        }
      }
    }

    // 2. Update all active strokes
    for (const s of this.strokes) {
      if (s.state === 'idle') continue;
      if (s.state === 'fading' && !state.photoMode) {
        s.age += dt;
        if (s.age >= s.maxLife) {
          s.state = 'idle';
          s.count = 0;
          s.mesh.visible = false;
          s.geo.setDrawRange(0, 0);
          continue;
        }
      }
      const fade = s.state === 'fading' && s.age > s.maxLife - 4.0
        ? Math.max(0, (s.maxLife - s.age) / 4.0)
        : 1.0;
      s.mat.uniforms.uColor.value.setHex(s.colorHex);
      s.mat.uniforms.uTime.value = t;
      s.mat.uniforms.uEnergy.value = energy;
      s.mat.uniforms.uBeat.value = beat;
      s.mat.uniforms.uOpacity.value = 0.88 * fade;
      this._rebuildStrokeMesh(s, cameraPos);
    }

    // 3. Update active 3D Starlight Blossoms
    for (const b of this.blossoms) {
      if (!b.active) continue;
      if (!state.photoMode) {
        b.age += dt;
        if (b.age >= b.maxLife) {
          b.active = false;
          b.group.visible = false;
          continue;
        }
        b.group.position.y += 0.36 * dt;
      }
      b.group.rotation.y += dt * 0.48;
      const fadeIn = Math.min(1, b.age / 0.65);
      const fadeOut = b.age > b.maxLife - 3.5 ? Math.max(0, (b.maxLife - b.age) / 3.5) : 1.0;
      const alpha = fadeIn * fadeOut;
      const pulse = 1.0 + Math.sin(t * 2.5) * 0.08 + beat * 0.16;
      b.group.scale.setScalar((0.45 + 0.55 * fadeIn) * pulse);
      b.petalMat.opacity = 0.72 * alpha;
      b.coreMat.opacity = 0.88 * alpha;
      b.ringMat.opacity = 0.55 * alpha;
      b.haloMat.opacity = 0.45 * alpha;
    }
  }
}
