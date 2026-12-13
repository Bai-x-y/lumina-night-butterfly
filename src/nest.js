import * as THREE from 'three';
import {
  buildCrystalClusterGeometry,
  buildOrganicLotusParts,
  buildSculptedMushroomParts,
  buildSeaAnemoneGeometry,
} from './procedural_assets.js';

export const NEST_STORAGE_KEY = 'lumina_light_nest_v1';
export const DEW_CURRENCY_KEY = 'lumina_starlight_dew_v1';

export const NEST_CATALOG = [
  {
    id: 'glow_mushroom',
    name: '荧光音蘑',
    cost: 2,
    band: 'bass',
    instrument: 'sporeEcho',
    color: 0x4df5c8,
    desc: '随低频贝斯律动呼吸 · 掠过奏响孢子空灵音',
  },
  {
    id: 'crystal_chime',
    name: '星晶风铃',
    cost: 2,
    band: 'treble',
    instrument: 'crystalHarp',
    color: 0xb6baff,
    desc: '随高频星辉闪烁颤动 · 掠过奏响水晶竖琴音',
  },
  {
    id: 'jelly_lantern',
    name: '水母光灯',
    cost: 3,
    band: 'mid',
    instrument: 'marimba',
    color: 0x36ecff,
    desc: '随中频旋律摇曳悬光 · 掠过奏响深海马林巴音',
  },
  {
    id: 'sonic_lotus',
    name: '合奏光莲',
    cost: 3,
    band: 'chorus',
    instrument: 'kalimba',
    color: 0xffd278,
    desc: '副歌高潮大放金辉 · 掠过奏响清泉卡林巴和声',
  },
];

const ITEM_MAP = Object.fromEntries(NEST_CATALOG.map((c) => [c.id, c]));
const MAX_PER_REALM = 24;

/**
 * LightNestManager (Pillar 6):
 * Starlight Dew economy + persistent audio-reactive Sanctuary ornaments across all 4 realms.
 */
export class LightNestManager {
  constructor(scene, glowTex) {
    this.scene = scene;
    this.glowTex = glowTex;
    this.activeRealmId = 'macro_leaf';
    this.buildMode = false;
    this.selectedItemId = NEST_CATALOG[0].id;
    this.dew = this._loadDew();
    this.savedByRealm = this._loadPlacements();
    this.realmGroups = {};
    this.instancesByRealm = {};

    // Shared geometries built once
    this._mushParts = buildSculptedMushroomParts(18);
    this._lotusParts = buildOrganicLotusParts();
    this._crystalGeo = buildCrystalClusterGeometry(41);
    this._anemoneGeo = buildSeaAnemoneGeometry(19);
    this._bellGeo = new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    this._haloGeo = new THREE.TorusGeometry(1.1, 0.055, 8, 28);

    // Floating holographic placement preview marker ahead of player
    this.previewGroup = new THREE.Group();
    this.previewMat = new THREE.MeshBasicMaterial({
      color: 0x5ff0ff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const prevRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.32, 32), this.previewMat);
    prevRing.rotation.x = -Math.PI / 2;
    this.previewGroup.add(prevRing);
    const prevOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), this.previewMat);
    prevOrb.position.y = 0.65;
    this.previewGroup.add(prevOrb);
    this.previewGroup.visible = false;
    scene.add(this.previewGroup);

    this._previewPos = new THREE.Vector3();
    this.setRealm('macro_leaf');
  }

  _loadDew() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(DEW_CURRENCY_KEY);
        if (raw !== null) {
          const n = parseInt(raw, 10);
          if (Number.isFinite(n) && n >= 0) return n;
        }
      }
    } catch (_) { /* ignore */ }
    return 6; // Starter Starlight Dew so players can try building right away
  }

  _saveDew() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DEW_CURRENCY_KEY, String(this.dew));
      }
    } catch (_) { /* ignore */ }
  }

  _loadPlacements() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(NEST_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      }
    } catch (_) { /* ignore */ }
    return {};
  }

  _savePlacements() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(NEST_STORAGE_KEY, JSON.stringify(this.savedByRealm));
      }
    } catch (_) { /* ignore */ }
  }

  getDew() {
    return this.dew;
  }

  addDew(amount) {
    const inc = Math.max(0, Math.round(amount || 0));
    this.dew += inc;
    this._saveDew();
    return this.dew;
  }

  getSelectedItem() {
    return ITEM_MAP[this.selectedItemId] || NEST_CATALOG[0];
  }

  selectItem(itemId) {
    if (ITEM_MAP[itemId]) {
      this.selectedItemId = itemId;
      this.previewMat.color.setHex(ITEM_MAP[itemId].color);
    }
    return this.getSelectedItem();
  }

  setBuildMode(enabled) {
    this.buildMode = Boolean(enabled);
    this.previewGroup.visible = this.buildMode;
    this.previewMat.color.setHex(this.getSelectedItem().color);
  }

  isBuildMode() {
    return this.buildMode;
  }

  getPreviewPosition() {
    return this._previewPos.clone();
  }

  _spawnMesh(spec, posArr) {
    const g = new THREE.Group();
    g.position.set(posArr[0], posArr[1], posArr[2]);

    const mainMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      emissive: spec.color,
      emissiveIntensity: 0.62,
      roughness: 0.25,
      side: THREE.DoubleSide,
      transparent: spec.id === 'jelly_lantern',
      opacity: spec.id === 'jelly_lantern' ? 0.88 : 1.0,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    if (spec.id === 'glow_mushroom') {
      const mg = new THREE.Group();
      mg.scale.setScalar(2.4);
      mg.add(new THREE.Mesh(this._mushParts.capGeo, mainMat));
      mg.add(new THREE.Mesh(this._mushParts.gillsGeo, ringMat));
      mg.add(new THREE.Mesh(this._mushParts.stalkGeo, mainMat));
      g.add(mg);
    } else if (spec.id === 'crystal_chime') {
      const cr = new THREE.Mesh(this._crystalGeo, mainMat);
      cr.scale.setScalar(1.9);
      g.add(cr);
      const ring = new THREE.Mesh(this._haloGeo, ringMat);
      ring.position.y = 1.4;
      g.add(ring);
    } else if (spec.id === 'jelly_lantern') {
      const bell = new THREE.Mesh(this._bellGeo, mainMat);
      bell.scale.setScalar(1.45);
      bell.position.y = 0.7;
      g.add(bell);
      const tend = new THREE.Mesh(this._anemoneGeo, ringMat);
      tend.rotation.x = Math.PI;
      tend.scale.setScalar(1.55);
      tend.position.y = 1.05;
      g.add(tend);
    } else {
      const lg = new THREE.Group();
      lg.scale.setScalar(0.88);
      lg.add(new THREE.Mesh(this._lotusParts.padGeo, mainMat));
      lg.add(new THREE.Mesh(this._lotusParts.petalsGeo, mainMat));
      lg.add(new THREE.Mesh(this._lotusParts.coreGeo, new THREE.MeshBasicMaterial({ color: 0xfff5c0 })));
      g.add(lg);
    }

    const baseAura = new THREE.Mesh(this._haloGeo, ringMat);
    baseAura.rotation.x = Math.PI / 2;
    baseAura.position.y = 0.08;
    g.add(baseAura);

    return {
      spec,
      group: g,
      mainMat,
      ringMat,
      baseY: posArr[1],
      noteCooldown: 0,
    };
  }

  _ensureRealmBuilt(realmId) {
    if (this.realmGroups[realmId]) return;
    const g = new THREE.Group();
    g.visible = realmId === this.activeRealmId;
    this.scene.add(g);
    this.realmGroups[realmId] = g;
    this.instancesByRealm[realmId] = [];

    const list = Array.isArray(this.savedByRealm[realmId]) ? this.savedByRealm[realmId] : [];
    for (const rec of list) {
      const spec = ITEM_MAP[rec.id];
      if (!spec || !Array.isArray(rec.pos)) continue;
      const inst = this._spawnMesh(spec, rec.pos);
      g.add(inst.group);
      this.instancesByRealm[realmId].push(inst);
    }
  }

  setRealm(realmId) {
    this.activeRealmId = realmId;
    this._ensureRealmBuilt(realmId);
    for (const [id, g] of Object.entries(this.realmGroups)) {
      g.visible = id === realmId;
    }
  }

  getPlacedCount(realmId = this.activeRealmId) {
    this._ensureRealmBuilt(realmId);
    return (this.instancesByRealm[realmId] || []).length;
  }

  placeAt(pos, itemId = this.selectedItemId, audio = null, stardust = null, world = null) {
    this._ensureRealmBuilt(this.activeRealmId);
    const spec = ITEM_MAP[itemId] || NEST_CATALOG[0];
    const list = this.savedByRealm[this.activeRealmId] || [];
    if (list.length >= MAX_PER_REALM) {
      return { ok: false, reason: `本秘境光之巢景物已达上限 (${MAX_PER_REALM})`, remainingDew: this.dew };
    }
    if (this.dew < spec.cost) {
      return { ok: false, reason: `星光露珠不足（需 ${spec.cost} 颗，当前 ${this.dew} 颗）`, remainingDew: this.dew };
    }

    this.dew -= spec.cost;
    this._saveDew();

    const posArr = [Number(pos.x.toFixed(2)), Number(pos.y.toFixed(2)), Number(pos.z.toFixed(2))];
    if (!this.savedByRealm[this.activeRealmId]) this.savedByRealm[this.activeRealmId] = [];
    this.savedByRealm[this.activeRealmId].push({ id: spec.id, pos: posArr });
    this._savePlacements();

    const inst = this._spawnMesh(spec, posArr);
    this.realmGroups[this.activeRealmId].add(inst.group);
    this.instancesByRealm[this.activeRealmId].push(inst);

    if (stardust) stardust.burst(inst.group.position, 24, 5.2);
    if (world && typeof world.spawnCausticRing === 'function') {
      world.spawnCausticRing(inst.group.position, new THREE.Vector3(0, 1, 0), 4.2, spec.color);
    }
    if (audio && typeof audio.playInstrument === 'function') {
      audio.playInstrument(spec.instrument, inst.group.position, 0, { vel: 0.85 });
      audio.playInstrument(spec.instrument, inst.group.position, 2, { vel: 0.80, delay: 0.12 });
    }
    return { ok: true, entry: inst, remainingDew: this.dew };
  }

  undoLast(audio = null) {
    this._ensureRealmBuilt(this.activeRealmId);
    const saved = this.savedByRealm[this.activeRealmId] || [];
    const live = this.instancesByRealm[this.activeRealmId] || [];
    if (saved.length === 0 || live.length === 0) {
      return { ok: false, reason: '当前秘境暂无可撤销的光之巢景物', remainingDew: this.dew };
    }
    const popped = saved.pop();
    const inst = live.pop();
    this.realmGroups[this.activeRealmId].remove(inst.group);
    this._savePlacements();

    const refund = (ITEM_MAP[popped.id] || { cost: 2 }).cost;
    this.dew += refund;
    this._saveDew();
    if (audio && typeof audio.swipeBreeze === 'function') {
      audio.swipeBreeze(0.4);
    }
    return {
      ok: true,
      refunded: refund,
      itemName: (ITEM_MAP[popped.id] || { name: '光景' }).name,
      remainingDew: this.dew,
    };
  }

  update(dt, t, playerPos, fwdVec, spectrum = null, audio = null, stardust = null) {
    this._ensureRealmBuilt(this.activeRealmId);
    if (this.buildMode && playerPos && fwdVec) {
      this._previewPos.copy(playerPos).addScaledVector(fwdVec, 6.8);
      this._previewPos.y = Math.max(-9.0, Math.min(34.0, this._previewPos.y - 0.6));
      this.previewGroup.position.copy(this._previewPos);
      this.previewGroup.rotation.y = t * 1.4;
      const s = 1.0 + 0.08 * Math.sin(t * 4.2);
      this.previewGroup.scale.setScalar(s);
    }

    const bass = spectrum ? spectrum.bass || 0 : 0;
    const mid = spectrum ? spectrum.mid || 0 : 0;
    const treble = spectrum ? spectrum.treble || 0 : 0;
    const beat = spectrum ? spectrum.beatPulse || 0 : 0;
    const chorus = spectrum ? spectrum.chorusStrength || 0 : 0;

    const live = this.instancesByRealm[this.activeRealmId] || [];
    for (let i = 0; i < live.length; i++) {
      const inst = live[i];
      if (inst.noteCooldown > 0) inst.noteCooldown -= dt;

      let energy = beat * 0.45;
      if (inst.spec.band === 'bass') energy += bass * 0.9;
      else if (inst.spec.band === 'treble') energy += treble * 0.9;
      else if (inst.spec.band === 'mid') energy += mid * 0.9;
      else energy += Math.max(chorus, mid) * 0.95;

      const scalePulse = 1.0 + Math.min(0.28, energy * 0.16);
      inst.group.scale.setScalar(scalePulse);
      inst.group.position.y = inst.baseY + Math.sin(t * 1.6 + i * 0.9) * (0.08 + energy * 0.10);
      inst.group.rotation.y = t * 0.25 + i * 0.6;
      inst.mainMat.emissiveIntensity = 0.48 + Math.min(0.95, energy * 0.62);
      inst.ringMat.opacity = 0.40 + Math.min(0.55, energy * 0.48);

      if (playerPos && inst.noteCooldown <= 0 && playerPos.distanceToSquared(inst.group.position) <= 4.5 * 4.5) {
        inst.noteCooldown = 1.6;
        if (audio && typeof audio.playInstrument === 'function') {
          audio.playInstrument(inst.spec.instrument, inst.group.position, (i % 5), { vel: 0.72 });
        }
        if (stardust) {
          stardust.burst(inst.group.position, 8, 2.8);
        }
      }
    }
  }
}
