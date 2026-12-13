import * as THREE from 'three';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function getRealmFlightFloor(realmId) {
  if (realmId === 'starlit_ruins') return -9.15;
  if (realmId === 'deep_forest') return -10.35;
  return -8.5;
}

function wrapAngleDelta(diff) {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Smooth scenic waypoint Autopilot ("一键自动漫游 / 桌面观影模式").
 * Cycles: Album Cover -> Sanctuary Landmark -> Low Water Skim -> Floating 3D Lyrics
 * with S-curve glide, natural banking, track-switch cover focus, and zero per-frame allocations.
 */
export class AutopilotController {
  constructor() {
    this.active = false;
    this.stageOrder = ['cover', 'landmark', 'water_skim', 'lyric'];
    this.stageIdx = 0;
    this.currentStage = 'cover';
    this.targetPos = new THREE.Vector3(0, 7.5, -10);
    this.hasTarget = false;
    this.targetTimer = 0;
    this.maxLegTime = 12.5;
    this.graceTimer = 0;
    this.swayPhase = 0.4;
    this.lastYaw = 0;
    this.cursor = { cover: 0, landmark: 0, lyric: 0, skim: 0 };

    this._toTarget = new THREE.Vector3();
    this._desiredDir = new THREE.Vector3();
    this._lateral = new THREE.Vector3();
    this._desiredVel = new THREE.Vector3();
    this._fallbackAnchor = new THREE.Vector3();
  }

  isActive() {
    return this.active;
  }

  isInGracePeriod() {
    return this.graceTimer > 0;
  }

  start(currentYaw = 0) {
    this.active = true;
    this.hasTarget = false;
    this.targetTimer = 0;
    this.graceTimer = 0.45;
    this.lastYaw = Number.isFinite(currentYaw) ? currentYaw : 0;
  }

  stop() {
    this.active = false;
    this.hasTarget = false;
    this.graceTimer = 0;
  }

  _clampWaypoint(pos, realmId) {
    const floorY = getRealmFlightFloor(realmId);
    const minY = floorY + 1.4;
    const maxY = 21.0;
    const r = Math.hypot(pos.x, pos.z);
    if (r > 52.0) {
      const s = 52.0 / r;
      pos.x *= s;
      pos.z *= s;
    }
    pos.y = clamp(pos.y, minY, maxY);
    return pos;
  }

  focusOnCoverPos(pos, realmId = 'macro_leaf') {
    if (!this.active || !pos) return false;
    const rx = -pos.x;
    const rz = -pos.z;
    const rLen = Math.hypot(rx, rz);
    const ox = rLen > 0.1 ? (rx / rLen) * 6.4 : 0;
    const oz = rLen > 0.1 ? (rz / rLen) * 6.4 : 6.4;
    this.targetPos.set(pos.x + ox, pos.y + 0.6, pos.z + oz);
    this._clampWaypoint(this.targetPos, realmId);
    this.currentStage = 'cover';
    this.hasTarget = true;
    this.targetTimer = 0;
    this.maxLegTime = 11.5;
    return true;
  }

  _pickNextWaypoint(playerPos, world, echoes) {
    const realmId = (world && world.activeRealmId) || 'macro_leaf';
    const floorY = getRealmFlightFloor(realmId);
    const stage = this.stageOrder[this.stageIdx % this.stageOrder.length];
    this.stageIdx = (this.stageIdx + 1) % this.stageOrder.length;
    this.currentStage = stage;

    const scenic = echoes && typeof echoes.getScenicTargets === 'function'
      ? echoes.getScenicTargets(realmId)
      : { covers: [], lyrics: [] };

    let picked = false;

    if (stage === 'cover' && scenic.covers && scenic.covers.length > 0) {
      const idx = this.cursor.cover % scenic.covers.length;
      this.cursor.cover += 1;
      const cp = scenic.covers[idx];
      const ang = Math.atan2(cp.x, cp.z);
      this.targetPos.set(
        cp.x - Math.sin(ang) * 5.8 + Math.cos(ang) * 2.2,
        cp.y + 0.65,
        cp.z - Math.cos(ang) * 5.8 - Math.sin(ang) * 2.2,
      );
      picked = true;
    } else if (stage === 'landmark' && world && Array.isArray(world.clusters) && world.clusters.length > 0) {
      const idx = this.cursor.landmark % world.clusters.length;
      this.cursor.landmark += 1;
      const cl = world.clusters[idx];
      if (cl && cl.center) {
        const sideAng = idx * 1.3;
        this.targetPos.set(
          cl.center.x + Math.cos(sideAng) * 4.6,
          cl.center.y + 3.6,
          cl.center.z + Math.sin(sideAng) * 4.6,
        );
        picked = true;
      }
    } else if (stage === 'water_skim') {
      const step = this.cursor.skim++;
      if (realmId === 'starlit_ruins') {
        const a = (step * 1.15) % (Math.PI * 2);
        const rad = 18 + (step % 3) * 7;
        this.targetPos.set(Math.cos(a) * rad, -8.35, Math.sin(a) * rad);
        picked = true;
      } else if (realmId === 'deep_forest') {
        const z = -26 + ((step % 4) * 18);
        const x = Math.sin(z * 0.04) * 8 + (step % 2 === 0 ? 2.2 : -2.2);
        this.targetPos.set(x, -9.85, z);
        picked = true;
      } else {
        const a = (step * 1.05) % (Math.PI * 2);
        const rad = 16 + (step % 3) * 8;
        this.targetPos.set(Math.cos(a) * rad, floorY + 2.3, Math.sin(a) * rad);
        picked = true;
      }
    } else if (stage === 'lyric' && scenic.lyrics && scenic.lyrics.length > 0) {
      const idx = this.cursor.lyric % scenic.lyrics.length;
      this.cursor.lyric += 1;
      const lp = scenic.lyrics[idx];
      const ang = Math.atan2(lp.x, lp.z);
      this.targetPos.set(
        lp.x - Math.sin(ang) * 4.8,
        lp.y + 0.4,
        lp.z - Math.cos(ang) * 4.8,
      );
      picked = true;
    }

    if (!picked) {
      const a = Math.atan2(playerPos.z, playerPos.x) + 0.95;
      const rad = 22 + (this.cursor.skim++ % 3) * 7;
      this.targetPos.set(Math.cos(a) * rad, 6.0 + Math.sin(a * 2) * 3.5, Math.sin(a) * rad);
    }

    this._clampWaypoint(this.targetPos, realmId);
    this.hasTarget = true;
    this.targetTimer = 0;
    this.maxLegTime = stage === 'water_skim' ? 10.5 : 13.0;
    return this.targetPos;
  }

  update(dt, t, playerPos, playerVel, yaw, pitch, bankRoll, world, echoes, boostSpeed = 0) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    if (this.graceTimer > 0) {
      this.graceTimer = Math.max(0, this.graceTimer - safeDt);
    }

    this.targetTimer += safeDt;
    if (!this.hasTarget || playerPos.distanceTo(this.targetPos) < 4.8 || this.targetTimer >= this.maxLegTime) {
      this._pickNextWaypoint(playerPos, world, echoes);
    }

    this._toTarget.subVectors(this.targetPos, playerPos);
    const dist = this._toTarget.length();
    if (dist > 0.05) {
      this._desiredDir.copy(this._toTarget).divideScalar(dist);
    } else {
      this._desiredDir.set(0, 0, -1);
    }

    // Gentle S-curve lateral weave & breathing altitude wave for cinema glide
    this._lateral.set(-this._desiredDir.z, 0, this._desiredDir.x);
    if (this._lateral.lengthSq() > 0.0001) {
      this._lateral.normalize();
      const weaveAmp = clamp((dist - 5.0) * 0.08, 0.0, 0.36) * Math.sin(t * 0.48 + this.swayPhase);
      this._desiredDir.addScaledVector(this._lateral, weaveAmp);
    }
    this._desiredDir.y += Math.sin(t * 0.62) * 0.08;
    this._desiredDir.normalize();

    const targetYaw = Math.atan2(-this._desiredDir.x, -this._desiredDir.z);
    const yawDiff = wrapAngleDelta(targetYaw - yaw);
    const turnRate = Math.min(1, safeDt * 1.85);
    const nextYaw = yaw + yawDiff * turnRate;

    const targetPitch = clamp(Math.asin(clamp(this._desiredDir.y, -0.65, 0.65)), -0.38, 0.34);
    const nextPitch = pitch + (targetPitch - pitch) * Math.min(1, safeDt * 2.2);

    const yawSpeed = wrapAngleDelta(nextYaw - this.lastYaw) / safeDt;
    this.lastYaw = nextYaw;
    const targetBank = clamp(-yawSpeed * 0.55, -0.34, 0.34);
    const nextBank = bankRoll + (targetBank - bankRoll) * Math.min(1, safeDt * 3.8);

    const cruiseSpeed = 6.2 + Math.max(0, boostSpeed) * 0.65;
    this._desiredVel.copy(this._desiredDir).multiplyScalar(cruiseSpeed);
    playerVel.lerp(this._desiredVel, Math.min(1, safeDt * 2.4));

    return {
      yaw: nextYaw,
      pitch: nextPitch,
      bankRoll: nextBank,
      speed: playerVel.length(),
      stage: this.currentStage,
    };
  }
}
