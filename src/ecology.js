import * as THREE from 'three';
import { buildOrganicLotusParts } from './procedural_assets.js';
import { displaceRockGeometry } from './realms.js';

export const ECOLOGY_STORAGE_KEY = 'lumina_ecology_v1';

export const ECOLOGY_REALM_DEFS = {
  macro_leaf: {
    realmName: '暗夜露叶林',
    instrument: 'kalimba',
    mistZones: [
      {
        id: 'mist_macro_1',
        realmId: 'macro_leaf',
        name: '沉眠苔谷',
        pos: [16, 1.5, 18],
        spectrumId: 'emerald',
        color: 0x3ef0b4,
      },
      {
        id: 'mist_macro_2',
        realmId: 'macro_leaf',
        name: '微暗露坡',
        pos: [-18, 0.8, 22],
        spectrumId: 'cyan',
        color: 0x2ce8ff,
      },
    ],
    framingPuzzle: {
      id: 'frame_macro',
      realmId: 'macro_leaf',
      name: '露叶双月视界',
      posA: [12, 11.5, -10],
      posB: [2, 14.5, -26],
      viewHintPos: [20, 9.2, 3],
      color: 0x5ef8d4,
    },
  },
  deep_forest: {
    realmName: '幽光古深林',
    instrument: 'sporeEcho',
    mistZones: [
      {
        id: 'mist_forest_1',
        realmId: 'deep_forest',
        name: '寂静菌洼',
        pos: [16, -1.0, 16],
        spectrumId: 'emerald',
        color: 0x3ef0b4,
      },
      {
        id: 'mist_forest_2',
        realmId: 'deep_forest',
        name: '暗根幽谷',
        pos: [-16, -0.5, 18],
        spectrumId: 'violet',
        color: 0xb87aff,
      },
    ],
    framingPuzzle: {
      id: 'frame_forest',
      realmId: 'deep_forest',
      name: '古木星环视界',
      posA: [-10, 12.0, -8],
      posB: [-2, 15.5, -24],
      viewHintPos: [-16, 9.5, 4],
      color: 0x6bffcc,
    },
  },
  biolum_ocean: {
    realmName: '荧光深海',
    instrument: 'marimba',
    mistZones: [
      {
        id: 'mist_ocean_1',
        realmId: 'biolum_ocean',
        name: '静默海渊',
        pos: [18, -0.5, 14],
        spectrumId: 'cyan',
        color: 0x2ce8ff,
      },
      {
        id: 'mist_ocean_2',
        realmId: 'biolum_ocean',
        name: '失光珊瑚坡',
        pos: [-14, 0.2, 20],
        spectrumId: 'crystal',
        color: 0xc8f6ff,
      },
    ],
    framingPuzzle: {
      id: 'frame_ocean',
      realmId: 'biolum_ocean',
      name: '深海潮汐视界',
      posA: [12, 11.0, -8],
      posB: [2, 14.0, -24],
      viewHintPos: [19, 8.8, 4],
      color: 0x5aeaff,
    },
  },
  starlit_ruins: {
    realmName: '星河水晶谷',
    instrument: 'crystalHarp',
    mistZones: [
      {
        id: 'mist_starlit_1',
        realmId: 'starlit_ruins',
        name: '黯星石坪',
        pos: [16, 0.5, 16],
        spectrumId: 'violet',
        color: 0xb87aff,
      },
      {
        id: 'mist_starlit_2',
        realmId: 'starlit_ruins',
        name: '尘封晶阶',
        pos: [-16, 1.2, 18],
        spectrumId: 'amber',
        color: 0xffbd4a,
      },
    ],
    framingPuzzle: {
      id: 'frame_starlit',
      realmId: 'starlit_ruins',
      name: '星象玄廊视界',
      posA: [-10, 13.5, -10],
      posB: [-1, 18.0, -26],
      viewHintPos: [-17, 10.2, 3],
      color: 0xd4b5ff,
    },
  },
};

export const PHOTO_MISSIONS = [
  { id: 'snap_butterfly_flock', name: '蝶舞成群', desc: '镜头附近同时汇聚至少 3 只夜蝶', reward: 2 },
  { id: 'snap_water_skim', name: '镜水掠影', desc: '在距离夜湖/海面 6m 内低空取景抓拍', reward: 2 },
  { id: 'snap_chorus_glow', name: '声浪华彩', desc: '伴随音乐播放时按快门定格流光', reward: 2 },
  { id: 'snap_purified_bloom', name: '荒谷生花', desc: '在已净化的秘境花海附近留影', reward: 2 },
  { id: 'snap_wonder_vista', name: '奇观巡礼', desc: '在秘境奇观或观景台旁留下摄影明信片', reward: 2 },
  { id: 'snap_framing_master', name: '视界共鸣', desc: '将错位取景星环重合后按快门凝实成真', reward: 3 },
];

/**
 * EcologyManager handles:
 * 1. Dark Mist Purification & Ecological Bloom (Pillar 5: 8 zones across 4 realms)
 * 2. Ocular Framing Alignment Puzzles (Pillar 2: 4 camera alignment illusions)
 * 3. Dynamic Ecology Photo Missions (Pillar 2: 6 snapshot missions awarding Starlight Dew)
 */
export class EcologyManager {
  constructor(scene, glowTex, callbacks = {}) {
    this.scene = scene;
    this.glowTex = glowTex;
    this.callbacks = callbacks;
    this.activeRealmId = 'macro_leaf';
    this.state = this._loadState();
    this.realms = {};
    this.revealTimer = 0;

    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
  }

  _loadState() {
    const base = { purified: {}, framing: {}, missions: {} };
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(ECOLOGY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            base.purified = parsed.purified && typeof parsed.purified === 'object' ? parsed.purified : {};
            base.framing = parsed.framing && typeof parsed.framing === 'object' ? parsed.framing : {};
            base.missions = parsed.missions && typeof parsed.missions === 'object' ? parsed.missions : {};
          }
        }
      }
    } catch (_) { /* ignore storage errors */ }
    return base;
  }

  _saveState() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ECOLOGY_STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch (_) { /* ignore storage errors */ }
  }

  _awardDew(amount, reason) {
    if (this.callbacks && typeof this.callbacks.onAwardDew === 'function') {
      return this.callbacks.onAwardDew(amount, reason);
    }
    return amount;
  }

  _ensureRealmBuilt(realmId) {
    if (this.realms[realmId]) return this.realms[realmId];
    const def = ECOLOGY_REALM_DEFS[realmId] || ECOLOGY_REALM_DEFS.macro_leaf;
    const group = new THREE.Group();
    group.visible = realmId === this.activeRealmId;
    this.scene.add(group);

    const lotusParts = buildOrganicLotusParts();
    const mistNodes = def.mistZones.map((mz, idx) => {
      const purified = Boolean(this.state.purified[mz.id]);
      const ng = new THREE.Group();
      ng.position.set(mz.pos[0], mz.pos[1], mz.pos[2]);

      // Dark mist orb + swirling shadow shells (dissolve once purified)
      const coreGeo = displaceRockGeometry(new THREE.IcosahedronGeometry(1.9, 1), 0.18, 1.8, 3.1 + idx);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x0c0a18,
        emissive: 0x26143c,
        emissiveIntensity: 0.45,
        roughness: 0.9,
        transparent: true,
        opacity: purified ? 0.0 : 0.92,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.visible = !purified;
      ng.add(coreMesh);

      const shellMat = new THREE.MeshBasicMaterial({
        color: 0x1b1436,
        transparent: true,
        opacity: purified ? 0.0 : 0.42,
        wireframe: true,
        depthWrite: false,
      });
      const shellMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(2.7, 1), shellMat);
      shellMesh.visible = !purified;
      ng.add(shellMesh);

      // Ground/mid-air preferred spectrum guidance halo
      const haloMat = new THREE.MeshBasicMaterial({
        color: mz.color,
        transparent: true,
        opacity: purified ? 0.55 : 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const haloRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.7, 36), haloMat);
      haloRing.rotation.x = -Math.PI / 2;
      haloRing.position.y = -1.2;
      ng.add(haloRing);

      // Beacon light beam (visible when Z sonar is active or undiscovered)
      const beamMat = new THREE.MeshBasicMaterial({
        color: mz.color,
        transparent: true,
        opacity: purified ? 0.0 : 0.06,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.52, 18, 8, 1, true), beamMat);
      beamMesh.position.y = 8.0;
      ng.add(beamMesh);

      // 3 surrounding dormant flowers -> bloom vibrantly on purification
      const bloomMat = new THREE.MeshStandardMaterial({
        color: purified ? mz.color : 0x1a1e2e,
        emissive: purified ? mz.color : 0x0b1020,
        emissiveIntensity: purified ? 0.78 : 0.14,
        roughness: 0.3,
        side: THREE.DoubleSide,
      });
      const flowerCoreMat = new THREE.MeshBasicMaterial({
        color: purified ? 0xfff4c2 : 0x363b52,
      });
      const flowers = [];
      for (let f = 0; f < 3; f++) {
        const ang = (f / 3) * Math.PI * 2 + 0.35;
        const fg = new THREE.Group();
        fg.position.set(Math.cos(ang) * 3.1, -0.9, Math.sin(ang) * 3.1);
        fg.scale.setScalar(purified ? 1.25 : 0.28);
        fg.add(new THREE.Mesh(lotusParts.padGeo, bloomMat));
        fg.add(new THREE.Mesh(lotusParts.petalsGeo, bloomMat));
        fg.add(new THREE.Mesh(lotusParts.coreGeo, flowerCoreMat));
        ng.add(fg);
        flowers.push(fg);
      }

      group.add(ng);
      return {
        ...mz,
        vec: new THREE.Vector3(...mz.pos),
        group: ng,
        coreMesh,
        shellMesh,
        coreMat,
        shellMat,
        haloMat,
        haloRing,
        beamMat,
        bloomMat,
        flowerCoreMat,
        flowers,
        progress: purified ? 1.0 : 0.0,
        purified,
        surgeCooldown: 0,
      };
    });

    // 2. Ocular Framing Puzzle (A foreground crescent + B background star crest -> golden star bridge)
    const fp = def.framingPuzzle;
    const fSolved = Boolean(this.state.framing[fp.id]);
    const fgGroup = new THREE.Group();
    group.add(fgGroup);

    const posAVec = new THREE.Vector3(...fp.posA);
    const posBVec = new THREE.Vector3(...fp.posB);
    const viewHintVec = new THREE.Vector3(...fp.viewHintPos);

    const ringAMat = new THREE.MeshBasicMaterial({
      color: 0xffd278,
      transparent: true,
      opacity: fSolved ? 0.85 : 0.58,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.14, 8, 36, Math.PI * 1.45), ringAMat);
    ringA.position.copy(posAVec);
    ringA.lookAt(viewHintVec);
    fgGroup.add(ringA);

    const ringBMat = new THREE.MeshBasicMaterial({
      color: fp.color,
      transparent: true,
      opacity: fSolved ? 0.90 : 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.18, 8, 40), ringBMat);
    ringB.position.copy(posBVec);
    ringB.lookAt(viewHintVec);
    const innerStar = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff5c0, transparent: true, opacity: 0.85 }),
    );
    ringB.add(innerStar);
    fgGroup.add(ringB);

    // Radiant Star-Bridge revealed when Framing Puzzle solves!
    const bridgeCurve = new THREE.CatmullRomCurve3([
      posAVec.clone(),
      posAVec.clone().lerp(posBVec, 0.5).add(new THREE.Vector3(0, 1.8, 0)),
      posBVec.clone(),
    ]);
    const bridgeMat = new THREE.MeshBasicMaterial({
      color: 0xffe49a,
      transparent: true,
      opacity: fSolved ? 0.72 : 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bridgeMesh = new THREE.Mesh(new THREE.TubeGeometry(bridgeCurve, 28, 0.24, 6, false), bridgeMat);
    bridgeMesh.visible = fSolved;
    fgGroup.add(bridgeMesh);

    const fBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffd278,
      transparent: true,
      opacity: fSolved ? 0.0 : 0.06,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.50, 18, 8, 1, true), fBeamMat);
    fBeam.position.set(fp.viewHintPos[0], fp.viewHintPos[1] + 5.0, fp.viewHintPos[2]);
    fgGroup.add(fBeam);

    const entry = {
      realmId,
      def,
      group,
      mistNodes,
      framing: {
        ...fp,
        posAVec,
        posBVec,
        viewHintVec,
        ringA,
        ringAMat,
        ringB,
        ringBMat,
        innerStar,
        bridgeMesh,
        bridgeMat,
        beamMat: fBeamMat,
        solved: fSolved,
      },
    };
    this.realms[realmId] = entry;
    return entry;
  }

  prewarmRealm(realmId) {
    this._ensureRealmBuilt(realmId);
  }

  setRealm(realmId) {
    this.activeRealmId = realmId;
    this._ensureRealmBuilt(realmId);
    for (const [id, entry] of Object.entries(this.realms)) {
      entry.group.visible = id === realmId;
    }
    this.revealTimer = 0;
  }

  revealNearby() {
    this.revealTimer = 10.0;
  }

  isNearPurifiedBloom(playerPos, maxDist = 6.2) {
    const entry = this.realms[this.activeRealmId];
    if (!entry || !playerPos) return false;
    const rSq = maxDist * maxDist;
    for (let i = 0; i < entry.mistNodes.length; i++) {
      const mn = entry.mistNodes[i];
      if (mn.purified && playerPos.distanceToSquared(mn.vec) <= rSq) return true;
    }
    return false;
  }

  getNearestTarget(playerPos) {
    const entry = this.realms[this.activeRealmId];
    if (!entry) return null;
    let best = null;
    let bestD2 = Infinity;
    for (const mn of entry.mistNodes) {
      if (mn.purified) continue;
      const d2 = playerPos.distanceToSquared(mn.vec);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { id: mn.id, kind: 'mist', label: `净化 · ${mn.name}`, pos: mn.vec, dist: Math.sqrt(d2) };
      }
    }
    const fr = entry.framing;
    if (!fr.solved) {
      const d2 = playerPos.distanceToSquared(fr.viewHintVec);
      if (d2 < bestD2) {
        best = { id: fr.id, kind: 'framing', label: `错位取景 · ${fr.name}`, pos: fr.viewHintVec, dist: Math.sqrt(d2) };
      }
    }
    return best;
  }

  getCounts() {
    const mistTotal = Object.values(ECOLOGY_REALM_DEFS).reduce((s, d) => s + d.mistZones.length, 0);
    const mistDone = Object.keys(this.state.purified).filter((k) => this.state.purified[k]).length;
    const framingTotal = Object.keys(ECOLOGY_REALM_DEFS).length;
    const framingDone = Object.keys(this.state.framing).filter((k) => this.state.framing[k]).length;
    const missionDone = PHOTO_MISSIONS.filter((m) => this.state.missions[m.id]).length;
    return {
      mistDone,
      mistTotal,
      framingDone,
      framingTotal,
      missionDone,
      missionTotal: PHOTO_MISSIONS.length,
    };
  }

  _completeMistNode(entry, mn, audio, stardust, world, events) {
    if (mn.purified) return;
    mn.progress = 1.0;
    mn.purified = true;
    mn.coreMesh.visible = false;
    mn.shellMesh.visible = false;
    mn.beamMat.opacity = 0;
    mn.haloMat.opacity = 0.58;
    mn.bloomMat.color.setHex(mn.color);
    mn.bloomMat.emissive.setHex(mn.color);
    mn.bloomMat.emissiveIntensity = 0.85;
    mn.flowerCoreMat.color.setHex(0xfff4c2);

    const isNew = !this.state.purified[mn.id];
    this.state.purified[mn.id] = Date.now();
    this._saveState();

    if (stardust) stardust.burst(mn.vec, 36, 6.8);
    if (world && typeof world.spawnCausticRing === 'function') {
      world.spawnCausticRing(mn.vec, new THREE.Vector3(0, 1, 0), 6.2, mn.color);
    }
    if (audio && typeof audio.discoverChime === 'function') {
      audio.discoverChime(true);
    }
    if (audio && typeof audio.playInstrument === 'function') {
      const inst = entry.def.instrument || 'kalimba';
      audio.playInstrument(inst, mn.vec, 0, { vel: 0.8 });
      audio.playInstrument(inst, mn.vec, 2, { vel: 0.8, delay: 0.14 });
      audio.playInstrument(inst, mn.vec, 4, { vel: 0.88, delay: 0.28 });
    }
    if (isNew) {
      this._awardDew(3, `净化暗雾「${mn.name}」`);
    }
    events.push({
      type: 'mist_purified',
      isNew,
      message: `🌸 暗雾净化 ·「${mn.name}」花海复苏！(+3 星光露珠)`,
    });
  }

  onDewDropped(pos, spectrumId, opts = {}) {
    const entry = this.realms[this.activeRealmId];
    if (!entry) return [];
    const mul = opts.purifyMul || 1.0;
    const events = [];
    for (const mn of entry.mistNodes) {
      if (mn.purified) continue;
      if (pos.distanceTo(mn.vec) <= 10.5) {
        const matchBonus = mn.spectrumId === spectrumId ? 0.68 : 0.42;
        mn.progress = Math.min(1.0, mn.progress + matchBonus * mul);
        if (mn.progress >= 1.0) {
          this._completeMistNode(entry, mn, opts.audio, opts.stardust, opts.world, events);
        } else {
          const pct = Math.round(mn.progress * 100);
          events.push({
            type: 'mist_progress',
            message: mn.spectrumId === spectrumId
              ? `✦ 共鸣光露契合「${mn.name}」暗雾 (${pct}%)`
              : `✦ 光露消融「${mn.name}」暗雾 (${pct}%)`,
          });
        }
      }
    }
    return events;
  }

  onPulse(originPos, radius = 11.0, opts = {}) {
    const entry = this.realms[this.activeRealmId];
    if (!entry) return [];
    const mul = opts.purifyMul || 1.0;
    const events = [];
    for (const mn of entry.mistNodes) {
      if (mn.purified) continue;
      if (originPos.distanceTo(mn.vec) <= radius) {
        mn.progress = Math.min(1.0, mn.progress + 0.48 * mul);
        if (mn.progress >= 1.0) {
          this._completeMistNode(entry, mn, opts.audio, opts.stardust, opts.world, events);
        } else {
          events.push({
            type: 'mist_progress',
            message: `✦ 脉冲震散「${mn.name}」暗雾 (${Math.round(mn.progress * 100)}%)`,
          });
        }
      }
    }
    return events;
  }

  evaluateFramingAlignment(cameraPos, cameraDir) {
    const entry = this.realms[this.activeRealmId];
    if (!entry) return null;
    const fr = entry.framing;
    this._vA.subVectors(fr.posAVec, cameraPos);
    this._vB.subVectors(fr.posBVec, cameraPos);
    const distA = this._vA.length();
    const distB = this._vB.length();
    const distToHint = cameraPos.distanceTo(fr.viewHintVec);
    if (distA < 0.5 || distB < 0.5 || distA >= distB) {
      return { id: fr.id, name: fr.name, solved: fr.solved, alignment: 0, ready: false, distToHint };
    }
    this._vA.divideScalar(distA);
    this._vB.divideScalar(distB);
    const lookDot = this._vA.dot(cameraDir);
    if (lookDot < 0.72) {
      return { id: fr.id, name: fr.name, solved: fr.solved, alignment: 0, ready: false, distToHint };
    }
    const pairDot = Math.max(-1, Math.min(1, this._vA.dot(this._vB)));
    const angDeg = (Math.acos(pairDot) * 180) / Math.PI;
    // Full 1.0 when <= 2.2 deg, reaches ready (>=0.82) at <= 7.5 deg
    const alignment = Math.max(0, Math.min(1, 1.0 - Math.max(0, angDeg - 2.2) / 22.0));
    const ready = !fr.solved && angDeg <= 7.5;
    fr.ringAMat.opacity = fr.solved ? 0.85 : (0.48 + alignment * 0.45);
    fr.ringBMat.opacity = fr.solved ? 0.90 : (0.52 + alignment * 0.45);
    return {
      id: fr.id,
      name: fr.name,
      solved: fr.solved,
      alignment,
      angDeg,
      ready,
      distToHint,
    };
  }

  trySolveFraming(cameraPos, cameraDir, audio, stardust, world) {
    const evalRes = this.evaluateFramingAlignment(cameraPos, cameraDir);
    if (!evalRes || !evalRes.ready) return null;
    const entry = this.realms[this.activeRealmId];
    const fr = entry.framing;
    fr.solved = true;
    fr.bridgeMesh.visible = true;
    fr.bridgeMat.opacity = 0.76;
    fr.beamMat.opacity = 0.0;
    const isNew = !this.state.framing[fr.id];
    this.state.framing[fr.id] = Date.now();
    this._saveState();

    if (stardust) {
      stardust.burst(fr.posAVec, 28, 5.5);
      stardust.burst(fr.posBVec, 28, 5.5);
    }
    if (world && typeof world.spawnCausticRing === 'function') {
      world.spawnCausticRing(fr.posAVec, new THREE.Vector3(0, 1, 0), 5.6, 0xffe49a);
    }
    if (audio && typeof audio.playInstrument === 'function') {
      const inst = entry.def.instrument || 'crystalHarp';
      audio.playInstrument(inst, fr.posAVec, 0, { vel: 0.85 });
      audio.playInstrument(inst, fr.posAVec, 2, { vel: 0.85, delay: 0.12 });
      audio.playInstrument(inst, fr.posAVec, 4, { vel: 0.9, delay: 0.24 });
      audio.playInstrument(inst, fr.posAVec, 6, { vel: 0.95, delay: 0.36 });
    }
    if (isNew) {
      this._awardDew(4, `错位取景解谜「${fr.name}」`);
    }
    return { id: fr.id, name: fr.name, isNew };
  }

  evaluatePhotoSnap(ctx = {}) {
    const entry = this.realms[this.activeRealmId];
    const newlyCompleted = [];
    let solvedFraming = null;
    if (ctx.cameraPos && ctx.cameraDir) {
      solvedFraming = this.trySolveFraming(ctx.cameraPos, ctx.cameraDir, ctx.audio, ctx.stardust, ctx.world);
    }

    const checks = {
      snap_butterfly_flock: () => {
        if (!Array.isArray(ctx.butterflyPositions) || !ctx.playerPos) return false;
        let near = 0;
        for (const p of ctx.butterflyPositions) {
          if (p && p.distanceToSquared && p.distanceToSquared(ctx.playerPos) <= 18.0 * 18.0) near++;
        }
        return near >= 3;
      },
      snap_water_skim: () => {
        return typeof ctx.waterY === 'number' && ctx.playerPos && (ctx.playerPos.y - ctx.waterY) <= 6.0;
      },
      snap_chorus_glow: () => Boolean(ctx.musicActive),
      snap_purified_bloom: () => {
        if (!entry || !ctx.playerPos) return false;
        return entry.mistNodes.some((m) => m.purified && m.vec.distanceTo(ctx.playerPos) <= 18.0);
      },
      snap_wonder_vista: () => Boolean(ctx.nearWonderOrViewpoint),
      snap_framing_master: () => Boolean(solvedFraming) || (entry && entry.framing.solved && ctx.framingReadyOrRecent),
    };

    for (const mission of PHOTO_MISSIONS) {
      if (this.state.missions[mission.id]) continue;
      const fn = checks[mission.id];
      if (fn && fn()) {
        this.state.missions[mission.id] = Date.now();
        this._awardDew(mission.reward, `生态抓拍「${mission.name}」`);
        newlyCompleted.push(mission);
      }
    }
    if (newlyCompleted.length > 0) {
      this._saveState();
    }

    const counts = this.getCounts();
    return {
      solvedFraming,
      newlyCompleted,
      completedCount: counts.missionDone,
      totalMissions: counts.missionTotal,
    };
  }

  update(dt, t, playerPos, opts = {}) {
    const entry = this._ensureRealmBuilt(this.activeRealmId);
    if (this.revealTimer > 0) this.revealTimer = Math.max(0, this.revealTimer - dt);

    const events = [];
    const mul = opts.purifyMul || 1.0;

    for (const mn of entry.mistNodes) {
      if (mn.surgeCooldown > 0) mn.surgeCooldown -= dt;
      mn.haloRing.rotation.z = t * 0.45;
      if (!mn.purified) {
        mn.coreMesh.rotation.y = t * 0.65;
        mn.shellMesh.rotation.y = -t * 0.9;
        mn.shellMesh.rotation.x = Math.sin(t * 0.7) * 0.25;
        const sPulse = 1.0 + Math.sin(t * 3.0) * 0.06;
        mn.shellMesh.scale.setScalar(sPulse * (1.0 - mn.progress * 0.45));
        const revBoost = this.revealTimer > 0 ? Math.min(1, this.revealTimer * 0.25) : 0;
        mn.beamMat.opacity = 0.06 + 0.36 * revBoost;

        if (opts.playing) {
          let progDelta = 0;
          if (opts.surging && mn.surgeCooldown <= 0 && playerPos.distanceTo(mn.vec) <= 4.8) {
            mn.surgeCooldown = 0.85;
            progDelta += 0.55 * mul;
            if (opts.stardust) opts.stardust.burst(mn.vec, 16, 4.2);
          }
          if (Array.isArray(opts.flockBoids)) {
            let nearCount = 0;
            for (const b of opts.flockBoids) {
              const bp = b && (b.pos || (b.mesh && b.mesh.position));
              if (bp && bp.distanceToSquared(mn.vec) <= 11.5 * 11.5) nearCount++;
            }
            if (nearCount > 0) {
              progDelta += Math.min(0.45, 0.08 * nearCount) * dt * mul;
            }
          }
          if (progDelta > 0) {
            mn.progress = Math.min(1.0, mn.progress + progDelta);
            if (mn.progress >= 1.0) {
              this._completeMistNode(entry, mn, opts.audio, opts.stardust, opts.world, events);
            }
          }
        }
      } else {
        mn.beamMat.opacity = 0.0;
        for (const fg of mn.flowers) {
          const s = fg.scale.x;
          if (s < 1.24) fg.scale.setScalar(s + (1.25 - s) * Math.min(1, dt * 3.2));
        }
      }
    }

    const fr = entry.framing;
    fr.innerStar.rotation.y = t * 1.4;
    if (!fr.solved) {
      const revBoost = this.revealTimer > 0 ? Math.min(1, this.revealTimer * 0.25) : 0;
      fr.beamMat.opacity = 0.06 + 0.36 * revBoost;
    } else {
      fr.beamMat.opacity = 0.0;
      fr.bridgeMat.opacity = 0.62 + 0.18 * Math.sin(t * 2.6);
    }

    return { events };
  }
}
