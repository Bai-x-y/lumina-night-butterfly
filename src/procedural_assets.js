import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function makeRng(seed) {
  let a = (seed | 0) + 1337;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function safeMergeGeometries(list, includeColor = false) {
  const prepped = [];
  for (const raw of list) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.position || g.attributes.position.count === 0) continue;
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (includeColor && !g.attributes.color) {
      const count = g.attributes.position.count;
      const col = new Float32Array(count * 3);
      col.fill(1.0);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key === 'position' || key === 'normal' || key === 'uv' || (includeColor && key === 'color')) continue;
      g.deleteAttribute(key);
    }
    prepped.push(g);
  }
  if (prepped.length === 0) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  const merged = mergeGeometries(prepped, false);
  for (const g of prepped) g.dispose();
  if (!merged) {
    throw new Error('safeMergeGeometries failed to merge geometries');
  }
  return merged;
}

/** Build a smooth tapered organic tube along a CatmullRomCurve3. */
function makeTaperedTube(curve, tubularSegments = 12, radialSegments = 7, rStart = 0.2, rEnd = 0.04, bumpAmp = 0.0) {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    const p = curve.getPointAt(u);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const baseR = rStart + (rEnd - rStart) * Math.pow(u, 0.85);

    for (let j = 0; j <= radialSegments; j++) {
      const v = j / radialSegments;
      const theta = v * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);
      const bump = bumpAmp > 0 ? 1.0 + bumpAmp * Math.sin(theta * 3.0 + u * 8.0) : 1.0;
      const r = Math.max(0.004, baseR * bump);
      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;

      positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
      uvs.push(v, u);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 1. Ancient Gnarled Forest Tree:
 *    - Buttressed twisted trunk + 4 crawling surface roots + 4 ascending forked limbs + twigs
 *    - Volumetric multi-lobe undulating canopy domes with baked vertex AO (no flat plane cards)
 *    Origin sits at ground level (0, 0, 0).
 */
export function buildGnarledTreeParts(height = 56, topR = 1.15, botR = 2.8, seed = 1) {
  const rng = makeRng(seed * 97 + 13);
  const barkParts = [];
  const canopyParts = [];

  // Main trunk with deep root buttresses and helical organic twist
  const trunkGeo = new THREE.CylinderGeometry(topR, botR, height, 18, 14, false);
  trunkGeo.translate(0, height * 0.5, 0);
  const tp = trunkGeo.attributes.position;
  const phase = rng() * Math.PI * 2;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i);
    const y = tp.getY(i);
    const z = tp.getZ(i);
    const frac = Math.max(0, Math.min(1, y / height));
    const ang = Math.atan2(z, x);
    const buttress = Math.pow(Math.max(0, 1.0 - frac * 3.4), 2.1) * (0.45 + 0.34 * Math.cos(ang * 6.0 + phase));
    const barkFlute = 1.0 + 0.08 * Math.sin(ang * 7.0 + frac * 10.0) + buttress;
    const swayX = Math.sin(frac * Math.PI * 1.35 + phase) * 1.6;
    const swayZ = Math.cos(frac * Math.PI * 1.15 + phase * 0.7) * 1.4;
    tp.setXYZ(i, x * barkFlute + swayX, y, z * barkFlute + swayZ);
  }
  trunkGeo.computeVertexNormals();
  barkParts.push(trunkGeo);

  // 4 Crawling surface roots hugging the mossy forest floor
  for (let r = 0; r < 4; r++) {
    const ra = (r / 4) * Math.PI * 2 + phase * 0.5 + (rng() - 0.5) * 0.4;
    const rLen = botR * (2.6 + rng() * 1.2);
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ra) * botR * 0.55, height * 0.11, Math.sin(ra) * botR * 0.55),
      new THREE.Vector3(Math.cos(ra + 0.14) * rLen * 0.52, height * 0.032, Math.sin(ra + 0.14) * rLen * 0.52),
      new THREE.Vector3(Math.cos(ra - 0.08) * rLen, -0.35, Math.sin(ra - 0.08) * rLen),
    ]);
    barkParts.push(makeTaperedTube(rootCurve, 10, 7, botR * 0.42, 0.22, 0.08));
  }

  // 4 Primary spreading limbs + secondary forked twigs + volumetric canopy foliage lobes
  const tipAnchors = [];
  for (let b = 0; b < 4; b++) {
    const ba = (b / 4) * Math.PI * 2 + phase * 0.35 + (rng() - 0.5) * 0.38;
    const startFrac = 0.62 + (b % 2) * 0.10 + rng() * 0.08;
    const sy = height * startFrac;
    const sx = Math.sin(startFrac * Math.PI * 1.35 + phase) * 1.6;
    const sz = Math.cos(startFrac * Math.PI * 1.15 + phase * 0.7) * 1.4;
    const len = 11.5 + rng() * 6.5;

    const mid = new THREE.Vector3(
      sx + Math.cos(ba) * len * 0.48,
      sy + 3.2 + rng() * 2.2,
      sz + Math.sin(ba) * len * 0.48,
    );
    const tip = new THREE.Vector3(
      sx + Math.cos(ba + 0.12) * len,
      sy + 6.4 + rng() * 3.0,
      sz + Math.sin(ba + 0.12) * len,
    );
    const limbCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(sx, sy, sz), mid, tip]);
    barkParts.push(makeTaperedTube(limbCurve, 10, 7, topR * 0.62, 0.24, 0.05));
    tipAnchors.push({ pos: tip, rad: 6.2 + rng() * 2.4 });

    // Secondary forked sub-branch
    const forkAng = ba + (b % 2 === 0 ? 0.62 : -0.62);
    const forkTip = new THREE.Vector3(
      mid.x + Math.cos(forkAng) * (len * 0.58),
      mid.y + 4.4 + rng() * 2.2,
      mid.z + Math.sin(forkAng) * (len * 0.58),
    );
    const forkCurve = new THREE.CatmullRomCurve3([
      mid,
      mid.clone().lerp(forkTip, 0.5).add(new THREE.Vector3(0, 1.1, 0)),
      forkTip,
    ]);
    barkParts.push(makeTaperedTube(forkCurve, 8, 6, topR * 0.36, 0.14, 0.04));
    tipAnchors.push({ pos: forkTip, rad: 4.8 + rng() * 1.8 });
  }

  // Crown apex canopy dome
  const topSwayX = Math.sin(Math.PI * 1.35 + phase) * 1.6;
  const topSwayZ = Math.cos(Math.PI * 1.15 + phase * 0.7) * 1.4;
  tipAnchors.push({ pos: new THREE.Vector3(topSwayX, height + 1.8, topSwayZ), rad: 7.4 });

  // Sculpted volumetric foliage domes (flattened organic cloud lobes + vertex AO)
  for (let aIdx = 0; aIdx < tipAnchors.length; aIdx++) {
    const anchor = tipAnchors[aIdx];
    const lobeCount = aIdx === tipAnchors.length - 1 ? 3 : 2;
    for (let l = 0; l < lobeCount; l++) {
      const lobeGeo = new THREE.IcosahedronGeometry(1.0, 2);
      const lp = lobeGeo.attributes.position;
      const colArr = new Float32Array(lp.count * 3);
      const rx = anchor.rad * (0.82 + rng() * 0.36);
      const ry = anchor.rad * (0.36 + rng() * 0.14);
      const rz = anchor.rad * (0.82 + rng() * 0.36);
      const offX = (l === 0 ? 0 : (rng() - 0.5) * anchor.rad * 0.75);
      const offY = (l === 0 ? 0.4 : (rng() - 0.3) * 1.8);
      const offZ = (l === 0 ? 0 : (rng() - 0.5) * anchor.rad * 0.75);

      for (let i = 0; i < lp.count; i++) {
        let vx = lp.getX(i);
        let vy = lp.getY(i);
        let vz = lp.getZ(i);
        const hAng = Math.atan2(vz, vx);
        // Scalloped umbrella edge and subtle bumpy crown silhouette
        const ripple = 1.0 + 0.18 * Math.sin(hAng * 5.0 + aIdx) + 0.11 * Math.cos(vx * 3.1 + vz * 2.7);
        if (vy < 0) vy *= 0.45; // flatter underside like misty rainforest boughs
        vx = vx * rx * ripple + anchor.pos.x + offX;
        vy = vy * ry * (1.0 + 0.12 * Math.sin(hAng * 3.0)) + anchor.pos.y + offY;
        vz = vz * rz * ripple + anchor.pos.z + offZ;
        lp.setXYZ(i, vx, vy, vz);

        // Vertex AO: darker teal-emerald underneath, brighter moonlit rim on upper crown
        const heightNorm = Math.max(0, Math.min(1, (vy - (anchor.pos.y + offY - ry * 0.5)) / (ry * 1.45)));
        const ao = 0.46 + 0.54 * heightNorm;
        colArr[i * 3] = ao * 0.85;
        colArr[i * 3 + 1] = ao * 1.02;
        colArr[i * 3 + 2] = ao * 0.92;
      }
      lobeGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      lobeGeo.computeVertexNormals();
      canopyParts.push(lobeGeo);
    }
  }

  return {
    barkGeo: safeMergeGeometries(barkParts, false),
    canopyGeo: safeMergeGeometries(canopyParts, true),
  };
}

/**
 * 2. Branching Staghorn Coral Formation (base at y = 0, height ~1.0).
 */
export function buildStaghornCoralGeometry(seed = 1) {
  const rng = makeRng(seed * 131 + 7);
  const parts = [];

  const mainTiltX = (rng() - 0.5) * 0.12;
  const mainTiltZ = (rng() - 0.5) * 0.12;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(mainTiltX, 0.28, mainTiltZ),
    new THREE.Vector3(mainTiltX * 1.5, 0.54, mainTiltZ * 1.5),
  ]);
  parts.push(makeTaperedTube(trunkCurve, 8, 7, 0.14, 0.085, 0.08));

  const armCount = 4;
  for (let i = 0; i < armCount; i++) {
    const ang = (i / armCount) * Math.PI * 2 + rng() * 0.45;
    const startU = 0.35 + (i % 2) * 0.25;
    const basePt = trunkCurve.getPointAt(startU);
    const spread = 0.24 + rng() * 0.14;
    const midPt = new THREE.Vector3(
      basePt.x + Math.cos(ang) * spread * 0.55,
      basePt.y + 0.18 + rng() * 0.08,
      basePt.z + Math.sin(ang) * spread * 0.55,
    );
    const tipPt = new THREE.Vector3(
      basePt.x + Math.cos(ang) * spread,
      Math.min(0.98, basePt.y + 0.38 + rng() * 0.14),
      basePt.z + Math.sin(ang) * spread,
    );
    const armCurve = new THREE.CatmullRomCurve3([basePt, midPt, tipPt]);
    parts.push(makeTaperedTube(armCurve, 7, 6, 0.075, 0.036, 0.07));

    const cap = new THREE.SphereGeometry(0.038, 7, 5);
    cap.translate(tipPt.x, tipPt.y, tipPt.z);
    parts.push(cap);

    // Secondary forked coral tine
    const forkAng = ang + (i % 2 === 0 ? 0.55 : -0.55);
    const forkTip = new THREE.Vector3(
      midPt.x + Math.cos(forkAng) * (0.14 + rng() * 0.08),
      Math.min(1.0, midPt.y + 0.24 + rng() * 0.10),
      midPt.z + Math.sin(forkAng) * (0.14 + rng() * 0.08),
    );
    const forkCurve = new THREE.CatmullRomCurve3([
      midPt,
      midPt.clone().lerp(forkTip, 0.5).add(new THREE.Vector3(0, 0.05, 0)),
      forkTip,
    ]);
    parts.push(makeTaperedTube(forkCurve, 6, 5, 0.048, 0.025, 0.06));

    const forkCap = new THREE.SphereGeometry(0.028, 6, 5);
    forkCap.translate(forkTip.x, forkTip.y, forkTip.z);
    parts.push(forkCap);
  }

  return safeMergeGeometries(parts, false);
}

/**
 * 3. Curved Bioluminescent Sea Anemone Crown (base at y = 0, height ~1.0).
 */
export function buildSeaAnemoneGeometry(seed = 1) {
  const rng = makeRng(seed * 73 + 19);
  const parts = [];

  const disc = new THREE.CylinderGeometry(0.18, 0.23, 0.14, 10);
  disc.translate(0, 0.07, 0);
  parts.push(disc);

  const tendrilCount = 9;
  for (let i = 0; i < tendrilCount; i++) {
    const inner = i < 4;
    const ang = (i / (inner ? 4 : 5)) * Math.PI * 2 + (inner ? 0.25 : 0) + (rng() - 0.5) * 0.22;
    const rBase = inner ? 0.07 : 0.13;
    const splay = inner ? 0.18 + rng() * 0.08 : 0.34 + rng() * 0.14;
    const h = inner ? 0.84 + rng() * 0.16 : 0.62 + rng() * 0.18;

    const p0 = new THREE.Vector3(Math.cos(ang) * rBase, 0.09, Math.sin(ang) * rBase);
    const p1 = new THREE.Vector3(Math.cos(ang + 0.18) * (splay * 0.45), h * 0.52, Math.sin(ang + 0.18) * (splay * 0.45));
    const p2 = new THREE.Vector3(Math.cos(ang - 0.08) * splay, h, Math.sin(ang - 0.08) * splay);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
    parts.push(makeTaperedTube(curve, 8, 5, 0.045, 0.018, 0.0));

    const bulb = new THREE.SphereGeometry(0.032, 6, 5);
    bulb.translate(p2.x, p2.y, p2.z);
    parts.push(bulb);
  }

  return safeMergeGeometries(parts, false);
}

/**
 * 4. Multi-Prism Hexagonal Quartz Crystal Cluster (base at y = 0, height ~1.0).
 */
export function buildCrystalClusterGeometry(seed = 1) {
  const rng = makeRng(seed * 179 + 3);
  const parts = [];

  function addPrism(rad, bodyH, tipH, tx, ty, tz, rx, rz, ry) {
    const body = new THREE.CylinderGeometry(rad * 0.90, rad, bodyH, 6, 1, false);
    body.translate(0, bodyH * 0.5, 0);
    const tip = new THREE.ConeGeometry(rad * 0.90, tipH, 6, 1, false);
    tip.translate(0, bodyH + tipH * 0.5, 0);

    const shard = safeMergeGeometries([body, tip], false);
    const m = new THREE.Matrix4();
    const e = new THREE.Euler(rx, ry, rz, 'YXZ');
    m.makeRotationFromEuler(e);
    m.setPosition(tx, ty, tz);
    shard.applyMatrix4(m);
    shard.computeVertexNormals();
    parts.push(shard);
  }

  // Tall central hero spire
  addPrism(0.20, 0.72, 0.28, 0, -0.02, 0, (rng() - 0.5) * 0.10, (rng() - 0.5) * 0.10, rng() * Math.PI);

  // 5 angled daughter quartz spires
  const daughters = 5;
  for (let i = 0; i < daughters; i++) {
    const ang = (i / daughters) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const rad = 0.09 + rng() * 0.06;
    const bodyH = 0.28 + rng() * 0.28;
    const tipH = 0.14 + rng() * 0.12;
    const tilt = 0.22 + rng() * 0.32;
    const offR = 0.11 + rng() * 0.08;
    addPrism(
      rad,
      bodyH,
      tipH,
      Math.cos(ang) * offR,
      -0.02,
      Math.sin(ang) * offR,
      Math.sin(ang) * tilt,
      -Math.cos(ang) * tilt,
      ang,
    );
  }

  return safeMergeGeometries(parts, false);
}

/**
 * 5. Segmented Weathered Ancient Stone Archway:
 *    - Stepped plinth bases + chiseled piers + impost capitals + 13 beveled voussoir stones + protruding keystone.
 *    Origin sits at bottom-center (0, 0, 0), span ~ 2 * radius.
 */
export function buildSegmentedArchwayGeometry(radius = 9.5, thickness = 0.72, seed = 1) {
  const rng = makeRng(seed * 211 + 5);
  const parts = [];
  const pierHeight = 1.6;

  function addWeatheredBlock(w, h, d, x, y, z, rotZ = 0, jitter = 0.04) {
    const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      // Subtle bevel + weathered chiseling
      const bevel = 1.0 - 0.08 * (Math.abs(px) / (w * 0.5 + 0.001)) * (Math.abs(py) / (h * 0.5 + 0.001));
      const n = Math.sin(px * 3.7 + py * 4.3 + pz * 5.1 + seed) * jitter;
      pos.setXYZ(i, px * bevel + n, py + n * 0.6, pz * bevel + n);
    }
    if (rotZ !== 0) g.rotateZ(rotZ);
    g.translate(x, y, z);
    g.computeVertexNormals();
    parts.push(g);
  }

  // Left & right stepped plinths, piers, and capitals
  for (const side of [-1, 1]) {
    const px = side * radius;
    addWeatheredBlock(thickness * 2.4, 0.75, thickness * 2.4, px, 0.375, 0, 0, 0.03);
    addWeatheredBlock(thickness * 1.75, pierHeight, thickness * 1.75, px, 0.75 + pierHeight * 0.5, 0, 0, 0.04);
    addWeatheredBlock(thickness * 2.15, 0.55, thickness * 2.15, px, 0.75 + pierHeight + 0.275, 0, 0, 0.03);
  }

  // 13 Individual Voussoir arch stones + raised central keystone
  const archBaseY = 0.75 + pierHeight + 0.55;
  const voussoirs = 13;
  const arcLen = Math.PI * radius;
  const baseBlockLen = (arcLen / voussoirs) * 0.91;

  for (let i = 0; i < voussoirs; i++) {
    const frac = (i + 0.5) / voussoirs;
    const theta = frac * Math.PI;
    const isKeystone = i === Math.floor(voussoirs / 2);
    const radialSize = thickness * (isKeystone ? 2.15 : 1.55 + (rng() - 0.5) * 0.14);
    const depthSize = thickness * (isKeystone ? 1.85 : 1.55 + (rng() - 0.5) * 0.12);
    const tangentSize = baseBlockLen * (isKeystone ? 1.10 : 0.96);

    const cx = Math.cos(theta) * radius;
    const cy = archBaseY + Math.sin(theta) * radius + (isKeystone ? 0.14 : 0);
    addWeatheredBlock(radialSize, tangentSize, depthSize, cx, cy, 0, theta, 0.045);
  }

  return safeMergeGeometries(parts, false);
}

/**
 * 6. Notched Lily Pad + Double-Tier Curved Spoon Lotus Petals + Golden Stamen Crown.
 *    Pad top rests around y = 0.07 so raycast dew placement & perch remain crisp.
 */
export function buildOrganicLotusParts() {
  // Notched lily pad with V-shaped cleft gap
  const segs = 28;
  const cleft = 0.40;
  const padRadius = 2.1;
  const padPos = [];
  const padUvs = [];
  const padIdx = [];

  // Center vertex (index 0)
  padPos.push(0, 0.07, 0);
  padUvs.push(0.5, 0.5);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = cleft * 0.5 + t * (Math.PI * 2 - cleft);
    const rimWave = 1.0 + 0.035 * Math.sin(ang * 7.0);
    const r = padRadius * rimWave;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const rimLift = 0.07 + 0.06 * Math.pow(Math.sin(t * Math.PI), 0.4);
    padPos.push(x, rimLift, z);
    padUvs.push(0.5 + (x / (padRadius * 2)), 0.5 + (z / (padRadius * 2)));
  }
  for (let i = 1; i <= segs; i++) {
    padIdx.push(0, i + 1, i);
  }
  const padGeo = new THREE.BufferGeometry();
  padGeo.setIndex(padIdx);
  padGeo.setAttribute('position', new THREE.Float32BufferAttribute(padPos, 3));
  padGeo.setAttribute('uv', new THREE.Float32BufferAttribute(padUvs, 2));
  padGeo.computeVertexNormals();

  // Curved spoon-shaped petal builder (zero cones!)
  function makeCurvedPetal(length, width, cupDepth, tiltAngle, baseRadius, rotY) {
    const uSegs = 4;
    const vSegs = 6;
    const pPos = [];
    const pUvs = [];
    const pIdx = [];

    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs; // 0 = base, 1 = pointed tip
      const profileW = Math.sin(Math.pow(v, 0.72) * Math.PI) * width * 0.5;
      const radialOut = Math.sin(v * Math.PI * 0.5) * length * Math.sin(tiltAngle) + Math.pow(v, 2.2) * 0.14;
      const upY = v * length * Math.cos(tiltAngle);

      for (let iu = 0; iu <= uSegs; iu++) {
        const u = (iu / uSegs) * 2 - 1; // -1..1 across petal width
        const localX = u * profileW;
        const cup = (1.0 - u * u) * cupDepth * Math.sin(v * Math.PI);
        const localZ = baseRadius + radialOut - cup * 0.35;
        const localY = 0.08 + upY + Math.abs(u) * 0.06 * v;
        pPos.push(localX, localY, localZ);
        pUvs.push((u + 1) * 0.5, v);
      }
    }

    const row = uSegs + 1;
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = iv * row + iu;
        const b = (iv + 1) * row + iu;
        const c = (iv + 1) * row + (iu + 1);
        const d = iv * row + (iu + 1);
        pIdx.push(a, b, d);
        pIdx.push(b, c, d);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setIndex(pIdx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(pUvs, 2));
    g.rotateY(rotY);
    g.computeVertexNormals();
    return g;
  }

  const petalList = [];
  // Outer tier: 8 wide reflexed petals
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    petalList.push(makeCurvedPetal(1.18, 0.64, 0.16, 1.06, 0.24, a));
  }
  // Inner tier: 6 cupped upright petals
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.26;
    petalList.push(makeCurvedPetal(0.88, 0.50, 0.20, 0.62, 0.16, a));
  }
  const petalsGeo = safeMergeGeometries(petalList, false);

  // Stamen crown (dome + 8 pollen beads)
  const coreParts = [];
  const dome = new THREE.SphereGeometry(0.24, 12, 8);
  dome.scale(1.0, 0.72, 1.0);
  dome.translate(0, 0.24, 0);
  coreParts.push(dome);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bead = new THREE.SphereGeometry(0.055, 6, 5);
    bead.translate(Math.cos(a) * 0.28, 0.32, Math.sin(a) * 0.28);
    coreParts.push(bead);
  }
  const coreGeo = safeMergeGeometries(coreParts, false);

  return { padGeo, petalsGeo, coreGeo };
}

/**
 * 7a. Genuine 3D radial vertical mushroom gill blades sized for unit cap radius = 1.0.
 */
export function buildMushroomGillsGeometry(gillCount = 28, innerR = 0.15, outerR = 0.88, depth = 0.20) {
  const radSegs = 6;
  const positions = [];
  const uvs = [];
  const indices = [];
  let vertOffset = 0;

  for (let i = 0; i < gillCount; i++) {
    const ang = (i / gillCount) * Math.PI * 2;
    const isSecondary = i % 2 === 1;
    const rStart = isSecondary ? innerR + (outerR - innerR) * 0.32 : innerR;
    const bladeDepth = isSecondary ? depth * 0.68 : depth;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    // Perpendicular offset gives subtle fin thickness/wave without z-fighting
    const perpX = -sinA * 0.008;
    const perpZ = cosA * 0.008;

    for (let s = 0; s <= radSegs; s++) {
      const u = s / radSegs;
      const r = rStart + (outerR - rStart) * u;
      const wave = Math.sin(u * Math.PI * 1.5 + i * 0.7) * 0.014 * u;
      const x = cosA * r + perpX * Math.sin(u * Math.PI);
      const z = sinA * r + perpZ * Math.sin(u * Math.PI);

      // Top edge tucked inside domed cap underside
      const topY = 0.20 * (1.0 - Math.pow(r, 1.55)) - 0.03;
      const belly = Math.sin(Math.pow(u, 0.75) * Math.PI);
      const botY = topY - bladeDepth * (0.28 + 0.72 * belly) + wave;

      positions.push(x, topY, z, x, botY, z);
      uvs.push(u, 1.0, u, 0.0);
    }

    for (let s = 0; s < radSegs; s++) {
      const a = vertOffset + s * 2;
      const b = vertOffset + s * 2 + 1;
      const c = vertOffset + (s + 1) * 2;
      const d = vertOffset + (s + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
    }
    vertOffset += (radSegs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 7b. Complete sculpted bioluminescent mushroom normalized to unit width = 1.0, base at y = 0.
 * Matches glow_mushroom.glb normMode='width' scale semantics.
 */
export function buildSculptedMushroomParts(gillCount = 24) {
  const capRadius = 0.50;
  const capY = 0.56;

  // Domed scalloped cap (total width = 1.0)
  const capProfile = [];
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const r = Math.sin(u * Math.PI * 0.52) * capRadius;
    const y = capY + Math.cos(u * Math.PI * 0.52) * 0.24 - 0.08;
    capProfile.push(new THREE.Vector2(r, y));
  }
  const capGeo = new THREE.LatheGeometry(capProfile, 24);
  const posAttr = capGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const rNorm = Math.min(1, Math.hypot(x, z) / capRadius);
    const ang = Math.atan2(z, x);
    posAttr.setY(i, posAttr.getY(i) + Math.sin(ang * 7.0) * 0.022 * rNorm * rNorm);
  }
  capGeo.computeVertexNormals();

  // 3D radial gills under cap
  const gillsGeo = buildMushroomGillsGeometry(gillCount, 0.075, capRadius * 0.90, 0.11);
  gillsGeo.translate(0, capY - 0.01, 0);

  // Gently curved organic stalk grounded at y = 0
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.035, capY * 0.42, -0.02),
    new THREE.Vector3(-0.02, capY * 0.78, 0.02),
    new THREE.Vector3(0, capY + 0.04, 0),
  ]);
  const stalkGeo = new THREE.TubeGeometry(curve, 10, 0.068, 8, false);
  const sPos = stalkGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const yFrac = Math.max(0, Math.min(1, sPos.getY(i) / (capY + 0.04)));
    const flare = yFrac < 0.25 ? 1.0 + (0.25 - yFrac) * 1.4 : (1.0 - yFrac * 0.22);
    sPos.setX(i, sPos.getX(i) * flare);
    sPos.setZ(i, sPos.getZ(i) * flare);
  }
  stalkGeo.computeVertexNormals();

  return { capGeo, gillsGeo, stalkGeo };
}

/** Paint a geometry's vertex colors cleanly for multi-part sculpted creature merges. */
function paintVertexColors(geo, colorFn) {
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = colorFn(pos.getX(i), pos.getY(i), pos.getZ(i));
    cols[i * 3] = r;
    cols[i * 3 + 1] = g;
    cols[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

/**
 * Sculpted streamlined bioluminescent fish facing +Z (nose at +0.56, forked tail at -1.04)
 * with curved body, dorsal fin, ventral fin, swept pectoral fins, forked tail, and eyes.
 */
export function buildBiolumFishGeometry() {
  const parts = [];

  // 1. Streamlined laterally compressed fish body along Z (-0.50 .. +0.56)
  const bodyGeo = new THREE.SphereGeometry(1.0, 20, 14);
  const bp = bodyGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const nx = bp.getX(i);
    const ny = bp.getY(i);
    const nz = bp.getZ(i);
    const u = (nz + 1.0) * 0.5;
    const env = Math.sin(u * Math.PI * 0.86 + 0.14);
    const scaleX = 0.065 + 0.105 * env;
    const scaleY = 0.115 + 0.175 * Math.sin(u * Math.PI * 0.84 + 0.18);
    bp.setXYZ(i, nx * scaleX, ny * scaleY, nz * 0.53 + 0.03);
  }
  bodyGeo.computeVertexNormals();
  paintVertexColors(bodyGeo, (_x, y, z) => {
    if (y > 0.085) return [0.16, 0.52, 0.92];
    if (y < -0.095) return [0.76, 0.96, 1.0];
    const glowStripe = Math.max(0, 1.0 - Math.abs(y) * 9.0) * (z > -0.35 ? 1.0 : 0.6);
    return [0.22 + glowStripe * 0.25, 0.88 + glowStripe * 0.12, 1.0];
  });
  parts.push(bodyGeo);

  // 2. Twin prominent eyes (golden pearl iris rim + glossy dark pupil)
  for (const side of [-1, 1]) {
    const iris = new THREE.SphereGeometry(0.052, 8, 6);
    iris.translate(side * 0.088, 0.055, 0.335);
    paintVertexColors(iris, () => [1.0, 0.92, 0.62]);
    parts.push(iris);

    const pupil = new THREE.SphereGeometry(0.041, 8, 6);
    pupil.translate(side * 0.098, 0.055, 0.342);
    paintVertexColors(pupil, () => [0.03, 0.06, 0.12]);
    parts.push(pupil);
  }

  // 3. Forked crescent caudal tail fin extending along -Z (-0.45 .. -1.03)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0.0, 0.048);
  tailShape.quadraticCurveTo(-0.24, 0.16, -0.58, 0.37);
  tailShape.quadraticCurveTo(-0.40, 0.14, -0.22, 0.0);
  tailShape.quadraticCurveTo(-0.40, -0.14, -0.58, -0.37);
  tailShape.quadraticCurveTo(-0.24, -0.16, 0.0, -0.048);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.022, bevelEnabled: false, curveSegments: 8 });
  tailGeo.translate(0, 0, -0.011);
  tailGeo.rotateY(-Math.PI / 2);
  tailGeo.translate(0, 0, -0.45);
  paintVertexColors(tailGeo, (_x, y, z) => {
    const tip = Math.min(1, Math.max(0, (-0.45 - z) / 0.58));
    const edge = Math.min(1, Math.abs(y) / 0.36);
    return [0.45 + tip * 0.45, 0.94 + tip * 0.06, 1.0 - edge * 0.06];
  });
  parts.push(tailGeo);

  // 4. Flowing dorsal fin on back spine
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0.20, 0.14);
  dorsalShape.quadraticCurveTo(-0.02, 0.44, -0.38, 0.30);
  dorsalShape.quadraticCurveTo(-0.24, 0.16, -0.26, 0.10);
  dorsalShape.closePath();
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, { depth: 0.018, bevelEnabled: false, curveSegments: 8 });
  dorsalGeo.translate(0, 0, -0.009);
  dorsalGeo.rotateY(-Math.PI / 2);
  paintVertexColors(dorsalGeo, (_x, y) => {
    const t = Math.min(1, Math.max(0, (y - 0.12) / 0.30));
    return [0.32 + t * 0.55, 0.92 + t * 0.08, 1.0];
  });
  parts.push(dorsalGeo);

  // 5. Ventral / anal fin under belly
  const ventralShape = new THREE.Shape();
  ventralShape.moveTo(-0.04, -0.11);
  ventralShape.quadraticCurveTo(-0.18, -0.28, -0.38, -0.22);
  ventralShape.lineTo(-0.30, -0.08);
  ventralShape.closePath();
  const ventralGeo = new THREE.ExtrudeGeometry(ventralShape, { depth: 0.016, bevelEnabled: false, curveSegments: 6 });
  ventralGeo.translate(0, 0, -0.008);
  ventralGeo.rotateY(-Math.PI / 2);
  paintVertexColors(ventralGeo, () => [0.55, 0.95, 1.0]);
  parts.push(ventralGeo);

  // 6. Twin swept pectoral side fins (built explicitly L/R to preserve clean outward normals)
  for (const side of [-1, 1]) {
    const pecShape = new THREE.Shape();
    pecShape.moveTo(0, 0);
    pecShape.quadraticCurveTo(side * 0.16, 0.02, side * 0.30, -0.10);
    pecShape.quadraticCurveTo(side * 0.18, -0.20, side * 0.04, -0.22);
    pecShape.closePath();
    const pecGeo = new THREE.ExtrudeGeometry(pecShape, { depth: 0.016, bevelEnabled: false, curveSegments: 6 });
    pecGeo.translate(0, 0, -0.008);
    pecGeo.rotateX(-Math.PI * 0.42);
    pecGeo.translate(side * 0.105, -0.04, 0.16);
    paintVertexColors(pecGeo, (x) => {
      const span = Math.min(1, Math.max(0, (Math.abs(x) - 0.10) / 0.28));
      return [0.46 + span * 0.48, 0.94 + span * 0.06, 1.0];
    });
    parts.push(pecGeo);
  }

  const merged = safeMergeGeometries(parts, true);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * 9. Procedural fallback Starlit Obelisk (unit height = 1.0, base at y = 0)
 *    matching assets/models/star_obelisk.glb for file:// offline playback.
 */
export function buildStarObeliskGeometry() {
  const parts = [];
  const p1 = new THREE.BoxGeometry(0.46, 0.08, 0.46);
  p1.translate(0, 0.04, 0);
  parts.push(p1);

  const p2 = new THREE.BoxGeometry(0.34, 0.07, 0.34);
  p2.translate(0, 0.115, 0);
  parts.push(p2);

  const shaft = new THREE.CylinderGeometry(0.085, 0.145, 0.70, 4, 1);
  shaft.rotateY(Math.PI / 4);
  shaft.translate(0, 0.50, 0);
  parts.push(shaft);

  const cap = new THREE.ConeGeometry(0.085, 0.15, 4);
  cap.rotateY(Math.PI / 4);
  cap.translate(0, 0.925, 0);
  parts.push(cap);

  const merged = safeMergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * 10. Procedural fallback Starlit Lantern Pillar (unit height = 1.0, base at y = 0)
 *     matching assets/models/star_lantern_pillar.glb for file:// offline playback.
 */
export function buildStarLanternPillarGeometry() {
  const parts = [];
  const b1 = new THREE.BoxGeometry(0.42, 0.08, 0.42);
  b1.translate(0, 0.04, 0);
  parts.push(b1);

  const shaft = new THREE.CylinderGeometry(0.11, 0.135, 0.50, 8, 1);
  shaft.translate(0, 0.33, 0);
  parts.push(shaft);

  const cornice = new THREE.BoxGeometry(0.32, 0.055, 0.32);
  cornice.translate(0, 0.605, 0);
  parts.push(cornice);

  // 4 corner piers leaving open lantern chamber
  for (const sx of [-0.085, 0.085]) {
    for (const sz of [-0.085, 0.085]) {
      const post = new THREE.BoxGeometry(0.045, 0.22, 0.045);
      post.translate(sx, 0.74, sz);
      parts.push(post);
    }
  }

  const core = new THREE.OctahedronGeometry(0.055, 0);
  core.translate(0, 0.74, 0);
  parts.push(core);

  const roof = new THREE.ConeGeometry(0.21, 0.15, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.925, 0);
  parts.push(roof);

  const merged = safeMergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * 11. Procedural fallback Stratified Mossy Boulder Cluster (unit width ~1.0, base near y = 0)
 *     matching assets/models/moss_boulder.glb for file:// offline playback.
 */
export function buildMossBoulderGeometry(seed = 1) {
  const rng = makeRng(seed * 73 + 17);
  const parts = [];
  const subSpecs = [
    { pos: [0, 0.22, 0], sc: [0.56, 0.34, 0.48], rad: 0.48, detail: 2 },
    { pos: [0.34, 0.13, 0.14], sc: [0.34, 0.22, 0.30], rad: 0.36, detail: 1 },
    { pos: [-0.30, 0.11, -0.16], sc: [0.32, 0.20, 0.34], rad: 0.34, detail: 1 },
  ];
  for (let s = 0; s < subSpecs.length; s++) {
    const sp = subSpecs[s];
    const g = new THREE.IcosahedronGeometry(sp.rad, sp.detail);
    const pos = g.attributes.position;
    const ph = seed * 1.7 + s * 2.3;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 1.0 + 0.22 * (
        Math.sin(vx * 5.2 + ph) * Math.cos(vz * 4.8 - ph * 0.7)
        + 0.45 * Math.sin((vx + vy) * 8.4 + ph)
      );
      const sy = Math.max(-0.18, vy * n * sp.sc[1] / sp.rad);
      pos.setXYZ(i, vx * n * sp.sc[0] / sp.rad + sp.pos[0], sy + sp.pos[1], vz * n * sp.sc[2] / sp.rad + sp.pos[2]);
    }
    g.rotateY(rng() * Math.PI);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = safeMergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * 12. Procedural fallback Clustered Hexagonal Basalt Cliff Spires (unit height = 1.0, base at y = 0)
 *     matching assets/models/basalt_cliff.glb for file:// offline playback.
 */
export function buildBasaltCliffGeometry(seed = 1) {
  const rng = makeRng(seed * 89 + 31);
  const parts = [];
  const cols = [
    [0.0, 0.0, 0.19, 1.00, 0.04],
    [0.18, 0.11, 0.15, 0.76, 0.14],
    [-0.18, 0.10, 0.16, 0.82, 0.12],
    [0.12, -0.17, 0.14, 0.64, 0.16],
    [-0.14, -0.16, 0.15, 0.56, 0.18],
    [0.29, -0.04, 0.12, 0.42, 0.20],
    [-0.27, -0.02, 0.13, 0.48, 0.18],
  ];
  for (let i = 0; i < cols.length; i++) {
    const [cx, cz, r, h, tilt] = cols[i];
    const g = new THREE.CylinderGeometry(r * 0.78, r * 1.12, h, 6, 1);
    g.translate(0, h * 0.5, 0);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const py = pos.getY(k);
      if (py > h * 0.72) {
        pos.setY(k, py + pos.getX(k) * 0.24 - pos.getZ(k) * 0.18);
      }
    }
    const ang = rng() * Math.PI * 2;
    g.rotateX(Math.sin(ang) * tilt);
    g.rotateZ(Math.cos(ang) * tilt);
    g.rotateY(ang * 0.5);
    g.translate(cx, 0, cz);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = safeMergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * 13. Procedural fallback Weathered Ruin Colonnade (unit height = 1.0, base at y = 0)
 *     matching assets/models/ruin_colonnade.glb for file:// offline playback.
 */
export function buildRuinColonnadeGeometry() {
  const parts = [];
  const s1 = new THREE.BoxGeometry(1.12, 0.08, 0.36);
  s1.translate(0, 0.04, 0);
  parts.push(s1);

  const s2 = new THREE.BoxGeometry(1.00, 0.07, 0.26);
  s2.translate(0, 0.11, 0);
  parts.push(s2);

  const colXs = [-0.34, 0.0, 0.34];
  const colHs = [0.68, 0.68, 0.38];
  for (let i = 0; i < 3; i++) {
    const base = new THREE.CylinderGeometry(0.09, 0.10, 0.05, 8);
    base.translate(colXs[i], 0.165, 0);
    parts.push(base);

    const shaft = new THREE.CylinderGeometry(0.068, 0.074, colHs[i], 10);
    shaft.translate(colXs[i], 0.18 + colHs[i] * 0.5, 0);
    parts.push(shaft);

    if (i < 2) {
      const cap = new THREE.BoxGeometry(0.18, 0.055, 0.18);
      cap.translate(colXs[i], 0.86, 0);
      parts.push(cap);
    }
  }

  const lintel = new THREE.BoxGeometry(0.64, 0.10, 0.20);
  lintel.translate(-0.15, 0.935, 0);
  parts.push(lintel);

  const cornice = new THREE.BoxGeometry(0.56, 0.05, 0.24);
  cornice.translate(-0.18, 0.995, 0);
  parts.push(cornice);

  const merged = safeMergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * 14. Multi-blade ruffled underwater kelp cluster (origin at seabed y = 0, height = 14m).
 */
export function buildSculptedKelpGeometry() {
  const parts = [];
  const blades = [
    { xOff: 0.0, zOff: 0.0, rotY: 0.0, width: 1.05, height: 14.0, twist: 1.8 },
    { xOff: 0.35, zOff: 0.22, rotY: 1.9, width: 0.85, height: 11.4, twist: -1.6 },
    { xOff: -0.32, zOff: 0.25, rotY: 3.9, width: 0.72, height: 9.2, twist: 1.4 },
  ];
  for (const b of blades) {
    const g = new THREE.PlaneGeometry(b.width, b.height, 4, 14);
    g.translate(0, b.height * 0.5, 0);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const frac = Math.max(0, Math.min(1, ly / b.height));
      const taper = Math.sin(Math.pow(frac, 0.65) * Math.PI * 0.92 + 0.12);
      const u = lx / Math.max(0.01, b.width * 0.5);
      const ruffle = Math.sin(frac * 18.0 + u * 2.2) * 0.12 * Math.abs(u) * taper;
      const midrib = (1.0 - Math.min(1.0, Math.abs(u) * 2.2)) * 0.08 * taper;
      const rx = lx * taper;
      const ang = frac * b.twist;
      const wx = rx * Math.cos(ang) - (ruffle + midrib) * Math.sin(ang);
      const wz = rx * Math.sin(ang) + (ruffle + midrib) * Math.cos(ang);
      pos.setXYZ(i, wx, ly, wz);
    }
    g.rotateY(b.rotY);
    g.translate(b.xOff, 0, b.zOff);
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = safeMergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}
