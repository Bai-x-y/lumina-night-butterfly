import * as THREE from 'three';
import { createMorphoMesh } from './butterflies.js';

export const GUIDE_FIREFLY_KEY = 'lumina_guide_firefly_done_v1';

/**
 * 30-second Wordless "Guide Firefly-Butterfly" ("萤蝶领飞") First-Time Onboarding.
 * Smoothly leads the player along 3 Bezier stages without any blocking modal text:
 *   Stage 0: Fly through the first rhythm ring ahead
 *   Stage 1: Hover beside the nearest floating album cover until music starts / approached
 *   Stage 2: Alight at the nearest glowing leaf-tip scenic spot & flutter to invite perching
 * Dissolves into golden stardust and gifts +2 Starlight Dew on completion or if player wanders off.
 */
export class GuideFirefly {
  constructor(scene, wingTex, glowTex, callbacks = {}) {
    this.scene = scene;
    this.callbacks = callbacks;

    this.active = false;
    this.stage = 0; // 0: ring, 1: cover, 2: perch
    this.totalTime = 0;
    this.stageTime = 0;
    this.strayTimer = 0;
    this.curveProgress = 0;
    this.flapPhase = 0;

    // Pre-allocated golden miniature guide butterfly + warm halo sprite (zero runtime allocs)
    const wingMat = new THREE.MeshBasicMaterial({
      map: wingTex || null,
      color: 0xffe28a,
      transparent: true,
      opacity: 0.96,
      alphaTest: 0.04,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0xfff4c2 });
    this.rig = createMorphoMesh(wingTex, 0.50, 0.96, { wingMat, bodyMat, antMat: bodyMat });

    this.haloMat = new THREE.SpriteMaterial({
      map: glowTex || null,
      color: 0xffd268,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.halo = new THREE.Sprite(this.haloMat);
    this.halo.scale.set(2.9, 2.9, 1);
    this.rig.group.add(this.halo);

    this.rig.group.visible = false;
    if (scene && typeof scene.add === 'function') {
      scene.add(this.rig.group);
    }

    // Pre-allocated Bezier control vectors & scratch vectors
    this._p0 = new THREE.Vector3();
    this._p1 = new THREE.Vector3();
    this._p2 = new THREE.Vector3();
    this._p3 = new THREE.Vector3();
    this._curve = new THREE.CubicBezierCurve3(this._p0, this._p1, this._p2, this._p3);
    this._pos = new THREE.Vector3();
    this._prevPos = new THREE.Vector3();
    this._velDir = new THREE.Vector3();
    this._targetRing = new THREE.Vector3();
    this._targetCover = new THREE.Vector3();
    this._targetPerch = new THREE.Vector3();
    this._dustVel = new THREE.Vector3();
  }

  hasCompletedBefore() {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(GUIDE_FIREFLY_KEY) === '1';
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  _markCompleted() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(GUIDE_FIREFLY_KEY, '1');
      }
    } catch (_) { /* ignore */ }
  }

  resetCompletedFlag() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(GUIDE_FIREFLY_KEY);
      }
    } catch (_) { /* ignore */ }
  }

  isActive() {
    return this.active;
  }

  _setupBezierTo(fromPos, toPos, arcLift = 1.8) {
    this._p0.copy(fromPos);
    this._p3.copy(toPos);
    this._p1.copy(fromPos).lerp(toPos, 0.33);
    this._p1.y += arcLift;
    this._p1.x += 1.4;
    this._p2.copy(fromPos).lerp(toPos, 0.68);
    this._p2.y += arcLift * 0.7;
    this._p2.x -= 1.1;
    this.curveProgress = 0;
    this.stageTime = 0;
  }

  /**
   * Launch onboarding if never completed (or if force=true on Sanctuary Reset).
   */
  startIfEligible(ctx = {}, force = false) {
    if (!force && this.hasCompletedBefore()) return false;
    const { playerPos, fwdVec, ringPos, coverPos, perchPos } = ctx;
    if (!playerPos || !fwdVec) return false;

    this._pos.copy(playerPos).addScaledVector(fwdVec, 3.2);
    this._pos.y += 0.65;
    this._prevPos.copy(this._pos);

    if (ringPos) {
      this._targetRing.copy(ringPos);
    } else {
      this._targetRing.copy(playerPos).addScaledVector(fwdVec, 13.5);
      this._targetRing.y += 1.0;
    }

    if (coverPos) {
      this._targetCover.copy(coverPos);
    } else {
      this._targetCover.copy(this._targetRing).addScaledVector(fwdVec, 12.0);
    }

    if (perchPos) {
      this._targetPerch.copy(perchPos);
    } else {
      this._targetPerch.set(playerPos.x + 6.0, Math.max(-2.0, playerPos.y - 2.0), playerPos.z - 16.0);
    }

    this.active = true;
    this.stage = 0;
    this.totalTime = 0;
    this.strayTimer = 0;
    this.rig.group.visible = true;
    this.rig.group.position.copy(this._pos);
    this._setupBezierTo(this._pos, this._targetRing, 1.6);
    return true;
  }

  _finish(stardust, audio, world, reason = 'completed') {
    if (!this.active) return;
    this.active = false;
    this.rig.group.visible = false;
    this._markCompleted();

    if (stardust && typeof stardust.burst === 'function') {
      stardust.burst(this._pos, 32, 5.4);
    }
    if (world && typeof world.spawnCausticRing === 'function') {
      world.spawnCausticRing(this._pos, new THREE.Vector3(0, 1, 0), 3.8, 0xffd875);
    }
    if (audio && typeof audio.playInstrument === 'function') {
      audio.playInstrument('kalimba', this._pos, 0, { vel: 0.65 });
      audio.playInstrument('kalimba', this._pos, 2, { vel: 0.65, delay: 0.12 });
      audio.playInstrument('kalimba', this._pos, 4, { vel: 0.72, delay: 0.24 });
    }
    if (this.callbacks && typeof this.callbacks.onComplete === 'function') {
      this.callbacks.onComplete({ reason, rewardedDew: 2 });
    }
  }

  update(dt, t, ctx = {}) {
    if (!this.active) return;
    const { playerPos, musicActive, perched, ringPassed, stardust, audio, world } = ctx;
    if (!playerPos) return;

    this.totalTime += dt;
    this.stageTime += dt;
    this._prevPos.copy(this._pos);

    // Total 30s ceiling or player straying > 44m away
    const distToPlayer = this._pos.distanceTo(playerPos);
    if (distToPlayer > 44.0) {
      this.strayTimer += dt;
    } else {
      this.strayTimer = Math.max(0, this.strayTimer - dt * 2.0);
    }
    if (this.totalTime >= 30.0 || this.strayTimer >= 2.6) {
      this._finish(stardust, audio, world, this.strayTimer >= 2.6 ? 'strayed' : 'timeout');
      return;
    }

    if (this.stage === 0) {
      this.curveProgress = Math.min(1.0, this.curveProgress + dt * 0.42);
      this._curve.getPoint(this.curveProgress, this._pos);
      if (this.curveProgress >= 1.0) {
        // Gentle beckoning hover loop just past the ring
        this._pos.x = this._targetRing.x + Math.cos(t * 2.4) * 1.1;
        this._pos.y = this._targetRing.y + Math.sin(t * 3.2) * 0.45;
        this._pos.z = this._targetRing.z + Math.sin(t * 2.4) * 1.1;
      }
      if (ringPassed || playerPos.distanceTo(this._targetRing) < 5.2 || this.stageTime >= 9.5) {
        this.stage = 1;
        this._setupBezierTo(this._pos, this._targetCover, 2.2);
      }
    } else if (this.stage === 1) {
      this.curveProgress = Math.min(1.0, this.curveProgress + dt * 0.38);
      this._curve.getPoint(this.curveProgress, this._pos);
      if (this.curveProgress >= 1.0) {
        // Orbit around the floating album cover waiting for music
        this._pos.x = this._targetCover.x + Math.cos(t * 2.0) * 1.85;
        this._pos.y = this._targetCover.y + 0.35 + Math.sin(t * 2.8) * 0.35;
        this._pos.z = this._targetCover.z + Math.sin(t * 2.0) * 1.85;
      }
      if ((this.stageTime > 1.8 && musicActive) || playerPos.distanceTo(this._targetCover) < 4.6 || this.stageTime >= 10.5) {
        this.stage = 2;
        this._setupBezierTo(this._pos, this._targetPerch, 1.9);
      }
    } else {
      this.curveProgress = Math.min(1.0, this.curveProgress + dt * 0.40);
      this._curve.getPoint(this.curveProgress, this._pos);
      if (this.curveProgress >= 1.0) {
        // Perched on leaf tip, gently trembling wings to invite perching
        this._pos.copy(this._targetPerch);
        this._pos.y += 0.22 + Math.sin(t * 4.5) * 0.06;
      }
      if ((this.curveProgress >= 0.9 && (perched || playerPos.distanceTo(this._targetPerch) < 4.4)) || this.stageTime >= 9.5) {
        this._finish(stardust, audio, world, 'completed');
        return;
      }
    }

    // Orient & animate wings
    this._velDir.subVectors(this._pos, this._prevPos);
    const moveLen = this._velDir.length();
    if (moveLen > 0.002) {
      const yaw = Math.atan2(-this._velDir.x, -this._velDir.z);
      const pitch = Math.asin(Math.max(-0.65, Math.min(0.65, this._velDir.y / moveLen)));
      this.rig.group.rotation.order = 'YXZ';
      this.rig.group.rotation.set(pitch * 0.7, yaw, Math.sin(t * 2.4) * 0.16);
    }
    const perchedPose = this.stage === 2 && this.curveProgress >= 1.0;
    this.flapPhase += dt * Math.PI * 2 * (perchedPose ? 2.1 : 4.2);
    this.rig.setFlap(this.flapPhase, perchedPose ? 0.85 : 1.08, perchedPose ? 0.05 : -0.38, 0);
    this.rig.group.position.copy(this._pos);
    this.haloMat.opacity = 0.62 + 0.24 * Math.sin(t * 5.0);

    if (stardust && Math.random() < 0.55) {
      this._dustVel.set((Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6);
      stardust.emit(this._pos, this._dustVel, 0xffdc78, 0.85, 1);
    }
  }
}
