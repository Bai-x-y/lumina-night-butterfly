import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

/**
 * Registry of optional high-detail Blender .glb assets stored under assets/models/.
 * When served over HTTP (e.g. via scripts/lx_bridge.mjs), any present .glb file is
 * automatically loaded on demand (with Draco decompression), normalized to unit
 * pivot/scale, and batched via THREE.InstancedMesh per realm root. On file:// or when
 * a .glb is absent, the organic procedural geometry fallback remains active cleanly.
 */
export const MODEL_MANIFEST = {
  ancient_tree: { url: 'assets/models/ancient_tree.glb', normMode: 'height' },
  branch_coral: { url: 'assets/models/branch_coral.glb', normMode: 'height' },
  sea_anemone: { url: 'assets/models/sea_anemone.glb', normMode: 'height' },
  crystal_cluster: { url: 'assets/models/crystal_cluster.glb', normMode: 'height' },
  ancient_arch: { url: 'assets/models/ancient_arch.glb', normMode: 'width' },
  star_lotus: { url: 'assets/models/star_lotus.glb', normMode: 'width' },
  glow_mushroom: { url: 'assets/models/glow_mushroom.glb', normMode: 'width' },
  star_obelisk: { url: 'assets/models/star_obelisk.glb', normMode: 'height' },
  star_lantern_pillar: { url: 'assets/models/star_lantern_pillar.glb', normMode: 'height' },
  moss_boulder: { url: 'assets/models/moss_boulder.glb', normMode: 'width' },
  basalt_cliff: { url: 'assets/models/basalt_cliff.glb', normMode: 'height' },
  ruin_colonnade: { url: 'assets/models/ruin_colonnade.glb', normMode: 'height' },
};

const _slotPos = new THREE.Vector3();
const _slotEuler = new THREE.Euler();
const _slotQuat = new THREE.Quaternion();
const _slotScale = new THREE.Vector3();
const _invRootMat = new THREE.Matrix4();
const _tmpSlotLocal = new THREE.Matrix4();
const _tmpBaseMat = new THREE.Matrix4();
const _tmpFinalMat = new THREE.Matrix4();

function extractTemplatePrimitives(normalizedGroup) {
  normalizedGroup.updateMatrixWorld(true);
  const primitives = [];
  normalizedGroup.traverse((obj) => {
    if (!obj || !obj.isMesh || !obj.geometry) return;
    primitives.push({
      geometry: obj.geometry,
      material: obj.material,
      localMatrix: obj.matrixWorld.clone(),
    });
  });
  return primitives;
}

function computeSlotLocalMatrix(opts, outMatrix) {
  if (opts.positionOffset && Array.isArray(opts.positionOffset)) {
    _slotPos.set(opts.positionOffset[0], opts.positionOffset[1], opts.positionOffset[2]);
  } else {
    _slotPos.set(0, 0, 0);
  }
  if (opts.rotation && Array.isArray(opts.rotation)) {
    _slotEuler.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
    _slotQuat.setFromEuler(_slotEuler);
  } else {
    _slotQuat.identity();
  }
  const ts = opts.targetScale;
  if (Array.isArray(ts) && ts.length === 3) {
    _slotScale.set(ts[0], ts[1], ts[2]);
  } else if (typeof ts === 'number' && Number.isFinite(ts)) {
    _slotScale.set(ts, ts, ts);
  } else {
    _slotScale.set(1, 1, 1);
  }
  return outMatrix.compose(_slotPos, _slotQuat, _slotScale);
}

function normalizeGlbTemplate(sceneObj, normMode = 'height') {
  sceneObj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(sceneObj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const refDim = normMode === 'width'
    ? Math.max(0.001, size.x, size.z)
    : Math.max(0.001, size.y);
  const scale = 1.0 / refDim;

  const wrapper = new THREE.Group();
  const inner = new THREE.Group();
  inner.position.set(-center.x, -box.min.y, -center.z);
  inner.add(sceneObj);
  inner.scale.setScalar(scale);
  inner.position.multiplyScalar(scale);
  wrapper.add(inner);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function applyGlbToSlot(slot, template) {
  const { hostGroup, fallbackObject, opts } = slot;
  if (!hostGroup) return;

  const inst = template.clone(true);
  const ts = opts.targetScale;
  if (Array.isArray(ts) && ts.length === 3) {
    inst.scale.set(ts[0], ts[1], ts[2]);
  } else if (typeof ts === 'number' && Number.isFinite(ts)) {
    inst.scale.setScalar(ts);
  }
  if (opts.positionOffset && Array.isArray(opts.positionOffset)) {
    inst.position.set(opts.positionOffset[0], opts.positionOffset[1], opts.positionOffset[2]);
  }
  if (opts.rotation && Array.isArray(opts.rotation)) {
    inst.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  }

  inst.traverse((obj) => {
    if (!obj || !obj.isMesh) return;
    if (opts.castShadow !== undefined) obj.castShadow = Boolean(opts.castShadow);
    if (opts.receiveShadow !== undefined) obj.receiveShadow = Boolean(opts.receiveShadow);
    if (obj.material && opts.emissiveTint !== undefined) {
      obj.material = obj.material.clone();
      if (obj.material.emissive) {
        obj.material.emissive.setHex(opts.emissiveTint);
        if (typeof opts.emissiveIntensity === 'number') {
          obj.material.emissiveIntensity = opts.emissiveIntensity;
        }
      }
    }
  });

  if (fallbackObject && fallbackObject.parent === hostGroup) {
    hostGroup.remove(fallbackObject);
  }
  hostGroup.add(inst);
  slot.activeObject = inst;
}

export function createHybridAssetRegistry() {
  const slots = new Map();
  const loadedTemplates = new Map();
  const batches = new Map();
  const inFlight = new Map();
  let autoLoadActive = false;
  let onBatchRebuiltCb = null;
  let sharedLoader = null;
  let dracoLoader = null;

  function setOnBatchRebuilt(fn) {
    onBatchRebuiltCb = typeof fn === 'function' ? fn : null;
  }

  function isHttpOrigin() {
    return typeof window !== 'undefined' && Boolean(window.location) && /^https?:$/i.test(window.location.protocol);
  }

  function getBatchKey(key, opts) {
    const root = opts.batchRoot;
    const tintHex = opts.emissiveTint !== undefined ? opts.emissiveTint : 'none';
    const tintInt = typeof opts.emissiveIntensity === 'number' ? opts.emissiveIntensity.toFixed(2) : 'none';
    const shadowFlag = (opts.castShadow ? 1 : 0) | (opts.receiveShadow ? 2 : 0);
    return `${key}::${root.uuid}::${tintHex}::${tintInt}::${shadowFlag}`;
  }

  function addSlotToBatch(slot) {
    const batchKey = getBatchKey(slot.key, slot.opts);
    let batch = batches.get(batchKey);
    if (!batch) {
      batch = {
        batchKey,
        key: slot.key,
        batchRoot: slot.opts.batchRoot,
        tintSpec: {
          emissiveTint: slot.opts.emissiveTint,
          emissiveIntensity: slot.opts.emissiveIntensity,
        },
        castShadow: slot.opts.castShadow !== undefined ? Boolean(slot.opts.castShadow) : undefined,
        receiveShadow: slot.opts.receiveShadow !== undefined ? Boolean(slot.opts.receiveShadow) : undefined,
        slots: [],
        instMeshes: [],
        dynamic: false,
      };
      batches.set(batchKey, batch);
    }
    batch.slots.push(slot);
    if (slot.opts.dynamic) batch.dynamic = true;
    return batch;
  }

  function rebuildBatch(batch, template) {
    if (!batch || !template || !batch.batchRoot || batch.slots.length === 0) return;

    for (const entry of batch.instMeshes) {
      if (entry.instMesh && entry.instMesh.parent === batch.batchRoot) {
        batch.batchRoot.remove(entry.instMesh);
      }
    }
    batch.instMeshes = [];

    for (const slot of batch.slots) {
      if (slot.fallbackObject && slot.fallbackObject.parent === slot.hostGroup) {
        slot.hostGroup.remove(slot.fallbackObject);
      }
      slot.activeObject = null;
    }

    batch.batchRoot.updateMatrixWorld(true);
    _invRootMat.copy(batch.batchRoot.matrixWorld).invert();

    const slotRootMatrices = batch.slots.map((slot) => {
      computeSlotLocalMatrix(slot.opts, _tmpSlotLocal);
      const m = new THREE.Matrix4();
      m.multiplyMatrices(_invRootMat, slot.hostGroup.matrixWorld).multiply(_tmpSlotLocal);
      return m;
    });

    for (const prim of template.primitives) {
      let mat = prim.material;
      if (mat && batch.tintSpec.emissiveTint !== undefined) {
        mat = mat.clone();
        if (mat.emissive) {
          mat.emissive.setHex(batch.tintSpec.emissiveTint);
          if (typeof batch.tintSpec.emissiveIntensity === 'number') {
            mat.emissiveIntensity = batch.tintSpec.emissiveIntensity;
          }
        }
      }
      const instMesh = new THREE.InstancedMesh(prim.geometry, mat, batch.slots.length);
      instMesh.frustumCulled = false;
      if (batch.castShadow !== undefined) instMesh.castShadow = batch.castShadow;
      if (batch.receiveShadow !== undefined) instMesh.receiveShadow = batch.receiveShadow;

      for (let i = 0; i < batch.slots.length; i++) {
        _tmpFinalMat.multiplyMatrices(slotRootMatrices[i], prim.localMatrix);
        instMesh.setMatrixAt(i, _tmpFinalMat);
      }
      instMesh.instanceMatrix.needsUpdate = true;
      batch.batchRoot.add(instMesh);
      batch.instMeshes.push({ instMesh, primLocalMatrix: prim.localMatrix });
    }
    batch.dynamic = batch.slots.some((s) => Boolean(s.opts.dynamic));
    if (onBatchRebuiltCb && batch.batchRoot) {
      try {
        onBatchRebuiltCb(batch.batchRoot, batch.key);
      } catch (_) { /* ignore post-batch hook errors */ }
    }
  }

  function ensureLoaded(key) {
    const meta = MODEL_MANIFEST[key];
    if (!meta || loadedTemplates.has(key) || !isHttpOrigin()) return Promise.resolve(null);
    if (inFlight.has(key)) return inFlight.get(key);

    if (!sharedLoader) {
      sharedLoader = new GLTFLoader();
      try {
        dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('assets/draco/');
        sharedLoader.setDRACOLoader(dracoLoader);
      } catch (_) {
        dracoLoader = null;
      }
    }
    const p = (async () => {
      try {
        const probe = await fetch(meta.url, { method: 'HEAD', cache: 'no-cache' });
        if (!probe.ok) return null;

        const gltf = await sharedLoader.loadAsync(meta.url);
        if (!gltf || !gltf.scene) return null;

        const normalized = normalizeGlbTemplate(gltf.scene, meta.normMode);
        const template = {
          scene: normalized,
          primitives: extractTemplatePrimitives(normalized),
        };
        loadedTemplates.set(key, template);

        const keySlots = slots.get(key) || [];
        const touchedBatches = new Set();
        for (const slot of keySlots) {
          if (slot.opts.batchRoot) {
            const batch = addSlotToBatch(slot);
            touchedBatches.add(batch);
          } else {
            applyGlbToSlot(slot, template.scene);
          }
        }
        for (const batch of touchedBatches) {
          rebuildBatch(batch, template);
        }
        return template;
      } catch (_) {
        return null;
      }
    })();

    inFlight.set(key, p);
    return p;
  }

  function registerSlot(key, hostGroup, fallbackObject, opts = {}) {
    if (!hostGroup) return null;
    if (fallbackObject) {
      hostGroup.add(fallbackObject);
    }
    const slot = { key, hostGroup, fallbackObject, activeObject: fallbackObject, opts };
    if (!slots.has(key)) slots.set(key, []);
    slots.get(key).push(slot);

    const existingTpl = loadedTemplates.get(key);
    if (existingTpl) {
      if (opts.batchRoot) {
        const batch = addSlotToBatch(slot);
        rebuildBatch(batch, existingTpl);
      } else {
        applyGlbToSlot(slot, existingTpl.scene);
      }
    } else if (autoLoadActive) {
      void ensureLoaded(key);
    }
    return slot;
  }

  function updateDynamicBatches(activeRealmGroup = null) {
    for (const batch of batches.values()) {
      if (!batch.dynamic || batch.instMeshes.length === 0 || !batch.batchRoot) continue;
      if (activeRealmGroup && batch.batchRoot !== activeRealmGroup) continue;

      batch.batchRoot.updateMatrixWorld(true);
      _invRootMat.copy(batch.batchRoot.matrixWorld).invert();

      for (let i = 0; i < batch.slots.length; i++) {
        const slot = batch.slots[i];
        computeSlotLocalMatrix(slot.opts, _tmpSlotLocal);
        _tmpBaseMat.multiplyMatrices(_invRootMat, slot.hostGroup.matrixWorld).multiply(_tmpSlotLocal);
        for (const entry of batch.instMeshes) {
          _tmpFinalMat.multiplyMatrices(_tmpBaseMat, entry.primLocalMatrix);
          entry.instMesh.setMatrixAt(i, _tmpFinalMat);
        }
      }
      for (const entry of batch.instMeshes) {
        entry.instMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function getBatchStats() {
    let instancedDrawCalls = 0;
    let instancedSlots = 0;
    for (const batch of batches.values()) {
      instancedDrawCalls += batch.instMeshes.length;
      instancedSlots += batch.slots.length;
    }
    return {
      batchCount: batches.size,
      instancedDrawCalls,
      instancedSlots,
    };
  }

  async function loadAllAvailable() {
    autoLoadActive = true;
    if (!isHttpOrigin()) return [];

    const registeredKeys = Array.from(slots.keys());
    for (const key of registeredKeys) {
      await ensureLoaded(key);
      await new Promise((resolve) => setTimeout(resolve, 45));
    }
    return getLoadedKeys();
  }

  function getLoadedKeys() {
    return Array.from(loadedTemplates.keys());
  }

  return {
    registerSlot,
    loadAllAvailable,
    updateDynamicBatches,
    getBatchStats,
    getLoadedKeys,
    setOnBatchRebuilt,
  };
}
