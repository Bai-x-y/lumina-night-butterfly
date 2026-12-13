import * as THREE from 'three';
import {
  buildCrystalClusterGeometry,
  buildOrganicLotusParts,
  buildSculptedMushroomParts,
  buildSeaAnemoneGeometry,
  buildStaghornCoralGeometry,
} from './procedural_assets.js';
import { displaceRockGeometry } from './realms.js';

export const EXPLORATION_STORAGE_KEY = 'lumina_exploration_v1';

export const REALM_EXPLORATION_DEFS = {
  macro_leaf: {
    realmName: '暗夜露叶林',
    instrument: 'kalimba',
    updraft: {
      id: 'updraft_macro_spores',
      name: '孢子上升气流',
      pos: [-24, 8.0, -14],
      yMin: -6.5,
      yMax: 23.5,
      radius: 5.2,
      lift: 15.2,
      swirl: 1.4,
      color: 0x4df2c6,
    },
    wonder: {
      id: 'wonder_macro_isle',
      realmId: 'macro_leaf',
      kind: 'wonder',
      name: '云端菌伞浮岛',
      subtitle: '漂浮在暗夜露叶上空的幽光菌落浮石与垂露微景',
      pos: [-26, 21.5, -18],
      radius: 10.0,
      color: 0x4ef5c8,
    },
    puzzle: {
      id: 'puzzle_macro_chime',
      realmId: 'macro_leaf',
      kind: 'puzzle',
      name: '露石三音共鸣阵',
      subtitle: '依序飞掠 Do · Mi · Sol 三根露晶音柱，唤醒金莲与上升风道',
      pos: [25, 4.0, -18],
      pillars: [
        [21, 1.5, -10],
        [28, 3.8, -18],
        [24, 6.2, -26],
      ],
      bloomPos: [25, 5.2, -18],
      bonusUpdraft: {
        pos: [25, 9.0, -18],
        yMin: -4.5,
        yMax: 24.5,
        radius: 4.8,
        lift: 14.8,
        swirl: 1.6,
        color: 0xffd278,
      },
      color: 0x52ebff,
    },
    viewpoint: {
      id: 'view_macro_ledge',
      realmId: 'macro_leaf',
      kind: 'viewpoint',
      name: '菌伞云顶观景台',
      subtitle: '栖息于浮空菌伞莲台之上，俯瞰整片巨叶露珠圣殿',
      pos: [-26, 23.4, -15.2],
      lookTarget: [0, 4.0, -22],
      color: 0x8ef9ff,
    },
    cocoon: {
      id: 'cocoon_macro_emerald',
      realmId: 'macro_leaf',
      kind: 'cocoon',
      name: '翠翼秘茧',
      subtitle: '悬垂在幽影叶冠下的霓光蝶茧，正孕育着原生夜蝶',
      pos: [14, -3.6, -32],
      speciesIds: ['emerald_glow', 'obsidian_velvet'],
      color: 0x5ef8b8,
    },
  },
  deep_forest: {
    realmName: '幽光古深林',
    instrument: 'sporeEcho',
    updraft: {
      id: 'updraft_forest_spire',
      name: '古树螺旋风道',
      pos: [-24, 8.0, -22],
      yMin: -8.5,
      yMax: 26.5,
      radius: 5.8,
      lift: 16.5,
      swirl: 3.1,
      color: 0x3ef0b4,
    },
    wonder: {
      id: 'wonder_forest_spire',
      realmId: 'deep_forest',
      kind: 'wonder',
      name: '中空母树螺旋光塔',
      subtitle: '飞入盘绕藤蔓的巨大中空古树心，乘螺旋气流直冲林冠天穹',
      pos: [-24, 15.0, -22],
      radius: 9.8,
      color: 0x4df5bd,
    },
    puzzle: {
      id: 'puzzle_forest_spore',
      realmId: 'deep_forest',
      kind: 'puzzle',
      name: '古林孢韵共鸣阵',
      subtitle: '按顺序轻触三座荧光孢子音柱，令林间秘花绽放',
      pos: [22, 3.2, -14],
      pillars: [
        [18, 0.5, -6],
        [26, 2.8, -14],
        [22, 5.4, -23],
      ],
      bloomPos: [22, 4.2, -14],
      bonusUpdraft: {
        pos: [22, 8.5, -14],
        yMin: -5.5,
        yMax: 24.5,
        radius: 4.8,
        lift: 14.8,
        swirl: 1.8,
        color: 0x7affc4,
      },
      color: 0x62f5c0,
    },
    viewpoint: {
      id: 'view_forest_crown',
      realmId: 'deep_forest',
      kind: 'viewpoint',
      name: '树冠天穹观景台',
      subtitle: '盘旋登顶古树螺旋光塔，远眺荧光深林与月下母树',
      pos: [-24, 25.2, -19.0],
      lookTarget: [0, 6.0, -34],
      color: 0x9cfce0,
    },
    cocoon: {
      id: 'cocoon_forest_luna',
      realmId: 'deep_forest',
      kind: 'cocoon',
      name: '月蛾隐茧',
      subtitle: '藏匿于古树盘根壁龛中的柔光丝茧',
      pos: [-14, -5.0, 2],
      speciesIds: ['moss_luna', 'spore_sylph'],
      color: 0x70ffcb,
    },
  },
  biolum_ocean: {
    realmName: '荧光深海',
    instrument: 'marimba',
    updraft: {
      id: 'updraft_ocean_vent',
      name: '深海气泡升流',
      pos: [-20, 11.5, -28],
      yMin: -1.5,
      yMax: 24.5,
      radius: 5.4,
      lift: 15.8,
      swirl: 2.0,
      color: 0x2ce8ff,
    },
    tunnelPoints: [
      [-26, -3.5, 6],
      [-28, -1.5, -12],
      [-20, 2.0, -28],
    ],
    wonder: {
      id: 'wonder_ocean_tunnel',
      realmId: 'biolum_ocean',
      kind: 'wonder',
      name: '荧光珊瑚穹顶隧道',
      subtitle: '穿行发光鹿角珊瑚编织的海底拱洞，随洋流直奔海沟升流',
      pos: [-26, -1.0, -12],
      radius: 9.8,
      color: 0x36ecff,
    },
    puzzle: {
      id: 'puzzle_ocean_bell',
      realmId: 'biolum_ocean',
      kind: 'puzzle',
      name: '深海铃珊瑚共鸣阵',
      subtitle: '依次唤醒三座海铃珊瑚音柱，绽放珠光海葵之花',
      pos: [24, 3.2, -16],
      pillars: [
        [20, 0.5, -8],
        [28, 3.2, -16],
        [23, 6.0, -25],
      ],
      bloomPos: [24, 4.4, -16],
      bonusUpdraft: {
        pos: [24, 8.8, -16],
        yMin: -5.5,
        yMax: 24.5,
        radius: 4.8,
        lift: 14.8,
        swirl: 1.9,
        color: 0x80f4ff,
      },
      color: 0x5aeaff,
    },
    viewpoint: {
      id: 'view_ocean_arch',
      realmId: 'biolum_ocean',
      kind: 'viewpoint',
      name: '蝠鲼海沟观景台',
      subtitle: '停落深海珊瑚高台之上，静候巨型幽光蝠鲼滑翔掠过',
      pos: [-20, 22.8, -26.2],
      lookTarget: [0, 10.0, -26],
      color: 0x9cf6ff,
    },
    cocoon: {
      id: 'cocoon_ocean_siren',
      realmId: 'biolum_ocean',
      kind: 'cocoon',
      name: '渊蝶秘茧',
      subtitle: '藏在珊瑚拱洞中段巨贝内的珍珠海丝蝶茧',
      pos: [-28, -3.6, -12],
      speciesIds: ['abyss_jelly', 'coral_siren'],
      color: 0xff8fe6,
    },
  },
  starlit_ruins: {
    realmName: '星河水晶谷',
    instrument: 'crystalHarp',
    updraft: {
      id: 'updraft_starlit_lift',
      name: '星光重力升流',
      pos: [-16, 12.0, -20],
      yMin: -2.0,
      yMax: 28.5,
      radius: 5.4,
      lift: 16.5,
      swirl: 2.3,
      color: 0x9aa8ff,
    },
    wonder: {
      id: 'wonder_starlit_orrery',
      realmId: 'starlit_ruins',
      kind: 'wonder',
      name: '星象仪核心圣殿',
      subtitle: '飞入高空旋转星象仪的黄金星环圣域，踏过浮空晶桥前往星屿',
      pos: [0, 26.5, -28],
      radius: 9.8,
      color: 0xb6baff,
    },
    puzzle: {
      id: 'puzzle_starlit_harp',
      realmId: 'starlit_ruins',
      kind: 'puzzle',
      name: '星晶竖琴共鸣阵',
      subtitle: '循着星弦飞过三座紫晶竖琴碑，唤醒星穹棱镜与风道',
      pos: [23, 4.2, -14],
      pillars: [
        [19, 1.5, -6],
        [27, 4.2, -14],
        [22, 7.2, -23],
      ],
      bloomPos: [23, 5.4, -14],
      bonusUpdraft: {
        pos: [23, 10.0, -14],
        yMin: -4.0,
        yMax: 27.5,
        radius: 4.8,
        lift: 15.2,
        swirl: 2.0,
        color: 0xd4b5ff,
      },
      color: 0xb49cff,
    },
    viewpoint: {
      id: 'view_starlit_isle',
      realmId: 'starlit_ruins',
      kind: 'viewpoint',
      name: '浮岛观星栖息台',
      subtitle: '栖息于高空浮岛星晶莲台，仰望巨型星象仪与月华光晕',
      pos: [-24, 26.0, -19.5],
      lookTarget: [0, 24.0, -28],
      color: 0xd9d4ff,
    },
    cocoon: {
      id: 'cocoon_starlit_swallow',
      realmId: 'starlit_ruins',
      kind: 'cocoon',
      name: '星穹幻茧',
      subtitle: '悬于浮空水晶峭壁下的璀璨星丝蝶茧',
      pos: [14, -4.2, -31],
      speciesIds: ['stardust_swallow', 'aurora_celestis'],
      color: 0xd7b8ff,
    },
  },
};

function makeUpdraftVisual(cfg, glowTex) {
  const g = new THREE.Group();
  g.position.set(cfg.pos[0], 0, cfg.pos[2]);

  const height = cfg.yMax - cfg.yMin;
  const radius = Math.max(2.2, cfg.radius * 0.62);
  const helices = [];

  for (let h = 0; h < 2; h++) {
    const pts = [];
    const segs = 28;
    const turns = 2.6;
    const phaseOff = h * Math.PI;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2 * turns + phaseOff;
      const r = radius * (0.78 + 0.22 * Math.sin(u * Math.PI));
      pts.push(new THREE.Vector3(Math.cos(a) * r, cfg.yMin + u * height, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.085, 5, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(tubeGeo, tubeMat);
    g.add(mesh);
    helices.push(mesh);
  }

  const baseRingMat = new THREE.MeshBasicMaterial({
    color: cfg.color,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(radius * 0.65, radius * 0.95, 32), baseRingMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = cfg.yMin + 0.3;
  g.add(baseRing);

  const moteCount = 32;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const a = (i / moteCount) * Math.PI * 2 * 3.0;
    const r = radius * (0.35 + ((i * 37) % 100) / 145.0);
    motePos[i * 3] = Math.cos(a) * r;
    motePos[i * 3 + 1] = cfg.yMin + (i / moteCount) * height;
    motePos[i * 3 + 2] = Math.sin(a) * r;
    motePhase[i] = i / moteCount;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: cfg.color,
    map: glowTex || null,
    size: 0.95,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  g.add(motes);

  return {
    group: g,
    cfg,
    helices,
    baseRing,
    baseRingMat,
    motes,
    motePos,
    motePhase,
    height,
    radius,
    active: cfg.initiallyActive !== false,
  };
}

function makeBeaconVisual(pos, color) {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);

  const pillarMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.62, 22, 10, 1, true), pillarMat);
  pillar.position.y = 10.5;
  g.add(pillar);

  const diamondMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), diamondMat);
  diamond.position.y = 3.2;
  g.add(diamond);

  return { group: g, pillarMat, diamond, diamondMat };
}

/**
 * ExplorationManager: 4-realm wonders, updraft currents, 3-pillar melodic puzzles,
 * scenic perch viewpoints, hidden butterfly cocoons, and Z-key 3D sonar pulse.
 */
export class ExplorationManager {
  constructor(scene, glowTex, callbacks = {}) {
    this.scene = scene;
    this.glowTex = glowTex;
    this.callbacks = callbacks;
    this.activeRealmId = 'macro_leaf';
    this.discovered = this._loadProgress();
    this.realms = {};

    // 3D Volumetric Sonar Wave Sphere (NaN-safe pow guard for scripts/audit.py)
    this.sonarMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      fog: false,
      uniforms: {
        uColor: { value: new THREE.Color(0x5ff0ff) },
        uOpacity: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(max(0.0001, 1.0 - ndv), 2.4);
          float a = clamp(rim * uOpacity, 0.0, 0.56);
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    this.sonarSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 24), this.sonarMat);
    this.sonarSphere.visible = false;
    this.sonarSphere.frustumCulled = false;
    scene.add(this.sonarSphere);

    this.sonarTimer = 0;
    this.sonarCooldown = 0;
    this.beaconRevealTimer = 0;
    this.breezeCooldown = 0;
    this._tmpVec = new THREE.Vector3();
    this._tmpWind = new THREE.Vector3();
    this._tunnelClosest = new THREE.Vector3();
  }

  _loadProgress() {
    const map = {};
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(EXPLORATION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            for (const [k, v] of Object.entries(parsed)) {
              if (v) map[k] = Number(v) || Date.now();
            }
          }
        }
      }
    } catch (_) { /* ignore storage errors */ }
    return map;
  }

  _saveProgress() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(EXPLORATION_STORAGE_KEY, JSON.stringify(this.discovered));
      }
    } catch (_) { /* ignore storage errors */ }
  }

  _markDiscovered(item) {
    if (!item || !item.id) return false;
    const isNew = !this.discovered[item.id];
    if (isNew) {
      this.discovered[item.id] = Date.now();
      this._saveProgress();
    }
    return isNew;
  }

  getAllMilestoneIds() {
    const ids = [];
    for (const def of Object.values(REALM_EXPLORATION_DEFS)) {
      ids.push(def.wonder.id, def.puzzle.id, def.viewpoint.id, def.cocoon.id);
    }
    return ids;
  }

  getCounts(realmId = this.activeRealmId) {
    const def = REALM_EXPLORATION_DEFS[realmId];
    const realmIds = def ? [def.wonder.id, def.puzzle.id, def.viewpoint.id, def.cocoon.id] : [];
    const allIds = this.getAllMilestoneIds();
    let realmFound = 0;
    for (const id of realmIds) {
      if (this.discovered[id]) realmFound++;
    }
    let totalFound = 0;
    for (const id of allIds) {
      if (this.discovered[id]) totalFound++;
    }
    return {
      realmFound,
      realmTotal: realmIds.length,
      totalFound,
      totalCount: allIds.length,
    };
  }

  _ensureRealmBuilt(realmId) {
    if (this.realms[realmId]) return this.realms[realmId];
    const def = REALM_EXPLORATION_DEFS[realmId] || REALM_EXPLORATION_DEFS.macro_leaf;
    const group = new THREE.Group();
    group.visible = realmId === this.activeRealmId;
    this.scene.add(group);

    const updrafts = [];
    const beacons = [];
    const animators = [];
    const pois = [];

    // 1. Primary Realm Updraft
    const mainUpdraft = makeUpdraftVisual(def.updraft, this.glowTex);
    group.add(mainUpdraft.group);
    updrafts.push(mainUpdraft);

    // 2. Realm-Exclusive Wonder (4 distinct vertical/spatial wonders)
    const wDef = def.wonder;
    const wonderGroup = new THREE.Group();
    group.add(wonderGroup);
    if (realmId === 'macro_leaf') {
      wonderGroup.position.set(wDef.pos[0], wDef.pos[1], wDef.pos[2]);
      const rockGeo = displaceRockGeometry(new THREE.IcosahedronGeometry(4.2, 2), 0.22, 1.5, 4.2);
      rockGeo.scale(1.35, 0.55, 1.25);
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x10242c,
        emissive: 0x0b343e,
        emissiveIntensity: 0.35,
        roughness: 0.85,
      });
      const crag = new THREE.Mesh(rockGeo, rockMat);
      crag.position.y = -0.8;
      wonderGroup.add(crag);

      const capMat = new THREE.MeshStandardMaterial({
        color: 0x1ee8c8,
        emissive: 0x129e88,
        emissiveIntensity: 0.65,
        roughness: 0.28,
        transparent: true,
        opacity: 0.88,
      });
      const gillMat = new THREE.MeshBasicMaterial({ color: 0x8effe8, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
      const stalkMat = new THREE.MeshStandardMaterial({ color: 0x183c44, emissive: 0x0e5e64, emissiveIntensity: 0.35, roughness: 0.6 });
      const mParts = buildSculptedMushroomParts(20);
      const specs = [
        [0, 0.4, -0.6, 5.2],
        [-2.8, 0.1, 1.2, 3.3],
        [2.9, 0.2, 0.8, 2.8],
      ];
      for (const [mx, my, mz, ms] of specs) {
        const mg = new THREE.Group();
        mg.position.set(mx, my, mz);
        mg.scale.setScalar(ms);
        mg.add(new THREE.Mesh(mParts.capGeo, capMat));
        mg.add(new THREE.Mesh(mParts.gillsGeo, gillMat));
        mg.add(new THREE.Mesh(mParts.stalkGeo, stalkMat));
        wonderGroup.add(mg);
      }

      const ringGeo = new THREE.TorusGeometry(6.8, 0.08, 8, 42);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x52ffe0,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(ringGeo, ringMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 1.6;
      wonderGroup.add(halo);
      animators.push((t) => {
        wonderGroup.position.y = wDef.pos[1] + Math.sin(t * 0.9) * 0.42;
        halo.rotation.z = t * 0.45;
      });
    } else if (realmId === 'deep_forest') {
      // Colossal hollow ancient tree-ring spire you can fly straight through vertically!
      wonderGroup.position.set(wDef.pos[0], 0, wDef.pos[2]);
      const barkMat = new THREE.MeshStandardMaterial({
        color: 0x13261f,
        emissive: 0x0b3b2c,
        emissiveIntensity: 0.42,
        roughness: 0.88,
      });
      const vineMat = new THREE.MeshBasicMaterial({
        color: 0x3ef0b4,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      for (let i = 0; i < 6; i++) {
        const y = -5.5 + i * 5.6;
        const rad = 6.2 - i * 0.28;
        const archRing = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.55, 8, 24), barkMat);
        archRing.rotation.x = Math.PI / 2;
        archRing.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.09;
        archRing.position.y = y;
        wonderGroup.add(archRing);
      }
      for (let r = 0; r < 6; r++) {
        const pts = [];
        const baseAng = (r / 6) * Math.PI * 2;
        for (let s = 0; s <= 18; s++) {
          const u = s / 18;
          const a = baseAng + u * Math.PI * 1.65;
          const rr = 6.3 - u * 1.4;
          pts.push(new THREE.Vector3(Math.cos(a) * rr, -7.0 + u * 31.0, Math.sin(a) * rr));
        }
        const vineCurve = new THREE.CatmullRomCurve3(pts);
        const vineMesh = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 28, 0.12, 5, false), vineMat);
        wonderGroup.add(vineMesh);
      }
      animators.push((t) => {
        vineMat.opacity = 0.52 + 0.16 * Math.sin(t * 2.2);
      });
    } else if (realmId === 'biolum_ocean') {
      // 7 curved bioluminescent coral archways forming an underwater speed corridor
      const curvePts = def.tunnelPoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const curve = new THREE.CatmullRomCurve3(curvePts);
      const archMat = new THREE.MeshStandardMaterial({
        color: 0x0c3452,
        emissive: 0x18c4e8,
        emissiveIntensity: 0.58,
        roughness: 0.45,
      });
      const coralGeo = buildStaghornCoralGeometry(17);
      const coralMat = new THREE.MeshStandardMaterial({
        color: 0xff6fd8,
        emissive: 0x45e8ff,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      });
      const arches = [];
      for (let i = 0; i < 7; i++) {
        const u = i / 6;
        const pt = curve.getPointAt(u);
        const tan = curve.getTangentAt(u).normalize();
        const aGroup = new THREE.Group();
        aGroup.position.copy(pt);
        aGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
        const torus = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.24, 8, 28, Math.PI * 1.45), archMat);
        torus.rotation.z = -Math.PI * 0.225;
        aGroup.add(torus);
        for (const side of [-1, 1]) {
          const c = new THREE.Mesh(coralGeo, coralMat);
          c.scale.setScalar(1.9);
          c.position.set(side * 4.1, -1.8, 0);
          c.rotation.z = side * -0.45;
          aGroup.add(c);
        }
        wonderGroup.add(aGroup);
        arches.push(aGroup);
      }
      const streamMat = new THREE.MeshBasicMaterial({
        color: 0x3ef0ff,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const guideTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.16, 6, false), streamMat);
      wonderGroup.add(guideTube);
      animators.push((t) => {
        streamMat.opacity = 0.22 + 0.12 * Math.sin(t * 3.0);
        arches.forEach((ag, idx) => {
          ag.children[0].rotation.z = -Math.PI * 0.225 + Math.sin(t * 1.4 + idx * 0.5) * 0.05;
        });
      });
    } else {
      // starlit_ruins: Celestial Orrery Inner Sanctum Halo + Floating Island + Crystal Stepping Bridge
      const vPos = def.viewpoint.pos;
      const isleGroup = new THREE.Group();
      isleGroup.position.set(vPos[0], vPos[1] - 1.5, vPos[2] - 2.5);
      const isleRock = displaceRockGeometry(new THREE.IcosahedronGeometry(4.4, 2), 0.24, 1.4, 9.7);
      isleRock.scale(1.4, 0.58, 1.3);
      const isleMat = new THREE.MeshStandardMaterial({
        color: 0x161838,
        emissive: 0x2c3480,
        emissiveIntensity: 0.45,
        roughness: 0.6,
      });
      isleGroup.add(new THREE.Mesh(isleRock, isleMat));
      const cGeo = buildCrystalClusterGeometry(23);
      const cMat = new THREE.MeshStandardMaterial({
        color: 0xb6baff,
        emissive: 0x6272ff,
        emissiveIntensity: 0.72,
        roughness: 0.15,
        metalness: 0.1,
      });
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        const cl = new THREE.Mesh(cGeo, cMat);
        cl.scale.setScalar(2.2);
        cl.position.set(Math.cos(a) * 3.8, 0.5, Math.sin(a) * 3.4);
        isleGroup.add(cl);
      }
      wonderGroup.add(isleGroup);

      // Sanctum golden-violet ring framing the Celestial Orrery core
      const coreRingMat = new THREE.MeshBasicMaterial({
        color: 0xd0c6ff,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const coreRing = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.12, 8, 48), coreRingMat);
      coreRing.position.set(wDef.pos[0], wDef.pos[1], wDef.pos[2]);
      wonderGroup.add(coreRing);

      // Levitating crystal stepping stones linking island to orrery
      const stepMat = new THREE.MeshStandardMaterial({
        color: 0x3b449e,
        emissive: 0x7c8cff,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      });
      const steps = [];
      for (let s = 1; s <= 5; s++) {
        const u = s / 6;
        const sp = new THREE.Vector3(vPos[0], vPos[1] - 0.5, vPos[2] - 2.5).lerp(
          new THREE.Vector3(wDef.pos[0], wDef.pos[1] - 1.0, wDef.pos[2]),
          u,
        );
        const stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), stepMat);
        stone.scale.set(1.2, 0.48, 1.2);
        stone.position.copy(sp);
        wonderGroup.add(stone);
        steps.push({ mesh: stone, baseY: sp.y, idx: s });
      }
      animators.push((t) => {
        coreRing.rotation.y = t * 0.45;
        coreRing.rotation.x = Math.sin(t * 0.5) * 0.28;
        for (const st of steps) {
          st.mesh.position.y = st.baseY + Math.sin(t * 1.4 + st.idx * 0.8) * 0.35;
          st.mesh.rotation.y = t * 0.6 + st.idx;
        }
      });
    }

    const wBeacon = makeBeaconVisual(wDef.pos, wDef.color);
    group.add(wBeacon.group);
    beacons.push({ ...wBeacon, id: wDef.id });
    pois.push({ ...wDef, vec: new THREE.Vector3(...wDef.pos) });

    // 3. Three-Pillar Sequential Resonance Puzzle + Blooming Sanctuary Flower + Bonus Updraft
    const pDef = def.puzzle;
    const pGroup = new THREE.Group();
    group.add(pGroup);
    const pCrystalGeo = buildCrystalClusterGeometry(pDef.pillars.length + realmId.length * 7);
    const pCurvePts = pDef.pillars.map((p) => new THREE.Vector3(p[0], p[1] + 2.2, p[2]));
    const linkMat = new THREE.MeshBasicMaterial({
      color: pDef.color,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const linkCurve = new THREE.CatmullRomCurve3(pCurvePts);
    pGroup.add(new THREE.Mesh(new THREE.TubeGeometry(linkCurve, 28, 0.055, 5, false), linkMat));

    const pillars = pDef.pillars.map((pt, idx) => {
      const pg = new THREE.Group();
      pg.position.set(pt[0], pt[1], pt[2]);

      const pedMat = new THREE.MeshStandardMaterial({
        color: 0x16243a,
        emissive: pDef.color,
        emissiveIntensity: 0.24,
        roughness: 0.42,
      });
      const crystal = new THREE.Mesh(pCrystalGeo, pedMat);
      crystal.scale.setScalar(1.9 + idx * 0.18);
      pg.add(crystal);

      const haloMat = new THREE.MeshBasicMaterial({
        color: pDef.color,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.08, 8, 28), haloMat);
      halo.position.y = 2.15;
      pg.add(halo);

      // Visual order pips (1, 2, or 3 orbiting luminous beads)
      for (let b = 0; b <= idx; b++) {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.15, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xffffff }),
        );
        const oa = (b / (idx + 1)) * Math.PI * 2;
        orb.position.set(Math.cos(oa) * 1.55, 2.15, Math.sin(oa) * 1.55);
        halo.add(orb);
      }

      pGroup.add(pg);
      return {
        idx,
        group: pg,
        pos: new THREE.Vector3(pt[0], pt[1] + 1.8, pt[2]),
        pedMat,
        halo,
        haloMat,
        lit: Boolean(this.discovered[pDef.id]),
        cooldown: 0,
      };
    });

    // Blooming flower reward at puzzle center
    const bloomParts = buildOrganicLotusParts();
    const bloomGroup = new THREE.Group();
    bloomGroup.position.set(pDef.bloomPos[0], pDef.bloomPos[1], pDef.bloomPos[2]);
    const isSolvedInitially = Boolean(this.discovered[pDef.id]);
    bloomGroup.scale.setScalar(isSolvedInitially ? 1.45 : 0.25);
    const bloomMat = new THREE.MeshStandardMaterial({
      color: pDef.color,
      emissive: 0xffd578,
      emissiveIntensity: isSolvedInitially ? 0.85 : 0.25,
      roughness: 0.22,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff5c0 });
    if (realmId === 'biolum_ocean') {
      const anemone = new THREE.Mesh(buildSeaAnemoneGeometry(31), bloomMat);
      anemone.scale.setScalar(2.6);
      bloomGroup.add(anemone);
    } else {
      bloomGroup.add(new THREE.Mesh(bloomParts.padGeo, bloomMat));
      bloomGroup.add(new THREE.Mesh(bloomParts.petalsGeo, bloomMat));
      bloomGroup.add(new THREE.Mesh(bloomParts.coreGeo, coreMat));
    }
    pGroup.add(bloomGroup);

    const bonusUpdraft = makeUpdraftVisual({
      ...pDef.bonusUpdraft,
      initiallyActive: isSolvedInitially,
    }, this.glowTex);
    bonusUpdraft.group.visible = isSolvedInitially;
    group.add(bonusUpdraft.group);
    updrafts.push(bonusUpdraft);

    const pBeacon = makeBeaconVisual(pDef.pos, pDef.color);
    group.add(pBeacon.group);
    beacons.push({ ...pBeacon, id: pDef.id });
    pois.push({ ...pDef, vec: new THREE.Vector3(...pDef.pos) });

    // 4. Scenic Perch Viewpoint Lotus Dais
    const vDef = def.viewpoint;
    const lotusParts = buildOrganicLotusParts();
    const vpGroup = new THREE.Group();
    vpGroup.position.set(vDef.pos[0], vDef.pos[1] - 0.35, vDef.pos[2]);
    vpGroup.scale.setScalar(0.75);
    const vpMat = new THREE.MeshStandardMaterial({
      color: 0x16445e,
      emissive: vDef.color,
      emissiveIntensity: 0.58,
      roughness: 0.28,
      side: THREE.DoubleSide,
    });
    vpGroup.add(new THREE.Mesh(lotusParts.padGeo, vpMat));
    vpGroup.add(new THREE.Mesh(lotusParts.petalsGeo, vpMat));
    vpGroup.add(new THREE.Mesh(lotusParts.coreGeo, new THREE.MeshBasicMaterial({ color: 0xffffff })));
    const vpRing = new THREE.Mesh(
      new THREE.RingGeometry(2.3, 2.55, 32),
      new THREE.MeshBasicMaterial({
        color: vDef.color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    vpRing.rotation.x = -Math.PI / 2;
    vpRing.position.y = 0.12;
    vpGroup.add(vpRing);
    group.add(vpGroup);

    const vBeacon = makeBeaconVisual(vDef.pos, vDef.color);
    group.add(vBeacon.group);
    beacons.push({ ...vBeacon, id: vDef.id });
    pois.push({ ...vDef, vec: new THREE.Vector3(...vDef.pos) });

    const viewpoint = {
      ...vDef,
      perchPos: new THREE.Vector3(vDef.pos[0], vDef.pos[1] + 0.38, vDef.pos[2]),
      lookTargetVec: new THREE.Vector3(...vDef.lookTarget),
      group: vpGroup,
      ring: vpRing,
    };

    // 5. Hidden Rare Butterfly Cocoon
    const cDef = def.cocoon;
    const cGroup = new THREE.Group();
    cGroup.position.set(cDef.pos[0], cDef.pos[1], cDef.pos[2]);
    const isHatchedInit = Boolean(this.discovered[cDef.id]);
    const cocoonMat = new THREE.MeshStandardMaterial({
      color: cDef.color,
      emissive: cDef.color,
      emissiveIntensity: isHatchedInit ? 0.22 : 0.85,
      roughness: 0.2,
      transparent: true,
      opacity: isHatchedInit ? 0.38 : 0.88,
    });
    const chrysalis = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), cocoonMat);
    chrysalis.scale.set(0.75, 1.45, 0.75);
    cGroup.add(chrysalis);

    const silkMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: isHatchedInit ? 0.25 : 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let r = 0; r < 2; r++) {
      const silk = new THREE.Mesh(new THREE.TorusGeometry(0.88 + r * 0.24, 0.045, 6, 28), silkMat);
      silk.rotation.set(r === 0 ? 0.65 : -0.75, r * 0.8, 0.4);
      cGroup.add(silk);
    }
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.9, 0),
      new THREE.Vector3(0.08, 1.8, -0.05),
      new THREE.Vector3(0, 2.8, 0),
    ]);
    cGroup.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.045, 5, false), silkMat));
    group.add(cGroup);

    const cBeacon = makeBeaconVisual(cDef.pos, cDef.color);
    group.add(cBeacon.group);
    beacons.push({ ...cBeacon, id: cDef.id });
    pois.push({ ...cDef, vec: new THREE.Vector3(...cDef.pos) });

    animators.push((t) => {
      cGroup.rotation.z = Math.sin(t * 1.4) * 0.08;
      chrysalis.scale.y = 1.45 + Math.sin(t * 3.1) * 0.06;
      vpRing.rotation.z = t * 0.35;
    });

    // Coral tunnel curve precompute for ocean realm
    const tunnelCurve = def.tunnelPoints
      ? new THREE.CatmullRomCurve3(def.tunnelPoints.map((p) => new THREE.Vector3(p[0], p[1], p[2])))
      : null;

    const entry = {
      realmId,
      def,
      group,
      updrafts,
      beacons,
      animators,
      pois,
      tunnelCurve,
      wonder: {
        ...wDef,
        vec: new THREE.Vector3(...wDef.pos),
      },
      puzzle: {
        ...pDef,
        vec: new THREE.Vector3(...pDef.pos),
        pillars,
        nextExpectedIdx: isSolvedInitially ? 3 : 0,
        comboTimer: 0,
        solved: isSolvedInitially,
        bloomGroup,
        bloomMat,
        bonusUpdraft,
        orderToastCooldown: 0,
      },
      viewpoint,
      cocoon: {
        ...cDef,
        vec: new THREE.Vector3(...cDef.pos),
        group: cGroup,
        cocoonMat,
        silkMat,
        hatched: isHatchedInit,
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
    this.beaconRevealTimer = 0;
  }

  triggerSonar(originPos, audio, stardust) {
    const entry = this._ensureRealmBuilt(this.activeRealmId);
    this.sonarTimer = 2.2;
    this.sonarCooldown = 1.2;
    this.beaconRevealTimer = 10.0;
    this.sonarSphere.visible = true;
    this.sonarSphere.position.copy(originPos);
    this.sonarSphere.scale.setScalar(2.0);
    this.sonarMat.uniforms.uColor.value.setHex(0x66f4ff);
    this.sonarMat.uniforms.uOpacity.value = 0.52;

    if (audio) {
      audio.pulse();
      const inst = entry.def.instrument || 'kalimba';
      if (typeof audio.playInstrument === 'function') {
        audio.playInstrument(inst, originPos, 0, { vel: 0.72, delay: 0.02 });
        audio.playInstrument(inst, originPos, 2, { vel: 0.65, delay: 0.14 });
        audio.playInstrument(inst, originPos, 4, { vel: 0.70, delay: 0.28 });
      }
    }
    if (stardust) {
      stardust.burst(originPos, 26, 6.2);
    }
    const counts = this.getCounts(this.activeRealmId);
    const nearest = this.getGuidanceTarget(originPos, true);
    return { ...counts, nearest };
  }

  getNearestViewpoint(playerPos, maxDist = 6.8) {
    const entry = this.realms[this.activeRealmId];
    if (!entry || !entry.viewpoint) return null;
    const dist = playerPos.distanceTo(entry.viewpoint.perchPos);
    if (dist > maxDist) return null;
    return {
      ...entry.viewpoint,
      dist,
    };
  }

  activateViewpoint(vp, audio, stardust, world) {
    if (!vp) return null;
    const isNew = this._markDiscovered(vp);
    if (stardust) stardust.burst(vp.perchPos, 28, 5.2);
    if (world && typeof world.spawnCausticRing === 'function') {
      world.spawnCausticRing(vp.perchPos, new THREE.Vector3(0, 1, 0), 4.6, vp.color);
    }
    const inst = (REALM_EXPLORATION_DEFS[this.activeRealmId] || {}).instrument || 'kalimba';
    if (audio && typeof audio.playInstrument === 'function') {
      audio.playInstrument(inst, vp.perchPos, 0, { vel: 0.8 });
      audio.playInstrument(inst, vp.perchPos, 2, { vel: 0.76, delay: 0.16 });
      audio.playInstrument(inst, vp.perchPos, 4, { vel: 0.85, delay: 0.32 });
    }
    return {
      isNew,
      name: vp.name,
      subtitle: vp.subtitle,
      perchPos: vp.perchPos,
      lookTarget: vp.lookTargetVec,
    };
  }

  getGuidanceTarget(playerPos, forceInclude = false) {
    const entry = this.realms[this.activeRealmId];
    if (!entry) return null;
    let best = null;
    let bestD2 = Infinity;
    for (const poi of entry.pois) {
      if (this.discovered[poi.id]) continue;
      const d2 = playerPos.distanceToSquared(poi.vec);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = poi;
      }
    }
    if (!best) return null;
    const dist = Math.sqrt(bestD2);
    if (!forceInclude && this.beaconRevealTimer <= 0 && dist > 38.0) {
      return null;
    }
    return {
      id: best.id,
      kind: best.kind,
      label: best.name,
      pos: best.vec,
      dist,
    };
  }

  resonateNear(originPos, radius = 9.5, audio, stardust, world) {
    const entry = this.realms[this.activeRealmId];
    if (!entry) return [];
    const events = [];
    const coc = entry.cocoon;
    if (!coc.hatched && coc.vec.distanceTo(originPos) <= radius) {
      this._hatchCocoon(entry, audio, stardust, world, events);
    }
    return events;
  }

  _hatchCocoon(entry, audio, stardust, world, events) {
    const coc = entry.cocoon;
    coc.hatched = true;
    const isNew = this._markDiscovered(coc);
    coc.cocoonMat.emissiveIntensity = 0.22;
    coc.cocoonMat.opacity = 0.38;
    coc.silkMat.opacity = 0.25;
    if (stardust) stardust.burst(coc.vec, 34, 6.0);
    if (world && typeof world.spawnCausticRing === 'function') {
      world.spawnCausticRing(coc.vec, new THREE.Vector3(0, 1, 0), 4.8, coc.color);
    }
    if (audio && typeof audio.discoverChime === 'function') {
      audio.discoverChime(true);
    }
    let spawnedSp = null;
    if (this.callbacks && typeof this.callbacks.onCocoonHatched === 'function') {
      spawnedSp = this.callbacks.onCocoonHatched(coc.speciesIds, coc.vec.clone(), coc);
    }
    const counts = this.getCounts(entry.realmId);
    const spName = spawnedSp && spawnedSp.name ? ` · 唤醒「${spawnedSp.name}」` : '';
    events.push({
      type: 'cocoon',
      isNew,
      message: `✦ 秘茧破光 · 发现「${coc.name}」${spName} (${counts.realmFound}/4)`,
    });
    if (counts.realmFound === counts.realmTotal && isNew) {
      events.push({
        type: 'realm_complete',
        message: `🏆 ${entry.def.realmName} 隐藏探索全数点亮 (4/4)！`,
      });
    }
  }

  update(dt, t, playerPos, playerVel, opts = {}) {
    const entry = this._ensureRealmBuilt(this.activeRealmId);
    const audio = opts.audio || null;
    const stardust = opts.stardust || null;
    const world = opts.world || null;

    if (this.sonarCooldown > 0) this.sonarCooldown -= dt;
    if (this.beaconRevealTimer > 0) this.beaconRevealTimer = Math.max(0, this.beaconRevealTimer - dt);
    if (this.breezeCooldown > 0) this.breezeCooldown -= dt;

    if (this.sonarTimer > 0) {
      this.sonarTimer = Math.max(0, this.sonarTimer - dt);
      const u = 1.0 - this.sonarTimer / 2.2;
      const rad = 2.0 + 90.0 * (1.0 - Math.pow(1.0 - u, 1.8));
      this.sonarSphere.scale.setScalar(rad);
      this.sonarMat.uniforms.uOpacity.value = 0.52 * Math.pow(1.0 - u, 1.45);
      if (this.sonarTimer <= 0) this.sonarSphere.visible = false;
    }

    // Animate scenery elements
    for (const anim of entry.animators) {
      anim(t);
    }

    // Animate beacon pillars based on discovery state & sonar reveal
    for (const b of entry.beacons) {
      const found = Boolean(this.discovered[b.id]);
      if (found) {
        b.pillarMat.opacity = 0.0;
        b.diamondMat.opacity = 0.14;
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
        const revealBoost = this.beaconRevealTimer > 0 ? Math.min(1, this.beaconRevealTimer * 0.25) : 0;
        b.pillarMat.opacity = 0.07 + 0.44 * revealBoost * (0.75 + 0.25 * pulse);
        b.diamondMat.opacity = 0.45 + 0.45 * revealBoost;
      }
      b.diamond.rotation.y = t * 1.6;
      b.diamond.position.y = 3.2 + Math.sin(t * 2.2) * 0.35;
    }

    // Animate puzzle crystals & blooming flower growth
    const pz = entry.puzzle;
    if (pz.orderToastCooldown > 0) pz.orderToastCooldown -= dt;
    if (pz.comboTimer > 0 && !pz.solved) {
      pz.comboTimer -= dt;
      if (pz.comboTimer <= 0) {
        pz.nextExpectedIdx = 0;
        for (const p of pz.pillars) {
          p.lit = false;
          p.pedMat.emissiveIntensity = 0.24;
        }
      }
    }
    for (const pil of pz.pillars) {
      if (pil.cooldown > 0) pil.cooldown -= dt;
      pil.halo.rotation.y = t * (pil.lit ? 2.4 : 0.75);
      pil.halo.rotation.x = Math.sin(t * 1.1 + pil.idx) * 0.28;
      if (pil.idx === pz.nextExpectedIdx && !pz.solved) {
        pil.haloMat.opacity = 0.52 + 0.36 * Math.sin(t * 5.2);
      } else {
        pil.haloMat.opacity = pil.lit ? 0.85 : 0.28;
      }
    }
    const targetBloomScale = pz.solved ? 1.45 : 0.25;
    const curS = pz.bloomGroup.scale.x;
    if (Math.abs(curS - targetBloomScale) > 0.005) {
      pz.bloomGroup.scale.setScalar(curS + (targetBloomScale - curS) * Math.min(1, dt * 3.5));
    }

    // Animate updraft columns + compute wind acceleration for flying butterfly
    this._tmpWind.set(0, 0, 0);
    let inUpdraft = false;

    for (const up of entry.updrafts) {
      if (!up.active) continue;
      for (let h = 0; h < up.helices.length; h++) {
        up.helices[h].rotation.y = t * (0.9 + (up.cfg.swirl || 1.2) * 0.35) * (h === 0 ? 1 : -1);
      }
      up.baseRing.scale.setScalar(0.92 + 0.08 * Math.sin(t * 2.4));

      for (let i = 0; i < up.motePhase.length; i++) {
        up.motePhase[i] = (up.motePhase[i] + dt * 0.36) % 1.0;
        up.motePos[i * 3 + 1] = up.cfg.yMin + up.motePhase[i] * up.height;
      }
      up.motes.geometry.attributes.position.needsUpdate = true;

      if (opts.playing && !opts.perched && !opts.autopilotActive && !opts.surfing) {
        const dx = playerPos.x - up.cfg.pos[0];
        const dz = playerPos.z - up.cfg.pos[2];
        const distXZ = Math.hypot(dx, dz);
        if (distXZ <= up.cfg.radius && playerPos.y >= up.cfg.yMin - 1.5 && playerPos.y <= up.cfg.yMax + 1.0) {
          const radialFalloff = 1.0 - Math.pow(distXZ / up.cfg.radius, 1.8) * 0.55;
          this._tmpWind.y += up.cfg.lift * radialFalloff;
          // Gentle centering swirl around column center
          if (distXZ > 0.4) {
            const swirlStr = up.cfg.swirl || 1.4;
            this._tmpWind.x += (-dz / distXZ) * swirlStr - (dx / distXZ) * 1.4;
            this._tmpWind.z += (dx / distXZ) * swirlStr - (dz / distXZ) * 1.4;
          }
          inUpdraft = true;
        }
      }
    }

    // Biolum ocean Coral Arch Tunnel water-jet current
    if (entry.tunnelCurve && opts.playing && !opts.perched && !opts.autopilotActive && !opts.surfing) {
      let bestD2 = Infinity;
      let bestU = 0;
      for (let s = 0; s <= 12; s++) {
        const u = s / 12;
        entry.tunnelCurve.getPointAt(u, this._tunnelClosest);
        const d2 = playerPos.distanceToSquared(this._tunnelClosest);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestU = u;
        }
      }
      if (bestD2 <= 5.4 * 5.4) {
        const tan = entry.tunnelCurve.getTangentAt(bestU).normalize();
        this._tmpWind.addScaledVector(tan, 11.5);
        inUpdraft = true;
      }
    }

    if (inUpdraft) {
      if (this.breezeCooldown <= 0 && audio && typeof audio.swipeBreeze === 'function') {
        audio.swipeBreeze(0.36);
        this.breezeCooldown = 1.8;
      }
      if (stardust && Math.random() < 0.45) {
        stardust.emit(
          playerPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, -0.4, (Math.random() - 0.5) * 1.4)),
          new THREE.Vector3(0, 3.8, 0),
          entry.def.updraft.color,
          0.9,
          1,
        );
      }
    }

    const events = [];
    if (opts.playing) {
      // Check Wonder discovery
      const won = entry.wonder;
      if (!this.discovered[won.id] && playerPos.distanceTo(won.vec) <= won.radius) {
        const isNew = this._markDiscovered(won);
        if (stardust) stardust.burst(won.vec, 32, 6.4);
        if (world && typeof world.spawnCausticRing === 'function') {
          world.spawnCausticRing(won.vec, new THREE.Vector3(0, 1, 0), 6.2, won.color);
        }
        if (audio && typeof audio.playInstrument === 'function') {
          const inst = entry.def.instrument || 'kalimba';
          audio.playInstrument(inst, won.vec, 0, { vel: 0.85 });
          audio.playInstrument(inst, won.vec, 2, { vel: 0.82, delay: 0.14 });
          audio.playInstrument(inst, won.vec, 4, { vel: 0.90, delay: 0.28 });
        }
        const counts = this.getCounts(entry.realmId);
        events.push({
          type: 'wonder',
          isNew,
          message: `✦ 奇观巡礼 · 发现「${won.name}」 (${counts.realmFound}/4)`,
        });
        if (counts.realmFound === counts.realmTotal && isNew) {
          events.push({
            type: 'realm_complete',
            message: `🏆 ${entry.def.realmName} 隐藏探索全数点亮 (4/4)！`,
          });
        }
      }

      // Check 3-Pillar Melodic Resonance Puzzle
      if (!pz.solved) {
        for (const pil of pz.pillars) {
          if (pil.cooldown > 0) continue;
          if (playerPos.distanceTo(pil.pos) <= 4.2) {
            const inst = entry.def.instrument || 'kalimba';
            if (pil.idx === pz.nextExpectedIdx) {
              pil.cooldown = 1.2;
              pil.lit = true;
              pil.pedMat.emissiveIntensity = 1.15;
              pz.nextExpectedIdx++;
              pz.comboTimer = 18.0;
              if (stardust) stardust.burst(pil.pos, 20, 4.4);
              if (audio && typeof audio.playInstrument === 'function') {
                audio.playInstrument(inst, pil.pos, pil.idx * 2, { vel: 0.88 });
              }
              if (pz.nextExpectedIdx >= 3) {
                pz.solved = true;
                pz.bonusUpdraft.active = true;
                pz.bonusUpdraft.group.visible = true;
                pz.bloomMat.emissiveIntensity = 0.95;
                const isNew = this._markDiscovered(pz);
                if (stardust) stardust.burst(pz.vec, 38, 7.0);
                if (world && typeof world.spawnCausticRing === 'function') {
                  world.spawnCausticRing(pz.vec, new THREE.Vector3(0, 1, 0), 6.5, pz.color);
                }
                if (audio && typeof audio.discoverChime === 'function') {
                  audio.discoverChime(true);
                }
                const counts = this.getCounts(entry.realmId);
                events.push({
                  type: 'puzzle',
                  isNew,
                  message: `♪ 三音共鸣成功 ·「${pz.name}」绽放并解锁金色上升风道 (${counts.realmFound}/4)`,
                });
                if (counts.realmFound === counts.realmTotal && isNew) {
                  events.push({
                    type: 'realm_complete',
                    message: `🏆 ${entry.def.realmName} 隐藏探索全数点亮 (4/4)！`,
                  });
                }
              } else {
                events.push({
                  type: 'puzzle_step',
                  message: `♪ 已点亮第 ${pil.idx + 1}/3 音柱 · 循光丝继续飞向下一柱`,
                });
              }
            } else if (!pil.lit && pz.orderToastCooldown <= 0) {
              pz.orderToastCooldown = 2.6;
              if (audio && typeof audio.playInstrument === 'function') {
                audio.playInstrument(inst, pil.pos, 0, { vel: 0.35 });
              }
              events.push({
                type: 'puzzle_hint',
                message: `需按光丝顺序共鸣 · 请先飞掠第 ${pz.nextExpectedIdx + 1} 根音柱`,
              });
            }
          }
        }
      }

      // Check Hidden Butterfly Cocoon
      const coc = entry.cocoon;
      if (!coc.hatched && playerPos.distanceTo(coc.vec) <= 4.4) {
        this._hatchCocoon(entry, audio, stardust, world, events);
      }
    }

    const nearViewpoint = opts.playing && !opts.perched ? this.getNearestViewpoint(playerPos, 6.8) : null;

    return {
      windAccel: this._tmpWind,
      inUpdraft,
      nearViewpoint,
      events,
    };
  }

  clearTransient() {
    this.sonarTimer = 0;
    this.sonarSphere.visible = false;
    this.beaconRevealTimer = 0;
  }
}
