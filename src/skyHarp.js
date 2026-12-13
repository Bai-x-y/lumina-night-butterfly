import * as THREE from 'three';

export const SKY_HARP_STORAGE_KEY = 'lumina_sky_harp_v1';

const MAX_STRINGS = 8;
const MAX_AIR_NODES = 12;
const STRING_SEGMENTS = 24;

/**
 * Build a unit-length (z in 0..1) double-crossed ribbon geometry so GPU vertex shader
 * can displace standing-wave transverse vibrations with zero CPU buffer uploads!
 */
function buildUnitHarpStringGeometry() {
  const positions = [];
  const aU = [];
  const aSide = [];
  const aPlane = [];
  const indices = [];

  for (let plane = 0; plane < 2; plane++) {
    const baseVert = plane * (STRING_SEGMENTS + 1) * 2;
    for (let i = 0; i <= STRING_SEGMENTS; i++) {
      const u = i / STRING_SEGMENTS;
      for (const side of [-1, 1]) {
        const hw = 0.085;
        if (plane === 0) {
          positions.push(side * hw, 0, u);
        } else {
          positions.push(0, side * hw, u);
        }
        aU.push(u);
        aSide.push(side);
        aPlane.push(plane);
      }
      if (i < STRING_SEGMENTS) {
        const a = baseVert + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(aSide, 1));
  geo.setAttribute('aPlane', new THREE.Float32BufferAttribute(aPlane, 1));
  return geo;
}

/**
 * SkyHarpManager ("空中织弦"):
 * Weaves up to 8 glowing elastic pentatonic strings between any 2 anchors per realm
 * (dewdrops, resonance pillars, Light Nest ornaments, or F-condensed mid-air star nodes).
 * Detects segment-sphere fly-through plucks from player, flock boids, and Echo Butterflies.
 */
export class SkyHarpManager {
  constructor(scene, glowTex, callbacks = {}) {
    this.scene = scene;
    this.glowTex = glowTex;
    this.callbacks = callbacks;

    this.enabled = false;
    this.activeRealmId = 'macro_leaf';
    this.savedData = this._loadSaved();

    this.hasLockedAnchor = false;
    this.lockedAnchorPos = new THREE.Vector3();
    this.lockedAnchorKey = '';
    this.breezeTimer = 6.2;
    this.boidScanCursor = 0;

    // Scratch vectors (zero per-frame allocations)
    this._segAB = new THREE.Vector3();
    this._segAP = new THREE.Vector3();
    this._closestPt = new THREE.Vector3();
    this._midPt = new THREE.Vector3();
    this._candPos = new THREE.Vector3();
    this._dustVel = new THREE.Vector3();

    // Locked-anchor indicator halo
    this.lockHaloMat = new THREE.SpriteMaterial({
      map: glowTex || null,
      color: 0xffe494,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lockHalo = new THREE.Sprite(this.lockHaloMat);
    this.lockHalo.scale.set(2.8, 2.8, 1);
    this.lockHalo.visible = false;
    if (scene && typeof scene.add === 'function') {
      scene.add(this.lockHalo);
    }

    // Object pool of 8 GPU-vibrating strings
    const unitGeo = buildUnitHarpStringGeometry();
    const pinGeo = new THREE.OctahedronGeometry(0.20, 0);
    this.stringPool = [];
    for (let i = 0; i < MAX_STRINGS; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uColor: { value: new THREE.Color(0x66f4ff) },
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uVibAmp: { value: 0 },
          uVibFreq: { value: 26.0 },
        },
        vertexShader: `
          attribute float aU;
          attribute float aSide;
          uniform float uTime;
          uniform float uVibAmp;
          uniform float uVibFreq;
          varying float vU;
          varying float vSide;
          varying float vVib;
          void main() {
            vU = aU;
            vSide = aSide;
            float belly = sin(aU * 3.14159265);
            float wave = sin(uTime * uVibFreq + aU * 6.2831853) * belly * uVibAmp;
            float harmonic = sin(uTime * uVibFreq * 1.85 - aU * 9.42477) * belly * uVibAmp * 0.32;
            vVib = abs(wave) + abs(harmonic);
            vec3 p = position;
            p.x += wave;
            p.y += harmonic;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uTime;
          uniform float uOpacity;
          varying float vU;
          varying float vSide;
          varying float vVib;
          void main() {
            float core = pow(max(0.0001, 1.0 - abs(vSide)), 1.75);
            float ends = smoothstep(0.0, 0.04, vU) * (1.0 - smoothstep(0.96, 1.0, vU));
            float shimmer = 0.84 + 0.16 * sin(vU * 22.0 - uTime * 4.2);
            float glowBoost = 1.0 + min(1.4, vVib * 3.2);
            vec3 col = mix(uColor, vec3(1.0, 0.98, 0.88), min(0.75, core * 0.45 + vVib * 0.9));
            float a = clamp(core * ends * shimmer * uOpacity * glowBoost, 0.0, 0.96);
            gl_FragColor = vec4(col * a, a);
          }
        `,
      });

      const mesh = new THREE.Mesh(unitGeo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;

      const pinMat = new THREE.MeshBasicMaterial({
        color: 0xfff0b8,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pinA = new THREE.Mesh(pinGeo, pinMat);
      const pinB = new THREE.Mesh(pinGeo, pinMat);
      pinA.visible = false;
      pinB.visible = false;

      if (scene && typeof scene.add === 'function') {
        scene.add(mesh, pinA, pinB);
      }

      this.stringPool.push({
        active: false,
        fadingOut: false,
        opacity: 0,
        a: new THREE.Vector3(),
        b: new THREE.Vector3(),
        keyA: '',
        keyB: '',
        length: 1,
        pitchIndex: 4,
        colorHex: 0x66f4ff,
        vibAmp: 0,
        playerCd: 0,
        echoCd: 0,
        flockCd: 0,
        createdAt: 0,
        mesh,
        mat,
        pinA,
        pinB,
        pinMat,
      });
    }

    // Object pool of 12 condensed mid-air Star-Node anchors
    const nodeGeo = new THREE.OctahedronGeometry(0.28, 0);
    this.airNodes = [];
    for (let i = 0; i < MAX_AIR_NODES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9ef8ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(nodeGeo, mat);
      const hMat = new THREE.SpriteMaterial({
        map: glowTex || null,
        color: 0x66f0ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(hMat);
      halo.scale.set(1.9, 1.9, 1);
      mesh.add(halo);
      mesh.visible = false;
      if (scene && typeof scene.add === 'function') {
        scene.add(mesh);
      }
      this.airNodes.push({
        active: false,
        pos: mesh.position,
        colorHex: 0x66f0ff,
        mesh,
        mat,
        hMat,
        key: `air_${i}`,
      });
    }
    this.airNodeCursor = 0;
  }

  _loadSaved() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(SKY_HARP_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      }
    } catch (_) { /* ignore */ }
    return {};
  }

  _saveCurrentRealm() {
    const strings = [];
    const activeSlots = this.stringPool
      .filter((s) => s.active && !s.fadingOut)
      .sort((x, y) => x.createdAt - y.createdAt);
    for (const s of activeSlots) {
      strings.push({
        a: [+s.a.x.toFixed(2), +s.a.y.toFixed(2), +s.a.z.toFixed(2)],
        b: [+s.b.x.toFixed(2), +s.b.y.toFixed(2), +s.b.z.toFixed(2)],
        colorHex: s.colorHex,
      });
    }
    const nodes = [];
    for (const n of this.airNodes) {
      if (n.active) {
        nodes.push({
          pos: [+n.pos.x.toFixed(2), +n.pos.y.toFixed(2), +n.pos.z.toFixed(2)],
          colorHex: n.colorHex,
        });
      }
    }
    this.savedData[this.activeRealmId] = { strings, nodes };
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SKY_HARP_STORAGE_KEY, JSON.stringify(this.savedData));
      }
    } catch (_) { /* ignore */ }
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (!this.enabled) {
      this.hasLockedAnchor = false;
      this.lockedAnchorKey = '';
      this.lockHalo.visible = false;
    }
  }

  getActiveStringCount() {
    let c = 0;
    for (const s of this.stringPool) {
      if (s.active && !s.fadingOut) c++;
    }
    return c;
  }

  static lengthToPitchIndex(len) {
    const norm = Math.max(0, Math.min(1, (len - 4.0) / 36.0));
    return Math.round((1.0 - norm) * 9); // Shorter string = higher pitch (up to 9)
  }

  _mountStringSlot(slot, ptA, ptB, colorHex, keyA = '', keyB = '', seqTime = 0) {
    slot.a.copy(ptA);
    slot.b.copy(ptB);
    slot.keyA = keyA;
    slot.keyB = keyB;
    slot.length = Math.max(0.5, ptA.distanceTo(ptB));
    slot.pitchIndex = SkyHarpManager.lengthToPitchIndex(slot.length);
    slot.colorHex = colorHex || 0x66f4ff;
    slot.active = true;
    slot.fadingOut = false;
    slot.opacity = 0.92;
    slot.vibAmp = 0.36;
    slot.playerCd = 0.45;
    slot.echoCd = 0;
    slot.flockCd = 0;
    slot.createdAt = seqTime || performance.now();

    slot.mat.uniforms.uColor.value.setHex(slot.colorHex);
    slot.mat.uniforms.uVibFreq.value = 20.0 + slot.pitchIndex * 2.6;
    slot.mesh.position.copy(ptA);
    slot.mesh.lookAt(ptB);
    slot.mesh.scale.set(1, 1, slot.length);
    slot.mesh.visible = true;

    slot.pinA.position.copy(ptA);
    slot.pinB.position.copy(ptB);
    slot.pinMat.color.setHex(slot.colorHex);
    slot.pinA.visible = true;
    slot.pinB.visible = true;
  }

  setRealm(realmId) {
    this.activeRealmId = realmId;
    this.hasLockedAnchor = false;
    this.lockedAnchorKey = '';
    this.lockHalo.visible = false;

    for (const s of this.stringPool) {
      s.active = false;
      s.fadingOut = false;
      s.mesh.visible = false;
      s.pinA.visible = false;
      s.pinB.visible = false;
    }
    for (const n of this.airNodes) {
      n.active = false;
      n.mesh.visible = false;
    }
    this.airNodeCursor = 0;

    const rec = this.savedData[realmId];
    if (!rec) return;
    if (Array.isArray(rec.nodes)) {
      for (let i = 0; i < Math.min(MAX_AIR_NODES, rec.nodes.length); i++) {
        const nd = rec.nodes[i];
        if (!nd || !Array.isArray(nd.pos)) continue;
        const slot = this.airNodes[i];
        slot.active = true;
        slot.pos.set(nd.pos[0], nd.pos[1], nd.pos[2]);
        slot.colorHex = nd.colorHex || 0x66f0ff;
        slot.mat.color.setHex(slot.colorHex);
        slot.hMat.color.setHex(slot.colorHex);
        slot.mesh.visible = true;
        this.airNodeCursor = (i + 1) % MAX_AIR_NODES;
      }
    }
    if (Array.isArray(rec.strings)) {
      for (let i = 0; i < Math.min(MAX_STRINGS, rec.strings.length); i++) {
        const st = rec.strings[i];
        if (!st || !Array.isArray(st.a) || !Array.isArray(st.b)) continue;
        this._segAB.set(st.a[0], st.a[1], st.a[2]);
        this._segAP.set(st.b[0], st.b[1], st.b[2]);
        this._mountStringSlot(this.stringPool[i], this._segAB, this._segAP, st.colorHex, `sA_${i}`, `sB_${i}`, i + 1);
        this.stringPool[i].vibAmp = 0;
      }
    }
  }

  /** Condense a temporary mid-air weaving star-node (triggered by F in open sky when Sky Harp is ON). */
  condenseAirAnchor(pos, colorHex = 0x66f4ff, audio = null, stardust = null) {
    const slot = this.airNodes[this.airNodeCursor];
    this.airNodeCursor = (this.airNodeCursor + 1) % MAX_AIR_NODES;
    slot.active = true;
    slot.pos.copy(pos);
    slot.colorHex = colorHex;
    slot.mat.color.setHex(colorHex);
    slot.hMat.color.setHex(colorHex);
    slot.mesh.visible = true;
    slot.key = `air_${Date.now()}_${this.airNodeCursor}`;

    if (stardust && typeof stardust.burst === 'function') {
      stardust.burst(pos, 14, 3.2);
    }
    const woven = this._touchAnchor(slot.pos, slot.key, colorHex, audio, stardust);
    this._saveCurrentRealm();
    return { node: slot, woven };
  }

  _hasDuplicateString(ptA, ptB) {
    for (const s of this.stringPool) {
      if (!s.active || s.fadingOut) continue;
      const sameFwd = s.a.distanceToSquared(ptA) < 1.2 && s.b.distanceToSquared(ptB) < 1.2;
      const sameRev = s.a.distanceToSquared(ptB) < 1.2 && s.b.distanceToSquared(ptA) < 1.2;
      if (sameFwd || sameRev) return true;
    }
    return false;
  }

  _acquireStringSlot() {
    for (const s of this.stringPool) {
      if (!s.active) return s;
    }
    for (const s of this.stringPool) {
      if (s.fadingOut) return s;
    }
    // Recycle oldest active string smoothly; fade another oldest if needed
    let oldest = this.stringPool[0];
    for (const s of this.stringPool) {
      if (s.createdAt < oldest.createdAt) oldest = s;
    }
    return oldest;
  }

  _touchAnchor(anchorPos, anchorKey, colorHex, audio, stardust) {
    if (!this.hasLockedAnchor) {
      this.hasLockedAnchor = true;
      this.lockedAnchorPos.copy(anchorPos);
      this.lockedAnchorKey = anchorKey;
      this.lockHalo.position.copy(anchorPos);
      this.lockHalo.visible = true;
      if (audio && typeof audio.playHarpPluck === 'function') {
        audio.playHarpPluck(anchorPos, 6, { vel: 0.48 });
      }
      return null;
    }

    if (anchorKey === this.lockedAnchorKey) return null;
    const dist = this.lockedAnchorPos.distanceTo(anchorPos);
    if (dist < 3.4 || dist > 48.0) {
      if (dist > 48.0) {
        // Re-anchor to closer new point if previous anchor was very far away
        this.lockedAnchorPos.copy(anchorPos);
        this.lockedAnchorKey = anchorKey;
        this.lockHalo.position.copy(anchorPos);
      }
      return null;
    }
    if (this._hasDuplicateString(this.lockedAnchorPos, anchorPos)) {
      this.lockedAnchorPos.copy(anchorPos);
      this.lockedAnchorKey = anchorKey;
      this.lockHalo.position.copy(anchorPos);
      return null;
    }

    // If all 8 slots are active, mark the oldest for fade-out if a free slot exists, or replace oldest
    const activeList = this.stringPool.filter((s) => s.active && !s.fadingOut);
    if (activeList.length >= MAX_STRINGS) {
      activeList.sort((x, y) => x.createdAt - y.createdAt);
      activeList[0].fadingOut = true;
    }
    const freeSlot = this.stringPool.find((s) => !s.active) || this._acquireStringSlot();
    this._mountStringSlot(
      freeSlot,
      this.lockedAnchorPos,
      anchorPos,
      colorHex,
      this.lockedAnchorKey,
      anchorKey,
      performance.now(),
    );

    this._midPt.copy(freeSlot.a).lerp(freeSlot.b, 0.5);
    if (audio && typeof audio.playHarpPluck === 'function') {
      audio.playHarpPluck(this._midPt, freeSlot.pitchIndex, { vel: 0.85 });
    }
    if (stardust && typeof stardust.burst === 'function') {
      stardust.burst(this._midPt, 18, 4.2);
    }
    if (this.callbacks && typeof this.callbacks.onStringWoven === 'function') {
      this.callbacks.onStringWoven({
        pitchIndex: freeSlot.pitchIndex,
        length: freeSlot.length,
        count: this.getActiveStringCount(),
      });
    }

    // Chain smoothly: B becomes next A!
    this.lockedAnchorPos.copy(anchorPos);
    this.lockedAnchorKey = anchorKey;
    this.lockHalo.position.copy(anchorPos);
    this._saveCurrentRealm();
    return freeSlot;
  }

  undoLastString() {
    const active = this.stringPool
      .filter((s) => s.active && !s.fadingOut)
      .sort((x, y) => y.createdAt - x.createdAt);
    if (active.length === 0) return false;
    active[0].fadingOut = true;
    this._saveCurrentRealm();
    return true;
  }

  clearRealmStrings() {
    for (const s of this.stringPool) {
      s.active = false;
      s.fadingOut = false;
      s.mesh.visible = false;
      s.pinA.visible = false;
      s.pinB.visible = false;
    }
    for (const n of this.airNodes) {
      n.active = false;
      n.mesh.visible = false;
    }
    this.hasLockedAnchor = false;
    this.lockHalo.visible = false;
    this._saveCurrentRealm();
  }

  _distToSegmentSq(p, a, b, outClosest) {
    this._segAB.subVectors(b, a);
    this._segAP.subVectors(p, a);
    const abLenSq = this._segAB.lengthSq();
    if (abLenSq < 1e-6) {
      outClosest.copy(a);
      return p.distanceToSquared(a);
    }
    const t = Math.max(0, Math.min(1, this._segAP.dot(this._segAB) / abLenSq));
    outClosest.copy(a).addScaledVector(this._segAB, t);
    return p.distanceToSquared(outClosest);
  }

  _pluckString(slot, pluckPos, vel, source, audio, stardust) {
    slot.vibAmp = Math.min(0.68, Math.max(slot.vibAmp, 0.24 + vel * 0.38));
    if (audio && typeof audio.playHarpPluck === 'function') {
      audio.playHarpPluck(pluckPos, slot.pitchIndex, { vel });
    }
    if (stardust && typeof stardust.emit === 'function') {
      const count = source === 'player' ? 12 : 6;
      for (let i = 0; i < count; i++) {
        this._dustVel.set(
          (Math.random() - 0.5) * 2.8,
          0.6 + Math.random() * 1.8,
          (Math.random() - 0.5) * 2.8,
        );
        stardust.emit(pluckPos, this._dustVel, slot.colorHex, 0.95, 1);
      }
    }
    if (source === 'player' && this.callbacks && typeof this.callbacks.onPlayerPluck === 'function') {
      this.callbacks.onPlayerPluck({
        pitchIndex: slot.pitchIndex,
        pos: pluckPos,
      });
    }
  }

  update(dt, t, playerPos, ctx = {}) {
    const {
      playing = false,
      perched = false,
      accentColor = 0x66f4ff,
      world = null,
      exploration = null,
      nest = null,
      flockBoids = null,
      echoButterflyPositions = null,
      audio = null,
      stardust = null,
    } = ctx;

    // Animate condensed air star-nodes
    for (let i = 0; i < this.airNodes.length; i++) {
      const n = this.airNodes[i];
      if (!n.active) continue;
      n.mesh.rotation.y = t * 1.5 + i;
      n.hMat.opacity = 0.48 + 0.22 * Math.sin(t * 3.4 + i);
    }

    if (this.hasLockedAnchor && this.enabled) {
      this.lockHalo.visible = true;
      this.lockHaloMat.opacity = 0.55 + 0.30 * Math.sin(t * 5.0);
    } else {
      this.lockHalo.visible = false;
    }

    // 1. Anchor proximity weaving when Sky Harp mode is enabled
    if (this.enabled && playing && !perched && playerPos) {
      const rSq = 3.8 * 3.8;
      let hitKey = '';
      // Air nodes
      for (let i = 0; i < this.airNodes.length && !hitKey; i++) {
        const n = this.airNodes[i];
        if (n.active && playerPos.distanceToSquared(n.pos) <= rSq) {
          this._candPos.copy(n.pos);
          hitKey = n.key;
        }
      }
      // Light Nest placed musical ornaments
      if (!hitKey && nest && nest.instancesByRealm) {
        const list = nest.instancesByRealm[this.activeRealmId] || [];
        for (let i = 0; i < list.length; i++) {
          const gp = list[i].group.position;
          if (playerPos.distanceToSquared(gp) <= rSq) {
            this._candPos.copy(gp);
            this._candPos.y += 1.0;
            hitKey = `nest_${i}`;
            break;
          }
        }
      }
      // Exploration puzzle pillars & viewpoint
      if (!hitKey && exploration && exploration.realms) {
        const er = exploration.realms[this.activeRealmId];
        if (er && er.puzzle && Array.isArray(er.puzzle.pillars)) {
          for (let i = 0; i < er.puzzle.pillars.length; i++) {
            const pp = er.puzzle.pillars[i].pos;
            if (playerPos.distanceToSquared(pp) <= (4.4 * 4.4)) {
              this._candPos.copy(pp);
              hitKey = `pillar_${i}`;
              break;
            }
          }
        }
      }
      // Sanctuary dewdrops
      if (!hitKey && world && Array.isArray(world.allDrops)) {
        for (let i = 0; i < world.allDrops.length; i++) {
          const dp = world.allDrops[i].pos;
          if (playerPos.distanceToSquared(dp) <= rSq) {
            this._candPos.copy(dp);
            hitKey = `drop_${i}`;
            break;
          }
        }
      }

      if (hitKey) {
        this._touchAnchor(this._candPos, hitKey, accentColor, audio, stardust);
      }
    }

    // 2. Update active strings, decay vibrations, and test fly-through plucks
    const activeStrings = [];
    for (let i = 0; i < this.stringPool.length; i++) {
      const s = this.stringPool[i];
      if (!s.active) continue;

      if (s.playerCd > 0) s.playerCd -= dt;
      if (s.echoCd > 0) s.echoCd -= dt;
      if (s.flockCd > 0) s.flockCd -= dt;

      if (s.fadingOut) {
        s.opacity -= dt * 1.45;
        if (s.opacity <= 0.01) {
          s.active = false;
          s.fadingOut = false;
          s.mesh.visible = false;
          s.pinA.visible = false;
          s.pinB.visible = false;
          continue;
        }
      } else {
        activeStrings.push(s);
      }

      s.vibAmp *= Math.exp(-3.8 * dt);
      if (s.vibAmp < 0.002) s.vibAmp = 0;

      s.mat.uniforms.uTime.value = t;
      s.mat.uniforms.uOpacity.value = s.opacity;
      s.mat.uniforms.uVibAmp.value = s.vibAmp;
      s.pinA.rotation.y = t * 1.4;
      s.pinB.rotation.y = -t * 1.4;

      if (!s.fadingOut && playing) {
        // Player butterfly collision
        if (playerPos && !perched && s.playerCd <= 0) {
          const dSq = this._distToSegmentSq(playerPos, s.a, s.b, this._closestPt);
          if (dSq <= 1.55 * 1.55) {
            s.playerCd = 0.42;
            this._pluckString(s, this._closestPt, 0.92, 'player', audio, stardust);
          }
        }
        // Echo Butterfly loops collision
        if (Array.isArray(echoButterflyPositions) && s.echoCd <= 0) {
          for (let e = 0; e < echoButterflyPositions.length; e++) {
            const ep = echoButterflyPositions[e];
            if (!ep) continue;
            const dSq = this._distToSegmentSq(ep, s.a, s.b, this._closestPt);
            if (dSq <= 1.45 * 1.45) {
              s.echoCd = 0.46;
              this._pluckString(s, this._closestPt, 0.56, 'echo', audio, stardust);
              break;
            }
          }
        }
        // Companion flock boids collision (lightweight subset scan)
        if (Array.isArray(flockBoids) && flockBoids.length > 0 && s.flockCd <= 0) {
          const checkCount = Math.min(4, flockBoids.length);
          for (let k = 0; k < checkCount; k++) {
            const b = flockBoids[(this.boidScanCursor + k) % flockBoids.length];
            const bp = b && (b.pos || (b.mesh && b.mesh.position));
            if (bp && this._distToSegmentSq(bp, s.a, s.b, this._closestPt) <= 1.15 * 1.15) {
              s.flockCd = 0.72;
              this._pluckString(s, this._closestPt, 0.38, 'flock', audio, stardust);
              break;
            }
          }
        }
      }
    }
    if (Array.isArray(flockBoids) && flockBoids.length > 0) {
      this.boidScanCursor = (this.boidScanCursor + 4) % flockBoids.length;
    }

    // 3. Periodic gentle night-breeze auto-pluck
    if (playing && activeStrings.length > 0) {
      this.breezeTimer -= dt;
      if (this.breezeTimer <= 0) {
        this.breezeTimer = 5.6 + Math.random() * 3.4;
        const pick = activeStrings[Math.floor(Math.random() * activeStrings.length)];
        this._midPt.copy(pick.a).lerp(pick.b, 0.35 + Math.random() * 0.3);
        this._pluckString(pick, this._midPt, 0.32, 'breeze', audio, stardust);
      }
    }
  }
}
