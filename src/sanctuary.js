import * as THREE from 'three';
import { createDewMaterial, makeVariantWingTexture } from './textures.js';
import { createMorphoMesh } from './butterflies.js';
import { leafSurfacePoint, leafSurfaceNormal } from './world.js';

export const DEW_SPECTRA = [
  { id: 'cyan', name: '青蓝露', nm: '472 nm', color: 0x062c4d, emissive: 0x00c8ff, glow: 0x35ecff, css: '#28e5ff', noteIdx: 0 },
  { id: 'crystal', name: '冰晶露', nm: '420 nm', color: 0x16384d, emissive: 0x9ceeff, glow: 0xdffbff, css: '#c8f6ff', noteIdx: 2 },
  { id: 'violet', name: '月光紫露', nm: '395 nm', color: 0x221048, emissive: 0xa45eff, glow: 0xc98eff, css: '#b87aff', noteIdx: 3 },
  { id: 'emerald', name: '翡翠萤露', nm: '520 nm', color: 0x07382b, emissive: 0x20e5a0, glow: 0x6bffcc, css: '#3ef0b4', noteIdx: 4 },
  { id: 'amber', name: '琥珀金露', nm: '590 nm', color: 0x3d2206, emissive: 0xffa62b, glow: 0xffcc66, css: '#ffbd4a', noteIdx: 5 },
];

const SPECTRUM_MAP = Object.fromEntries(DEW_SPECTRA.map((s) => [s.id, s]));

export const SPECIES = [
  {
    id: 'morpho_cyan',
    name: '电光蓝闪蝶',
    latin: 'Morpho Cyanea',
    rarity: 1,
    wingspan: '6.8 cm',
    shape: 'morpho',
    nativeRealm: null,
    realmLabel: '全秘境',
    attractedBy: 'cyan',
    hint: '向叶片播撒【青蓝露 472nm】吸引',
    desc: '暗夜林间最忠诚的守护者，翼面鳞片折射着冷冽纯粹的电光青辉，总喜欢栖息在刚凝结的大颗青蓝露旁。',
    tint: 0x1ee6ff,
    dustColor: 0x38ecff,
    scale: 0.90,
    trait: { label: '光明脉冲+', desc: '共振脉冲半径 +25%', speedMul: 1.0, updraftMul: 1.0, sonarMul: 1.25, purifyMul: 1.05, dewBonus: 0, trailBonus: 0.04 },
    palette: {
      stops: ['#d2fbff', '#2ce4ff', '#147cff', '#0b2a8c', '#040b22'],
      border: 'rgba(3,9,28,0.85)',
      veinDark: 'rgba(2,12,40,0.55)',
      veinGlow: 'rgba(170,245,255,0.62)',
      dotCore: 'rgba(220,255,255,1)',
      dotEdge: 'rgba(120,230,255,0)',
      bodyColor: '#091d38',
      bodyGlow: '#5ceaff',
    },
  },
  {
    id: 'crystal_glass',
    name: '冰晶琉璃蝶',
    latin: 'Vitrea Glacies',
    rarity: 1,
    wingspan: '5.9 cm',
    shape: 'glasswing',
    nativeRealm: null,
    realmLabel: '全秘境',
    attractedBy: 'crystal',
    hint: '向叶片播撒【冰晶露 420nm】吸引',
    desc: '双翼澄澈如寒夜初凝的薄冰，振翅时洒落冰霜般的银白微尘，常在月光漫射叶面时悄然现身。',
    tint: 0xdaf9ff,
    dustColor: 0xe6fbff,
    scale: 0.80,
    trait: { label: '冰晶滑翔+', desc: '上升气流升力 +22%', speedMul: 1.02, updraftMul: 1.22, sonarMul: 1.0, purifyMul: 1.0, dewBonus: 0, trailBonus: 0.06 },
    palette: {
      stops: ['#ffffff', '#c8f6ff', '#6ed4f5', '#2a5f8a', '#0c1b2e'],
      border: 'rgba(12,30,52,0.72)',
      veinDark: 'rgba(24,58,86,0.45)',
      veinGlow: 'rgba(240,253,255,0.78)',
      dotCore: 'rgba(255,255,255,1)',
      dotEdge: 'rgba(180,242,255,0)',
      bodyColor: '#152e46',
      bodyGlow: '#dbf9ff',
    },
  },
  {
    id: 'moon_violet',
    name: '月光紫翼蝶',
    latin: 'Selene Viola',
    rarity: 2,
    wingspan: '7.2 cm',
    shape: 'morpho',
    nativeRealm: null,
    realmLabel: '全秘境',
    attractedBy: 'violet',
    hint: '向叶片播撒【月光紫露 395nm】吸引',
    desc: '对短波紫光极为敏锐的夜行蝶，深紫绒缘与霓虹堇青色脉络在暗黑叶面上显得神秘而优雅。',
    tint: 0xc27cff,
    dustColor: 0xd194ff,
    scale: 0.96,
    trait: { label: '月光感召+', desc: '脉冲共振范围 +20%', speedMul: 1.04, updraftMul: 1.05, sonarMul: 1.20, purifyMul: 1.15, dewBonus: 0, trailBonus: 0.05 },
    palette: {
      stops: ['#f6dcff', '#c66bff', '#7a34f5', '#341078', '#0d0420'],
      border: 'rgba(14,4,34,0.88)',
      veinDark: 'rgba(26,6,56,0.58)',
      veinGlow: 'rgba(232,185,255,0.65)',
      dotCore: 'rgba(248,225,255,1)',
      dotEdge: 'rgba(185,120,255,0)',
      bodyColor: '#1b0b38',
      bodyGlow: '#d79eff',
    },
  },
  {
    id: 'emerald_glow',
    name: '翡翠萤光蝶',
    latin: 'Chloris Aura',
    rarity: 2,
    wingspan: '6.4 cm',
    shape: 'morpho',
    nativeRealm: 'macro_leaf',
    realmLabel: '暗夜露叶林',
    attractedBy: 'emerald',
    hint: '【暗夜露叶林原生】播撒【翡翠萤露 520nm】吸引',
    desc: '栖息在巨叶林间的碧绿萤蝶，喜欢沿着叶脉低空滑翔，在湿润暗黑叶面上映出温柔翠色流光。',
    tint: 0x3ef0b4,
    dustColor: 0x6bffcc,
    scale: 0.86,
    trait: { label: '翠萤净化+', desc: '暗雾净化效率 +30%', speedMul: 1.02, updraftMul: 1.08, sonarMul: 1.05, purifyMul: 1.30, dewBonus: 0, trailBonus: 0.05 },
    palette: {
      stops: ['#dcfff2', '#3ef5b8', '#0fa882', '#064a42', '#021614'],
      border: 'rgba(2,24,20,0.88)',
      veinDark: 'rgba(3,32,26,0.58)',
      veinGlow: 'rgba(185,255,225,0.65)',
      dotCore: 'rgba(225,255,242,1)',
      dotEdge: 'rgba(90,255,195,0)',
      bodyColor: '#062820',
      bodyGlow: '#6effcf',
    },
  },
  {
    id: 'obsidian_velvet',
    name: '黑曜绒尾蝶',
    latin: 'Obsidia Velum',
    rarity: 3,
    wingspan: '7.5 cm',
    shape: 'swallowtail',
    nativeRealm: 'macro_leaf',
    realmLabel: '暗夜露叶林',
    attractedBy: 'cyan',
    hint: '【暗夜露叶林原生】播撒【青蓝露 472nm】吸引',
    desc: '天鹅绒般深邃的黑曜石后翅拖曳着修长双尾，仅在边缘缀有幽蓝冷辉，偏爱巨叶阴影处的清冽露珠。',
    tint: 0x389bff,
    dustColor: 0x7acbff,
    scale: 0.98,
    trait: { label: '黑曜疾风+', desc: '基础飞行巡航速度 +12%', speedMul: 1.12, updraftMul: 1.05, sonarMul: 1.0, purifyMul: 1.10, dewBonus: 0, trailBonus: 0.12 },
    palette: {
      stops: ['#96dcff', '#2872d8', '#142a6b', '#070c1c', '#02040a'],
      border: 'rgba(2,4,12,0.94)',
      veinDark: 'rgba(10,16,38,0.65)',
      veinGlow: 'rgba(120,210,255,0.66)',
      dotCore: 'rgba(210,244,255,1)',
      dotEdge: 'rgba(65,165,255,0)',
      bodyColor: '#060c1a',
      bodyGlow: '#52b8ff',
    },
  },
  {
    id: 'moss_luna',
    name: '苔影月尾蛾',
    latin: 'Actias Muscus',
    rarity: 2,
    wingspan: '7.0 cm',
    shape: 'luna',
    nativeRealm: 'deep_forest',
    realmLabel: '幽光古深林',
    attractedBy: 'emerald',
    hint: '【幽光古深林原生】播撒【翡翠萤露 520nm】吸引',
    desc: '古深林苔原间的长尾精灵，宽大柔润的翠玉翼面点缀着如月眼般的荧光斑，常徘徊在巨蘑菇伞盖上。',
    tint: 0x52ffca,
    dustColor: 0x8dffdb,
    scale: 0.96,
    trait: { label: '月羽升流+', desc: '气流乘风提速 +25%', speedMul: 1.03, updraftMul: 1.25, sonarMul: 1.05, purifyMul: 1.15, dewBonus: 0, trailBonus: 0.08 },
    palette: {
      stops: ['#f0fff9', '#6effd1', '#1ab88e', '#0c4f3e', '#031d17'],
      border: 'rgba(3,28,22,0.88)',
      veinDark: 'rgba(6,38,30,0.52)',
      veinGlow: 'rgba(210,255,238,0.72)',
      dotCore: 'rgba(240,255,248,1)',
      dotEdge: 'rgba(110,255,215,0)',
      bodyColor: '#0c2d24',
      bodyGlow: '#82ffe0',
    },
  },
  {
    id: 'spore_sylph',
    name: '幽林孢子蝶',
    latin: 'Sylpha Spora',
    rarity: 3,
    wingspan: '6.1 cm',
    shape: 'glasswing',
    nativeRealm: 'deep_forest',
    realmLabel: '幽光古深林',
    attractedBy: 'amber',
    hint: '【幽光古深林原生】在深林播撒【琥珀金露 590nm】吸引',
    desc: '半透明如森林菌丝薄膜的双翼裹着暖金色流光，振翅时会在古木与溪流间散落细密孢子微尘。',
    tint: 0xffc864,
    dustColor: 0xffe49a,
    scale: 0.85,
    trait: { label: '孢光涤尘+', desc: '暗雾净化效率 +35%', speedMul: 1.04, updraftMul: 1.15, sonarMul: 1.08, purifyMul: 1.35, dewBonus: 0, trailBonus: 0.06 },
    palette: {
      stops: ['#fff9e2', '#ffd26b', '#d48224', '#38461c', '#0e170a'],
      border: 'rgba(22,26,10,0.82)',
      veinDark: 'rgba(40,36,12,0.48)',
      veinGlow: 'rgba(255,235,165,0.78)',
      dotCore: 'rgba(255,248,210,1)',
      dotEdge: 'rgba(255,195,90,0)',
      bodyColor: '#222810',
      bodyGlow: '#ffd878',
    },
  },
  {
    id: 'abyss_jelly',
    name: '深海幻水母蝶',
    latin: 'Pelagia Velo',
    rarity: 2,
    wingspan: '6.6 cm',
    shape: 'glasswing',
    nativeRealm: 'biolum_ocean',
    realmLabel: '荧光深海',
    attractedBy: 'cyan',
    hint: '【荧光深海原生】在深海播撒【青蓝露 472nm】吸引',
    desc: '深海珊瑚间游弋的幻光水母化身，冰蓝色透明翅膜随着海水洋流波纹般律动。',
    tint: 0x2ce8ff,
    dustColor: 0x80f2ff,
    scale: 0.90,
    trait: { label: '深海潜流+', desc: '流光拖尾延展 +18% · 速度 +10%', speedMul: 1.10, updraftMul: 1.20, sonarMul: 1.0, purifyMul: 1.10, dewBonus: 0, trailBonus: 0.18 },
    palette: {
      stops: ['#e8fcff', '#45eaff', '#1688d4', '#082452', '#020b1f'],
      border: 'rgba(4,20,48,0.75)',
      veinDark: 'rgba(8,36,78,0.45)',
      veinGlow: 'rgba(180,248,255,0.84)',
      dotCore: 'rgba(235,253,255,1)',
      dotEdge: 'rgba(95,232,255,0)',
      bodyColor: '#072244',
      bodyGlow: '#66eeff',
    },
  },
  {
    id: 'coral_siren',
    name: '珊瑚海妖蝶',
    latin: 'Sirena Corallia',
    rarity: 3,
    wingspan: '7.8 cm',
    shape: 'swallowtail',
    nativeRealm: 'biolum_ocean',
    realmLabel: '荧光深海',
    attractedBy: 'violet',
    hint: '【荧光深海原生】在深海播撒【月光紫露 395nm】吸引',
    desc: '深海荧光水母群中罕见的堇紫燕尾蝶，翼尾如海葵触须般摇曳，在幽暗海沟点亮华丽紫红冷光。',
    tint: 0xd46bff,
    dustColor: 0xf09eff,
    scale: 1.00,
    trait: { label: '海妖余韵+', desc: '双翼虹彩光尾 +22% · 净化 +25%', speedMul: 1.08, updraftMul: 1.12, sonarMul: 1.15, purifyMul: 1.25, dewBonus: 0, trailBonus: 0.22 },
    palette: {
      stops: ['#ffe2ff', '#ea72ff', '#8f30f2', '#261466', '#060824'],
      border: 'rgba(12,6,38,0.86)',
      veinDark: 'rgba(30,8,64,0.52)',
      veinGlow: 'rgba(248,185,255,0.72)',
      dotCore: 'rgba(255,228,255,1)',
      dotEdge: 'rgba(218,125,255,0)',
      bodyColor: '#1b0b3d',
      bodyGlow: '#ef9eff',
    },
  },
  {
    id: 'stardust_swallow',
    name: '星砂燕尾蝶',
    latin: 'Astrum Papilio',
    rarity: 3,
    wingspan: '8.0 cm',
    shape: 'swallowtail',
    nativeRealm: 'starlit_ruins',
    realmLabel: '星河水晶谷',
    attractedBy: 'crystal',
    hint: '【星河水晶谷原生】在水晶谷播撒【冰晶露 420nm】吸引',
    desc: '诞生于星河水晶镜湖畔的修长燕尾蝶，翅面镶满银河碎钻般的星芒与冷靛紫渐变。',
    tint: 0x9aa8ff,
    dustColor: 0xd6deff,
    scale: 1.02,
    trait: { label: '星砂掠影+', desc: '极速巡航 +16% · 升流 +18%', speedMul: 1.16, updraftMul: 1.18, sonarMul: 1.10, purifyMul: 1.12, dewBonus: 0, trailBonus: 0.16 },
    palette: {
      stops: ['#ffffff', '#bac6ff', '#6274f5', '#2a1c6e', '#06081c'],
      border: 'rgba(6,8,28,0.88)',
      veinDark: 'rgba(18,22,64,0.55)',
      veinGlow: 'rgba(220,232,255,0.80)',
      dotCore: 'rgba(255,255,255,1)',
      dotEdge: 'rgba(170,190,255,0)',
      bodyColor: '#0e1338',
      bodyGlow: '#b8c6ff',
    },
  },
  {
    id: 'amber_vesper',
    name: '琥珀夕露蝶',
    latin: 'Aurum Vespera',
    rarity: 3,
    wingspan: '7.6 cm',
    shape: 'luna',
    nativeRealm: null,
    realmLabel: '全秘境',
    attractedBy: 'amber',
    hint: '播撒【琥珀金露 590nm】或混合青蓝与紫露吸引',
    desc: '罕见的暖光夜蝶，宛如被封存在松脂中的最后一道暮光，长尾轻掠叶面时释放温润金辉。',
    tint: 0xffbc4a,
    dustColor: 0xffd278,
    scale: 1.00,
    trait: { label: '琥珀丰盈+', desc: '获得星光露珠时额外 +1', speedMul: 1.05, updraftMul: 1.12, sonarMul: 1.15, purifyMul: 1.15, dewBonus: 1, trailBonus: 0.14 },
    palette: {
      stops: ['#fff4d6', '#ffbe47', '#e06b12', '#6b2206', '#1c0902'],
      border: 'rgba(32,12,2,0.88)',
      veinDark: 'rgba(54,18,4,0.58)',
      veinGlow: 'rgba(255,235,170,0.68)',
      dotCore: 'rgba(255,246,210,1)',
      dotEdge: 'rgba(255,180,75,0)',
      bodyColor: '#2c1404',
      bodyGlow: '#ffd070',
    },
  },
  {
    id: 'aurora_celestis',
    name: '极光星尘蝶',
    latin: 'Aurora Celestis',
    rarity: 4,
    wingspan: '8.4 cm',
    shape: 'swallowtail',
    nativeRealm: null,
    realmLabel: '全秘境（传说）',
    attractedBy: 'aurora',
    hint: '传说物种：播撒 ≥3 种光谱且 ≥5 颗露珠，或唤醒 6 处圣域时现身',
    desc: '传说中只在多光谱露珠共鸣时诞生的梦幻夜蝶，修长燕尾流淌青蓝、堇紫与金粉极光，振翅间星河随之倾斜。',
    tint: 0x9cf7ff,
    dustColor: 0xf4b6ff,
    scale: 1.12,
    trait: { label: '极光全能+', desc: '全属性增益 · 获星光露珠 +1 · 极速与大脉冲', speedMul: 1.18, updraftMul: 1.26, sonarMul: 1.32, purifyMul: 1.38, dewBonus: 1, trailBonus: 0.26 },
    palette: {
      stops: ['#ffffff', '#5ef2ff', '#b274ff', '#ff8cc8', '#140c2e'],
      border: 'rgba(18,10,44,0.82)',
      veinDark: 'rgba(28,12,56,0.50)',
      veinGlow: 'rgba(255,240,255,0.82)',
      dotCore: 'rgba(255,255,255,1)',
      dotEdge: 'rgba(220,180,255,0)',
      bodyColor: '#1a1238',
      bodyGlow: '#a8f8ff',
    },
  },
];

const CODEX_STORAGE_KEY = 'lumina_sanctuary_codex_v1';

/** Unified forest-wide spectral dew + 6-species nocturnal butterfly ecosystem. */
export class WildEcosystem {
  constructor(scene, world, audio, stardust, glowTex, callbacks = {}) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.stardust = stardust;
    this.glowTex = glowTex;
    this.callbacks = callbacks;

    this.group = new THREE.Group();
    scene.add(this.group);

    this.drops = [];
    this.butterflies = [];
    this.dropGeo = new THREE.SphereGeometry(1, 20, 14);

    // Pre-build textures, specimen previews & shared physical materials for all 12 species
    this.speciesArt = {};
    this.speciesWingMats = {};
    this._sharedBodyMat = new THREE.MeshStandardMaterial({
      color: 0x06162c,
      emissive: 0x1095c8,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    this._sharedAntMat = new THREE.MeshStandardMaterial({
      color: 0x0b223a,
      emissive: 0x35d8ff,
      emissiveIntensity: 0.42,
      roughness: 0.35,
    });
    for (const sp of SPECIES) {
      const art = makeVariantWingTexture(sp.palette, sp.shape || 'morpho');
      this.speciesArt[sp.id] = art;
      this.speciesWingMats[sp.id] = new THREE.MeshPhysicalMaterial({
        map: art.texture,
        emissiveMap: art.texture,
        emissive: sp.tint,
        emissiveIntensity: sp.rarity >= 3 ? 0.66 : 0.52,
        transparent: true,
        opacity: 1.0,
        alphaTest: 0.04,
        side: THREE.DoubleSide,
        roughness: 0.26,
        metalness: 0.14,
        iridescence: 0.90,
        iridescenceIOR: 1.46,
        iridescenceThicknessMinimum: 200,
        iridescenceThicknessMaximum: 540,
        clearcoat: 0.38,
        clearcoatRoughness: 0.22,
        depthWrite: true,
      });
    }

    // Pool of 2 reusable colored PointLights bound to closest butterflies
    this.lightPool = [];
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight(0x28e5ff, 0, 24, 1.5);
      this.group.add(pl);
      this.lightPool.push(pl);
    }

    this.spawnTimer = 1.4;
    this.codex = this._loadCodex();
    this._tmpDir = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();

    this._seedInitialWild();
  }

  _loadCodex() {
    let codex = {};
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(CODEX_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') codex = parsed;
        }
      }
    } catch (_) { /* ignore storage errors */ }
    if (!codex.morpho_cyan || codex.morpho_cyan.count <= 0) {
      codex.morpho_cyan = { count: 1, lastSeen: Date.now() };
    }
    return codex;
  }

  getSpeciesArt(speciesId) {
    const sp = SPECIES.find((s) => s.id === speciesId) || SPECIES[0];
    const art = this.speciesArt[sp.id];
    return {
      species: sp,
      texture: art ? art.texture : null,
      dataUrl: art ? art.dataUrl : '',
    };
  }

  _saveCodex() {
    try {
      localStorage.setItem(CODEX_STORAGE_KEY, JSON.stringify(this.codex));
    } catch (_) { /* ignore */ }
  }

  getCodexSnapshot() {
    return SPECIES.map((sp) => {
      const rec = this.codex[sp.id];
      return {
        ...sp,
        dataUrl: this.speciesArt[sp.id].dataUrl,
        discovered: Boolean(rec && rec.count > 0),
        count: rec ? rec.count : 0,
      };
    });
  }

  getUnlockedCount() {
    return SPECIES.reduce((acc, sp) => acc + (this.codex[sp.id] && this.codex[sp.id].count > 0 ? 1 : 0), 0);
  }

  _seedInitialWild() {
    const heroCenter = this.world.clusters[0].center;
    const realmId = this.world.activeRealmId || 'macro_leaf';
    const natives = SPECIES.filter((s) => s.nativeRealm === realmId);
    const core = SPECIES.filter((s) => !s.nativeRealm && s.id !== 'aurora_celestis');
    const first = natives[0] || core[0];
    const second = core[0];
    const third = natives[1] || core[1] || core[0];
    this._spawnButterfly(first, heroCenter.clone().add(new THREE.Vector3(-4.5, 3.8, -1.5)));
    this._spawnButterfly(second, heroCenter.clone().add(new THREE.Vector3(5.2, 4.4, 2.0)));
    if (this.world.clusters[1]) {
      this._spawnButterfly(third, this.world.clusters[1].center.clone().add(new THREE.Vector3(0, 3.6, 0)));
    }
  }

  _enforceDropCap() {
    while (this.drops.length > 32) {
      const oldest = this.drops.shift();
      this.stardust.burst(oldest.pos, 10, 2.8);
      this.group.remove(oldest.mesh);
      this.group.remove(oldest.halo);
      oldest.mat.dispose();
      oldest.haloMat.dispose();
    }
  }

  dropDewAt(worldPt, normal, spectrumId = 'cyan', hitObject = null) {
    const spec = SPECTRUM_MAP[spectrumId] || DEW_SPECTRA[0];
    const radius = 0.48 + Math.random() * 0.22;
    const mat = createDewMaterial(spec.color, spec.emissive, 1.22);
    const mesh = new THREE.Mesh(this.dropGeo, mat);
    const startPos = worldPt.clone().add(new THREE.Vector3(0, 3.2, 0));
    mesh.position.copy(startPos);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    mesh.scale.set(radius * 0.78, radius * 1.15, radius * 0.78);
    this.group.add(mesh);

    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color: spec.glow,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.copy(startPos);
    halo.scale.setScalar(radius * 3.4);
    this.group.add(halo);

    // Parametric macro-leaf rolling tracker (Macro Leaf signature geomorphic interaction)
    let roll = null;
    if (this.world.activeRealmId === 'macro_leaf' && hitObject && hitObject.userData && hitObject.userData.leafCfg && hitObject.userData.leafGroup) {
      const cfg = hitObject.userData.leafCfg;
      const leafGroup = hitObject.userData.leafGroup;
      const localPt = leafGroup.worldToLocal(worldPt.clone());
      const v = Math.max(0.08, Math.min(0.92, 0.5 - localPt.z / Math.max(1, cfg.length)));
      const w = Math.pow(Math.max(0.001, Math.sin(Math.PI * Math.pow(v, 0.78))), 0.85);
      const halfW = Math.max(0.25, cfg.width * 0.5 * w);
      const u = Math.max(-0.85, Math.min(0.85, localPt.x / halfW));
      if (v < 0.94) {
        roll = { cfg, group: leafGroup, u, v, speed: 0.045, active: true, hitIds: new Set(), dustTimer: 0 };
      }
    }

    const targetPos = worldPt.clone().addScaledVector(normal, radius * 0.42);
    const drop = {
      id: Math.random(),
      spectrumId: spec.id,
      spec,
      radius,
      surfacePt: worldPt.clone(),
      targetPos,
      pos: startPos.clone(),
      normal: normal.clone(),
      mesh,
      mat,
      halo,
      haloMat,
      roll,
      falling: true,
      vy: -2.6,
      jiggleAmp: 0,
      jiggleTime: 0,
      age: 0,
    };
    this.drops.push(drop);
    this._enforceDropCap();
  }

  _onDropLand(drop) {
    drop.falling = false;
    drop.pos.copy(drop.targetPos);
    drop.mesh.position.copy(drop.pos);
    drop.halo.position.copy(drop.pos).addScaledVector(drop.normal, drop.radius * 0.22);

    // Check coalescence with nearby settled custom drops
    let mergedTarget = null;
    let bestD = 1.45;
    for (const other of this.drops) {
      if (other === drop || other.falling) continue;
      const d = other.pos.distanceTo(drop.pos);
      if (d < bestD) {
        bestD = d;
        mergedTarget = other;
      }
    }

    if (mergedTarget) {
      const newRad = Math.min(1.36, Math.hypot(mergedTarget.radius, drop.radius * 0.68));
      mergedTarget.radius = newRad;
      mergedTarget.pos.copy(mergedTarget.surfacePt).addScaledVector(mergedTarget.normal, newRad * 0.42);
      mergedTarget.mesh.position.copy(mergedTarget.pos);
      mergedTarget.halo.position.copy(mergedTarget.pos).addScaledVector(mergedTarget.normal, newRad * 0.22);
      mergedTarget.halo.scale.setScalar(newRad * 3.6);
      mergedTarget.mat.emissive.lerp(new THREE.Color(drop.spec.emissive), 0.45);
      mergedTarget.haloMat.color.lerp(new THREE.Color(drop.spec.glow), 0.45);
      mergedTarget.spectrumId = drop.spectrumId;
      mergedTarget.spec = drop.spec;
      mergedTarget.jiggleAmp = 0.34;
      mergedTarget.jiggleTime = 0;

      const idx = this.drops.indexOf(drop);
      if (idx !== -1) this.drops.splice(idx, 1);
      this.group.remove(drop.mesh);
      this.group.remove(drop.halo);
      drop.mat.dispose();
      drop.haloMat.dispose();

      this.world.spawnCausticRing(mergedTarget.pos, mergedTarget.normal, newRad * 5.6, drop.spec.glow);
      this.stardust.burst(mergedTarget.pos, 22, 4.4);
      const sc = this.audio.scale;
      this.audio.chime(mergedTarget.pos, sc[drop.spec.noteIdx % sc.length], 0.95);
      setTimeout(() => this.audio.chime(mergedTarget.pos, sc[(drop.spec.noteIdx + 2) % sc.length], 0.65), 90);
    } else {
      drop.mesh.scale.set(drop.radius, drop.radius * 0.62, drop.radius);
      drop.jiggleAmp = 0.30;
      drop.jiggleTime = 0;
      this.world.spawnCausticRing(drop.pos, drop.normal, drop.radius * 5.2, drop.spec.glow);
      this.stardust.burst(drop.pos, 14, 3.6);
      const sc = this.audio.scale;
      this.audio.chime(drop.pos, sc[drop.spec.noteIdx % sc.length], 0.78);
    }
  }

  clearDew() {
    for (const d of this.drops) {
      this.stardust.burst(d.pos, 10, 3.0);
      this.group.remove(d.mesh);
      this.group.remove(d.halo);
      d.mat.dispose();
      d.haloMat.dispose();
    }
    this.drops.length = 0;
  }

  resetEcosystem() {
    this.clearDew();
    for (const b of this.butterflies) {
      this.group.remove(b.rig.group);
    }
    this.butterflies.length = 0;
    this._seedInitialWild();
  }

  onRealmChanged() {
    this.clearDew();
    const heroCenter = this.world.clusters[0].center;
    // Keep befriended escort butterflies; replace wild butterflies with current realm's natives
    const kept = [];
    for (let i = 0; i < this.butterflies.length; i++) {
      const b = this.butterflies[i];
      if (b.befriended) {
        const ang = (kept.length / Math.max(1, this.butterflies.length)) * Math.PI * 2;
        b.pos.set(heroCenter.x + Math.cos(ang) * 7, heroCenter.y + 4.5, heroCenter.z + Math.sin(ang) * 7);
        b.vel.set(0, 0, 0);
        kept.push(b);
      } else {
        this.group.remove(b.rig.group);
      }
    }
    this.butterflies = kept;
    this._seedInitialWild();
  }

  prewarmTextures(renderer) {
    if (!renderer || typeof renderer.initTexture !== 'function') return;
    for (const art of Object.values(this.speciesArt)) {
      if (art && art.texture) {
        try {
          renderer.initTexture(art.texture);
        } catch (_) { /* ignore species wing pre-upload errors */ }
      }
    }
  }

  _chooseSpecies() {
    const settled = this.drops.filter((d) => !d.falling);
    const counts = {};
    for (const d of settled) {
      counts[d.spectrumId] = (counts[d.spectrumId] || 0) + 1;
    }
    const distinctSpectra = Object.keys(counts).length;
    const activeRealm = this.world.activeRealmId || 'macro_leaf';

    // Legendary Aurora Celestis condition: >=3 spectra & >=5 custom drops OR >=6 awakened Sanctuary Clusters
    if ((distinctSpectra >= 3 && settled.length >= 5) || this.world.awakenedCount >= 6) {
      const unlocked = Boolean(this.codex['aurora_celestis'] && this.codex['aurora_celestis'].count > 0);
      if (Math.random() < (unlocked ? 0.22 : 0.58)) {
        return SPECIES.find((s) => s.id === 'aurora_celestis');
      }
    }

    const hasCyanAndViolet = (counts['cyan'] || 0) > 0 && (counts['violet'] || 0) > 0;
    const pool = [];
    for (const sp of SPECIES) {
      if (sp.id === 'aurora_celestis') continue;
      if (sp.nativeRealm && sp.nativeRealm !== activeRealm) continue;
      let w = 0.45; // subtle wild presence across the realm
      if (sp.nativeRealm === activeRealm) {
        w *= 3.2;
      }
      if (counts[sp.attractedBy]) {
        w += counts[sp.attractedBy] * (sp.nativeRealm === activeRealm ? 4.5 : 3.0);
      }
      if (sp.id === 'amber_vesper' && hasCyanAndViolet) {
        w += 2.2;
      }
      if (!this.codex[sp.id] || this.codex[sp.id].count === 0) {
        w *= 1.45;
      }
      pool.push({ sp, w });
    }
    const totalW = pool.reduce((a, x) => a + x.w, 0);
    let r = Math.random() * totalW;
    for (const item of pool) {
      r -= item.w;
      if (r <= 0) return item.sp;
    }
    return SPECIES[0];
  }

  _spawnButterfly(species = null, startPos = null) {
    const sp = species || this._chooseSpecies();
    const art = this.speciesArt[sp.id];
    const rig = createMorphoMesh(art.texture, sp.scale, 1.0, {
      wingMat: this.speciesWingMats[sp.id],
      bodyMat: this._sharedBodyMat,
      antMat: this._sharedAntMat,
    });

    // Spawn near a matching custom drop, or a sanctuary leaf cluster
    const matchingDrops = this.drops.filter((d) => !d.falling && d.spectrumId === sp.attractedBy);
    const anyDrops = this.drops.filter((d) => !d.falling);
    const targetDrop = matchingDrops.length > 0
      ? matchingDrops[Math.floor(Math.random() * matchingDrops.length)]
      : (anyDrops.length > 0 ? anyDrops[Math.floor(Math.random() * anyDrops.length)] : null);

    const anchorCluster = this.world.clusters[Math.floor(Math.random() * this.world.clusters.length)];
    const anchorPos = targetDrop ? targetDrop.pos : anchorCluster.center;

    const ang = Math.random() * Math.PI * 2;
    const pos = startPos || anchorPos.clone().add(new THREE.Vector3(Math.cos(ang) * 10, 3 + Math.random() * 5, Math.sin(ang) * 10));
    rig.group.position.copy(pos);
    this.group.add(rig.group);

    const b = {
      species: sp,
      rig,
      pos: rig.group.position,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, 1.0, (Math.random() - 0.5) * 4),
      phase: Math.random() * Math.PI * 2,
      freq: 2.5 + Math.random() * 1.0,
      glidePhase: Math.random() * 3.8,
      state: targetDrop ? 'approach' : 'orbit_leaf',
      stateTimer: 6.0 + Math.random() * 5.0,
      targetDrop,
      anchorCenter: anchorPos.clone(),
      perchOffset: new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.7, (Math.random() - 0.5) * 1.6),
      orbitAngle: Math.random() * Math.PI * 2,
      orbitRad: 4.5 + Math.random() * 7.5,
      orbitHeight: 1.5 + Math.random() * 4.5,
      orbitSpeed: (Math.random() < 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.45),
      befriended: false,
      celebrateTimer: 0,
    };
    this.butterflies.push(b);
    return b;
  }

  _recordButterfly(b) {
    const sp = b.species;
    const prev = this.codex[sp.id];
    const isNew = !prev || prev.count === 0;
    this.codex[sp.id] = { count: (prev ? prev.count : 0) + 1, lastSeen: Date.now() };
    this._saveCodex();

    b.befriended = true;
    b.celebrateTimer = 2.0;
    b.state = 'escort';
    this.stardust.burst(b.pos, 28, 5.2);
    this.world.spawnCausticRing(b.pos, new THREE.Vector3(0, 1, 0), 3.6, sp.dustColor);
    this.audio.discoverChime(isNew || sp.rarity >= 3);

    if (this.callbacks.onSpeciesRecorded) {
      this.callbacks.onSpeciesRecorded({ ...sp, dataUrl: this.speciesArt[sp.id].dataUrl }, isNew, this.getCodexSnapshot());
    }
  }

  resonatePulse(originPos, radius = 14.0) {
    for (const b of this.butterflies) {
      if (!b.befriended && b.pos.distanceTo(originPos) <= radius) {
        this._recordButterfly(b);
      }
    }
  }

  /** Hatch a hidden exploration cocoon: spawn & immediately record a native realm butterfly. */
  unlockSpeciesAt(preferredIds, worldPos) {
    const ids = Array.isArray(preferredIds) ? preferredIds : [preferredIds];
    let sp = null;
    for (const id of ids) {
      const cand = SPECIES.find((s) => s.id === id);
      if (cand && (!this.codex[cand.id] || this.codex[cand.id].count === 0)) {
        sp = cand;
        break;
      }
    }
    if (!sp) {
      sp = SPECIES.find((s) => ids.includes(s.id)) || SPECIES[0];
    }
    const b = this._spawnButterfly(sp, worldPos.clone().add(new THREE.Vector3(0, 0.9, 0)));
    this._recordButterfly(b);
    return sp;
  }

  update(dt, t, playerPos, nearestUnawakenedCluster, playerPerched = false) {
    // Update falling & jiggling custom drops across the forest
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.falling) {
        d.vy -= 24.0 * dt;
        d.pos.y += d.vy * dt;
        d.mesh.position.copy(d.pos);
        d.halo.position.copy(d.pos);
        if (d.pos.y <= d.targetPos.y) {
          this._onDropLand(d);
        }
        continue;
      }
      if (d.roll && d.roll.active) {
        const rInfo = d.roll;
        rInfo.speed = Math.min(0.16, rInfo.speed + 0.055 * dt);
        rInfo.v += rInfo.speed * dt;
        rInfo.u *= (1.0 - Math.min(0.5, dt * 0.38));

        const lp = leafSurfacePoint(rInfo.u, rInfo.v, rInfo.cfg, new THREE.Vector3());
        const ln = leafSurfaceNormal(rInfo.u, rInfo.v, rInfo.cfg, new THREE.Vector3());
        lp.applyMatrix4(rInfo.group.matrixWorld);
        ln.transformDirection(rInfo.group.matrixWorld).normalize();
        if (ln.y < 0) ln.negate();

        d.surfacePt.copy(lp);
        d.normal.copy(ln);
        d.pos.copy(lp).addScaledVector(ln, d.radius * 0.42);
        d.mesh.position.copy(d.pos);
        d.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ln);
        d.halo.position.copy(d.pos).addScaledVector(ln, d.radius * 0.22);

        rInfo.dustTimer -= dt;
        if (rInfo.dustTimer <= 0) {
          rInfo.dustTimer = 0.16;
          this.stardust.emit(d.pos, new THREE.Vector3(0, 0.45, 0), d.spec.glow, 0.85, 1);
        }

        // Cascade chime collisions with sanctuary dewdrops along leaf slope
        if (this.world && Array.isArray(this.world.allDrops)) {
          for (const sd of this.world.allDrops) {
            if (!rInfo.hitIds.has(sd.id) && sd.pos.distanceTo(d.pos) < 1.38) {
              rInfo.hitIds.add(sd.id);
              if (typeof this.world.awakenDrop === 'function') {
                this.world.awakenDrop(sd, this.audio, this.stardust);
              }
              const sc = this.audio.scale;
              this.audio.chime(d.pos, sc[(d.spec.noteIdx + rInfo.hitIds.size) % sc.length], 0.68);
            }
          }
        }
        // Cascade collision with neighboring settled drops
        for (const other of this.drops) {
          if (other !== d && !other.falling && !rInfo.hitIds.has(other.id) && other.pos.distanceTo(d.pos) < 1.25) {
            rInfo.hitIds.add(other.id);
            other.jiggleAmp = 0.28;
            other.jiggleTime = 0;
            this.world.spawnCausticRing(other.pos, other.normal, other.radius * 4.4, d.spec.glow);
            const sc = this.audio.scale;
            this.audio.chime(other.pos, sc[(other.spec.noteIdx + 2) % sc.length], 0.72);
          }
        }

        if (rInfo.v >= 0.96) {
          rInfo.active = false;
          this.stardust.burst(d.pos, 16, 3.6);
          this.world.spawnCausticRing(d.pos, d.normal, d.radius * 4.8, d.spec.glow);
          this.audio.plip(d.pos, 0.65);
          const sc = this.audio.scale;
          this.audio.chime(d.pos, sc[(d.spec.noteIdx + 4) % sc.length], 0.85);
        }
      }
      if (d.jiggleAmp > 0.002) {
        d.jiggleTime += dt;
        const decay = Math.exp(-d.jiggleTime * 6.0);
        const osc = Math.sin(d.jiggleTime * 34.0) * d.jiggleAmp * decay;
        d.mesh.scale.set(d.radius * (1 + osc), d.radius * 0.62 * (1 - osc * 0.8), d.radius * (1 + osc));
        if (decay < 0.01) {
          d.jiggleAmp = 0;
          d.mesh.scale.set(d.radius, d.radius * 0.62, d.radius);
        }
      }
      const pulse = 0.88 + 0.12 * Math.sin(t * 2.4 + d.id * 10.0);
      d.mat.emissiveIntensity = 1.18 * pulse;
      d.haloMat.opacity = 0.32 * pulse;
    }

    // Spawn wild butterflies based on dew & sanctuary awakenings
    const desiredCount = Math.min(16, 6 + Math.floor(this.drops.length / 3) + Math.min(4, this.world.awakenedCount));
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.butterflies.length < desiredCount) {
      this._spawnButterfly();
      this.spawnTimer = 1.6 + Math.random() * 1.4;
    }

    const finaleMode = this.world.awakenedCount >= this.world.totalClusters;

    for (let i = 0; i < this.butterflies.length; i++) {
      const b = this.butterflies[i];
      b.stateTimer -= dt;
      b.orbitAngle += b.orbitSpeed * dt;
      if (b.celebrateTimer > 0) b.celebrateTimer -= dt;

      // Proximity discovery in Butterfly POV!
      if (!b.befriended && b.pos.distanceTo(playerPos) <= 4.6) {
        this._recordButterfly(b);
      }

      if (finaleMode) {
        const hc = this.world.clusters[0].center;
        const r = 6.0 + (i % 5) * 2.8;
        const a = t * 0.75 + i * 0.55;
        this._tmpTarget.set(hc.x + Math.cos(a) * r, hc.y + 3.0 + Math.sin(t * 1.1 + i) * 4.0, hc.z + Math.sin(a) * r);
      } else if (b.befriended) {
        if (playerPerched) {
          // Hover intimately nearby when player rests on a leaf/petal
          const closeRad = 1.9 + (i % 3) * 0.55;
          const a = t * 0.55 + b.orbitAngle * 0.6 + i * 1.4;
          this._tmpTarget.set(
            playerPos.x + Math.cos(a) * closeRad,
            playerPos.y + 0.55 + Math.sin(t * 1.2 + i) * 0.45,
            playerPos.z + Math.sin(a) * closeRad,
          );
        } else if (nearestUnawakenedCluster && (i % 3 === 0) && Math.sin(t * 0.45 + i) > 0.30) {
          this._tmpDir.subVectors(nearestUnawakenedCluster.center, playerPos).normalize();
          const dCl = playerPos.distanceTo(nearestUnawakenedCluster.center);
          this._tmpTarget.copy(playerPos).addScaledVector(this._tmpDir, Math.max(4.5, Math.min(dCl - 2.0, 12.5)));
          this._tmpTarget.y += 1.6 + Math.sin(t * 1.8 + i) * 0.9;
        } else {
          this._tmpTarget.set(
            playerPos.x + Math.cos(b.orbitAngle) * b.orbitRad,
            playerPos.y + b.orbitHeight - 1.0 + Math.sin(t * 1.4 + i) * 1.2,
            playerPos.z + Math.sin(b.orbitAngle) * b.orbitRad,
          );
        }
      } else if (b.state === 'approach') {
        if (!b.targetDrop || !this.drops.includes(b.targetDrop) || b.targetDrop.falling) {
          b.state = 'orbit_leaf';
          b.stateTimer = 5.0;
        } else {
          this._tmpTarget.copy(b.targetDrop.pos).add(b.perchOffset);
          if (b.pos.distanceTo(this._tmpTarget) < 0.65) {
            b.state = 'perch';
            b.stateTimer = 4.2 + Math.random() * 3.5;
            b.vel.set(0, 0, 0);
          }
        }
      } else if (b.state === 'perch') {
        if (!b.targetDrop || !this.drops.includes(b.targetDrop)) {
          b.state = 'orbit_leaf';
          b.stateTimer = 4.5;
        } else {
          this._tmpTarget.copy(b.targetDrop.pos).add(b.perchOffset);
          b.pos.lerp(this._tmpTarget, Math.min(1, dt * 4.0));
          b.rig.group.rotation.order = 'YXZ';
          b.rig.group.rotation.set(0.18, -0.55 + Math.sin(t * 0.8 + i) * 0.08, 0.06);
          if (b.stateTimer <= 0) {
            b.state = 'orbit_leaf';
            b.stateTimer = 5.5 + Math.random() * 4.0;
            b.vel.set((Math.random() - 0.5) * 2.5, 2.5, (Math.random() - 0.5) * 2.5);
          }
        }
      } else {
        // orbit_leaf
        this._tmpTarget.set(
          b.anchorCenter.x + Math.cos(b.orbitAngle) * b.orbitRad,
          b.anchorCenter.y + b.orbitHeight + Math.sin(t * 1.3 + i) * 1.4,
          b.anchorCenter.z + Math.sin(b.orbitAngle) * b.orbitRad,
        );
        if (b.stateTimer <= 0) {
          const settled = this.drops.filter((d) => !d.falling && d.spectrumId === b.species.attractedBy);
          if (settled.length > 0 && Math.random() < 0.65) {
            b.targetDrop = settled[Math.floor(Math.random() * settled.length)];
            b.state = 'approach';
            b.stateTimer = 7.0;
          } else {
            b.stateTimer = 5.5;
          }
        }
      }

      if (b.state !== 'perch' || finaleMode || b.befriended) {
        this._tmpTarget.y = Math.max(-8.5, Math.min(32, this._tmpTarget.y));
        this._tmpDir.subVectors(this._tmpTarget, b.pos);
        const dist = this._tmpDir.length();
        if (dist > 0.05) {
          this._tmpDir.normalize();
          const desiredSpeed = Math.min(9.8, 2.8 + dist * 0.45);
          this._tmpDir.multiplyScalar(desiredSpeed);
          b.vel.lerp(this._tmpDir, Math.min(1, dt * 2.4));
        }
        b.pos.addScaledVector(b.vel, dt);

        const fBoost = b.celebrateTimer > 0 ? 1.45 : 1.0;
        b.glidePhase = ((b.glidePhase || 0) + dt) % 4.0;
        const wildGlide = (b.celebrateTimer <= 0 && b.glidePhase > 2.95)
          ? Math.sin(((b.glidePhase - 2.95) / 1.05) * Math.PI)
          : 0;
        b.phase += dt * Math.PI * 2 * b.freq * fBoost * (1.0 - wildGlide * 0.55);
        const wildLift = -Math.sin(b.phase - 0.5) * (1.0 - wildGlide);
        b.pos.y += wildLift * 0.016;

        const spd = b.vel.length();
        if (spd > 0.15) {
          const yaw = Math.atan2(-b.vel.x, -b.vel.z);
          const pitch = Math.asin(Math.max(-0.7, Math.min(0.7, b.vel.y / spd)));
          b.rig.group.rotation.order = 'YXZ';
          b.rig.group.rotation.set(pitch * 0.8 + wildLift * 0.07, yaw, Math.sin(t * 1.8 + i) * 0.22);
        }

        b.rig.setFlap(b.phase, 1.04, -0.40, wildGlide);

        if (Math.random() < (b.celebrateTimer > 0 ? 0.85 : 0.30)) {
          const [tL, tR] = b.rig.getWingTips();
          this.stardust.emit(tL, new THREE.Vector3(0, 0.35, 0), b.species.dustColor, 0.95, 1);
          this.stardust.emit(tR, new THREE.Vector3(0, 0.35, 0), b.species.dustColor, 0.95, 1);
        }
      } else {
        b.phase += dt * Math.PI * 2 * 0.55;
        b.rig.setFlap(b.phase, 0.72, 0.10, 0);
      }
    }

    // Bind 4 dynamic colored PointLights to the 4 closest butterflies to player
    const sorted = [...this.butterflies].sort(
      (a, b) => a.pos.distanceToSquared(playerPos) - b.pos.distanceToSquared(playerPos),
    );
    for (let k = 0; k < this.lightPool.length; k++) {
      const pl = this.lightPool[k];
      if (k < sorted.length) {
        const b = sorted[k];
        pl.position.copy(b.pos).add(new THREE.Vector3(0, 0.4, 0));
        pl.color.setHex(b.species.tint);
        const dist = b.pos.distanceTo(playerPos);
        const targetInt = Math.max(0.3, 2.2 - dist * 0.08);
        pl.intensity += (targetInt - pl.intensity) * Math.min(1, dt * 4.5);
      } else {
        pl.intensity += (0 - pl.intensity) * Math.min(1, dt * 4.5);
      }
    }
  }
}
