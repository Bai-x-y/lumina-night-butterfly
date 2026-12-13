import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { makeGlowTexture, makeGroundTexture, makeLeafTextures, makeWingTexture } from './textures.js';
import { AudioEngine, MOODS } from './audio.js';
import { buildWorld } from './world.js';
import { FlockManager, PlayerWingRig, StardustSystem } from './butterflies.js';
import { DEW_SPECTRA, SPECIES, WildEcosystem } from './sanctuary.js';
import { REALMS } from './realms.js';
import { CinemaLensPass } from './postfx.js';
import { EchoManager } from './echoes.js';
import { parseLocalFolderFiles, parseStandaloneLyricFiles, inspectLocalFileList, reparseLegacyLocalTracks, parseTrackFilename } from './subsonic.js';
import { LxMusicClient, loadLxConfig, saveLxConfig, detectLxBridge, parseLxPlaylistFile, loadSavedLxFavorites, buildLxSearchPlaySchemeUrl } from './lxmusic.js';
import { saveLocalTracksToDb, loadLocalTracksFromDb, swapLocalTracksMetaInDb, updateLocalTracksLyricsInDb } from './localdb.js';
import { readAudioFileTags } from './audiotags.js';
import { AUDIUS_PRESETS, fetchAudiusTrending, searchAudiusTracks, fetchAudiusTracksForRealm } from './audius.js';
import { MUSICDL_SOURCE_OPTIONS, MUSICDL_PRESETS, checkMusicDlHealth, searchMusicDlTracks, saveMusicDlTrack } from './musicdl.js';
import { toSimplifiedChinese } from './zhconv.js';
import { RhythmRingManager, MemoryOrbManager } from './rhythmrings.js';
import { SonicSurfTrack } from './surftrack.js';
import { LightPaintManager } from './lightpaint.js';
import { loadSavedQuotes, saveQuote, deleteSavedQuote, normalizeQuoteText, renderLyricPostcard, loadCorsSafeImage } from './quotes.js';
import { AutopilotController } from './autopilot.js';
import { extractDominantColorFromImage } from './colortint.js';
import { ExplorationManager } from './exploration.js';
import { EcologyManager, PHOTO_MISSIONS } from './ecology.js';
import { LightNestManager, NEST_CATALOG } from './nest.js';
import { RadialMenu } from './radialMenu.js';
import { GuideFirefly } from './guideFirefly.js';
import { SkyHarpManager } from './skyHarp.js';
import { EchoButterflyManager } from './echoButterfly.js';
import { createOpeningCg } from './introCg.js';

// DOM Elements
const stageEl = document.getElementById('stage');
const realmFadeEl = document.getElementById('realm-fade');
const startScreen = document.getElementById('start-screen');
const startRealmPillsEl = document.getElementById('start-realm-pills');
const pauseScreen = document.getElementById('pause-screen');
const pauseRealmPillsEl = document.getElementById('pause-realm-pills');
const btnStart = document.getElementById('btn-start');
const btnReplayCg = document.getElementById('btn-replay-cg');
const openingCgEl = document.getElementById('opening-cg');
const openingCgCanvas = document.getElementById('opening-cg-canvas');
const btnSkipCg = document.getElementById('btn-skip-cg');
const openingCgSubEl = document.getElementById('opening-cg-sub');
const openingCgTitleEl = document.getElementById('opening-cg-title');
const openingCgBarTop = document.getElementById('opening-cg-bar-top');
const openingCgBarBot = document.getElementById('opening-cg-bar-bot');
const btnResume = document.getElementById('btn-resume');
const btnPauseCodex = document.getElementById('btn-pause-codex');
const btnPauseEcho = document.getElementById('btn-pause-echo');
const btnPausePhoto = document.getElementById('btn-pause-photo');
const btnClearDew = document.getElementById('btn-clear-dew');
const btnReset = document.getElementById('btn-reset');
const volSlider = document.getElementById('vol-slider');
const weatherPillsEl = document.getElementById('weather-pills');
const moodPillsEl = document.getElementById('mood-pills');
const qualityPillsEl = document.getElementById('quality-pills');
const lyricModePillsEl = document.getElementById('lyric-mode-pills');
const rhythmRingPillsEl = document.getElementById('rhythm-ring-pills');
const surfTrackPillsEl = document.getElementById('surf-track-pills');
const lightPaintPillsEl = document.getElementById('light-paint-pills');
const albumTintPillsEl = document.getElementById('album-tint-pills');
const auroraSkyPillsEl = document.getElementById('aurora-sky-pills');
const btnPauseAutopilot = document.getElementById('btn-pause-autopilot');

const hudEl = document.getElementById('hud');
const orbsEl = document.getElementById('cluster-orbs');
const btnCodexPill = document.getElementById('btn-codex-pill');
const codexCountEl = document.getElementById('codex-count');
const btnEchoPill = document.getElementById('btn-echo-pill');
const echoCountEl = document.getElementById('echo-count');
const btnExplorePill = document.getElementById('btn-explore-pill');
const exploreCountEl = document.getElementById('explore-count');
const btnNestPill = document.getElementById('btn-nest-pill');
const starlightDewCountEl = document.getElementById('starlight-dew-count');
const nestBarEl = document.getElementById('nest-bar');
const nestDewLabelEl = document.getElementById('nest-dew-label');
const btnNestPlace = document.getElementById('btn-nest-place');
const btnNestUndo = document.getElementById('btn-nest-undo');
const btnNestClose = document.getElementById('btn-nest-close');
const echoRecordOverlayEl = document.getElementById('echo-record-overlay');
const echoRecordHudEl = document.getElementById('echo-record-hud');
const echoRecordRingFgEl = document.getElementById('echo-record-ring-fg');
const echoRecordLabelEl = document.getElementById('echo-record-label');
const skyHarpBarEl = document.getElementById('sky-harp-bar');
const skyHarpStatusEl = document.getElementById('sky-harp-status');
const btnHarpUndo = document.getElementById('btn-harp-undo');
const btnHarpClear = document.getElementById('btn-harp-clear');
const btnEchoBflyClear = document.getElementById('btn-echo-bfly-clear');
const realmBadgeEl = document.getElementById('realm-badge');
const envStatusEl = document.getElementById('env-status');
const camBadgeEl = document.getElementById('cam-badge');
const reticleEl = document.getElementById('reticle');
const perchHintEl = document.getElementById('perch-hint');
const portalHintEl = document.getElementById('portal-hint');
const ringFlowPillEl = document.getElementById('ring-flow-pill');
const autopilotPillEl = document.getElementById('autopilot-pill');
const wayfinderPillEl = document.getElementById('wayfinder-pill');
const dewPaletteEl = document.getElementById('dew-palette');
const toastEl = document.getElementById('toast');
const hintEl = document.getElementById('controls-hint');

const photoBarEl = document.getElementById('photo-bar');
const photoFocusEl = document.getElementById('photo-focus');
const photoApertureEl = document.getElementById('photo-aperture');
const photoExposureEl = document.getElementById('photo-exposure');
const photoPostcardToggleEl = document.getElementById('photo-postcard-toggle');
const photoQuoteTagEl = document.getElementById('photo-quote-tag');
const photoFramingGaugeEl = document.getElementById('photo-framing-gauge');
const photoMissionTagEl = document.getElementById('photo-mission-tag');
const btnPhotoSnapCheck = document.getElementById('btn-photo-snap-check');
const btnPhotoShot = document.getElementById('btn-photo-shot');
const btnPhotoExit = document.getElementById('btn-photo-exit');

const touchFlyBtn = document.getElementById('touch-fly');
const touchDewBtn = document.getElementById('touch-dew');
const touchPulseBtn = document.getElementById('touch-pulse');
const touchPerchBtn = document.getElementById('touch-perch');
const touchRealmBtn = document.getElementById('touch-realm');

const echoCardEl = document.getElementById('echo-card');
const btnPlayerAutopilot = document.getElementById('btn-player-autopilot');
const echoCardCoverEl = document.getElementById('echo-card-cover');
const echoCardBadgeEl = document.getElementById('echo-card-badge');
const echoCardTitleEl = document.getElementById('echo-card-title');
const echoCardMetaEl = document.getElementById('echo-card-meta');
const btnPlayerPrev = document.getElementById('btn-player-prev');
const btnPlayerToggle = document.getElementById('btn-player-toggle');
const btnPlayerNext = document.getElementById('btn-player-next');
const btnPlayerStop = document.getElementById('btn-player-stop');
const playerProgressTrack = document.getElementById('player-progress-track');
const playerProgressFill = document.getElementById('player-progress-fill');
const playerTimeCurEl = document.getElementById('player-time-cur');
const playerTimeDurEl = document.getElementById('player-time-dur');
const lyricSyncBarEl = document.getElementById('lyric-sync-bar');
const lyricSyncBadgeEl = document.getElementById('lyric-sync-badge');
const lyricOffsetTagEl = document.getElementById('lyric-offset-tag');
const btnLyricPick = document.getElementById('btn-lyric-pick');
const lyricPickerPopoverEl = document.getElementById('lyric-picker-popover');
const lyricPickerListEl = document.getElementById('lyric-picker-list');
const lyricPickerPresetsEl = document.getElementById('lyric-picker-presets');
const btnCloseLyricPicker = document.getElementById('btn-close-lyric-picker');
const eqBarEls = Array.from(document.querySelectorAll('#player-eq-bars span'));
const btnLyricTune = document.getElementById('btn-lyric-tune');
const btnLyricBack5 = document.getElementById('btn-lyric-back5');
const btnLyricBack1 = document.getElementById('btn-lyric-back1');
const btnLyricFwd1 = document.getElementById('btn-lyric-fwd1');
const btnLyricFwd5 = document.getElementById('btn-lyric-fwd5');
const btnCatchLyric = document.getElementById('btn-catch-lyric');

const lyricStageEl = document.getElementById('lyric-stage');
const lyricPrevEl = document.getElementById('lyric-prev');
const lyricCurrEl = document.getElementById('lyric-curr');
const lyricNextEl = document.getElementById('lyric-next');

const echoModal = document.getElementById('echo-modal');
const journalTabSongs = document.getElementById('journal-tab-songs');
const journalTabQuotes = document.getElementById('journal-tab-quotes');
const quotesCountEl = document.getElementById('quotes-count');
const quotesSectionEl = document.getElementById('quotes-section');
const quotesGridEl = document.getElementById('quotes-grid');
const librarySourceBoxEl = document.getElementById('library-source-box');
const echoGrid = document.getElementById('echo-grid');
const btnPlantEcho = document.getElementById('btn-plant-echo');
const btnStopPin = document.getElementById('btn-stop-pin');
const btnCloseEcho = document.getElementById('btn-close-echo');
const echoEditor = document.getElementById('echo-editor');
const edHeading = document.getElementById('ed-heading');
const edTitle = document.getElementById('ed-title');
const edArtist = document.getElementById('ed-artist');
const edCopy = document.getElementById('ed-copy');
const edLyrics = document.getElementById('ed-lyrics');
const btnEdAudio = document.getElementById('btn-ed-audio');
const btnEdLrc = document.getElementById('btn-ed-lrc');
const btnEdCover = document.getElementById('btn-ed-cover');
const edAudioName = document.getElementById('ed-audio-name');
const btnEdSave = document.getElementById('btn-ed-save');
const btnEdCancel = document.getElementById('btn-ed-cancel');
const echoAudioFile = document.getElementById('echo-audio-file');
const echoLrcFile = document.getElementById('echo-lrc-file');
const echoCoverFile = document.getElementById('echo-cover-file');
const btnToggleLocal = document.getElementById('btn-toggle-local');
const localImportPanelEl = document.getElementById('local-import-panel');
const btnImportFolder = document.getElementById('btn-import-folder');
const btnImportFiles = document.getElementById('btn-import-files');
const btnRotateRealmPage = document.getElementById('btn-rotate-realm-page');
const rotateRealmPageLabel = document.getElementById('rotate-realm-page-label');
const cbAutoSaveLrc = document.getElementById('cb-auto-save-lrc');
const btnSaveActiveLrc = document.getElementById('btn-save-active-lrc');
const btnRestoreRealmTracks = document.getElementById('btn-restore-realm-tracks');
const btnToggleLx = document.getElementById('btn-toggle-lx');
const btnImportLxmc = document.getElementById('btn-import-lxmc');
const echoLxmcInput = document.getElementById('echo-lxmc-input');
const btnToggleMusicDl = document.getElementById('btn-toggle-musicdl');
const musicdlPanelEl = document.getElementById('musicdl-panel');
const musicdlSearchInput = document.getElementById('musicdl-search-input');
const btnMusicDlSearch = document.getElementById('btn-musicdl-search');
const btnMusicDlFillRealm = document.getElementById('btn-musicdl-fill-realm');
const musicdlSourceChipsEl = document.getElementById('musicdl-source-chips');
const musicdlPresetChipsEl = document.getElementById('musicdl-preset-chips');
const musicdlStatusEl = document.getElementById('musicdl-status');
const musicdlResultsEl = document.getElementById('musicdl-results');
const btnToggleAudius = document.getElementById('btn-toggle-audius');
const audiusPanelEl = document.getElementById('audius-panel');
const audiusSearchInput = document.getElementById('audius-search-input');
const btnAudiusSearch = document.getElementById('btn-audius-search');
const btnAudiusFillRealm = document.getElementById('btn-audius-fill-realm');
const audiusPresetChipsEl = document.getElementById('audius-preset-chips');
const audiusStatusEl = document.getElementById('audius-status');
const audiusResultsEl = document.getElementById('audius-results');
const lxPanelEl = document.getElementById('lx-panel');
const lxUrlInput = document.getElementById('lx-url');
const btnLxConnect = document.getElementById('btn-lx-connect');
const btnLxDisconnect = document.getElementById('btn-lx-disconnect');
const lxAutoConnectCb = document.getElementById('lx-auto-connect');
const lxStatusEl = document.getElementById('lx-status');
const echoFolderInput = document.getElementById('echo-folder-input');
const echoFilesInput = document.getElementById('echo-files-input');
const librarySourceStatusEl = document.getElementById('library-source-status');

const discoveryBanner = document.getElementById('discovery-banner');
const discImg = document.getElementById('disc-img');
const discTitle = document.getElementById('disc-title');
const discSub = document.getElementById('disc-sub');

const codexModal = document.getElementById('codex-modal');
const codexGrid = document.getElementById('codex-grid');
const btnCloseCodex = document.getElementById('btn-close-codex');

function makeSvgIcon(iconId, cls = 'ui-icon-sm') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${iconId}`);
  svg.appendChild(use);
  return svg;
}

function setBtnIconLabel(btn, iconId, label) {
  btn.textContent = '';
  btn.appendChild(makeSvgIcon(iconId));
  const span = document.createElement('span');
  span.textContent = label;
  btn.appendChild(span);
}

function setPlayerToggleState(isPaused) {
  btnPlayerToggle.dataset.state = isPaused ? 'paused' : 'playing';
  btnPlayerToggle.setAttribute('aria-label', isPaused ? '继续播放' : '暂停播放');
}

function applyUiAccentTint(hexOrNull) {
  const rootStyle = document.documentElement.style;
  if (typeof hexOrNull === 'number' && Number.isFinite(hexOrNull)) {
    const r = (hexOrNull >> 16) & 255;
    const g = (hexOrNull >> 8) & 255;
    const b = hexOrNull & 255;
    const fr = Math.min(255, Math.round(r * 0.72 + 72));
    const fg = Math.min(255, Math.round(g * 0.72 + 72));
    const fb = Math.min(255, Math.round(b * 0.72 + 72));
    rootStyle.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
    rootStyle.setProperty('--accent-hex', `#${hexOrNull.toString(16).padStart(6, '0')}`);
    rootStyle.setProperty('--accent-fill', `rgb(${fr}, ${fg}, ${fb})`);
  } else {
    rootStyle.removeProperty('--accent-rgb');
    rootStyle.removeProperty('--accent-hex');
    rootStyle.removeProperty('--accent-fill');
  }
}

// Renderer & postprocessing
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
stageEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const lyricScene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 460);
scene.add(camera);

function makeDepthTex(w, h) {
  const dt = new THREE.DepthTexture(w, h);
  dt.type = THREE.UnsignedIntType;
  dt.format = THREE.DepthFormat;
  return dt;
}
const initDpr = renderer.getPixelRatio();
const initW = Math.max(1, Math.floor(window.innerWidth * initDpr));
const initH = Math.max(1, Math.floor(window.innerHeight * initDpr));
const composerRt = new THREE.WebGLRenderTarget(initW, initH, {
  type: THREE.HalfFloatType,
  depthTexture: makeDepthTex(initW, initH),
});
const composer = new EffectComposer(renderer, composerRt);
composer.renderTarget2.depthTexture = makeDepthTex(initW, initH);
composer.addPass(new RenderPass(scene, camera));
const cinemaPass = new CinemaLensPass(camera);
cinemaPass.uniforms.uDofEnabled.value = 0.0;
composer.addPass(cinemaPass);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
  0.44,
  0.54,
  0.60,
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Procedural textures, audio, world, butterflies, ecosystem
const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;
const leafTex = makeLeafTextures(Math.min(8, maxAniso));
const textures = {
  leafMap: leafTex.map,
  leafBump: leafTex.bump,
  groundTex: makeGroundTexture(),
  wingTex: makeWingTexture(),
  glowTex: makeGlowTexture(),
};

const audio = new AudioEngine();
const world = buildWorld(scene, renderer, textures);
world.setWaterReflectionStride(2);
const stardust = new StardustSystem(scene, textures.glowTex, 1800);
const flock = new FlockManager(scene, textures.wingTex);
flock.spawnInitial(REALMS[0].spawn);
const playerWings = new PlayerWingRig(camera, scene, textures.wingTex);
playerWings.setMode(true);

// Dynamic player PointLight (shifts color with selected wing/dew spectrum!)
const playerLight = new THREE.PointLight(0x28e5ff, 2.1, 28, 1.6);
const targetLightColor = new THREE.Color(0x28e5ff);
scene.add(playerLight);

// 3D Fresnel Resonance Pulse sonar sphere (NaN-safe clamped shader)
const pulseMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.BackSide,
  uniforms: {
    uColor: { value: new THREE.Color(0x38ecff) },
    uOpacity: { value: 0 },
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
      float rim = pow(max(0.0001, 1.0 - ndv), 2.6);
      float a = clamp(rim * uOpacity, 0.0, 0.45);
      gl_FragColor = vec4(uColor * a, a);
    }
  `,
});
const pulseSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), pulseMat);
pulseSphere.visible = false;
scene.add(pulseSphere);

// Build 9 Sanctuary Cluster orbs
const orbDots = [];
for (let i = 0; i < world.totalClusters; i++) {
  const dot = document.createElement('span');
  dot.className = 'orb';
  orbsEl.appendChild(dot);
  orbDots.push(dot);
}

let toastTimer = 0;
let discTimer = 0;

function showToast(msg, duration = 2.8) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  toastTimer = duration;
}

function showDiscoveryBanner(sp, isNew) {
  const stars = '★'.repeat(sp.rarity);
  discImg.src = sp.dataUrl;
  discTitle.textContent = isNew ? `新图鉴解锁 · ${sp.name} ${stars}` : `结伴同飞 · ${sp.name} ${stars}`;
  discSub.textContent = `${sp.latin} · ${sp.wingspan} · ${sp.realmLabel || '全秘境'}`;
  discoveryBanner.classList.add('visible');
  discTimer = 3.8;
}

function syncHudOrbs() {
  for (let i = 0; i < world.clusters.length; i++) {
    orbDots[i].classList.toggle('lit', world.clusters[i].awakened);
  }
}

const ecosystem = new WildEcosystem(scene, world, audio, stardust, textures.glowTex, {
  onSpeciesRecorded: (sp, isNew, snapshot) => {
    renderCodex(snapshot);
    showDiscoveryBanner(sp, isNew);
  },
});

let ringFlowTimer = 0;
let guideRingPassedFlag = false;
let beatFxCooldown = 0;
let realmEventToastCd = 0;
let justUnperchedFlag = false;
let lastTintTrackStamp = '';
let lastApFocusEchoId = null;
const autopilot = new AutopilotController();
const memoryOrbs = new MemoryOrbManager(scene, textures.glowTex);
const rhythmRings = new RhythmRingManager(scene, world, audio, stardust, flock, textures.glowTex, {
  onRingPassed: ({ combo, spawnedEscort }) => {
    guideRingPassedFlag = true;
    if (typeof window.__recordEchoNote === 'function') {
      window.__recordEchoNote('crystalHarp', combo % 5, playerPos);
    }
    if (spawnedEscort) {
      ringFlowPillEl.textContent = `✦ 音律共振 ×${combo} · 新夜蝶加入伴飞！`;
    } else if (combo >= 6) {
      ringFlowPillEl.textContent = `✦ 心流虹翼 ×${combo} · 拖尾与和弦共鸣中`;
    } else if (combo >= 3) {
      ringFlowPillEl.textContent = `✦ 音律滑翔 ×${combo} · 蝶翼拖尾延展中`;
    } else {
      ringFlowPillEl.textContent = `✦ 音律滑翔 ×${combo} · 顺风尾流加速中`;
    }
    ringFlowPillEl.classList.add('visible');
    ringFlowTimer = 3.2;
    if (spawnedEscort) {
      showToast(`✨ 音律共振 ×${combo} · 一只新夜蝶加入伴飞！`, 2.6);
    } else if (combo === 1) {
      showToast('✦ 穿过音律星环 · 顺风尾流加速中', 2.0);
    }
  },
});

const sonicSurf = new SonicSurfTrack(scene, textures.glowTex, {
  onSurfNote: ({ combo }) => {
    ringFlowPillEl.textContent = `✦ 极光音轨冲浪 ×${combo} · A/D 切线拾音 · E/空格脱离`;
    ringFlowPillEl.classList.add('visible');
    ringFlowTimer = 3.0;
    if (combo === 1) {
      showToast('✦ 踏上极光音轨冲浪 · A/D 左右切线拾音，E/空格脱离', 2.4);
    }
  },
  onSurfStateChange: ({ attached, auto }) => {
    if (attached) {
      ringFlowPillEl.textContent = '✦ 极光音轨冲浪 · A/D 切线拾音 · 空格/S/侧移脱离';
      ringFlowPillEl.classList.add('visible');
      ringFlowTimer = 2.8;
      if (auto) {
        showToast('✦ 自然吸附极光音轨冲浪 · 空格 / S / 持续侧倾即可脱离', 2.4);
      }
    } else {
      ringFlowTimer = 0;
      ringFlowPillEl.classList.remove('visible');
    }
  },
});

const lightPaint = new LightPaintManager(scene, textures.glowTex, {
  onBlossomFormed: () => {
    showToast('✦ 光绘凝结 · 一朵星尘光花升入夜空（按 P 即可留念）', 3.2);
  },
});

const exploration = new ExplorationManager(scene, textures.glowTex, {
  onCocoonHatched: (speciesIds, pos) => ecosystem.unlockSpeciesAt(speciesIds, pos),
});

function syncExploreCount() {
  const c = exploration.getCounts();
  exploreCountEl.textContent = `${c.totalFound} / ${c.totalCount}`;
}
exploration.setRealm(REALMS[0].id);
syncExploreCount();

const nest = new LightNestManager(scene, textures.glowTex);
const ecology = new EcologyManager(scene, textures.glowTex, {
  onAwardDew: (amt, reason) => {
    const bonus = activeTrait ? (activeTrait.dewBonus || 0) : 0;
    const total = nest.addDew(amt + bonus);
    syncDewAndProgressUi();
    return total;
  },
});
ecology.setRealm(REALMS[0].id);

const EQUIPPED_SPECIES_KEY = 'lumina_equipped_species_v1';
let equippedSpeciesId = 'morpho_cyan';
try {
  const savedSp = localStorage.getItem(EQUIPPED_SPECIES_KEY);
  if (savedSp && SPECIES.some((s) => s.id === savedSp)) equippedSpeciesId = savedSp;
} catch (_) { /* ignore */ }
let activeTrait = (SPECIES.find((s) => s.id === equippedSpeciesId) || SPECIES[0]).trait;

function syncDewAndProgressUi() {
  const d = nest.getDew();
  starlightDewCountEl.textContent = `✦ ${d}`;
  nestDewLabelEl.textContent = `星光露珠 ✦ ${d}（已放 ${nest.getPlacedCount()} / 24）`;
  const ec = ecology.getCounts();
  photoMissionTagEl.textContent = `生态抓拍 ${ec.missionDone} / ${ec.missionTotal}`;
}
syncDewAndProgressUi();

function equipPlayerSpecies(speciesId, { silent = false } = {}) {
  const art = ecosystem.getSpeciesArt(speciesId);
  const sp = art.species;
  equippedSpeciesId = sp.id;
  activeTrait = sp.trait || SPECIES[0].trait;
  try {
    localStorage.setItem(EQUIPPED_SPECIES_KEY, sp.id);
  } catch (_) { /* ignore */ }
  playerWings.setSpeciesAppearance(art.texture, sp.tint, sp.dustColor);
  targetLightColor.setHex(sp.tint);
  pulseMat.uniforms.uColor.value.setHex(sp.dustColor);
  renderCodex();
  if (!silent) {
    showToast(`🦋 已化身「${sp.name}」· ${activeTrait.label}（${activeTrait.desc}）`, 2.8);
  }
}

let activeViewpoint = null;
let viewpointOrbitTime = 0;
let recentFramingSolvedAt = -999;

const guideFirefly = new GuideFirefly(scene, textures.wingTex, textures.glowTex, {
  onComplete: ({ rewardedDew }) => {
    if (rewardedDew > 0) {
      nest.addDew(rewardedDew);
      syncDewAndProgressUi();
      showToast(`✦ 领飞萤蝶化作漫天星尘 · 赠予 +${rewardedDew} 星光露珠`, 2.8);
    }
  },
});

function launchGuideFireflyIfNeeded(force = false) {
  if (!force && guideFirefly.hasCompletedBefore()) return;
  const cp = Math.cos(pitch);
  fwdVec.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp).normalize();
  const starterRingPos = rhythmRings.spawnStarterRing(playerPos, fwdVec, world.activeRealmId || 'macro_leaf', 0xffd978);
  const nearCover = echoes.getNearestFixedCoverInfo(playerPos);
  const firstCluster = world.clusters && world.clusters[0] ? world.clusters[0].center : null;
  const perchSpot = firstCluster ? firstCluster.clone().add(new THREE.Vector3(0, 1.15, 0)) : null;
  guideRingPassedFlag = false;
  guideFirefly.startIfEligible({
    playerPos,
    fwdVec,
    ringPos: starterRingPos,
    coverPos: nearCover ? nearCover.pos : null,
    perchPos: perchSpot,
  }, force);
}

const ECHO_RING_CIRC = 69.115;

const echoButterflies = new EchoButterflyManager(scene, textures.wingTex, textures.glowTex, {
  onRecordState: ({ recording, ratio, elapsed }) => {
    echoRecordOverlayEl.classList.toggle('hidden', !recording);
    echoRecordHudEl.classList.toggle('hidden', !recording);
    if (recording && echoRecordRingFgEl) {
      const offset = ECHO_RING_CIRC * (1.0 - Math.max(0, Math.min(1, ratio)));
      echoRecordRingFgEl.style.strokeDashoffset = offset.toFixed(2);
      echoRecordLabelEl.textContent = `正在录制回声之蝶 · ${elapsed.toFixed(1)} / 8.0s（松手孵化）`;
    }
  },
  onHatched: ({ count, duration, notes, replacedOldest }) => {
    syncHarpAndEchoUi();
    showToast(
      `🦋 回声之蝶已孵化 (${count}/3 · ${duration.toFixed(1)}s${notes > 0 ? ` · ${notes} 处音符` : ''})${replacedOldest ? ' · 最旧一只已化星尘' : ''}`,
      3.0,
    );
  },
});

const skyHarp = new SkyHarpManager(scene, textures.glowTex, {
  onStringWoven: ({ count }) => {
    syncHarpAndEchoUi();
    showToast(`♪ 已织出五声琴弦 (${count}/8) · 飞掠穿过即可拨弦共鸣`, 2.2);
  },
  onPlayerPluck: ({ pitchIndex, pos }) => {
    echoButterflies.recordNoteEvent('harp', pitchIndex, pos);
  },
});
skyHarp.setRealm(REALMS[0].id);
skyHarp.setEnabled(lightPaint.isEnabled());
echoButterflies.setRealm(REALMS[0].id);

function syncHarpAndEchoUi() {
  const sCount = skyHarp.getActiveStringCount();
  const eCount = echoButterflies.getActiveCount();
  const show = playing && !photoMode && (skyHarp.isEnabled() || sCount > 0 || eCount > 0);
  skyHarpBarEl.classList.toggle('hidden', !show);
  skyHarpStatusEl.textContent = `织弦 ${sCount}/8 · 回声蝶 ${eCount}/3`;
}

window.__syncSkyHarpEnabled = (flag) => {
  skyHarp.setEnabled(flag);
  syncHarpAndEchoUi();
};
window.__isEchoButterflyRecording = () => echoButterflies.isRecording();
window.__getEchoButterflyBadge = () => (echoButterflies.isRecording() ? '录制中' : `${echoButterflies.getActiveCount()}/3 · E`);
window.__recordEchoNote = (kind, noteIdx, pos) => echoButterflies.recordNoteEvent(kind, noteIdx, pos);

btnHarpUndo.addEventListener('click', () => {
  const ok = skyHarp.undoLastString();
  syncHarpAndEchoUi();
  showToast(ok ? '已撤销最新一根空中琴弦' : '当前秘境暂无琴弦可撤销', 1.8);
});
btnHarpClear.addEventListener('click', () => {
  skyHarp.clearRealmStrings();
  syncHarpAndEchoUi();
  showToast('已收起当前秘境全部空中琴弦', 1.8);
});
btnEchoBflyClear.addEventListener('click', () => {
  const n = echoButterflies.releaseAllInRealm(stardust, audio);
  syncHarpAndEchoUi();
  showToast(n > 0 ? `✦ 已放飞当前秘境 ${n} 只回声之蝶` : '当前秘境暂无回声之蝶', 1.8);
});

onRadialEchoAction = () => {
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
    const n = echoButterflies.releaseAllInRealm(stardust, audio);
    syncHarpAndEchoUi();
    showToast(n > 0 ? `✦ 已放飞当前秘境 ${n} 只回声之蝶` : '当前秘境暂无回声之蝶', 2.0);
    return;
  }
  if (echoButterflies.isRecording()) {
    const activeEchoObj = echoes.activeEchoId ? echoes.getEchoById(echoes.activeEchoId) : null;
    const accent = (activeEchoObj && typeof activeEchoObj.color === 'number') ? activeEchoObj.color : DEW_SPECTRA[selectedSpecIdx].glow;
    echoButterflies.stopAndHatch(playerPos, yaw, pitch, accent, audio, stardust);
  } else {
    echoButterflies.startRecording(playerPos, yaw, pitch, 'radial');
    showToast('✦ 已开启 8 秒回声之蝶录制 · 自由飞掠琴弦与露珠，再次点选或按 E 即可孵化', 2.8);
  }
};

function toggleWeavingOrPaintMode() {
  const nextPaint = !lightPaint.isEnabled();
  lightPaint.setEnabled(nextPaint);
  syncLightPaintPills();
  if (typeof window.__syncSkyHarpEnabled === 'function') {
    window.__syncSkyHarpEnabled(nextPaint);
  }
  showToast(
    nextPaint
      ? '✦ 空中织弦与光绘已开启 · 飞近两处锚点（或按 F 凝结光点）即可拉出五声琴弦'
      : '空中织弦与光绘已收起',
    2.4,
  );
}

function getRadialStatusMap() {
  return {
    nest: { active: nest.isBuildMode(), badge: nest.isBuildMode() ? '布置中' : `✦${nest.getDew()}` },
    sky_harp: { active: lightPaint.isEnabled(), badge: lightPaint.isEnabled() ? '已开启' : 'N' },
    echo_butterfly: {
      active: Boolean(window.__isEchoButterflyRecording && window.__isEchoButterflyRecording()),
      badge: (window.__getEchoButterflyBadge && window.__getEchoButterflyBadge()) || '按住 E',
    },
    photo: { active: photoMode, badge: 'P' },
    weather: { active: false, badge: WEATHER_LIST[weatherIdx] ? WEATHER_LIST[weatherIdx].label : 'T' },
    autopilot: { active: autopilot.isActive(), badge: autopilot.isActive() ? '漫游中' : 'O' },
  };
}

const radialMenu = new RadialMenu({
  onSelect: (slotId) => {
    if (slotId === 'nest') {
      toggleNestBuildMode();
    } else if (slotId === 'sky_harp') {
      toggleWeavingOrPaintMode();
    } else if (slotId === 'echo_butterfly') {
      onRadialEchoAction();
    } else if (slotId === 'photo') {
      enterPhotoMode();
    } else if (slotId === 'weather') {
      setWeatherIdx(weatherIdx + 1);
      showToast(`天气：${WEATHER_LIST[weatherIdx].label}`, 1.6);
    } else if (slotId === 'autopilot') {
      audio.init();
      setAutopilot(!autopilot.isActive());
    }
  },
});
let lastFlockMode = 'escort';
let flockModeToastCd = 0;

const REALM_NAME_MAP = Object.fromEntries(REALMS.map((r) => [r.id, r.name]));

// Player & UI State (declared before callbacks and initial render calls to avoid TDZ)
const playerPos = new THREE.Vector3(0, 6.2, 10);
const playerVel = new THREE.Vector3(0, 0, 0);
const perchPos = new THREE.Vector3();
let yaw = 0;
let pitch = -0.18;
let bankRoll = 0;
let playing = false;
let codexOpen = false;
let echoModalOpen = false;
let thirdPerson = true;
let prevThirdPerson = true;
let hudVisible = true;
let perched = false;
let photoMode = false;
let photoYaw = 0.4;
let photoPitch = 0.16;
let photoDist = 3.2;
let pulseTimer = 0;
let pulseCooldown = 0;
let portalCooldown = 0;
let skimTimer = 0;
let whisperTimer = 4.2;
let finaleTriggered = false;
let currentRealmIdx = 0;
let switchingRealm = false;
let selectedSpecIdx = 0;
let selectedSpectrum = DEW_SPECTRA[0].id;
const keys = new Set();
let mouseDragging = false;
let rmbHeld = false;

let lyricMode = 'full'; // 'full' (3D+subtitles) | 'sub' (subtitles only) | 'off'
let latestLyricLine = null;
let journalTab = 'songs'; // 'songs' | 'quotes'
let activeSourcePanel = null; // 'local' | 'lx' | 'audius' | null
let activePostcardData = null;

function formatOffsetTag(off, isLocalFull) {
  if (isLocalFull) {
    return `词轴 ${off >= 0 ? '+' : ''}${off}s`;
  }
  const safe = Math.max(0, off);
  const whole = Math.floor(safe);
  const frac = Math.round((safe - whole) * 10);
  return `词轴 ${formatClock(whole)}${frac ? `.${frac}` : ''}`;
}

function updateLyricOffsetDisplay(lineInfo = latestLyricLine) {
  if (!lineInfo || lineInfo.status === 'loading' || lineInfo.status === 'empty' || !echoes.activeEchoId || lyricMode === 'off' || photoMode) {
    lyricSyncBarEl.classList.add('hidden');
    return;
  }
  lyricSyncBarEl.classList.remove('hidden');
  const off = typeof lineInfo.offsetSec === 'number' ? lineInfo.offsetSec : echoes.getEffectiveLyricOffset();
  const isFullTrack = Boolean(lineInfo.echo && lineInfo.echo.isFullTrack);
  lyricOffsetTagEl.textContent = formatOffsetTag(off, isFullTrack);

  const statusMap = {
    exact: { cls: 'sync-exact', label: lineInfo.isEnhanced ? '● 逐字精准' : '● 精准同步' },
    calibrated: { cls: 'sync-calibrated', label: '● 已精准对齐' },
    estimated: { cls: 'sync-estimated', label: '● 30秒试听估算' },
    untimed: { cls: 'sync-untimed', label: '● 纯词滚动' },
  };
  const info = statusMap[lineInfo.syncStatus] || (isFullTrack ? statusMap.exact : statusMap.estimated);
  lyricSyncBadgeEl.className = info.cls;
  lyricSyncBadgeEl.textContent = info.label;
  if (lyricPickerPopoverEl && !lyricPickerPopoverEl.classList.contains('hidden')) {
    highlightActivePickerRow(lineInfo.idx);
  }
}

let lyricPickerOpen = false;
function closeLyricPicker() {
  lyricPickerOpen = false;
  if (lyricPickerPopoverEl) lyricPickerPopoverEl.classList.add('hidden');
  if (btnLyricPick) btnLyricPick.classList.remove('active');
}

function highlightActivePickerRow(activeIdx) {
  if (!lyricPickerListEl) return;
  const rows = lyricPickerListEl.querySelectorAll('.lyric-pick-row');
  rows.forEach((row) => {
    const rIdx = Number(row.dataset.lineIdx);
    row.classList.toggle('active', rIdx === activeIdx);
  });
}

function renderLyricPickerList() {
  if (!lyricPickerListEl || !lyricPickerPopoverEl) return false;
  const data = echoes.getActiveLyricPickerData();
  if (!data || !data.lines || data.lines.length === 0) {
    closeLyricPicker();
    return false;
  }
  lyricPickerListEl.replaceChildren();
  let activeRowEl = null;
  data.lines.forEach((item) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'lyric-pick-row' + (item.idx === data.activeIdx ? ' active' : '');
    row.dataset.lineIdx = String(item.idx);

    const ts = document.createElement('span');
    ts.className = 'lyric-pick-ts';
    ts.textContent = data.isTimed ? formatClock(item.time) : `#${item.idx + 1}`;

    const txt = document.createElement('span');
    txt.className = 'lyric-pick-text';
    txt.textContent = item.text;

    row.appendChild(ts);
    row.appendChild(txt);
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = echoes.alignToLyricIndex(item.idx);
      closeLyricPicker();
      if (res && res.line) {
        showToast(`✓ 已 0 误差对齐：${res.line}（本曲永久记住）`, 2.0);
      }
    });
    lyricPickerListEl.appendChild(row);
    if (item.idx === data.activeIdx) activeRowEl = row;
  });
  if (activeRowEl && typeof activeRowEl.scrollIntoView === 'function') {
    setTimeout(() => {
      try { activeRowEl.scrollIntoView({ block: 'center' }); } catch (_) { /* ignore */ }
    }, 0);
  }
  return true;
}

function toggleLyricPicker(forceState = null) {
  if (lxLiveActive || !echoes.activeEchoId) {
    closeLyricPicker();
    return;
  }
  const next = forceState === null ? !lyricPickerOpen : Boolean(forceState);
  if (!next) {
    closeLyricPicker();
    return;
  }
  if (!renderLyricPickerList()) {
    showToast('当前歌曲暂无可选歌词行', 1.5);
    return;
  }
  lyricPickerOpen = true;
  lyricPickerPopoverEl.classList.remove('hidden');
  if (btnLyricPick) btnLyricPick.classList.add('active');
}

function renderCinemaLyricStage(lineInfo) {
  latestLyricLine = lineInfo;
  updateLyricOffsetDisplay(lineInfo);
  if (!lineInfo || lyricMode === 'off' || photoMode) {
    lyricStageEl.classList.remove('visible');
    return;
  }
  lyricPrevEl.textContent = lineInfo.prev || '';
  lyricCurrEl.textContent = lineInfo.curr || '';
  lyricNextEl.textContent = lineInfo.next || '';
  const isMutedState = lineInfo.status === 'loading' || lineInfo.status === 'empty';
  const useKaraoke = Boolean(!isMutedState && lineInfo.isTimed && lineInfo.idx >= 0);
  lyricCurrEl.classList.toggle('lyric-muted', isMutedState);
  lyricCurrEl.classList.toggle('lyric-karaoke', useKaraoke);
  if (useKaraoke) {
    const pct = Math.max(0, Math.min(100, Number(lineInfo.lineProgress || 0) * 100));
    lyricCurrEl.style.setProperty('--lyric-prog', `${pct.toFixed(1)}%`);
  } else {
    lyricCurrEl.style.removeProperty('--lyric-prog');
  }
  lyricCurrEl.classList.remove('lyric-enter');
  void lyricCurrEl.offsetWidth;
  lyricCurrEl.classList.add('lyric-enter');
  lyricStageEl.classList.add('visible');
}

let lastClockCur = -1;
let lastClockDur = -1;

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function updateEchoCard(echo, isPinned = false, triggerSource = 'beacon') {
  closeLyricPicker();
  if (!echo) {
    echoCardEl.classList.remove('visible', 'paused');
    lyricSyncBarEl.classList.add('hidden');
    document.body.classList.remove('music-playing');
    setPlayerToggleState(false);
    playerProgressFill.style.width = '0%';
    lastClockCur = -1;
    lastClockDur = -1;
    return;
  }
  const isMusicDl = echo.sourceType === 'musicdl';
  const isAudius = echo.sourceType === 'audius';
  const isLocalFull = Boolean(echo.localAudioName || echo.sourceType === 'local');
  const isLxPlaylist = Boolean(!echo.isFullTrack && String(echo.tag || '').includes('洛雪歌单'));
  const isOnlinePreview = Boolean((echo.previewUrl || echo.streamUrl) && !echo.isFullTrack);
  echoCardCoverEl.src = echoes.getCoverPreviewUrl(echo.id);
  echoCardBadgeEl.textContent = isPinned
    ? (isMusicDl ? '♪ 单曲循环 · 全网直听完整原曲' : (isAudius ? '♪ 单曲循环 · Audius 完整原版' : (isLocalFull ? '♪ 单曲循环 · 本地完整原版' : (isLxPlaylist ? '♪ 单曲循环 · 洛雪歌单 30秒试听' : (isOnlinePreview ? '♪ 单曲循环 · 30秒试听' : '♪ 声文单曲循环')))))
    : (triggerSource === 'cover'
      ? (isMusicDl ? '♪ 全网直听 · 完整原曲' : (isAudius ? '♪ 触碰封面 · Audius 完整原版' : (isLocalFull ? '♪ 触碰封面 · 本地完整原版' : (isLxPlaylist ? '♪ 洛雪歌单 · 30秒试听' : (isOnlinePreview ? '♪ 触碰封面 · 30秒试听' : '♪ 触碰封面 · 正在播放')))))
      : (triggerSource === 'lyric'
        ? (isMusicDl ? '♪ 触词起乐 · 全网直听完整原曲' : (isAudius ? '♪ 触词起乐 · Audius 完整原版' : (isLocalFull ? '♪ 触词起乐 · 本地完整原版' : (isLxPlaylist ? '♪ 洛雪歌单 · 30秒试听' : (isOnlinePreview ? '♪ 触词起乐 · 30秒试听' : '♪ 触词起乐 · 正在播放')))))
        : (isMusicDl ? '♪ 全网搜歌 · 完整原曲' : (isAudius ? '♪ Audius 开源完整原版' : (isLocalFull ? '♪ 本地完整原版' : (isLxPlaylist ? '♪ 洛雪歌单 · 30秒试听' : (isOnlinePreview ? '♪ 秘境精选 · 30秒试听' : '♪ 识别到声文回响')))))));
  echoCardTitleEl.textContent = echo.title;
  echoCardMetaEl.textContent = echo.localAudioName
    ? `${echo.artist} · ${echo.localAudioName}`
    : `${echo.artist} · ${echo.locationHint || ''}`;
  echoCardEl.classList.toggle('paused', echoes.isPaused);
  setPlayerToggleState(echoes.isPaused);
  echoCardEl.classList.toggle('visible', !photoMode);
  document.body.classList.toggle('music-playing', !photoMode);
}

function syncAlbumTintForActiveTrack() {
  if (!world.isAlbumTintEnabled()) {
    lastTintTrackStamp = '';
    world.setAlbumTint(null);
    playerWings.setAlbumTint(null);
    applyUiAccentTint(null);
    return;
  }
  if (lxLiveActive && lxClient.connected) {
    const st = lxClient.state || {};
    const stamp = `lx__${st.name || ''}__${st.picUrl || ''}`;
    if (stamp === lastTintTrackStamp) return;
    lastTintTrackStamp = stamp;
    if (st.picUrl) {
      loadCorsSafeImage(st.picUrl).then((img) => {
        if (!lxLiveActive || lastTintTrackStamp !== stamp || !world.isAlbumTintEnabled()) return;
        const dom = img ? extractDominantColorFromImage(img, 0x5ceeff) : null;
        world.setAlbumTint(dom);
        playerWings.setAlbumTint(dom);
        applyUiAccentTint(dom);
      });
    } else {
      world.setAlbumTint(null);
      playerWings.setAlbumTint(null);
      applyUiAccentTint(null);
    }
    return;
  }
  const activeId = echoes.activeEchoId;
  if (!activeId) {
    lastTintTrackStamp = '';
    world.setAlbumTint(null);
    playerWings.setAlbumTint(null);
    applyUiAccentTint(null);
    return;
  }
  const stamp = `echo__${activeId}`;
  lastTintTrackStamp = stamp;
  const dom = echoes.getDominantColor(activeId);
  world.setAlbumTint(dom);
  playerWings.setAlbumTint(dom);
  applyUiAccentTint(dom);
}

function setAutopilot(enabled, opts = {}) {
  const on = Boolean(enabled);
  if (on) {
    autopilot.start(yaw);
    perched = false;
    if (playing === false && !codexOpen && !echoModalOpen && !photoMode && startScreen.classList.contains('hidden')) {
      pauseScreen.classList.add('hidden');
      playing = true;
      hudEl.classList.toggle('hidden', !hudVisible);
    }
    if (echoes.activeEchoId && !lxLiveActive) {
      lastApFocusEchoId = echoes.activeEchoId;
      const covPos = echoes.getCoverPositionById(echoes.activeEchoId);
      if (covPos) autopilot.focusOnCoverPos(covPos, world.activeRealmId);
    }
    if (opts.notify !== false) {
      showToast('✦ 自动漫游观影模式已开启 · 按 H 纯净壁纸 · 随时 WASD/拖动接管', 2.6);
    }
  } else {
    const wasOn = autopilot.isActive();
    autopilot.stop();
    if (wasOn && opts.reason === 'manual') {
      showToast('已交还手动飞行控制', 1.5);
    } else if (wasOn && opts.notify !== false) {
      showToast('已退出自动漫游', 1.6);
    }
  }
  btnPlayerAutopilot.classList.toggle('active', autopilot.isActive());
  autopilotPillEl.textContent = autopilot.isActive()
    ? '✦ 自动漫游观影中 · 按 WASD / 拖动接管 · O 退出 · H 纯净壁纸'
    : '';
  autopilotPillEl.classList.toggle('visible', autopilot.isActive());
}

const echoes = new EchoManager(scene, world, audio, stardust, textures.glowTex, {
  onActiveEchoChanged: (echo, isNew, isPinned, triggerSource) => {
    updateEchoCard(echo, isPinned, triggerSource);
    syncAlbumTintForActiveTrack();
    if (echo && echo.id !== lastApFocusEchoId) {
      lastApFocusEchoId = echo.id;
      if (autopilot.isActive()) {
        const covPos = echoes.getCoverPositionById(echo.id);
        if (covPos) autopilot.focusOnCoverPos(covPos, world.activeRealmId);
      }
    } else if (!echo) {
      lastApFocusEchoId = null;
    }
    if (echo && isNew && triggerSource !== 'lyric' && triggerSource !== 'cover') {
      showToast(`发现声文回响 · ${echo.title}`, 2.6);
    }
  },
  onPauseStateChanged: (paused) => {
    echoCardEl.classList.toggle('paused', paused);
    setPlayerToggleState(paused);
  },
  onLyricTouched: (echo, _lineText, switched) => {
    if (echo && switched) {
      showToast(`♪ 触碰歌词 · 正在播放 ${echo.title}`, 2.5);
    }
  },
  onCoverTouched: (echo, switched) => {
    if (echo && switched) {
      showToast(`♪ 触碰封面 · 正在播放 ${echo.title}`, 2.5);
    }
  },
  onLyricLineChanged: (lineInfo) => {
    renderCinemaLyricStage(lineInfo);
  },
  onLyricProgress: (progress, isTimed) => {
    if (!isTimed || lyricMode === 'off' || photoMode) return;
    const pct = Math.max(0, Math.min(100, Number(progress || 0) * 100));
    lyricCurrEl.style.setProperty('--lyric-prog', `${pct.toFixed(1)}%`);
  },
  onJournalUpdated: (snapshot) => {
    if (typeof echoes !== 'undefined') renderEchoJournal(snapshot);
  },
  onLrcAutoSaved: (_echo, saveRes) => {
    if (saveRes && saveRes.fileName) {
      showToast(`💾 已离线缓存歌词：${saveRes.fileName}`, 2.0);
    }
  },
}, lyricScene);
echoes.setRenderContext(renderer, camera);

let lxLiveActive = false;
let lxLastLineKey = '';
let lxLastProgressPct = -1;
let lxLastTrackStamp = '';

function syncLxPlayerCardAndLyrics(forceLine = false) {
  if (!lxLiveActive || !lxClient.connected) return;
  const st = lxClient.state;
  const isPlaying = st.status === 'playing';
  const curTrackStamp = `${st.name || ''}__${st.singer || ''}__${st.picUrl || ''}__${st.status || ''}`;

  if (forceLine || curTrackStamp !== lxLastTrackStamp) {
    lxLastTrackStamp = curTrackStamp;
    const simpName = toSimplifiedChinese(st.name || '');
    const simpSinger = toSimplifiedChinese(st.singer || '');
    const simpAlbum = toSimplifiedChinese(st.albumName || '');
    echoCardCoverEl.onerror = () => {
      echoCardCoverEl.onerror = null;
      echoCardCoverEl.src = lxClient.getFallbackCover();
    };
    echoCardCoverEl.src = st.picUrl || lxClient.getFallbackCover();
    echoCardBadgeEl.textContent = isPlaying ? '❄ 洛雪音乐实时联动 · 完整原曲' : '❄ 洛雪音乐 · 已暂停';
    echoCardTitleEl.textContent = simpName ? `《${simpName}》` : '等待洛雪音乐选曲';
    echoCardMetaEl.textContent = simpSinger
      ? `${simpSinger}${simpAlbum ? ` · ${simpAlbum}` : ' · LX Music Open API'}`
      : '在洛雪桌面端播歌即可同步至此';
    echoCardEl.classList.toggle('paused', !isPlaying);
    setPlayerToggleState(!isPlaying);
    if (!photoMode) {
      echoCardEl.classList.add('visible');
      document.body.classList.add('music-playing');
    }
  }

  const dur = Math.max(0, Number(st.duration) || 0);
  const cur = lxClient.getInterpolatedProgress();
  if (!photoMode) {
    const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
    playerProgressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    const curSec = Math.floor(cur);
    const durSec = Math.floor(dur);
    if (curSec !== lastClockCur) {
      lastClockCur = curSec;
      playerTimeCurEl.textContent = formatClock(curSec);
    }
    if (durSec !== lastClockDur) {
      lastClockDur = durSec;
      playerTimeDurEl.textContent = formatClock(durSec);
    }
  }

  const view = lxClient.getLiveLyricView();
  const lineKey = `${view.idx}__${view.curr}`;
  if (forceLine || lineKey !== lxLastLineKey) {
    lxLastLineKey = lineKey;
    lxLastProgressPct = -1;
    lyricSyncBarEl.classList.toggle('hidden', lyricMode === 'off' || photoMode);
    lyricSyncBadgeEl.className = 'sync-lx';
    lyricSyncBadgeEl.textContent = view.isEnhanced ? '● 洛雪逐字 0 误差' : '● 洛雪直连 0 误差';
    const lxOff = lxClient.getLyricOffset();
    lyricOffsetTagEl.textContent = lxOff !== 0 ? `词轴 ${lxOff >= 0 ? '+' : ''}${lxOff}s` : '原轴 00:00';

    if (lyricMode === 'off' || photoMode) {
      lyricStageEl.classList.remove('visible');
    } else {
      lyricPrevEl.textContent = view.prev || '';
      lyricCurrEl.textContent = view.curr || '';
      lyricNextEl.textContent = view.next || '';
      const isIdle = view.idx < 0 && !view.curr;
      const useKaraoke = Boolean(view.isTimed && view.idx >= 0);
      lyricCurrEl.classList.toggle('lyric-muted', isIdle || (view.idx < 0 && view.total === 0));
      lyricCurrEl.classList.toggle('lyric-karaoke', useKaraoke);
      if (useKaraoke) {
        const pct = Math.max(0, Math.min(100, Number(view.lineProgress || 0) * 100));
        lxLastProgressPct = pct;
        lyricCurrEl.style.setProperty('--lyric-prog', `${pct.toFixed(1)}%`);
      } else {
        lyricCurrEl.style.removeProperty('--lyric-prog');
      }
      lyricCurrEl.classList.remove('lyric-enter');
      void lyricCurrEl.offsetWidth;
      lyricCurrEl.classList.add('lyric-enter');
      lyricStageEl.classList.add('visible');
    }

    if (view.idx >= 0 && view.curr && playing && !photoMode) {
      echoes.spawnExternalLyricRibbon(view.curr, DEW_SPECTRA[selectedSpecIdx].glow);
    }
  } else if (view.isTimed && view.idx >= 0 && lyricMode !== 'off' && !photoMode) {
    const pct = Math.max(0, Math.min(100, Number(view.lineProgress || 0) * 100));
    if (Math.abs(pct - lxLastProgressPct) >= 0.3) {
      lxLastProgressPct = pct;
      lyricCurrEl.style.setProperty('--lyric-prog', `${pct.toFixed(1)}%`);
    }
  }
}

const lxClient = new LxMusicClient({
  onConnectionChange: (connected, meta) => {
    lxLiveActive = Boolean(connected);
    lxLastLineKey = '';
    lxLastTrackStamp = '';
    lxLastProgressPct = -1;
    echoes.setExternalPlayerActive(lxLiveActive);
    audio.setExternalMusicDuck(lxLiveActive);
    btnLxDisconnect.classList.toggle('hidden', !lxLiveActive);
    lyricSyncBarEl.classList.toggle('lx-mode', lxLiveActive);
    for (const btn of [btnLyricBack5, btnLyricBack1, btnLyricFwd1, btnLyricFwd5]) {
      btn.style.display = '';
    }

    if (lxLiveActive) {
      const modeDesc = meta && meta.useBridge ? '本地免跨域桥接' : '直连模式';
      lxStatusEl.textContent = `已连接洛雪音乐（${modeDesc}）· 完整原曲与简体歌词 0 误差实时同步中`;
      librarySourceStatusEl.textContent = '当前正在「联动洛雪音乐」实时同步播放（完整原曲 + 0 误差词轴）';
      syncLxPlayerCardAndLyrics(true);
      syncAlbumTintForActiveTrack();
    } else {
      lxStatusEl.textContent = '已断开洛雪音乐联动 · 可随时重新连接或切回场景歌单';
      librarySourceStatusEl.textContent = '已恢复场景歌单模式 · 飞近飘浮封面或开启洛雪音乐联动即可奏乐';
      updateEchoCard(null);
      renderCinemaLyricStage(null);
      syncAlbumTintForActiveTrack();
    }
  },
  onTrackChange: (st) => {
    lxLastLineKey = '';
    lxLastTrackStamp = '';
    if (st && st.name) {
      showToast(`❄ 洛雪同步播放：${toSimplifiedChinese(st.name)}`, 2.0);
    }
    syncLxPlayerCardAndLyrics(true);
    syncAlbumTintForActiveTrack();
  },
  onStateUpdate: () => {
    syncLxPlayerCardAndLyrics(false);
  },
  onError: (msg) => {
    lxStatusEl.textContent = msg;
  },
});

let shadowFrameCounter = 0;
function renderFrame() {
  if (renderer.shadowMap.enabled) {
    shadowFrameCounter += 1;
    const shadowStride = currentQuality === 'ultra' ? 2 : 3;
    if (shadowFrameCounter % shadowStride === 0) {
      renderer.shadowMap.needsUpdate = true;
    }
  }
  composer.render();
  if (echoes.lyrics3DEnabled && cinemaPass.uniforms.tDepth.value) {
    echoes.syncOverlayUniforms(cinemaPass.uniforms.tDepth.value, renderer, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(lyricScene, camera);
    renderer.autoClear = true;
  }
}

function applyLyricMode(mode, notify = false) {
  lyricMode = mode;
  lyricModePillsEl.querySelectorAll('.pill-btn').forEach((el) => {
    el.classList.toggle('active', el.dataset.lyric === mode);
  });
  echoes.setLyrics3DEnabled(mode === 'full');
  if (lxLiveActive) {
    syncLxPlayerCardAndLyrics(true);
  } else {
    renderCinemaLyricStage(latestLyricLine);
  }
  if (notify) {
    const labelMap = {
      full: '词境模式：满境歌词封面 + 影院字幕',
      sub: '词境模式：仅保留无边框影院字幕',
      off: '词境模式：已隐藏漂浮歌词与字幕',
    };
    showToast(labelMap[mode] || '词境模式已切换', 2.0);
  }
}

let editingEchoId = null;
let pendingAudioFile = null;
let pendingCoverFile = null;

function openEchoEditor(mode, echoId = null) {
  editingEchoId = mode === 'edit' ? echoId : '__NEW__';
  pendingAudioFile = null;
  pendingCoverFile = null;
  echoEditor.classList.remove('hidden');
  if (mode === 'edit' && echoId) {
    const e = echoes.getEchoById(echoId);
    edHeading.textContent = `编辑声文 · ${e ? e.title : ''}`;
    edTitle.value = e ? e.title : '';
    edArtist.value = e ? e.artist : '';
    edCopy.value = e ? e.copy : '';
    edLyrics.value = e ? (e.lyrics || '') : '';
    edAudioName.textContent = e && e.localAudioName ? `已绑定：${e.localAudioName}` : '未绑定（使用内置旋律）';
  } else {
    edHeading.textContent = `在当前悬停位置放置声文（${REALM_NAME_MAP[world.activeRealmId] || ''}）`;
    edTitle.value = '';
    edArtist.value = '';
    edCopy.value = '';
    edLyrics.value = '';
    edAudioName.textContent = '可先保存或先选本地音频';
  }
  edTitle.focus();
}

function syncRealmPageBtn() {
  const info = echoes.getRealmPageInfo(world.activeRealmId || 'macro_leaf');
  btnRotateRealmPage.classList.toggle('hidden', info.totalPages <= 1);
  if (info.totalPages > 1) {
    rotateRealmPageLabel.textContent = `换一批空中封面 (${info.page}/${info.totalPages})`;
  }
}

function renderEchoJournal(snapshot = echoes.getSnapshot()) {
  const discoveredCnt = snapshot.filter((e) => e.discovered).length;
  echoCountEl.textContent = `${discoveredCnt} / ${snapshot.length}`;
  btnRestoreRealmTracks.classList.toggle('hidden', !echoes.hasAnySessionTracks());
  syncRealmPageBtn();
  if (!echoModalOpen) return;
  if (journalTab === 'quotes') renderQuotesJournal();
  echoGrid.innerHTML = '';
  const curRealmId = world.activeRealmId || 'macro_leaf';
  const realmOrder = Object.fromEntries(REALMS.map((r, i) => [r.id, i]));
  const sorted = [...snapshot].sort((a, b) => {
    const aCur = a.realmId === curRealmId ? 0 : 1;
    const bCur = b.realmId === curRealmId ? 0 : 1;
    if (aCur !== bCur) return aCur - bCur;
    return (realmOrder[a.realmId] ?? 99) - (realmOrder[b.realmId] ?? 99);
  });

  for (const e of sorted) {
    const isPlayingThis = echoes.pinnedEchoId === e.id || echoes.activeEchoId === e.id;
    const card = document.createElement('div');
    card.className = `echo-item ${isPlayingThis ? 'active' : ''}`;

    const head = document.createElement('div');
    head.className = 'echo-item-head';
    const thumb = document.createElement('img');
    thumb.className = 'echo-thumb';
    thumb.loading = 'lazy';
    thumb.src = echoes.getCoverPreviewUrl(e.id);
    thumb.alt = '';
    const headText = document.createElement('div');
    headText.style.minWidth = '0';

    const nameEl = document.createElement('div');
    nameEl.className = 'codex-name';
    nameEl.textContent = e.title + ' ';
    const tagEl = document.createElement('span');
    tagEl.className = 'realm-tag';
    tagEl.textContent = REALM_NAME_MAP[e.realmId] || e.realmId;
    nameEl.appendChild(tagEl);

    const metaEl = document.createElement('div');
    metaEl.className = 'codex-latin';
    const durTag = e.duration ? ` · ${formatClock(e.duration)}` : '';
    metaEl.textContent = `${e.artist}${e.locationHint ? ' · ' + e.locationHint : ''}${durTag}${e.discovered ? ' · 已相遇' : ' · 待探索'}${e.localAudioName ? ' · 本地:' + e.localAudioName : ''}`;
    headText.appendChild(nameEl);
    headText.appendChild(metaEl);
    head.appendChild(thumb);
    head.appendChild(headText);

    const copyEl = document.createElement('div');
    copyEl.className = 'echo-item-copy';
    copyEl.textContent = e.copy;

    const actions = document.createElement('div');
    actions.className = 'echo-item-actions';

    const btnPlay = document.createElement('button');
    const pinnedThis = echoes.pinnedEchoId === e.id;
    btnPlay.className = `mini-btn ${pinnedThis ? 'on' : ''}`;
    setBtnIconLabel(btnPlay, pinnedThis ? 'ic-stop-sm' : 'ic-play-sm', pinnedThis ? '停止单曲' : '持续播放');
    btnPlay.addEventListener('click', () => {
      audio.init();
      echoes.pinEcho(e.id);
      renderEchoJournal();
    });
    actions.appendChild(btnPlay);

    const btnFly = document.createElement('button');
    btnFly.className = 'mini-btn';
    setBtnIconLabel(btnFly, 'ic-fly', '飞往此处');
    btnFly.addEventListener('click', () => {
      if (world.activeRealmId !== e.realmId) {
        switchRealm(e.realmId, false);
      }
      perched = false;
      playerPos.set(e.pos[0], e.pos[1], e.pos[2] + 5.2);
      playerVel.set(0, 0, 0);
      yaw = 0;
      pitch = -0.05;
      closeEchoModal();
      showToast(`已抵达「${e.title}」旁悬停`, 2.2);
    });
    actions.appendChild(btnFly);

    const btnEdit = document.createElement('button');
    btnEdit.className = 'mini-btn';
    setBtnIconLabel(btnEdit, 'ic-edit', '编辑/换歌');
    btnEdit.addEventListener('click', () => openEchoEditor('edit', e.id));
    actions.appendChild(btnEdit);

    if (!e.localAudioUrl && e.sourceType !== 'audius') {
      const btnLxFull = document.createElement('button');
      btnLxFull.className = 'mini-btn';
      setBtnIconLabel(btnLxFull, 'ic-snowflake', '洛雪播完整版');
      btnLxFull.addEventListener('click', () => {
        const schemeUrl = buildLxSearchPlaySchemeUrl(e.title, e.artist, e.album);
        const link = document.createElement('a');
        link.href = schemeUrl;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast(`❄ 正在唤起洛雪播放《${e.title.replace(/[《》]/g, '')}》完整原曲...`, 2.4);
        if (!lxLiveActive) {
          setTimeout(() => { connectLxWithUi(true); }, 650);
        }
      });
      actions.appendChild(btnLxFull);
    }

    if (e.isCustom) {
      const btnDel = document.createElement('button');
      btnDel.className = 'mini-btn';
      setBtnIconLabel(btnDel, 'ic-trash', '删除');
      btnDel.addEventListener('click', () => echoes.deleteCustomEcho(e.id));
      actions.appendChild(btnDel);
    }

    card.appendChild(head);
    card.appendChild(copyEl);
    card.appendChild(actions);
  echoGrid.appendChild(card);
  }
}
renderEchoJournal();

function updateQuotesBadge(list = loadSavedQuotes()) {
  quotesCountEl.textContent = String(list.length);
}

function setJournalTab(tab) {
  journalTab = tab === 'quotes' ? 'quotes' : 'songs';
  const showQuotes = journalTab === 'quotes';
  journalTabSongs.classList.toggle('active', !showQuotes);
  journalTabQuotes.classList.toggle('active', showQuotes);
  echoGrid.classList.toggle('hidden', showQuotes);
  librarySourceBoxEl.classList.toggle('hidden', showQuotes);
  if (showQuotes) {
    echoEditor.classList.add('hidden');
    renderQuotesJournal();
  }
  quotesSectionEl.classList.toggle('hidden', !showQuotes);
}

function renderQuotesJournal() {
  const list = loadSavedQuotes();
  updateQuotesBadge(list);
  if (!echoModalOpen || journalTab !== 'quotes') return;
  quotesGridEl.innerHTML = '';
  if (list.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'quote-card';
    const msg = document.createElement('div');
    msg.className = 'quote-meta';
    msg.textContent = '暂无已采撷的心动词笺。在播放带歌词歌曲飞行时，按 X 或点击歌词栏「摘句」即可采撷！';
    emptyEl.appendChild(msg);
    quotesGridEl.appendChild(emptyEl);
    return;
  }

  for (const q of list) {
    const card = document.createElement('div');
    card.className = 'quote-card';
    if (typeof q.colorHex === 'number') {
      card.style.borderLeftColor = `#${q.colorHex.toString(16).padStart(6, '0')}`;
    }

    const textEl = document.createElement('div');
    textEl.className = 'quote-text';
    textEl.textContent = `「${q.text}」`;

    const metaEl = document.createElement('div');
    metaEl.className = 'quote-meta';
    const d = new Date(q.savedAt || Date.now());
    const dateTag = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    metaEl.textContent = `《${q.title}》 · ${q.artist} · ${q.realmName || REALM_NAME_MAP[q.realmId] || '暗夜秘境'} · ${dateTag}`;

    const actions = document.createElement('div');
    actions.className = 'quote-actions';

    if (q.echoId && echoes.getEchoById(q.echoId)) {
      const btnPlaySong = document.createElement('button');
      btnPlaySong.className = 'mini-btn on';
      setBtnIconLabel(btnPlaySong, 'ic-play-sm', '播这首歌');
      btnPlaySong.addEventListener('click', () => {
        audio.init();
        echoes.pinEcho(q.echoId);
        renderEchoJournal();
        showToast(`♪ 正在播放《${q.title}》`, 1.8);
      });
      actions.appendChild(btnPlaySong);
    }

    const btnPostcard = document.createElement('button');
    btnPostcard.className = 'mini-btn';
    setBtnIconLabel(btnPostcard, 'ic-camera', '印成明信片');
    btnPostcard.addEventListener('click', () => {
      echoModal.classList.add('hidden');
      echoEditor.classList.add('hidden');
      echoModalOpen = false;
      enterPhotoMode(q);
    });
    actions.appendChild(btnPostcard);

    const btnDel = document.createElement('button');
    btnDel.className = 'mini-btn';
    setBtnIconLabel(btnDel, 'ic-trash', '删除');
    btnDel.addEventListener('click', () => {
      deleteSavedQuote(q.id);
      renderQuotesJournal();
      showToast('已移除该条心动词笺', 1.5);
    });
    actions.appendChild(btnDel);

    card.appendChild(textEl);
    card.appendChild(metaEl);
    card.appendChild(actions);
    quotesGridEl.appendChild(card);
  }
}

function getCurrentPlayableLyricSnapshot() {
  const realmId = world.activeRealmId || 'macro_leaf';
  const realmName = REALM_NAME_MAP[realmId] || '暗夜秘境';
  if (lxLiveActive && lxClient.connected) {
    const view = lxClient.getLiveLyricView();
    const st = lxClient.state || {};
    return {
      text: normalizeQuoteText(view && view.curr ? view.curr : ''),
      title: toSimplifiedChinese(st.name || '') || '洛雪同步乐章',
      artist: toSimplifiedChinese(st.singer || '') || 'LX Music',
      realmId,
      realmName,
      colorHex: DEW_SPECTRA[selectedSpecIdx].glow,
      echoId: null,
      thumbUrl: st.picUrl || '',
    };
  }
  const activeEcho = echoes.activeEchoId ? echoes.getEchoById(echoes.activeEchoId) : null;
  if (!activeEcho) return null;
  const lineText = latestLyricLine && latestLyricLine.status !== 'loading' && latestLyricLine.status !== 'empty'
    ? normalizeQuoteText(latestLyricLine.curr)
    : '';
  return {
    text: lineText,
    title: activeEcho.title,
    artist: activeEcho.artist,
    realmId: activeEcho.realmId || realmId,
    realmName: REALM_NAME_MAP[activeEcho.realmId] || realmName,
    colorHex: typeof activeEcho.color === 'number' ? activeEcho.color : DEW_SPECTRA[selectedSpecIdx].glow,
    echoId: activeEcho.id,
    thumbUrl: activeEcho.remoteThumbUrl || '',
  };
}

function catchCurrentLyric() {
  const snap = getCurrentPlayableLyricSnapshot();
  if (!snap || !snap.text) {
    showToast('当前暂无可采撷的歌词句（播放带歌词曲目即可按 X 摘句）', 2.3);
    return false;
  }
  const res = saveQuote(snap);
  if (!res || !res.saved) {
    showToast('当前歌词暂不可采撷', 1.8);
    return false;
  }
  updateQuotesBadge(res.list);
  if (echoModalOpen && journalTab === 'quotes') {
    renderQuotesJournal();
  }
  if (playing) {
    const ahead = playerPos.clone().addScaledVector(fwdVec, 2.6).add(new THREE.Vector3(0, 0.35, 0));
    memoryOrbs.spawn(ahead, 0xffe48c);
    stardust.burst(ahead, 18, 3.8);
    if (audio && typeof audio.discoverChime === 'function') {
      audio.discoverChime(true);
    }
  }
  showToast(
    res.duplicate
      ? `✨ 词笺已在收藏中：「${snap.text}」`
      : `✨ 已采撷心动词句并凝结记忆光珠 · 按 L 查看 / 按 P 印明信片`,
    2.8,
  );
  return true;
}

updateQuotesBadge();

function renderCodex(snapshot = ecosystem.getCodexSnapshot()) {
  const unlocked = snapshot.filter((s) => s.discovered).length;
  codexCountEl.textContent = `${unlocked} / ${SPECIES.length}`;
  codexGrid.innerHTML = '';
  for (const sp of snapshot) {
    const card = document.createElement('div');
    card.className = `codex-card ${sp.discovered ? 'unlocked' : 'locked'}`;
    const stars = '★'.repeat(sp.rarity);
    const isEq = sp.id === equippedSpeciesId;
    const traitHtml = sp.trait ? `<span class="codex-trait">${sp.trait.label} · ${sp.trait.desc}</span>` : '';
    const equipHtml = sp.discovered
      ? `<div class="codex-equip-row"><button type="button" class="codex-equip-btn ${isEq ? 'active' : ''}" data-equip-sp="${sp.id}">${isEq ? '✓ 当前化身' : '化身此蝶'}</button></div>`
      : '';
    card.innerHTML = `
      <div class="codex-thumb">
        <img src="${sp.dataUrl}" alt="${sp.name}" />
      </div>
      <div class="codex-info">
        <div class="codex-name">${sp.discovered ? sp.name : '未发现物种'} <span class="rarity">${stars}</span><span class="realm-tag">${sp.realmLabel || '全秘境'}</span></div>
        <div class="codex-latin">${sp.discovered ? `${sp.latin} · ${sp.wingspan} · 同飞 ${sp.count} 次` : '???'}</div>
        <div class="codex-desc">${sp.discovered ? sp.desc : sp.hint}</div>
        ${sp.discovered ? traitHtml : ''}
        ${equipHtml}
      </div>
    `;
    const eqBtn = card.querySelector('[data-equip-sp]');
    if (eqBtn) {
      eqBtn.addEventListener('click', () => equipPlayerSpecies(sp.id));
    }
    codexGrid.appendChild(card);
  }
}
equipPlayerSpecies(equippedSpeciesId, { silent: true });

function onClusterAwaken(cluster, totalAwakened) {
  syncHudOrbs();
  flock.spawn(cluster.center.clone().add(new THREE.Vector3(-0.9, 1.0, 0.5)), 0.62 + Math.random() * 0.24);
  flock.spawn(cluster.center.clone().add(new THREE.Vector3(0.9, 1.2, -0.5)), 0.56 + Math.random() * 0.24);

  if (totalAwakened >= 9) {
    audio.setStage(3);
    audio.finale();
    flock.finaleMode = true;
    showToast('暗夜圣域已全面苏醒 · 群蝶极光共舞', 5.0);
  } else if (totalAwakened >= 6) {
    audio.setStage(2);
    showToast(`圣域共鸣 ${totalAwakened} / 9 · 传说蝶影渐近`, 2.4);
  } else if (totalAwakened >= 3) {
    audio.setStage(1);
    showToast(`圣域共鸣 ${totalAwakened} / 9`, 2.0);
  } else {
    showToast(`露珠苏醒 ${totalAwakened} / 9`, 1.8);
  }
}

// Spectral Palette (keys 1-5 & scroll wheel)
DEW_SPECTRA.forEach((spec, idx) => {
  const btn = document.createElement('button');
  btn.className = `spec-btn ${idx === 0 ? 'active' : ''}`;
  btn.dataset.spec = spec.id;
  btn.innerHTML = `<span class="spec-key">${idx + 1}</span><span class="spec-dot" style="background:${spec.css};box-shadow:0 0 10px ${spec.css};"></span><span>${spec.name}</span>`;
  btn.addEventListener('click', () => selectSpectrum(idx));
  dewPaletteEl.appendChild(btn);
});

function selectSpectrum(idx) {
  selectedSpecIdx = ((idx % DEW_SPECTRA.length) + DEW_SPECTRA.length) % DEW_SPECTRA.length;
  const spec = DEW_SPECTRA[selectedSpecIdx];
  selectedSpectrum = spec.id;
  dewPaletteEl.querySelectorAll('.spec-btn').forEach((el) => el.classList.toggle('active', el.dataset.spec === selectedSpectrum));
  playerWings.setSpectrum(spec.emissive, spec.glow);
  targetLightColor.setHex(spec.emissive);
  pulseMat.uniforms.uColor.value.setHex(spec.glow);
  showToast(`${spec.name} (${spec.nm})`, 1.3);
}

// Weather & Music Mood Controls
const WEATHER_LIST = [
  { id: 'rain', label: '细雨' },
  { id: 'spores', label: '萤火' },
  { id: 'moonlight', label: '月华' },
];
let weatherIdx = 0;

const MOOD_LIST = [
  { id: -1, label: '乐章流转' },
  ...MOODS.map((m) => ({ id: m.id, label: m.name })),
];
let moodListIdx = 0;

function syncEnvStatus() {
  envStatusEl.textContent = `${WEATHER_LIST[weatherIdx].label} (T) · ${MOOD_LIST[moodListIdx].label} (M)`;
}

function setWeatherIdx(idx) {
  weatherIdx = ((idx % WEATHER_LIST.length) + WEATHER_LIST.length) % WEATHER_LIST.length;
  const w = WEATHER_LIST[weatherIdx];
  world.setWeather(w.id);
  audio.setRainLevel(w.id === 'rain' ? 1.0 : (w.id === 'moonlight' ? 0.15 : 0.0));
  weatherPillsEl.querySelectorAll('.pill-btn').forEach((el) => el.classList.toggle('active', el.dataset.weather === w.id));
  syncEnvStatus();
}

function setMoodIdx(idx) {
  moodListIdx = ((idx % MOOD_LIST.length) + MOOD_LIST.length) % MOOD_LIST.length;
  const m = MOOD_LIST[moodListIdx];
  audio.setMoodMode(m.id);
  moodPillsEl.querySelectorAll('.pill-btn').forEach((el) => el.classList.toggle('active', el.dataset.mood === String(m.id)));
  syncEnvStatus();
}

MOOD_LIST.forEach((m, idx) => {
  const btn = document.createElement('button');
  btn.className = `pill-btn ${idx === 0 ? 'active' : ''}`;
  btn.dataset.mood = String(m.id);
  btn.textContent = m.label;
  btn.addEventListener('click', () => {
    audio.init();
    setMoodIdx(idx);
  });
  moodPillsEl.appendChild(btn);
});

weatherPillsEl.querySelectorAll('.pill-btn').forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    audio.init();
    setWeatherIdx(idx);
  });
});

volSlider.addEventListener('input', () => {
  audio.init();
  audio.setMusicVolume(parseFloat(volSlider.value));
});

function resizeComposer(w, h) {
  const dpr = renderer.getPixelRatio();
  const ew = Math.max(1, Math.floor(w * dpr));
  const eh = Math.max(1, Math.floor(h * dpr));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    if (rt && rt.depthTexture) {
      rt.depthTexture.dispose();
      rt.depthTexture = makeDepthTex(ew, eh);
    }
  }
  composer.setSize(w, h);
  bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
}

let currentQuality = 'balanced';
let openingFpsChecked = false;
let openingFpsElapsed = 0;
let openingFpsFrames = 0;

function applyQualityPreset(q, { notify = true, customToast = null } = {}) {
  const preset = (q === 'ultra' || q === 'smooth') ? q : 'balanced';
  currentQuality = preset;
  qualityPillsEl.querySelectorAll('.pill-btn').forEach((el) => el.classList.toggle('active', el.dataset.quality === preset));
  if (preset === 'ultra') {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.needsUpdate = true;
    world.setShadowsEnabled(true);
    cinemaPass.uniforms.uDofEnabled.value = 1.0;
    world.setWaterReflectionStride(1);
    if (notify) showToast(customToast || '极致画质：全分辨率反射 · 软阴影 · 景深全开', 1.9);
  } else if (preset === 'balanced') {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.needsUpdate = true;
    world.setShadowsEnabled(true);
    cinemaPass.uniforms.uDofEnabled.value = photoMode ? 1.0 : 0.0;
    world.setWaterReflectionStride(2);
    if (notify) showToast(customToast || '均衡画质：半帧率水面倒影 · 软阴影与高帧率平衡', 1.9);
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.0));
    renderer.shadowMap.enabled = false;
    world.setShadowsEnabled(false);
    cinemaPass.uniforms.uDofEnabled.value = 0.0;
    world.setWaterReflectionStride(3);
    if (notify) showToast(customToast || '流畅画质：已关闭景深与阴影以保持高帧率', 2.4);
  }
  resizeComposer(window.innerWidth, window.innerHeight);
}

qualityPillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    openingFpsChecked = true;
    applyQualityPreset(btn.dataset.quality, { notify: true });
  });
});

lyricModePillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyLyricMode(btn.dataset.lyric || 'full', true);
  });
});

function syncRhythmRingPills() {
  const on = rhythmRings.isEnabled();
  rhythmRingPillsEl.querySelectorAll('.pill-btn').forEach((el) => {
    el.classList.toggle('active', (el.dataset.rings === 'on') === on);
  });
}
syncRhythmRingPills();
rhythmRingPillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const enable = btn.dataset.rings !== 'off';
    rhythmRings.setEnabled(enable);
    syncRhythmRingPills();
    if (!enable) {
      ringFlowTimer = 0;
      ringFlowPillEl.classList.remove('visible');
    }
    showToast(enable ? '音律星环滑翔已开启 · 伴随音乐生成顺风星环' : '音律星环滑翔已关闭', 1.8);
  });
});

function syncSurfTrackPills() {
  if (!surfTrackPillsEl) return;
  const on = sonicSurf.isEnabled();
  surfTrackPillsEl.querySelectorAll('.pill-btn').forEach((el) => {
    el.classList.toggle('active', (el.dataset.surf === 'on') === on);
  });
}
syncSurfTrackPills();
if (surfTrackPillsEl) {
  surfTrackPillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const enable = btn.dataset.surf !== 'off';
      sonicSurf.setEnabled(enable);
      syncSurfTrackPills();
      showToast(enable ? '✦ 音律冲浪滑道已开启 · 播歌时飞近音轨自动吸附（或按 U 切换）' : '音律冲浪滑道已关闭', 2.0);
    });
  });
}

function syncLightPaintPills() {
  if (!lightPaintPillsEl) return;
  const on = lightPaint.isEnabled();
  lightPaintPillsEl.querySelectorAll('.pill-btn').forEach((el) => {
    el.classList.toggle('active', (el.dataset.paint === 'on') === on);
  });
}
syncLightPaintPills();
if (lightPaintPillsEl) {
  lightPaintPillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const enable = btn.dataset.paint !== 'off';
      lightPaint.setEnabled(enable);
      skyHarp.setEnabled(enable);
      syncLightPaintPills();
      syncHarpAndEchoUi();
      showToast(enable ? '✦ 空中织弦与光绘已开启 · 飞近两处锚点（或按 F 凝结光点）即可拉出琴弦' : '空中织弦与光绘已收起', 2.2);
    });
  });
}

function syncAlbumTintPills() {
  const on = world.isAlbumTintEnabled();
  albumTintPillsEl.querySelectorAll('.pill-btn').forEach((el) => {
    el.classList.toggle('active', (el.dataset.tint === 'on') === on);
  });
}
syncAlbumTintPills();
albumTintPillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const enable = btn.dataset.tint !== 'off';
    world.setAlbumTintEnabled(enable);
    syncAlbumTintPills();
    syncAlbumTintForActiveTrack();
    showToast(enable ? '专辑主色染境已开启 · 秘境随封面色温流转' : '专辑主色染境已关闭 · 恢复秘境原生色温', 1.8);
  });
});

function syncAuroraSkyPills() {
  const on = world.isAuroraSkyEnabled();
  auroraSkyPillsEl.querySelectorAll('.pill-btn').forEach((el) => {
    el.classList.toggle('active', (el.dataset.aurora === 'on') === on);
  });
}
syncAuroraSkyPills();
auroraSkyPillsEl.querySelectorAll('.pill-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const enable = btn.dataset.aurora !== 'off';
    world.setAuroraSkyEnabled(enable);
    syncAuroraSkyPills();
    showToast(enable ? '极光天幕流转已开启 · 夜空月华随流韵呼吸' : '极光天幕流转已关闭', 1.8);
  });
});

syncEnvStatus();

function applyRealmNow(meta) {
  world.setRealm(meta.id);
  audio.setRealmAmbience(meta.id);
  const wIdx = WEATHER_LIST.findIndex((w) => w.id === meta.defaultWeather);
  if (wIdx !== -1) setWeatherIdx(wIdx);
  if (moodListIdx === 0) {
    // When on auto-flow, nudge harmonic mood cleanly to match realm
    audio.setMoodMode(-1);
  }
  ecosystem.onRealmChanged();
  echoes.onRealmChanged(meta.id);
  rhythmRings.clear();
  memoryOrbs.clear();
  sonicSurf.clear();
  lightPaint.clear();
  exploration.clearTransient();
  exploration.setRealm(meta.id);
  ecology.setRealm(meta.id);
  nest.setRealm(meta.id);
  skyHarp.setRealm(meta.id);
  echoButterflies.setRealm(meta.id);
  nest.setBuildMode(false);
  nestBarEl.classList.add('hidden');
  activeViewpoint = null;
  playerWings.setMode(thirdPerson);
  syncExploreCount();
  syncDewAndProgressUi();
  syncHarpAndEchoUi();
  ringFlowTimer = 0;
  ringFlowPillEl.classList.remove('visible');
  if (autopilot.isActive()) autopilot.start(0);
  syncAlbumTintForActiveTrack();
  flock.spawnInitial(meta.spawn);
  syncHudOrbs();
  finaleTriggered = world.awakenedCount >= world.totalClusters;
  audio.setStage(
    world.awakenedCount >= 9 ? 3 : world.awakenedCount >= 6 ? 2 : world.awakenedCount >= 3 ? 1 : 0,
  );
  perched = false;
  portalCooldown = 3.2;
  playerPos.set(meta.spawn[0], meta.spawn[1], meta.spawn[2]);
  playerVel.set(0, 0, 0);
  yaw = 0;
  pitch = -0.18;
  bankRoll = 0;
  realmBadgeEl.textContent = `${meta.name} · B`;
  renderer.shadowMap.needsUpdate = true;
  syncRealmPageBtn();
  startRealmPillsEl.querySelectorAll('.pill-btn').forEach((el) => el.classList.toggle('active', el.dataset.realm === meta.id));
  pauseRealmPillsEl.querySelectorAll('.pill-btn').forEach((el) => el.classList.toggle('active', el.dataset.realm === meta.id));
}

function switchRealm(realmIdxOrId, withFade = true) {
  if (switchingRealm) return;
  const idx = typeof realmIdxOrId === 'number'
    ? ((realmIdxOrId % REALMS.length) + REALMS.length) % REALMS.length
    : Math.max(0, REALMS.findIndex((r) => r.id === realmIdxOrId));
  const meta = REALMS[idx];
  currentRealmIdx = idx;

  if (!withFade) {
    applyRealmNow(meta);
    return;
  }

  const warpHex = Number(meta.shaftColor || meta.moonColor || 0x58e8ff);
  const wr = (warpHex >> 16) & 0xff;
  const wg = (warpHex >> 8) & 0xff;
  const wb = warpHex & 0xff;
  realmFadeEl.style.setProperty('--warp-rgb', `${wr}, ${wg}, ${wb}`);

  switchingRealm = true;
  realmFadeEl.classList.add('active');
  camera.fov = Math.min(84, camera.fov + 9);
  camera.updateProjectionMatrix();

  setTimeout(() => {
    requestAnimationFrame(() => {
      applyRealmNow(meta);
      showToast(`${meta.name} · ${meta.en}`, 2.6);
      prevTime = performance.now() * 0.001;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          realmFadeEl.classList.remove('active');
          switchingRealm = false;
        });
      });
    });
  }, 115);
}

const openingCg = createOpeningCg({
  overlayEl: openingCgEl,
  canvasEl: openingCgCanvas,
  skipBtnEl: btnSkipCg,
  subEl: openingCgSubEl,
  titleEl: openingCgTitleEl,
  barTopEl: openingCgBarTop,
  barBotEl: openingCgBarBot,
});
openingCg.start();

// Entry cinematic flight state & startup prewarm quiet window (avoids off-realm compilation stalls on launch)
let entryQuietUntil = 0;
const entryAnim = {
  active: false,
  age: 0,
  duration: 2.4,
  hudRevealed: false,
  startPos: new THREE.Vector3(),
  endPos: new THREE.Vector3(),
  startYaw: 0.28,
  endYaw: 0,
  startPitch: -0.34,
  endPitch: -0.08,
  camStart: new THREE.Vector3(),
  camEnd: new THREE.Vector3(),
  lookStart: new THREE.Vector3(),
  lookEnd: new THREE.Vector3(),
};

function startEntryAnimation() {
  const sp = REALMS[currentRealmIdx]?.spawn || [0, 6.2, 10];
  entryAnim.endPos.set(sp[0], sp[1], sp[2]);
  entryAnim.startPos.set(sp[0] - 4.2, sp[1] + 6.4, sp[2] + 11.8);
  entryAnim.startYaw = 0.28;
  entryAnim.endYaw = 0;
  entryAnim.startPitch = -0.34;
  entryAnim.endPitch = -0.08;
  entryAnim.age = 0;
  entryAnim.hudRevealed = false;
  entryAnim.active = true;
  entryQuietUntil = performance.now() * 0.001 + 5.5;

  playerPos.copy(entryAnim.startPos);
  yaw = entryAnim.startYaw;
  pitch = entryAnim.startPitch;
  bankRoll = 0;
  playerVel.set(0, 0, 0);
  camera.position.copy(entryAnim.startPos).add(new THREE.Vector3(-2.6, 3.45, 6.2));
  camera.fov = 56;
  camera.updateProjectionMatrix();
  hudEl.classList.add('hidden');

  stardust.burst(entryAnim.startPos, 24, 4.4);
  if (typeof audio.swipeBreeze === 'function') audio.swipeBreeze(0.45);
  if (typeof audio.chordChime === 'function' && Array.isArray(audio.scale) && audio.scale.length >= 3) {
    audio.chordChime(entryAnim.endPos, [audio.scale[0], audio.scale[2], audio.scale[4 % audio.scale.length]], 0.34, {
      decay: 2.1,
      send: 0.95,
      stagger: 0.08,
    });
  }
}

// Pre-warm only the active realm + shared textures lazily when idle (avoids heavy off-realm CPU/GPU stalls on startup)
const prewarmSteps = [
  () => {
    world.prewarmRealm(world.activeRealmId || 'macro_leaf', camera, 'gpu');
  },
  () => {
    if (typeof ecosystem.prewarmTextures === 'function') {
      ecosystem.prewarmTextures(renderer);
    }
  },
];
let prewarmCursor = 0;
function scheduleNextPrewarm(delayMs) {
  if (prewarmCursor >= prewarmSteps.length) return;
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    setTimeout(() => {
      window.requestIdleCallback(runNextPrewarmStep, { timeout: 900 });
    }, delayMs);
  } else {
    setTimeout(runNextPrewarmStep, delayMs);
  }
}
function runNextPrewarmStep() {
  if (prewarmCursor >= prewarmSteps.length) return;
  const nowSec = performance.now() * 0.001;
  if (switchingRealm || entryAnim.active || nowSec < entryQuietUntil || (prewarmCursor > 0 && openingCg.isActive())) {
    setTimeout(runNextPrewarmStep, 450);
    return;
  }
  const step = prewarmSteps[prewarmCursor++];
  try {
    step();
  } catch (_) { /* ignore non-critical prewarm error */ }
  if (prewarmCursor < prewarmSteps.length) {
    scheduleNextPrewarm(600);
  }
}
setTimeout(runNextPrewarmStep, 500);

REALMS.forEach((r, idx) => {
  for (const container of [startRealmPillsEl, pauseRealmPillsEl]) {
    const btn = document.createElement('button');
    btn.className = `pill-btn ${idx === 0 ? 'active' : ''}`;
    btn.dataset.realm = r.id;
    btn.textContent = r.name;
    btn.addEventListener('click', () => {
      if (container === startRealmPillsEl) {
        switchRealm(idx, false);
      } else {
        audio.init();
        switchRealm(idx, true);
        requestPlayLock();
      }
    });
    container.appendChild(btn);
  }
});

function blurActiveInput() {
  if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
}

function requestPlayLock() {
  const fromStartScreen = !startScreen.classList.contains('hidden');
  openingCg.dismissImmediate();
  blurActiveInput();
  audio.init();
  audio.setRealmAmbience(REALMS[currentRealmIdx].id);
  playing = true;
  codexOpen = false;
  echoModalOpen = false;
  photoMode = false;
  radialMenu.cancel();
  photoBarEl.classList.add('hidden');
  startScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  codexModal.classList.add('hidden');
  echoModal.classList.add('hidden');
  hudEl.classList.toggle('hidden', !hudVisible || fromStartScreen);
  syncHarpAndEchoUi();
  setTimeout(() => { hintEl.classList.add('faded'); }, 7500);
  if (fromStartScreen) {
    startEntryAnimation();
  }
  if (renderer.domElement.requestPointerLock) {
    try {
      const lockPromise = renderer.domElement.requestPointerLock();
      if (lockPromise && typeof lockPromise.catch === 'function') {
        lockPromise.catch(() => { /* drag fallback */ });
      }
    } catch (_) { /* drag fallback */ }
  }
}

function syncPhotoPostcardUi() {
  const enabled = Boolean(photoPostcardToggleEl && photoPostcardToggleEl.checked);
  const hasContent = Boolean(activePostcardData && (activePostcardData.text || activePostcardData.title));
  if (enabled && hasContent) {
    const qText = activePostcardData.text ? `「${activePostcardData.text}」` : `《${activePostcardData.title}》`;
    photoQuoteTagEl.textContent = qText;
    photoQuoteTagEl.classList.remove('hidden');
    btnPhotoShot.textContent = '保存歌词明信片 PNG';
  } else {
    photoQuoteTagEl.classList.add('hidden');
    btnPhotoShot.textContent = '保存壁纸 PNG';
  }
}

function enterPhotoMode(quoteOverride = null) {
  if (codexOpen) return;
  if (autopilot.isActive()) setAutopilot(false, { notify: false });
  const customQuote = (quoteOverride && typeof quoteOverride === 'object' && !('target' in quoteOverride) && ('text' in quoteOverride || 'title' in quoteOverride))
    ? quoteOverride
    : null;
  activePostcardData = customQuote || getCurrentPlayableLyricSnapshot();

  photoMode = true;
  playing = false;
  mouseDragging = false;
  keys.clear();
  if (document.pointerLockElement === renderer.domElement && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch (_) { /* ignore */ }
  }
  prevThirdPerson = thirdPerson;
  thirdPerson = true;
  playerWings.setMode(true);
  hudEl.classList.add('hidden');
  skyHarpBarEl.classList.add('hidden');
  if (echoButterflies.isRecording()) echoButterflies.cancelRecording();
  nest.setBuildMode(false);
  nestBarEl.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  echoCardEl.classList.remove('visible');
  lyricStageEl.classList.remove('visible');
  lyricSyncBarEl.classList.add('hidden');
  closeLyricPicker();
  document.body.classList.remove('music-playing');
  syncPhotoPostcardUi();
  photoBarEl.classList.remove('hidden');

  photoYaw = yaw + Math.PI * 0.20;
  photoPitch = 0.18;
  photoDist = 3.1;
  photoFocusEl.value = String(Math.min(60, Math.max(2, photoDist)).toFixed(1));
  photoApertureEl.value = '0.015';
  photoExposureEl.value = String(renderer.toneMappingExposure.toFixed(2));
  cinemaPass.uniforms.uFocus.value = parseFloat(photoFocusEl.value);
  cinemaPass.uniforms.uAperture.value = parseFloat(photoApertureEl.value);
  cinemaPass.uniforms.uDofEnabled.value = 1.0;
  showToast(
    activePostcardData && activePostcardData.text
      ? '微距摄影明信片 · 拖拽构图 · 滚轮变焦 · 按 P 返回'
      : '微距摄影模式 · 拖拽环绕构图 · 滚轮变焦 · 按 P 返回',
    2.6,
  );
}

function exitPhotoMode() {
  if (!photoMode) return;
  photoMode = false;
  photoBarEl.classList.add('hidden');
  thirdPerson = prevThirdPerson;
  playerWings.setMode(thirdPerson);
  camBadgeEl.textContent = thirdPerson ? '第三人称 · V' : '第一人称 · V';
  cinemaPass.uniforms.uDofEnabled.value = currentQuality === 'ultra' ? 1.0 : 0.0;
  renderer.toneMappingExposure = 0.96;
  camera.fov = 68;
  camera.updateProjectionMatrix();
  if (lxLiveActive) {
    syncLxPlayerCardAndLyrics(true);
  } else {
    if (echoes.activeEchoId) {
      echoCardEl.classList.add('visible');
      document.body.classList.add('music-playing');
    }
    if (latestLyricLine && lyricMode !== 'off') {
      lyricStageEl.classList.add('visible');
    }
    updateLyricOffsetDisplay(latestLyricLine);
  }
  requestPlayLock();
}

function togglePerch() {
  if (!playing || photoMode) return;
  if (perched) {
    perched = false;
    activeViewpoint = null;
    playerWings.setMode(thirdPerson);
    justUnperchedFlag = true;
    playerVel.set(0, 2.8, 0).addScaledVector(fwdVec, 3.0);
    stardust.burst(playerPos, 14, 3.6);
    audio.swipeBreeze(0.55);
    showToast('振翅起飞', 1.2);
    return;
  }
  const vp = exploration.getNearestViewpoint(playerPos, 6.8);
  if (vp) {
    perched = true;
    activeViewpoint = vp;
    viewpointOrbitTime = 0;
    perchPos.copy(vp.perchPos);
    playerVel.set(0, 0, 0);
    playerWings.setMode(true);
    perchHintEl.classList.remove('visible');
    const vpRes = exploration.activateViewpoint(vp, audio, stardust, world);
    syncExploreCount();
    const counts = exploration.getCounts();
    if (vpRes && vpRes.isNew && counts.realmFound === counts.realmTotal) {
      showToast(`🏆 观景打卡「${vp.name}」· 本境隐藏探索全达成 (${counts.realmFound}/4)！`, 3.4);
    } else {
      showToast(`✦ 落座绝景观景台 · ${vp.name}（电影环绕视角 · 按 WASD / G 起飞）`, 3.0);
    }
    return;
  }
  const hit = castAtLeaf();
  if (hit && hit.distance <= 9.5) {
    perched = true;
    activeViewpoint = null;
    perchPos.copy(hit.point).addScaledVector(hit.normal, 0.45);
    playerVel.set(0, 0, 0);
    perchHintEl.classList.remove('visible');
    stardust.burst(hit.point, 12, 2.6);
    const sc = audio.scale;
    audio.chime(hit.point, sc[0], 0.42, { decay: 1.4, send: 0.9 });
    showToast('已停落栖息 · 移动视角欣赏微距世界，按 WASD / G 起飞', 2.4);
  } else {
    showToast('飞近叶片、蘑菇、珊瑚、莲台或观景台后再按 G 栖息', 1.8);
  }
}

function openCodex() {
  keys.clear();
  codexOpen = true;
  echoModalOpen = false;
  playing = false;
  photoMode = false;
  photoBarEl.classList.add('hidden');
  echoModal.classList.add('hidden');
  renderCodex();
  codexModal.classList.remove('hidden');
  pauseScreen.classList.add('hidden');
  if (document.pointerLockElement === renderer.domElement && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch (_) { /* ignore */ }
  }
}

function closeCodex() {
  blurActiveInput();
  codexModal.classList.add('hidden');
  codexOpen = false;
  requestPlayLock();
}

function openEchoModal() {
  keys.clear();
  echoModalOpen = true;
  codexOpen = false;
  playing = false;
  photoMode = false;
  photoBarEl.classList.add('hidden');
  codexModal.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  echoEditor.classList.add('hidden');
  renderEchoJournal();
  echoModal.classList.remove('hidden');
  if (document.pointerLockElement === renderer.domElement && document.exitPointerLock) {
    try { document.exitPointerLock(); } catch (_) { /* ignore */ }
  }
}

function closeEchoModal() {
  blurActiveInput();
  echoModal.classList.add('hidden');
  echoEditor.classList.add('hidden');
  echoModalOpen = false;
  requestPlayLock();
}

btnStart.addEventListener('click', requestPlayLock);
if (btnReplayCg) {
  btnReplayCg.addEventListener('click', () => {
    openingCg.start();
  });
}
btnResume.addEventListener('click', requestPlayLock);
btnCodexPill.addEventListener('click', openCodex);
btnEchoPill.addEventListener('click', openEchoModal);
function toggleNestBuildMode(forceState = null) {
  if (!playing && forceState !== false) return;
  const next = forceState !== null ? Boolean(forceState) : !nest.isBuildMode();
  nest.setBuildMode(next);
  nestBarEl.classList.toggle('hidden', !next);
  syncDewAndProgressUi();
  if (next) {
    showToast('✦ 光之巢布置已开启 · 按 Enter 或点击「放置前方」种植随歌合奏景物', 2.6);
  } else {
    showToast('光之巢布置栏已收起', 1.4);
  }
}

function placeNestSelectedItem() {
  if (!playing || !nest.isBuildMode()) return;
  const pos = nest.getPreviewPosition();
  const res = nest.placeAt(pos, nest.selectedItemId, audio, stardust, world);
  syncDewAndProgressUi();
  if (res.ok) {
    showToast(`✦ 已放置「${res.entry.spec.name}」· 剩余星光露珠 ✦ ${res.remainingDew}`, 2.2);
  } else {
    showToast(res.reason, 2.2);
  }
}

btnNestPill.addEventListener('click', () => toggleNestBuildMode());
nestBarEl.querySelectorAll('.nest-item-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.nestItem;
    const item = nest.selectItem(id);
    nestBarEl.querySelectorAll('.nest-item-btn').forEach((el) => el.classList.toggle('active', el.dataset.nestItem === item.id));
    showToast(`${item.name} · ${item.desc}`, 2.0);
  });
});
btnNestPlace.addEventListener('click', placeNestSelectedItem);
btnNestUndo.addEventListener('click', () => {
  const res = nest.undoLast(audio);
  syncDewAndProgressUi();
  showToast(res.ok ? `已撤销「${res.itemName}」并返还 ✦ ${res.refunded} 星光露珠` : res.reason, 2.0);
});
btnNestClose.addEventListener('click', () => toggleNestBuildMode(false));

btnExplorePill.addEventListener('click', () => triggerExplorationSonar());
btnPauseCodex.addEventListener('click', openCodex);
btnPauseEcho.addEventListener('click', openEchoModal);
btnPauseAutopilot.addEventListener('click', () => {
  pauseScreen.classList.add('hidden');
  playing = true;
  hudEl.classList.toggle('hidden', !hudVisible);
  setAutopilot(true);
});
btnPlayerAutopilot.addEventListener('click', () => {
  audio.init();
  setAutopilot(!autopilot.isActive());
});
btnPausePhoto.addEventListener('click', () => enterPhotoMode());
btnPhotoExit.addEventListener('click', exitPhotoMode);
btnCloseCodex.addEventListener('click', closeCodex);
btnCloseEcho.addEventListener('click', closeEchoModal);
journalTabSongs.addEventListener('click', () => setJournalTab('songs'));
journalTabQuotes.addEventListener('click', () => setJournalTab('quotes'));
codexModal.addEventListener('click', (e) => {
  if (e.target === codexModal) closeCodex();
});
echoModal.addEventListener('click', (e) => {
  if (e.target === echoModal) closeEchoModal();
});

btnPlantEcho.addEventListener('click', () => openEchoEditor('plant'));
btnStopPin.addEventListener('click', () => {
  echoes.clearPin();
  renderEchoJournal();
  showToast('已恢复秘境原生声景', 1.8);
});
btnEdCancel.addEventListener('click', () => {
  echoEditor.classList.add('hidden');
  editingEchoId = null;
});
btnEdSave.addEventListener('click', () => {
  const payload = {
    title: edTitle.value,
    artist: edArtist.value,
    copy: edCopy.value,
    lyrics: edLyrics.value,
    color: DEW_SPECTRA[selectedSpecIdx].glow,
  };
  if (editingEchoId === '__NEW__') {
    const created = echoes.plantEchoAt(world.activeRealmId, playerPos, payload);
    editingEchoId = created ? created.id : null;
    if (pendingAudioFile && created) {
      echoes.attachLocalAudio(created.id, pendingAudioFile);
      pendingAudioFile = null;
    }
    if (pendingCoverFile && created) {
      echoes.attachLocalCover(created.id, pendingCoverFile);
      pendingCoverFile = null;
    }
    showToast('已在当前位置放下一枚新声文信标', 2.2);
  } else if (editingEchoId) {
    echoes.updateEchoMeta(editingEchoId, payload);
    showToast('已保存歌曲与文案设置', 1.8);
  }
  echoEditor.classList.add('hidden');
  renderEchoJournal();
});

btnEdAudio.addEventListener('click', () => {
  echoAudioFile.value = '';
  echoAudioFile.click();
});
echoAudioFile.addEventListener('change', async () => {
  const file = echoAudioFile.files && echoAudioFile.files[0];
  if (!file) return;
  const stats = inspectLocalFileList([file]);
  if (stats.encryptedCount > 0) {
    edAudioName.textContent = `不支持加密格式 (${stats.encryptedExts.join('/')})，请选择无加密 .mp3/.flac`;
    showToast('浏览器无法直接解码加密音频，请选用 .mp3/.flac/.wav/.m4a', 2.8);
    return;
  }
  if (stats.lxmcCount > 0) {
    edAudioName.textContent = '.lxmc 是歌单目录而非音频，请选择 .mp3/.flac';
    showToast('.lxmc 仅含歌单目录，请选择具体音频文件', 2.6);
    return;
  }
  edAudioName.textContent = `已选择：${file.name}`;
  const emb = await readAudioFileTags(file);
  const guessed = parseTrackFilename(file.name);
  const nextTitle = emb.title || guessed.title;
  const nextArtist = emb.artist || guessed.artist;

  if (!edTitle.value.trim() && nextTitle) {
    edTitle.value = `《${nextTitle}》`;
  }
  if (!edArtist.value.trim() && nextArtist) {
    edArtist.value = nextArtist;
  }
  if (!edLyrics.value.trim() && emb.lyrics) {
    edLyrics.value = emb.lyrics;
  }

  if (editingEchoId && editingEchoId !== '__NEW__') {
    audio.init();
    echoes.attachLocalAudio(editingEchoId, file);
    if (echoes.activeEchoId !== editingEchoId && echoes.pinnedEchoId !== editingEchoId) {
      echoes.pinEcho(editingEchoId);
    }
    showToast(`已加载本地完整原曲：${file.name}`, 2.2);
  } else {
    pendingAudioFile = file;
  }
});

btnEdLrc.addEventListener('click', () => {
  echoLrcFile.value = '';
  echoLrcFile.click();
});
echoLrcFile.addEventListener('change', async () => {
  const file = echoLrcFile.files && echoLrcFile.files[0];
  if (!file) return;
  try {
    const rawText = await file.text();
    edLyrics.value = rawText.replace(/\r\n/g, '\n').trim();
    if (!edTitle.value.trim()) {
      edTitle.value = `《${file.name.replace(/\.[^/.]+$/, '')}》`;
    }
    showToast(`已导入歌词：${file.name}`, 2.2);
  } catch (_) {
    showToast('读取歌词文件失败', 2.0);
  }
});

btnEdCover.addEventListener('click', () => {
  echoCoverFile.value = '';
  echoCoverFile.click();
});
echoCoverFile.addEventListener('change', async () => {
  const file = echoCoverFile.files && echoCoverFile.files[0];
  if (!file) return;
  if (editingEchoId && editingEchoId !== '__NEW__') {
    await echoes.attachLocalCover(editingEchoId, file);
    showToast(`已更换封面：${file.name}`, 2.2);
  } else {
    pendingCoverFile = file;
    showToast(`已选择封面：${file.name}（保存后生效）`, 2.0);
  }
});

// Audius Free Open-Source Full-Track Streaming Catalog
let latestAudiusTracks = [];

function renderAudiusResults(tracks, labelText = '') {
  latestAudiusTracks = Array.isArray(tracks) ? tracks : [];
  audiusResultsEl.textContent = '';
  if (latestAudiusTracks.length === 0) {
    audiusStatusEl.textContent = '未获取到可免费播放的 Audius 完整曲目，请更换关键词或稍后重试';
    return;
  }
  audiusStatusEl.textContent = `${labelText ? `${labelText}：` : ''}共 ${latestAudiusTracks.length} 首可免费播放完整原曲（00:00 起播，可一键加入当前秘境）`;

  for (const track of latestAudiusTracks) {
    const row = document.createElement('div');
    row.className = 'pop-res-row';

    const img = document.createElement('img');
    img.className = 'pop-res-thumb';
    img.src = track.thumbUrl || track.artworkUrl || lxClient.getFallbackCover();
    img.onerror = () => {
      img.onerror = null;
      img.src = lxClient.getFallbackCover();
    };
    img.alt = '';

    const info = document.createElement('div');
    info.className = 'pop-res-info';
    const tEl = document.createElement('div');
    tEl.className = 'pop-res-title';
    tEl.textContent = track.title;
    const sEl = document.createElement('div');
    sEl.className = 'pop-res-sub';
    const durStr = track.duration > 0 ? ` · ${formatClock(track.duration)}` : '';
    sEl.textContent = `${track.artist} · ${track.genre || 'Independent'}${durStr}`;
    info.appendChild(tEl);
    info.appendChild(sEl);

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '6px';
    actions.style.flexShrink = '0';

    const btnPlay = document.createElement('button');
    btnPlay.className = 'mini-btn';
    btnPlay.textContent = '播完整版';
    btnPlay.addEventListener('click', () => {
      audio.init();
      if (lxLiveActive) lxClient.disconnect();
      audio.playLocalAudio(`aud_${track.audiusId}`, track.streamUrl, () => {
        showToast('Audius 音频流加载超时，请重试或切换曲目', 2.2);
      });
      audiusStatusEl.textContent = `♪ 正在播放 Audius 完整原曲：${track.title} — ${track.artist}`;
    });

    const btnAdd = document.createElement('button');
    btnAdd.className = 'mini-btn on';
    btnAdd.textContent = '＋ 加入秘境';
    btnAdd.addEventListener('click', () => {
      audio.init();
      if (lxLiveActive) lxClient.disconnect();
      const res = echoes.addAudiusTrackToRealm(
        world.activeRealmId || 'macro_leaf',
        playerPos,
        track,
        DEW_SPECTRA[selectedSpecIdx].glow,
      );
      renderEchoJournal();
      if (res && res.duplicate) {
        showToast(`当前秘境已有《${track.title}》，已为你直接播放！`, 2.4);
      } else {
        showToast(`已将《${track.title}》完整原曲与封面撒入当前秘境！`, 2.6);
      }
    });

    actions.appendChild(btnPlay);
    actions.appendChild(btnAdd);
    row.appendChild(img);
    row.appendChild(info);
    row.appendChild(actions);
    audiusResultsEl.appendChild(row);
  }
}

async function runAudiusPreset(preset) {
  audiusStatusEl.textContent = `正在从 Audius 拉取「${preset.label}」免费完整原曲...`;
  const tracks = preset.mode === 'search'
    ? await searchAudiusTracks(preset.query, { limit: 16 })
    : await fetchAudiusTrending({ genre: preset.genre || '', limit: 16 });
  renderAudiusResults(tracks, preset.label);
}

AUDIUS_PRESETS.forEach((preset) => {
  const chip = document.createElement('button');
  chip.className = 'pop-chip';
  chip.textContent = preset.label;
  chip.addEventListener('click', () => runAudiusPreset(preset));
  audiusPresetChipsEl.appendChild(chip);
});

// MusicDL Multi-Platform Direct Search & Stream Integration
let latestMusicDlTracks = [];
let musicdlHealthChecked = false;
let musicdlSearching = false;
const selectedMusicDlSources = new Set(
  MUSICDL_SOURCE_OPTIONS.filter((s) => s.defaultOn).map((s) => s.id),
);

MUSICDL_SOURCE_OPTIONS.forEach((opt) => {
  const chip = document.createElement('button');
  chip.className = `pop-chip${selectedMusicDlSources.has(opt.id) ? ' active' : ''}`;
  chip.textContent = opt.label;
  chip.title = opt.id;
  chip.addEventListener('click', () => {
    if (selectedMusicDlSources.has(opt.id)) {
      if (selectedMusicDlSources.size <= 1) {
        showToast('请至少保留 1 个音源', 1.6);
        return;
      }
      selectedMusicDlSources.delete(opt.id);
    } else {
      selectedMusicDlSources.add(opt.id);
    }
    chip.classList.toggle('active', selectedMusicDlSources.has(opt.id));
  });
  musicdlSourceChipsEl.appendChild(chip);
});

MUSICDL_PRESETS.forEach((kw) => {
  const chip = document.createElement('button');
  chip.className = 'pop-chip';
  chip.textContent = kw;
  chip.addEventListener('click', () => {
    musicdlSearchInput.value = kw;
    void runMusicDlSearch(kw);
  });
  musicdlPresetChipsEl.appendChild(chip);
});

function renderMusicDlResults(tracks, labelText = '') {
  latestMusicDlTracks = Array.isArray(tracks) ? tracks : [];
  musicdlResultsEl.textContent = '';
  if (latestMusicDlTracks.length === 0) {
    return;
  }
  musicdlStatusEl.textContent = `${labelText ? `${labelText}：` : ''}找到 ${latestMusicDlTracks.length} 首可直听曲目（免导入即刻播放与显示歌词）`;

  for (const track of latestMusicDlTracks) {
    const row = document.createElement('div');
    row.className = 'pop-res-row';

    const img = document.createElement('img');
    img.className = 'pop-res-thumb';
    img.src = track.thumbUrl || track.artworkUrl || lxClient.getFallbackCover();
    img.onerror = () => {
      img.onerror = null;
      img.src = lxClient.getFallbackCover();
    };
    img.alt = '';

    const info = document.createElement('div');
    info.className = 'pop-res-info';
    const tEl = document.createElement('div');
    tEl.className = 'pop-res-title';
    tEl.textContent = track.title;
    const sEl = document.createElement('div');
    sEl.className = 'pop-res-sub';
    const durStr = track.duration > 0 ? ` · ${formatClock(track.duration)}` : '';
    const fmtStr = track.ext ? ` · ${track.ext.toUpperCase()}` : '';
    const lrcTag = track.lyricsText ? ' · 含歌词' : '';
    sEl.textContent = `${track.artist} · ${track.sourceLabel || track.source}${durStr}${fmtStr}${lrcTag}`;
    info.appendChild(tEl);
    info.appendChild(sEl);

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '6px';
    actions.style.flexShrink = '0';

    const btnPlayAdd = document.createElement('button');
    btnPlayAdd.className = 'mini-btn on';
    btnPlayAdd.textContent = '▶ 播放并加入';
    btnPlayAdd.addEventListener('click', () => {
      audio.init();
      if (lxLiveActive) lxClient.disconnect();
      const res = echoes.addMusicDlTrackToRealm(
        world.activeRealmId || 'macro_leaf',
        playerPos,
        track,
        DEW_SPECTRA[selectedSpecIdx].glow,
      );
      renderEchoJournal();
      if (res && res.duplicate) {
        musicdlStatusEl.textContent = `♪ 正在播放：《${track.title}》— ${track.artist}`;
        showToast(`当前秘境已有《${track.title}》，已为你直接播放！`, 2.2);
      } else {
        musicdlStatusEl.textContent = `♪ 已加入秘境并开播：《${track.title}》— ${track.artist}`;
        showToast(`♪ 已直接播放《${track.title}》（${track.sourceLabel || '全网搜歌'}）`, 2.4);
      }
    });

    const btnSave = document.createElement('button');
    btnSave.className = 'mini-btn';
    btnSave.textContent = '存到本地';
    btnSave.addEventListener('click', async () => {
      btnSave.disabled = true;
      btnSave.textContent = '保存中...';
      const saveRes = await saveMusicDlTrack(track.musicdlId);
      if (saveRes && saveRes.ok) {
        btnSave.textContent = '已存 music/';
        showToast(`已保存《${saveRes.filename}》到 music/（下次启动自动载入）`, 2.8);
      } else {
        btnSave.disabled = false;
        btnSave.textContent = '存到本地';
        showToast((saveRes && saveRes.error) || '保存失败，请稍后重试', 2.4);
      }
    });

    actions.appendChild(btnPlayAdd);
    actions.appendChild(btnSave);
    row.appendChild(img);
    row.appendChild(info);
    row.appendChild(actions);
    musicdlResultsEl.appendChild(row);
  }
}

async function runMusicDlSearch(rawTerm) {
  if (musicdlSearching) return [];
  const q = String(rawTerm || '').trim();
  if (!q) {
    musicdlStatusEl.textContent = '请输入歌名或歌手关键词，或点击下方快捷标签';
    return [];
  }
  musicdlSearching = true;
  btnMusicDlSearch.disabled = true;
  musicdlStatusEl.textContent = `正在全网多平台搜索「${q}」...`;
  try {
    const res = await searchMusicDlTracks(q, {
      sources: Array.from(selectedMusicDlSources),
      limit: 18,
    });
    if (res && res.offline) {
      musicdlStatusEl.textContent = '当前为离线纯净模式 · 推荐点击上方「导入本地音频」加载本地 .mp3 / .flac 曲库';
      renderMusicDlResults([], '');
      return [];
    }
    if (!res || !res.ok || !Array.isArray(res.tracks) || res.tracks.length === 0) {
      musicdlStatusEl.textContent = (res && res.error)
        ? `搜索未返回可用直链：${res.error}`
        : `未找到「${q}」的可播放直链，可勾选网易云/酷狗重试`;
      renderMusicDlResults([], '');
      return [];
    }
    renderMusicDlResults(res.tracks, `搜索「${q}」`);
    return res.tracks;
  } finally {
    musicdlSearching = false;
    btnMusicDlSearch.disabled = false;
  }
}

btnMusicDlSearch.addEventListener('click', () => runMusicDlSearch(musicdlSearchInput.value));
musicdlSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void runMusicDlSearch(musicdlSearchInput.value);
  }
});

btnMusicDlFillRealm.addEventListener('click', async () => {
  const realmId = world.activeRealmId || 'macro_leaf';
  const realmName = REALM_NAME_MAP[realmId] || realmId;
  let list = latestMusicDlTracks.slice(0, 12);
  if (list.length === 0) {
    const q = musicdlSearchInput.value.trim() || MUSICDL_PRESETS[0];
    musicdlSearchInput.value = q;
    list = (await runMusicDlSearch(q)).slice(0, 12);
  }
  if (!list || list.length === 0) {
    showToast('请先搜索得到歌曲后再铺满秘境', 2.2);
    return;
  }
  audio.init();
  if (lxLiveActive) lxClient.disconnect();
  const res = echoes.importMusicDlTracksToRealm(realmId, list);
  btnRestoreRealmTracks.classList.remove('hidden');
  musicdlStatusEl.textContent = `已将 ${res.count} 首全网搜得原曲铺满「${realmName}」，正在播放 ${res.firstTitle}`;
  librarySourceStatusEl.textContent = `当前秘境已切换为全网搜歌直听曲库（${res.count} 首完整原曲）`;
  renderEchoJournal();
  showToast(`已将 ${res.count} 首原曲撒入「${realmName}」！`, 2.6);
});

function setActiveSourcePanel(key) {
  activeSourcePanel = activeSourcePanel === key ? null : key;
  const drawers = [
    ['musicdl', musicdlPanelEl, btnToggleMusicDl],
    ['local', localImportPanelEl, btnToggleLocal],
    ['lx', lxPanelEl, btnToggleLx],
    ['audius', audiusPanelEl, btnToggleAudius],
  ];
  for (const [k, panelEl, btnEl] of drawers) {
    const open = activeSourcePanel === k;
    panelEl.classList.toggle('hidden', !open);
    btnEl.classList.toggle('active', open);
  }
  if (activeSourcePanel === 'musicdl' && !musicdlHealthChecked) {
    checkMusicDlHealth().then((h) => {
      if (h && h.offline) {
        musicdlHealthChecked = true;
        musicdlStatusEl.textContent = '当前为离线纯净模式 · 在线搜歌需启动本地桥接服务，推荐直接使用上方「导入本地音频」';
      } else if (h && h.available) {
        musicdlHealthChecked = true;
        musicdlStatusEl.textContent = `musicdl v${h.version || ''} 本地引擎已就绪 · 直接输入歌名或点下方标签即可开播`;
      } else if (h && h.error) {
        musicdlStatusEl.textContent = `musicdl 服务未就绪：${h.error}`;
      }
    });
  }
  if (activeSourcePanel === 'audius' && latestAudiusTracks.length === 0) {
    runAudiusPreset(AUDIUS_PRESETS[0]);
  }
}

const externalSourcesFoldEl = document.getElementById('external-sources-fold');
if (externalSourcesFoldEl) {
  externalSourcesFoldEl.addEventListener('toggle', () => {
    if (!externalSourcesFoldEl.open && activeSourcePanel && activeSourcePanel !== 'local') {
      setActiveSourcePanel(activeSourcePanel);
    }
  });
}

btnToggleMusicDl.addEventListener('click', () => setActiveSourcePanel('musicdl'));
btnToggleLocal.addEventListener('click', () => setActiveSourcePanel('local'));
btnToggleAudius.addEventListener('click', () => setActiveSourcePanel('audius'));

async function runAudiusSearch(rawTerm) {
  const q = String(rawTerm || '').trim();
  if (!q) {
    return runAudiusPreset(AUDIUS_PRESETS[0]);
  }
  audiusStatusEl.textContent = `正在 Audius 开源曲库搜索「${q}」...`;
  const tracks = await searchAudiusTracks(q, { limit: 16 });
  renderAudiusResults(tracks, `搜索「${q}」`);
}

btnAudiusSearch.addEventListener('click', () => runAudiusSearch(audiusSearchInput.value));
audiusSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    runAudiusSearch(audiusSearchInput.value);
  }
});

btnAudiusFillRealm.addEventListener('click', async () => {
  const realmId = world.activeRealmId || 'macro_leaf';
  const realmName = REALM_NAME_MAP[realmId] || realmId;
  audiusStatusEl.textContent = `正在为「${realmName}」匹配 12 首 Audius 免费完整原曲...`;
  const list = latestAudiusTracks.length >= 6
    ? latestAudiusTracks.slice(0, 12)
    : await fetchAudiusTracksForRealm(realmId, 12);
  if (!list || list.length === 0) {
    audiusStatusEl.textContent = '未能获取到 Audius 曲目，请检查网络连接';
    showToast('Audius 曲库拉取失败', 2.2);
    return;
  }
  audio.init();
  if (lxLiveActive) lxClient.disconnect();
  const res = echoes.importAudiusTracksToRealm(realmId, list);
  btnRestoreRealmTracks.classList.remove('hidden');
  audiusStatusEl.textContent = `已将 ${res.count} 首 Audius 免费完整原曲铺满「${realmName}」，正在播放 ${res.firstTitle}`;
  librarySourceStatusEl.textContent = `当前秘境已切换为 Audius 开源完整曲库（${res.count} 首免登录完整原版）`;
  renderEchoJournal();
  showToast(`已将 ${res.count} 首 Audius 免费完整原曲撒入「${realmName}」！`, 2.8);
});

// LX Music (洛雪音乐) Live Open API Sync Controls
const savedLxCfg = loadLxConfig();
lxUrlInput.value = savedLxCfg.url || 'http://127.0.0.1:23330';
lxAutoConnectCb.checked = Boolean(savedLxCfg.autoConnect);

btnToggleLx.addEventListener('click', () => setActiveSourcePanel('lx'));

async function connectLxWithUi(silent = false) {
  const targetUrl = lxUrlInput.value.trim() || 'http://127.0.0.1:23330';
  saveLxConfig({ url: targetUrl, autoConnect: lxAutoConnectCb.checked });
  if (!silent) {
    lxStatusEl.textContent = '正在连接洛雪音乐开放 API 并检测本地桥接...';
  }
  const res = await lxClient.connect(targetUrl);
  if (res.ok) {
    showToast('❄ 已连接洛雪音乐 · 0 误差实时同步歌词', 2.4);
  } else if (!silent) {
    showToast('未能连上洛雪音乐，请查看手账内提示', 2.4);
  }
  return res;
}

btnLxConnect.addEventListener('click', () => connectLxWithUi(false));
btnLxDisconnect.addEventListener('click', () => {
  lxClient.disconnect();
  showToast('已断开洛雪音乐联动', 1.8);
});
lxAutoConnectCb.addEventListener('change', () => {
  saveLxConfig({
    url: lxUrlInput.value.trim() || 'http://127.0.0.1:23330',
    autoConnect: lxAutoConnectCb.checked,
  });
});

setTimeout(() => {
detectLxBridge(6000).then(async (hasBridge) => {
  let loadedLocalFromBridge = false;
  if (hasBridge) {
    try {
      const resp = await fetch('/local-music-list', { cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        if (data && Array.isArray(data.tracks) && data.tracks.length > 0) {
          const realmId = world.activeRealmId || 'macro_leaf';
          const res = echoes.importLocalTracksToRealm(realmId, data.tracks, {
            allRealms: true,
            autoPlay: false,
            notify: true,
            persistDb: false,
            clearLxFavorites: false,
          });
          if (res.count > 0) {
            loadedLocalFromBridge = true;
            btnRestoreRealmTracks.classList.remove('hidden');
            librarySourceStatusEl.textContent = `已自动扫描 music/ 目录并载入 ${res.count} 首完整原曲至全部 ${res.realmCount} 大秘境（00:00 精准同步）`;
            renderEchoJournal();
            showToast(`🎵 已将 music/ 中 ${res.count} 首收藏原曲铺满 ${res.realmCount} 大秘境`, 3.0);
          }
        }
      }
    } catch (_) { /* ignore scan errors */ }
  }

  if (!loadedLocalFromBridge) {
    try {
      let savedLocal = await loadLocalTracksFromDb();
      if (savedLocal.length > 0 && savedLocal.some((t) => (t.metaVersion || 1) < 2)) {
        savedLocal = await reparseLegacyLocalTracks(savedLocal);
        saveLocalTracksToDb(savedLocal).catch(() => {});
      }
      if (savedLocal.length > 0) {
        const realmId = world.activeRealmId || 'macro_leaf';
        const res = echoes.importLocalTracksToRealm(realmId, savedLocal, {
          allRealms: true,
          autoPlay: false,
          notify: true,
          persistDb: false,
          clearLxFavorites: false,
        });
        if (res.count > 0) {
          btnRestoreRealmTracks.classList.remove('hidden');
          librarySourceStatusEl.textContent = `已自动恢复上次导入的 ${res.count} 首本地完整原曲（铺满 ${res.realmCount} 大秘境 · 00:00 精准同步）`;
          renderEchoJournal();
        }
      }
    } catch (_) { /* ignore IndexedDB startup errors */ }
  }

  if (hasBridge && !lxClient.connected) {
    lxStatusEl.textContent = '已检测到免跨域本地联动桥接！确保洛雪桌面版启用「设置 → 开放 API」，点击「连接并实时同步」即可。';
    if (savedLxCfg.autoConnect) {
      connectLxWithUi(true);
    }
  } else if (savedLxCfg.autoConnect) {
    connectLxWithUi(true);
  }
});
}, 0);

// LX Music Exported Playlist (.lxmc / .json) Importer across All 4 Realms
const initSavedFav = loadSavedLxFavorites();
if (initSavedFav && initSavedFav.tracks.length > 0) {
  librarySourceStatusEl.textContent = `当前场景已加载你导入的洛雪「${initSavedFav.listName}」（${initSavedFav.tracks.length} 首已铺满 4 大秘境，随时可点右侧恢复默认）`;
  btnRestoreRealmTracks.classList.remove('hidden');
}

btnImportLxmc.addEventListener('click', () => {
  echoLxmcInput.value = '';
  echoLxmcInput.click();
});
echoLxmcInput.addEventListener('change', async () => {
  const file = echoLxmcInput.files && echoLxmcInput.files[0];
  if (!file) return;
  try {
    librarySourceStatusEl.textContent = `正在解析「${file.name}」并抽取你的洛雪收藏歌单...`;
    const parsed = await parseLxPlaylistFile(file);
    if (!parsed || !parsed.tracks || parsed.tracks.length === 0) {
      librarySourceStatusEl.textContent = '未能从该 .lxmc / .json 文件中读取到有效歌曲，请确认在洛雪导出了歌单列表';
      showToast('未读取到歌单歌曲', 2.4);
      return;
    }
    audio.init();
    const realmId = world.activeRealmId || 'macro_leaf';
    const res = echoes.importLxFavoritesToRealms(realmId, parsed.tracks, {
      listName: parsed.listName || '洛雪收藏',
      persist: true,
      autoPlay: !lxLiveActive,
    });
    btnRestoreRealmTracks.classList.remove('hidden');
    librarySourceStatusEl.textContent = lxLiveActive
      ? `已将「${res.listName}」中 ${res.count} 首收藏封面铺满 4 大秘境，并继续保持洛雪完整原曲 0 误差实时同步！`
      : `已将「${res.listName}」中 ${res.count} 首收藏铺满 4 大秘境（未连洛雪时为 30 秒试听，按 ; / ' 对齐一次即永久记住；点击「❄ 联动洛雪音乐」可 0 误差播完整原曲）`;
    renderEchoJournal();
    showToast(`💗 已将 ${res.count} 首洛雪收藏铺满全部 ${res.realmCount} 大秘境！`, 3.0);
  } catch (_) {
    librarySourceStatusEl.textContent = '解析 .lxmc / .json 失败，请确认文件完整有效';
    showToast('解析洛雪歌单文件失败', 2.4);
  }
});

// Local Folder / Multi-File Smart Import
async function handleBatchLocalImport(fileList) {
  if (!fileList || fileList.length === 0) return;
  librarySourceStatusEl.textContent = '正在扫描本地音频、配对 .lrc 歌词与封面图片...';
  const stats = inspectLocalFileList(fileList);
  const parsed = await parseLocalFolderFiles(fileList, 500);
  if (!parsed || parsed.length === 0) {
    if (stats.lrcCount > 0 && echoes.hasLocalSessionTracks()) {
      const lrcItems = await parseStandaloneLyricFiles(fileList);
      const matchRes = echoes.attachBatchLyricsToLocalTracks(lrcItems);
      if (matchRes.matchedCount > 0) {
        updateLocalTracksLyricsInDb(matchRes.updates).catch(() => {});
        librarySourceStatusEl.textContent = `已为 ${matchRes.matchedCount} / ${matchRes.totalLocal} 首本地曲目匹配并永久保存 .lrc 同步歌词（00:00 精准同步）`;
        renderEchoJournal();
        showToast(`已成功配对 ${matchRes.matchedCount} 首本地 .lrc 同步歌词！`, 2.8);
      } else {
        librarySourceStatusEl.textContent = `读取到 ${lrcItems.length} 个歌词文件，但未能与当前已导入曲目匹配（请确认 .lrc 文件名或 [ti:] 歌名与歌曲一致）`;
        showToast('未匹配到对应歌曲的 .lrc 歌词', 2.4);
      }
      return;
    }
    if (stats.encryptedCount > 0) {
      librarySourceStatusEl.textContent = `检测到 ${stats.encryptedCount} 个加密平台音频（${stats.encryptedExts.join(' / ')}），浏览器无法直接播放加密格式，请导入无加密的 .mp3 / .flac / .wav / .m4a 文件`;
      showToast('加密音频无法直接播放，请选用无加密 .mp3/.flac', 3.0);
    } else if (stats.lxmcCount > 0) {
      librarySourceStatusEl.textContent = '你选的是 .lxmc 歌单目录文件（仅含歌名不含音频），导入歌单请点「💗 导入洛雪歌单」，播完整原曲请选 .mp3 / .flac 音频文件';
      showToast('.lxmc 仅含歌名目录，完整原曲请选择 .mp3/.flac', 3.0);
    } else {
      librarySourceStatusEl.textContent = '未在所选内容中找到可播放音频（支持无加密 .mp3 / .flac / .wav / .m4a / .ogg）';
      showToast('未发现可播放的音频文件', 2.2);
    }
    return;
  }
  audio.init();
  if (lxLiveActive) lxClient.disconnect();
  const realmId = world.activeRealmId || 'macro_leaf';
  const res = echoes.importLocalTracksToRealm(realmId, parsed, {
    allRealms: true,
    autoPlay: true,
    notify: true,
    persistDb: true,
    clearLxFavorites: true,
  });
  const pairedLrcCnt = parsed.filter((p) => Boolean(p.lyricsText)).length;
  const skipNote = stats.encryptedCount > 0
    ? `；另有 ${stats.encryptedCount} 个加密格式（${stats.encryptedExts.join('/')}）已自动跳过`
    : '';
  librarySourceStatusEl.textContent = `已将 ${res.count} 首本地完整原曲铺满全部 ${res.realmCount} 大秘境（含 ${pairedLrcCnt} 首本地 .lrc · 00:00 精准同步 · 刷新页面自动记忆${skipNote}）`;
  btnRestoreRealmTracks.classList.remove('hidden');
  renderEchoJournal();
  showToast(`已将 ${res.count} 首本地完整原曲铺满 ${res.realmCount} 大秘境 · 00:00 同步`, 2.8);
}

btnImportFolder.addEventListener('click', () => {
  echoFolderInput.value = '';
  echoFolderInput.click();
});
echoFolderInput.addEventListener('change', () => handleBatchLocalImport(echoFolderInput.files));

btnImportFiles.addEventListener('click', () => {
  echoFilesInput.value = '';
  echoFilesInput.click();
});
echoFilesInput.addEventListener('change', () => handleBatchLocalImport(echoFilesInput.files));

cbAutoSaveLrc.checked = echoes.isAutoSaveLrcEnabled();
cbAutoSaveLrc.addEventListener('change', () => {
  echoes.setAutoSaveLrcEnabled(cbAutoSaveLrc.checked);
  showToast(
    cbAutoSaveLrc.checked
      ? '已开启自动离线缓存歌词（联网匹配后自动写入 music/*.lrc）'
      : '已关闭自动保存 .lrc（仍可手动点击保存）',
    2.2,
  );
});

btnSaveActiveLrc.addEventListener('click', async () => {
  const res = await echoes.saveLyricsToLocalBridge(echoes.activeEchoId, { overwrite: true });
  if (!res.ok) {
    showToast(res.error || '无法保存 .lrc', 2.4);
    return;
  }
  showToast(`💾 已保存离线歌词：${res.fileName}`, 2.2);
});

btnRotateRealmPage.addEventListener('click', () => {
  const info = echoes.rotateRealm3DPage(world.activeRealmId || 'macro_leaf');
  syncRealmPageBtn();
  showToast(`🔄 已切换本境空中封面（第 ${info.page}/${info.totalPages} 批 · 本批 ${info.visibleCount} 首）`, 2.2);
});

btnRestoreRealmTracks.addEventListener('click', () => {
  const realmId = world.activeRealmId || 'macro_leaf';
  echoes.restoreDefaultRealmTracks(realmId, true);
  btnRestoreRealmTracks.classList.add('hidden');
  librarySourceStatusEl.textContent = '已恢复四大秘境默认精选曲目与封面。';
  renderEchoJournal();
  showToast('已恢复四大秘境默认曲库', 2.0);
});

// Bottom-Center Player Interactive Controls (never propagate click to canvas pointer lock / shooting)
echoCardEl.addEventListener('mousedown', (e) => e.stopPropagation());
echoCardEl.addEventListener('click', (e) => e.stopPropagation());

btnPlayerPrev.addEventListener('click', async () => {
  if (lxLiveActive) {
    await lxClient.skipPrev();
    showToast('⏮ 洛雪上一首', 1.5);
    return;
  }
  audio.init();
  const next = echoes.switchTrack(-1);
  if (next) showToast(`⏮ 上一首：${next.title}`, 1.8);
});

btnPlayerToggle.addEventListener('click', async () => {
  if (lxLiveActive) {
    const paused = await lxClient.togglePlayPause();
    syncLxPlayerCardAndLyrics(true);
    showToast(paused ? '❄ 洛雪已暂停' : '❄ 洛雪继续播放', 1.4);
    return;
  }
  audio.init();
  const paused = echoes.togglePause();
  showToast(paused ? '已暂停音乐' : '继续播放音乐', 1.4);
});

btnPlayerNext.addEventListener('click', async () => {
  if (lxLiveActive) {
    await lxClient.skipNext();
    showToast('⏭ 洛雪下一首', 1.5);
    return;
  }
  audio.init();
  const next = echoes.switchTrack(1);
  if (next) showToast(`⏭ 下一首：${next.title}`, 1.8);
});

btnPlayerStop.addEventListener('click', () => {
  if (lxLiveActive) {
    lxClient.disconnect();
    showToast('已断开洛雪音乐联动，恢复秘境原生声景', 1.8);
    return;
  }
  echoes.clearPin();
  renderEchoJournal();
  showToast('已停止歌曲，恢复秘境原生声景', 1.8);
});

playerProgressTrack.addEventListener('click', async (e) => {
  const rect = playerProgressTrack.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  if (lxLiveActive) {
    const dur = Number(lxClient.state.duration || 0);
    if (dur > 0) {
      await lxClient.seek(ratio * dur);
      syncLxPlayerCardAndLyrics(false);
    }
    return;
  }
  echoes.seekProgress(ratio);
});

function handleNudgeLyric(deltaSec) {
  if (lxLiveActive) {
    const nextOff = lxClient.nudgeLyricOffset(deltaSec);
    syncLxPlayerCardAndLyrics(true);
    showToast(`洛雪词轴 ${nextOff >= 0 ? '+' : ''}${nextOff}s`, 1.2);
    return;
  }
  if (!echoes.activeEchoId) return;
  const nextOff = echoes.nudgeLyricOffset(deltaSec);
  const echo = echoes.getEchoById(echoes.activeEchoId);
  const isFullTrack = Boolean(echo && echo.isFullTrack);
  showToast(`歌词${formatOffsetTag(nextOff, isFullTrack)}`, 1.2);
}

lyricSyncBarEl.addEventListener('mousedown', (e) => e.stopPropagation());
lyricSyncBarEl.addEventListener('click', (e) => e.stopPropagation());
if (lyricPickerPopoverEl) {
  lyricPickerPopoverEl.addEventListener('mousedown', (e) => e.stopPropagation());
  lyricPickerPopoverEl.addEventListener('click', (e) => e.stopPropagation());
}
if (btnCloseLyricPicker) {
  btnCloseLyricPicker.addEventListener('click', (e) => {
    e.stopPropagation();
    closeLyricPicker();
  });
}
if (btnLyricPick) {
  btnLyricPick.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleLyricPicker();
  });
}
lyricSyncBadgeEl.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!lxLiveActive) toggleLyricPicker();
});
if (lyricPickerPresetsEl) {
  lyricPickerPresetsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.lyric-preset-btn');
    if (!btn || lxLiveActive || !echoes.activeEchoId) return;
    e.stopPropagation();
    const preset = btn.dataset.preset;
    const echo = echoes.getEchoById(echoes.activeEchoId);
    const isFullTrack = Boolean(echo && echo.isFullTrack);
    let nextOff = 0;
    if (preset === 'reset') {
      nextOff = echoes.resetLyricOffset();
    } else if (preset === 'chorus') {
      const data = echoes.getActiveLyricPickerData();
      const target = data && typeof data.chorusOffset === 'number' ? data.chorusOffset : 45;
      nextOff = echoes.setLyricOffsetAbsolute(target);
    } else {
      nextOff = echoes.setLyricOffsetAbsolute(Number(preset) || 0);
    }
    renderLyricPickerList();
    showToast(`词轴已设至 ${formatOffsetTag(nextOff, isFullTrack)}`, 1.4);
  });
}
window.addEventListener('mousedown', (e) => {
  if (lyricPickerOpen && lyricPickerPopoverEl && !lyricPickerPopoverEl.contains(e.target) && !lyricSyncBarEl.contains(e.target)) {
    closeLyricPicker();
  }
});
btnLyricTune.addEventListener('click', (e) => {
  e.stopPropagation();
  if (lyricPickerOpen) closeLyricPicker();
  const opened = lyricSyncBarEl.classList.toggle('tune-open');
  btnLyricTune.classList.toggle('active', opened);
});
btnLyricBack5.addEventListener('click', () => handleNudgeLyric(-5));
btnLyricBack1.addEventListener('click', () => handleNudgeLyric(-0.5));
btnLyricFwd1.addEventListener('click', () => handleNudgeLyric(0.5));
btnLyricFwd5.addEventListener('click', () => handleNudgeLyric(5));
btnCatchLyric.addEventListener('mousedown', (e) => e.stopPropagation());
btnCatchLyric.addEventListener('click', (e) => {
  e.stopPropagation();
  catchCurrentLyric();
});
lyricOffsetTagEl.addEventListener('click', () => {
  if (lxLiveActive || !echoes.activeEchoId) return;
  const picked = echoes.cycleLyricLandmark();
  const echo = echoes.getEchoById(echoes.activeEchoId);
  const isFullTrack = Boolean(echo && echo.isFullTrack);
  showToast(`词轴已切至：${picked.label} (${formatOffsetTag(picked.offset, isFullTrack)})`, 1.5);
});
for (const [el, delta] of [[lyricPrevEl, -1], [lyricNextEl, 1]]) {
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (lxLiveActive || !echoes.activeEchoId) return;
    const snapped = echoes.snapToLyricDelta(delta);
    if (snapped && snapped.line) {
      showToast(`已对齐到：${snapped.line}`, 1.4);
    }
  });
}

photoFocusEl.addEventListener('input', () => {
  cinemaPass.uniforms.uFocus.value = parseFloat(photoFocusEl.value);
});
photoApertureEl.addEventListener('input', () => {
  cinemaPass.uniforms.uAperture.value = parseFloat(photoApertureEl.value);
});
photoExposureEl.addEventListener('input', () => {
  renderer.toneMappingExposure = parseFloat(photoExposureEl.value);
});
photoPostcardToggleEl.addEventListener('change', syncPhotoPostcardUi);
const _photoCamFwd = new THREE.Vector3();

function runPhotoEcologyEval() {
  camera.getWorldDirection(_photoCamFwd);
  const bPositions = [
    ...flock.boids.map((b) => b.mesh.position),
    ...ecosystem.butterflies.map((b) => b.pos),
  ];
  const lxPlayingNow = Boolean(lxLiveActive && lxClient.state && lxClient.state.status === 'playing');
  const musicActiveNow = Boolean(lxPlayingNow || (echoes.activeEchoId && !echoes.isPaused));
  const nearExpTarget = exploration.getNearestViewpoint(playerPos, 16.0)
    || (exploration.getGuidanceTarget(playerPos, true) && exploration.getGuidanceTarget(playerPos, true).dist <= 16.0);
  const res = ecology.evaluatePhotoSnap({
    cameraPos: camera.position,
    cameraDir: _photoCamFwd,
    playerPos,
    waterY: world.getWaterSurfaceY(playerPos.x, playerPos.z),
    musicActive: musicActiveNow,
    butterflyPositions: bPositions,
    nearWonderOrViewpoint: Boolean(nearExpTarget || activeViewpoint),
    framingReadyOrRecent: (performance.now() * 0.001 - recentFramingSolvedAt) < 8.0,
    audio,
    stardust,
    world,
  });
  syncDewAndProgressUi();
  if (res.solvedFraming) {
    recentFramingSolvedAt = performance.now() * 0.001;
    showToast(`✦ 视界重合！错位取景解谜「${res.solvedFraming.name}」凝实成真！(+4 星光露珠)`, 3.4);
  }
  if (res.newlyCompleted.length > 0) {
    const names = res.newlyCompleted.map((m) => `${m.name}(+${m.reward}✦)`).join('、');
    showToast(`📸 生态抓拍达成：${names}`, 3.2);
  }
  return res;
}

btnPhotoSnapCheck.addEventListener('click', () => {
  const res = runPhotoEcologyEval();
  if (!res.solvedFraming && res.newlyCompleted.length === 0) {
    showToast(`已记录镜头取景 · 当前生态抓拍进度 ${res.completedCount} / ${res.totalMissions}`, 2.0);
  }
});

btnPhotoShot.addEventListener('click', async () => {
  runPhotoEcologyEval();
  const usePostcard = Boolean(
    photoPostcardToggleEl.checked &&
    activePostcardData &&
    (activePostcardData.text || activePostcardData.title),
  );
  if (!usePostcard) {
    renderFrame();
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `lumina_photo_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    showToast('已保存高清壁纸 PNG', 2.2);
    return;
  }

  let coverImg = null;
  const safeEchoUrl = activePostcardData.echoId ? echoes.getSafeCoverDataUrl(activePostcardData.echoId) : '';
  if (safeEchoUrl) {
    coverImg = await loadCorsSafeImage(safeEchoUrl);
  }
  if (!coverImg && activePostcardData.thumbUrl) {
    coverImg = await loadCorsSafeImage(activePostcardData.thumbUrl);
  }
  if (!coverImg) {
    coverImg = await loadCorsSafeImage(lxClient.getFallbackCover());
  }

  // Re-render freshly right before synchronous 2D drawImage to guarantee WebGL buffer is populated
  renderFrame();
  const dataUrl = renderLyricPostcard(renderer.domElement, activePostcardData, coverImg);
  const link = document.createElement('a');
  link.download = `lumina_postcard_${Date.now()}.png`;
  link.href = dataUrl;
  link.click();
  showToast('✨ 已保存电影感歌词明信片 PNG', 2.4);
});

btnClearDew.addEventListener('click', () => {
  ecosystem.clearDew();
  showToast('已清空自滴光谱露珠', 1.8);
});

btnReset.addEventListener('click', () => {
  resetAll();
  requestPlayLock();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (!locked && playing && !codexOpen && !echoModalOpen && !photoMode && !autopilot.isActive()) {
    pauseScreen.classList.remove('hidden');
    playing = false;
  }
});

// Raycasting from center of Butterfly-POV view
const raycaster = new THREE.Raycaster();
const centerNdc = new THREE.Vector2(0, 0);
let aimedLeafHit = null;

function castAtLeaf() {
  raycaster.setFromCamera(centerNdc, camera);
  const hits = raycaster.intersectObjects(world.leafMeshes, false);
  if (hits.length > 0 && hits[0].distance <= 36.0) {
    const h = hits[0];
    const nrm = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : new THREE.Vector3(0, 1, 0);
    if (nrm.y < 0) nrm.negate();
    return { point: h.point, normal: nrm, distance: h.distance, object: h.object };
  }
  return null;
}

function dropDewOrShimmer() {
  if (!playing) return;
  const spec = DEW_SPECTRA[selectedSpecIdx];
  const hit = castAtLeaf();
  if (hit) {
    ecosystem.dropDewAt(hit.point, hit.normal, selectedSpectrum, hit.object);
    echoButterflies.recordNoteEvent('kalimba', spec.noteIdx, hit.point);
  } else {
    // Release a graceful shimmer of colored wing-dust forward into the night air
    const ahead = playerPos.clone().addScaledVector(fwdVec, 2.4);
    stardust.burst(ahead, 16, 4.0);
    audio.swipeBreeze(0.65);
    const sc = audio.scale;
    audio.chime(ahead, sc[spec.noteIdx % sc.length], 0.35, { decay: 1.4, send: 0.92 });
    echoButterflies.recordNoteEvent('kalimba', spec.noteIdx, ahead);
    if (skyHarp.isEnabled()) {
      skyHarp.condenseAirAnchor(ahead, spec.glow, audio, stardust);
      syncHarpAndEchoUi();
    }
  }
  const dewEvts = ecology.onDewDropped(hit ? hit.point : playerPos, selectedSpectrum, {
    purifyMul: activeTrait ? activeTrait.purifyMul : 1.0,
    audio,
    stardust,
    world,
  });
  for (const ev of dewEvts) showToast(ev.message, 2.4);
}

function triggerPulse() {
  if (!playing || pulseCooldown > 0) return;
  const sMul = activeTrait ? (activeTrait.sonarMul || 1.0) : 1.0;
  const pMul = activeTrait ? (activeTrait.purifyMul || 1.0) : 1.0;
  pulseCooldown = 1.4;
  pulseTimer = 1.3;
  pulseSphere.visible = true;
  pulseSphere.position.copy(playerPos);
  pulseSphere.scale.setScalar(2.2);
  audio.pulse();
  world.triggerSonarPing();

  for (const d of world.allDrops) {
    if (d.pos.distanceTo(playerPos) <= 9.0 * sMul) {
      world.awakenDrop(d, audio, stardust, onClusterAwaken);
    }
  }
  ecosystem.resonatePulse(playerPos, 14.0 * sMul);
  const expEvts = exploration.resonateNear(playerPos, 9.5 * sMul, audio, stardust, world);
  if (expEvts.length > 0) {
    syncExploreCount();
    showToast(expEvts[0].message, 3.0);
  }
  const ecoEvts = ecology.onPulse(playerPos, 11.0 * sMul, { purifyMul: pMul, audio, stardust, world });
  for (const ev of ecoEvts) {
    showToast(ev.message, 2.6);
  }
}

function triggerExplorationSonar() {
  if (!playing || photoMode) return;
  if (exploration.sonarCooldown > 0) return;
  const info = exploration.triggerSonar(playerPos, audio, stardust);
  ecology.revealNearby();
  const ecoNear = ecology.getNearestTarget(playerPos);
  const nearest = (info.nearest && ecoNear)
    ? (info.nearest.dist <= ecoNear.dist ? info.nearest : ecoNear)
    : (info.nearest || ecoNear);
  if (nearest) {
    showToast(
      `✦ 探索声呐感应 · 本境奇观 ${info.realmFound}/${info.realmTotal} · 最近指引：${nearest.label} (${Math.round(nearest.dist)}m)`,
      3.0,
    );
  } else {
    showToast(`🏆 当前秘境探索与生态净化已全部达成！总探索 ${info.totalFound}/${info.totalCount}`, 2.8);
  }
}

function resetAll() {
  const meta = REALMS[currentRealmIdx] || REALMS[0];
  world.reset();
  rhythmRings.clear();
  memoryOrbs.clear();
  sonicSurf.clear();
  lightPaint.clear();
  skyHarp.clearRealmStrings();
  echoButterflies.releaseAllInRealm();
  exploration.clearTransient();
  activeViewpoint = null;
  playerWings.setMode(thirdPerson);
  syncHarpAndEchoUi();
  ringFlowTimer = 0;
  ringFlowPillEl.classList.remove('visible');
  if (autopilot.isActive()) autopilot.start(0);
  flock.spawnInitial(meta.spawn);
  ecosystem.resetEcosystem();
  syncHudOrbs();
  audio.setStage(0);
  finaleTriggered = false;
  perched = false;
  playerPos.set(meta.spawn[0], meta.spawn[1], meta.spawn[2]);
  playerVel.set(0, 0, 0);
  yaw = 0;
  pitch = -0.18;
  bankRoll = 0;
  guideFirefly.resetCompletedFlag();
  launchGuideFireflyIfNeeded(true);
  showToast(`已重置 ${meta.name}`, 2.0);
}

window.addEventListener('mousemove', (e) => {
  if (radialMenu.isOpen()) {
    const locked = document.pointerLockElement === renderer.domElement;
    radialMenu.handleMouseMove(e, locked);
    return;
  }
  if (photoMode) {
    if (!mouseDragging) return;
    photoYaw -= (e.movementX || 0) * 0.0045;
    photoPitch = Math.max(-0.95, Math.min(1.15, photoPitch + (e.movementY || 0) * 0.0042));
    return;
  }
  if (!playing) return;
  const locked = document.pointerLockElement === renderer.domElement;
  if (!locked && !mouseDragging) return;
  const dx = e.movementX || 0;
  const dy = e.movementY || 0;
  if (autopilot.isActive() && !autopilot.isInGracePeriod() && (mouseDragging || (locked && Math.hypot(dx, dy) > 6))) {
    setAutopilot(false, { reason: 'manual' });
  }
  yaw -= dx * 0.0022;
  pitch = Math.max(-1.34, Math.min(1.34, pitch - dy * 0.0020));
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (photoMode) {
    if (e.button === 0) mouseDragging = true;
    return;
  }
  if (!playing) return;
  if (e.button === 0) {
    mouseDragging = true;
    dropDewOrShimmer();
  } else if (e.button === 1) {
    e.preventDefault();
    if (!radialMenu.isOpen()) {
      radialMenu.open('mmb', getRadialStatusMap());
    }
  } else if (e.button === 2) {
    rmbHeld = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDragging = false;
  if (e.button === 1 && radialMenu.isOpen() && radialMenu.triggerSource === 'mmb') {
    radialMenu.closeAndConfirm();
  }
  if (e.button === 2) rmbHeld = false;
});
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

renderer.domElement.addEventListener('wheel', (e) => {
  if (photoMode) {
    camera.fov = Math.max(35, Math.min(78, camera.fov + (e.deltaY > 0 ? 3 : -3)));
    camera.updateProjectionMatrix();
    return;
  }
  if (!playing) return;
  const dir = e.deltaY > 0 ? 1 : -1;
  selectSpectrum(selectedSpecIdx + dir);
}, { passive: true });

// Touch controls support
const isTouchDevice = 'ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);
if (isTouchDevice) {
  document.body.classList.add('is-touch');
}
let touchActive = false;
let touchFlyHeld = false;
let lastTouchX = 0;
let lastTouchY = 0;
renderer.domElement.addEventListener('touchstart', (e) => {
  if ((!playing && !photoMode) || e.touches.length === 0) return;
  touchActive = true;
  lastTouchX = e.touches[0].clientX;
  lastTouchY = e.touches[0].clientY;
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (!touchActive || e.touches.length === 0) return;
  const tx = e.touches[0].clientX;
  const ty = e.touches[0].clientY;
  const dx = tx - lastTouchX;
  const dy = ty - lastTouchY;
  lastTouchX = tx;
  lastTouchY = ty;
  if (photoMode) {
    photoYaw -= dx * 0.006;
    photoPitch = Math.max(-0.95, Math.min(1.15, photoPitch + dy * 0.005));
  } else if (playing) {
    yaw -= dx * 0.0038;
    pitch = Math.max(-1.34, Math.min(1.34, pitch - dy * 0.0034));
  }
}, { passive: true });
window.addEventListener('touchend', () => { touchActive = false; });

touchFlyBtn.addEventListener('touchstart', (e) => { e.preventDefault(); touchFlyHeld = true; });
touchFlyBtn.addEventListener('touchend', () => { touchFlyHeld = false; });
touchFlyBtn.addEventListener('touchcancel', () => { touchFlyHeld = false; });
touchFlyBtn.addEventListener('mousedown', () => { touchFlyHeld = true; });
window.addEventListener('mouseup', () => { touchFlyHeld = false; });

touchDewBtn.addEventListener('click', dropDewOrShimmer);
touchPulseBtn.addEventListener('click', triggerPulse);
touchPerchBtn.addEventListener('click', togglePerch);
touchRealmBtn.addEventListener('click', () => { if (playing) switchRealm(currentRealmIdx + 1, true); });

window.addEventListener('blur', () => {
  keys.clear();
  mouseDragging = false;
  rmbHeld = false;
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (radialMenu.isOpen()) {
      radialMenu.cancel();
      return;
    }
    if (lyricPickerOpen) {
      closeLyricPicker();
      return;
    }
    if (nest.isBuildMode()) {
      toggleNestBuildMode(false);
      return;
    }
    if (photoMode) {
      exitPhotoMode();
      return;
    }
    if (echoModalOpen) {
      closeEchoModal();
      return;
    }
    if (codexOpen) {
      closeCodex();
      return;
    }
    if (playing && document.pointerLockElement !== renderer.domElement) {
      if (autopilot.isActive()) setAutopilot(false, { notify: false });
      pauseScreen.classList.remove('hidden');
      playing = false;
      return;
    }
    if (openingCg.isActive()) {
      openingCg.skip();
      return;
    }
    return;
  }
  if (openingCg.isActive()) {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      openingCg.skip();
    }
    return;
  }
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  keys.add(e.code);
  if (e.code === 'KeyP' && !codexOpen && !echoModalOpen && (playing || photoMode)) {
    if (photoMode) exitPhotoMode();
    else enterPhotoMode();
    return;
  }
  if (e.code === 'KeyL' && !codexOpen && !photoMode && (playing || echoModalOpen)) {
    e.preventDefault();
    if (echoModalOpen) closeEchoModal();
    else openEchoModal();
    return;
  }
  if (e.code === 'KeyY' && !codexOpen && !echoModalOpen && !photoMode && playing) {
    const order = ['full', 'sub', 'off'];
    const nextMode = order[(order.indexOf(lyricMode) + 1) % order.length];
    applyLyricMode(nextMode, true);
    return;
  }
  if (e.code === 'KeyX' && !codexOpen && !echoModalOpen && !photoMode && playing) {
    e.preventDefault();
    catchCurrentLyric();
    return;
  }
  if (e.code === 'KeyO' && !codexOpen && !echoModalOpen && !photoMode) {
    e.preventDefault();
    if (!startScreen.classList.contains('hidden')) return;
    audio.init();
    setAutopilot(!autopilot.isActive());
    return;
  }
  if (e.code === 'KeyK' && !codexOpen && !echoModalOpen && !photoMode && playing && (lxLiveActive || echoes.activeEchoId)) {
    if (lxLiveActive) {
      lxClient.togglePlayPause().then((paused) => {
        syncLxPlayerCardAndLyrics(true);
        showToast(paused ? '❄ 洛雪已暂停' : '❄ 洛雪继续播放', 1.4);
      });
      return;
    }
    audio.init();
    const paused = echoes.togglePause();
    showToast(paused ? '已暂停音乐' : '继续播放音乐', 1.4);
    return;
  }
  if (e.code === 'BracketLeft' && !codexOpen && !echoModalOpen && !photoMode && playing) {
    if (lxLiveActive) {
      lxClient.skipPrev();
      showToast('⏮ 洛雪上一首', 1.5);
      return;
    }
    audio.init();
    const next = echoes.switchTrack(-1);
    if (next) showToast(`⏮ 上一首：${next.title}`, 1.8);
    return;
  }
  if (e.code === 'BracketRight' && !codexOpen && !echoModalOpen && !photoMode && playing) {
    if (lxLiveActive) {
      lxClient.skipNext();
      showToast('⏭ 洛雪下一首', 1.5);
      return;
    }
    audio.init();
    const next = echoes.switchTrack(1);
    if (next) showToast(`⏭ 下一首：${next.title}`, 1.8);
    return;
  }
  if ((e.code === 'Comma' || e.code === 'Period') && !codexOpen && !echoModalOpen && !photoMode && playing && (echoes.activeEchoId || lxLiveActive)) {
    const step = e.shiftKey ? 5 : 0.5;
    handleNudgeLyric(e.code === 'Comma' ? -step : step);
    return;
  }
  if ((e.code === 'Semicolon' || e.code === 'Quote') && !codexOpen && !echoModalOpen && !photoMode && playing && echoes.activeEchoId && !lxLiveActive) {
    e.preventDefault();
    const snapped = echoes.snapToLyricDelta(e.code === 'Semicolon' ? -1 : 1);
    if (snapped && snapped.line) {
      showToast(`已对齐到：${snapped.line}`, 1.4);
    }
    return;
  }
  if (e.code === 'Backslash' && !codexOpen && !echoModalOpen && !photoMode && playing && echoes.activeEchoId && !lxLiveActive) {
    e.preventDefault();
    const picked = echoes.cycleLyricLandmark();
    const echo = echoes.getEchoById(echoes.activeEchoId);
    const isFullTrack = Boolean(echo && echo.isFullTrack);
    showToast(`词轴已切至：${picked.label} (${formatOffsetTag(picked.offset, isFullTrack)})`, 1.5);
    return;
  }
  if (e.code === 'Tab' && !codexOpen && !echoModalOpen && !photoMode && playing) {
    e.preventDefault();
    if (!e.repeat && !radialMenu.isOpen()) {
      radialMenu.open('tab', getRadialStatusMap());
    }
    return;
  }
  if (e.code === 'KeyC' && !echoModalOpen) {
    if (playing || codexOpen) {
      e.preventDefault();
      if (codexOpen) closeCodex();
      else openCodex();
    }
    return;
  }
  if (!playing) return;

  if (e.code === 'Space') {
    e.preventDefault();
    if (perched) {
      perched = false;
      activeViewpoint = null;
      playerWings.setMode(thirdPerson);
    }
    triggerPulse();
  } else if (e.code === 'KeyE') {
    if (!e.repeat) {
      if (e.shiftKey) {
        const n = echoButterflies.releaseAllInRealm(stardust, audio);
        syncHarpAndEchoUi();
        showToast(n > 0 ? `✦ 已放飞本秘境 ${n} 只回声之蝶` : '当前秘境暂无回声之蝶', 2.0);
      } else if (echoButterflies.isRecording() && echoButterflies.recordSource === 'radial') {
        const activeEchoObj = echoes.activeEchoId ? echoes.getEchoById(echoes.activeEchoId) : null;
        const accent = (activeEchoObj && typeof activeEchoObj.color === 'number') ? activeEchoObj.color : DEW_SPECTRA[selectedSpecIdx].glow;
        echoButterflies.stopAndHatch(playerPos, yaw, pitch, accent, audio, stardust);
      } else if (!echoButterflies.isRecording()) {
        echoButterflies.startRecording(playerPos, yaw, pitch, 'key');
      }
    }
  } else if (e.code === 'KeyZ') {
    triggerExplorationSonar();
  } else if (e.code === 'KeyJ') {
    toggleNestBuildMode();
  } else if (e.code === 'Enter' && nest.isBuildMode()) {
    e.preventDefault();
    placeNestSelectedItem();
  } else if (e.code === 'KeyF') {
    dropDewOrShimmer();
  } else if (e.code === 'KeyG') {
    togglePerch();
  } else if (e.code === 'KeyU') {
    const lxPlayingNow = Boolean(lxLiveActive && lxClient.state && lxClient.state.status === 'playing');
    const musicPlayingNow = Boolean(lxPlayingNow || (echoes.activeEchoId && !echoes.isPaused));
    if (!musicPlayingNow) {
      showToast('请先触发一首音乐再开启音律冲浪', 2.0);
    } else {
      if (!sonicSurf.isEnabled()) {
        sonicSurf.setEnabled(true);
        syncSurfTrackPills();
      }
      if (perched) perched = false;
      if (autopilot.isActive()) setAutopilot(false, { reason: 'manual' });
      const res = sonicSurf.toggleSurf(playerPos, world.activeRealmId, playerVel, performance.now() * 0.001);
      if (res.attached) {
        showToast('✦ 踏上极光音轨冲浪 · A/D 左右切线拾音，E/空格脱离', 2.4);
      } else {
        showToast('✦ 已轻盈脱离音律滑道', 1.8);
      }
    }
  } else if (e.code === 'KeyN') {
    toggleWeavingOrPaintMode();
  } else if (e.code === 'KeyV') {
    thirdPerson = !thirdPerson;
    playerWings.setMode(thirdPerson);
    camBadgeEl.textContent = thirdPerson ? '第三人称 · V' : '第一人称 · V';
  } else if (e.code === 'KeyB') {
    switchRealm(currentRealmIdx + 1, true);
  } else if (e.code === 'KeyT') {
    setWeatherIdx(weatherIdx + 1);
    showToast(`天气：${WEATHER_LIST[weatherIdx].label}`, 1.6);
  } else if (e.code === 'KeyM') {
    setMoodIdx(moodListIdx + 1);
    showToast(`乐章：${MOOD_LIST[moodListIdx].label}`, 1.6);
  } else if (e.code === 'KeyH') {
    hudVisible = !hudVisible;
    hudEl.classList.toggle('hidden', !hudVisible);
    if (!hudVisible) showToast('纯净沉浸模式 · 按 H 恢复界面', 2.2);
  } else if (e.code === 'KeyR') {
    resetAll();
  } else if (e.code >= 'Digit1' && e.code <= 'Digit5') {
    selectSpectrum(parseInt(e.code.slice(5), 10) - 1);
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Tab' && radialMenu.isOpen() && radialMenu.triggerSource === 'tab') {
    e.preventDefault();
    radialMenu.closeAndConfirm();
  }
  if (e.code === 'KeyE' && echoButterflies.isRecording() && echoButterflies.recordSource === 'key') {
    const activeEchoObj = echoes.activeEchoId ? echoes.getEchoById(echoes.activeEchoId) : null;
    const accent = (activeEchoObj && typeof activeEchoObj.color === 'number') ? activeEchoObj.color : DEW_SPECTRA[selectedSpecIdx].glow;
    const res = echoButterflies.stopAndHatch(playerPos, yaw, pitch, accent, audio, stardust);
    if (!res.hatched && res.reason === 'too_short') {
      showToast('按住 E 飞行 1~8 秒即可孵化回声之蝶（Shift+E 放飞旧蝶）', 2.2);
    }
  }
});

window.addEventListener('resize', () => {
  resizeComposer(window.innerWidth, window.innerHeight);
});

// Scratch vectors
const fwdVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const upVec = new THREE.Vector3(0, 1, 0);
const desiredVel = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const camLook = new THREE.Vector3();
const _skimSurfPos = new THREE.Vector3();
const _skimMistVel = new THREE.Vector3();
const _pollenPos = new THREE.Vector3();
const _pollenVel = new THREE.Vector3();
const _camUpOff = new THREE.Vector3(0, 1.05, 0);
const _tmpDustOrigin = new THREE.Vector3();
const _tmpDustVel = new THREE.Vector3();
const _tmpWaterRingPos = new THREE.Vector3();
const _zeroWindVec = new THREE.Vector3();
const _idleExpRes = { windAccel: _zeroWindVec, inUpdraft: false, events: [], nearViewpoint: null };
let leafRaycastFrame = 0;
let primedCgFrame = false;

let coastFlare = 0;
let pollenTimer = 0;
let skimSoundCooldown = 0;

let focusDist = 24.0;
let focusAperture = 0.008;
let prevTime = performance.now() * 0.001;
let breezeToastCooldown = 0;
let wayfinderLastText = '';
const R_SOFT = 76.0;
const R_HARD = 88.0;
const Y_HARD_TOP = 40.0;

function computeWayfinderArrow(targetPos) {
  const dx = targetPos.x - playerPos.x;
  const dz = targetPos.z - playerPos.z;
  const fh = Math.hypot(fwdVec.x, fwdVec.z) || 1;
  const fx = fwdVec.x / fh;
  const fz = fwdVec.z / fh;
  const rx = rightVec.x / (Math.hypot(rightVec.x, rightVec.z) || 1);
  const rz = rightVec.z / (Math.hypot(rightVec.x, rightVec.z) || 1);
  const fwdDot = dx * fx + dz * fz;
  const rightDot = dx * rx + dz * rz;
  const ang = Math.atan2(rightDot, fwdDot); // 0=front, pi/2=right
  const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  const sector = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 0.25)) % 8;
  return arrows[sector];
}

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now() * 0.001;
  const rawDt = now - prevTime;
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  prevTime = now;

  if (openingCg.isActive()) {
    openingCg.update(dt, now);
    if (openingCg.isOpaque() && primedCgFrame) {
      return;
    }
    primedCgFrame = true;
  }

  if (!openingFpsChecked && playing && !photoMode && !switchingRealm && !entryAnim.active) {
    openingFpsElapsed += Math.min(0.5, Math.max(0.001, rawDt));
    openingFpsFrames++;
    if (openingFpsElapsed >= 3.0) {
      openingFpsChecked = true;
      const avgFps = openingFpsFrames / openingFpsElapsed;
      if (avgFps < 28 && currentQuality !== 'smooth') {
        applyQualityPreset('smooth', {
          notify: true,
          customToast: `检测到帧率偏低 (${Math.round(avgFps)} FPS)，已自动切换至流畅画质`,
        });
      }
    }
  }

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove('visible');
  }
  if (discTimer > 0) {
    discTimer -= dt;
    if (discTimer <= 0) discoveryBanner.classList.remove('visible');
  }
  if (ringFlowTimer > 0) {
    ringFlowTimer -= dt;
    if (ringFlowTimer <= 0 || !playing || photoMode) {
      ringFlowPillEl.classList.remove('visible');
    }
  }

  if (photoMode) {
    const ox = Math.sin(photoYaw) * Math.cos(photoPitch) * photoDist;
    const oy = Math.sin(photoPitch) * photoDist + 0.35;
    const oz = Math.cos(photoYaw) * Math.cos(photoPitch) * photoDist;
    camera.position.set(playerPos.x + ox, playerPos.y + oy, playerPos.z + oz);
    camera.lookAt(playerPos);
    camera.getWorldDirection(_photoCamFwd);
    ecology.update(dt, now, playerPos, { playing: false });
    const fr = ecology.evaluateFramingAlignment(camera.position, _photoCamFwd);
    if (fr && !fr.solved && fr.alignment >= 0.30) {
      const pct = Math.round(fr.alignment * 100);
      photoFramingGaugeEl.textContent = fr.ready
        ? `✦ ${fr.name} 已对齐 (${pct}%) · 按快门凝实成真`
        : `取景对齐「${fr.name}」 ${pct}%`;
      photoFramingGaugeEl.classList.remove('hidden');
    } else {
      photoFramingGaugeEl.classList.add('hidden');
    }
    lightPaint.update(dt, now, playerPos, camera.position, {
      photoMode: true,
      spectrum: audio._spectrum,
      accentColor: DEW_SPECTRA[selectedSpecIdx].glow,
    });
    cinemaPass.uniforms.uTime.value = now;
    renderFrame();
    return;
  }

  const cp = Math.cos(pitch);
  fwdVec.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp).normalize();
  rightVec.crossVectors(fwdVec, upVec).normalize();

  if (portalCooldown > 0) portalCooldown -= dt;
  if (breezeToastCooldown > 0) breezeToastCooldown -= dt;
  if (beatFxCooldown > 0) beatFxCooldown -= dt;
  if (realmEventToastCd > 0) realmEventToastCd -= dt;
  if (flockModeToastCd > 0) flockModeToastCd -= dt;

  const lxPlaying = Boolean(lxLiveActive && lxClient.state && lxClient.state.status === 'playing');
  const musicActive = Boolean(lxPlaying || (echoes.activeEchoId && !echoes.isPaused));
  const spectrum = audio.sampleAudioSpectrum(dt, now, lxPlaying);
  if (eqBarEls.length > 0 && echoCardEl.classList.contains('visible')) {
    const eqIndices = [2, 8, 15, 22, 29];
    const pausedPlayer = echoCardEl.classList.contains('paused');
    const bands = spectrum && spectrum.bands ? spectrum.bands : null;
    for (let i = 0; i < eqBarEls.length; i++) {
      const bVal = (!pausedPlayer && musicActive && bands) ? (bands[eqIndices[i]] || 0) : 0;
      const scaleY = pausedPlayer
        ? 0.14
        : Math.max(0.14, Math.min(1.0, 0.14 + bVal * 0.86 + (spectrum ? spectrum.beatPulse * (i < 2 ? 0.12 : 0.05) : 0)));
      eqBarEls[i].style.transform = `scaleY(${scaleY.toFixed(3)})`;
      eqBarEls[i].style.opacity = pausedPlayer ? '0.35' : String((0.50 + bVal * 0.50).toFixed(2));
    }
  }
  const activeEchoObj = echoes.activeEchoId ? echoes.getEchoById(echoes.activeEchoId) : null;
  const activeAccentHex = (activeEchoObj && typeof activeEchoObj.color === 'number')
    ? activeEchoObj.color
    : DEW_SPECTRA[selectedSpecIdx].glow;
  rhythmRings.update(dt, now, playerPos, fwdVec, rightVec, {
    musicActive,
    accentColor: activeAccentHex,
    realmId: world.activeRealmId,
    isPlaying: playing && !entryAnim.active,
    perched,
    spectrum,
  });
  memoryOrbs.update(dt, now);
  const ringBoost = rhythmRings.getBoostState();

  if (playing) {
    let fwdIn = 0;
    let strafeIn = 0;
    let vertIn = 0;
    let surging = false;
    let hasMoveInput = false;
    let expRes = _idleExpRes;

    if (entryAnim.active) {
      const skipHeld = keys.has('KeyW') || keys.has('ArrowUp') || keys.has('KeyA') || keys.has('KeyD') || keys.has('Space');
      const stepMul = (entryAnim.age > 0.75 && skipHeld) ? 2.6 : 1.0;
      entryAnim.age += dt * stepMul;
      const rawU = Math.min(1, entryAnim.age / entryAnim.duration);
      const u = 1 - Math.pow(1 - rawU, 3);
      const arcSin = Math.sin(rawU * Math.PI);
      playerPos.lerpVectors(entryAnim.startPos, entryAnim.endPos, u);
      playerPos.x += arcSin * 1.35;
      playerPos.y += arcSin * 1.15;
      yaw = entryAnim.startYaw + (entryAnim.endYaw - entryAnim.startYaw) * u;
      pitch = entryAnim.startPitch + (entryAnim.endPitch - entryAnim.startPitch) * u;
      bankRoll = -arcSin * 0.24;
      playerVel.subVectors(entryAnim.endPos, playerPos).multiplyScalar(0.8);
      const cpAnim = Math.cos(pitch);
      fwdVec.set(-Math.sin(yaw) * cpAnim, Math.sin(pitch), -Math.cos(yaw) * cpAnim).normalize();
      rightVec.crossVectors(fwdVec, upVec).normalize();

      if (Math.random() < 0.72) {
        _tmpDustVel.set((Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 1.4);
        stardust.emit(
          playerPos,
          _tmpDustVel,
          DEW_SPECTRA[selectedSpecIdx].glow,
          0.95,
          1,
        );
      }
      if (!entryAnim.hudRevealed && rawU >= 0.65) {
        entryAnim.hudRevealed = true;
        hudEl.classList.toggle('hidden', !hudVisible);
      }
      if (rawU >= 1) {
        entryAnim.active = false;
        playerPos.copy(entryAnim.endPos);
        yaw = entryAnim.endYaw;
        pitch = entryAnim.endPitch;
        bankRoll = 0;
        playerVel.set(0, 0, -2.4);
        hudEl.classList.toggle('hidden', !hudVisible);
        launchGuideFireflyIfNeeded(false);
      }
    } else {
      const manualMoveKey = (
        keys.has('KeyW') || keys.has('ArrowUp') ||
        keys.has('KeyS') || keys.has('ArrowDown') ||
        keys.has('KeyA') || keys.has('ArrowLeft') ||
        keys.has('KeyD') || keys.has('ArrowRight') ||
        keys.has('KeyQ')
      );
      if (autopilot.isActive() && !autopilot.isInGracePeriod() && manualMoveKey && !sonicSurf.isSurfing()) {
        setAutopilot(false, { reason: 'manual' });
      }

      fwdIn = (keys.has('KeyW') || keys.has('ArrowUp') || rmbHeld || touchFlyHeld ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      strafeIn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      vertIn = -(keys.has('KeyQ') ? 1 : 0);
      surging = keys.has('ShiftLeft') || keys.has('ShiftRight');
      hasMoveInput = (fwdIn !== 0 || strafeIn !== 0 || vertIn !== 0) || autopilot.isActive();

      if (perched && (hasMoveInput || surging) && !autopilot.isActive()) {
        perched = false;
        activeViewpoint = null;
        playerWings.setMode(thirdPerson);
        justUnperchedFlag = true;
        playerVel.set(0, 2.8, 0).addScaledVector(fwdVec, 3.0);
        stardust.burst(playerPos, 12, 3.2);
        audio.swipeBreeze(0.5);
      }

      expRes = exploration.update(dt, now, playerPos, playerVel, {
        playing: true,
        perched,
        autopilotActive: autopilot.isActive(),
        surfing: sonicSurf.isSurfing(),
        audio,
        stardust,
        world,
      });
    if (expRes.events.length > 0) {
      syncExploreCount();
      for (const ev of expRes.events) {
        showToast(ev.message, ev.type === 'realm_complete' ? 3.6 : 2.8);
      }
    }

    const ecoRes = ecology.update(dt, now, playerPos, {
      playing: true,
      surging,
      purifyMul: activeTrait ? (activeTrait.purifyMul || 1.0) : 1.0,
      flockBoids: flock.boids,
      audio,
      stardust,
      world,
    });
    if (ecoRes.events.length > 0) {
      for (const ev of ecoRes.events) {
        showToast(ev.message, 3.0);
      }
    }

    const surfRes = sonicSurf.update(dt, now, playerPos, playerVel, {
      musicActive,
      isPlaying: playing,
      perched,
      buildMode: nest.isBuildMode(),
      autopilotActive: autopilot.isActive(),
      realmId: world.activeRealmId,
      accentColor: activeAccentHex,
      spectrum,
      strafeIn,
      surging,
      detachRequested: keys.has('KeyS') || keys.has('Space'),
      audio,
      stardust,
      world,
    });

    guideFirefly.update(dt, now, {
      playerPos,
      musicActive,
      perched,
      ringPassed: guideRingPassedFlag,
      stardust,
      audio,
      world,
    });

    if (perched && !autopilot.isActive()) {
      playerPos.lerp(perchPos, Math.min(1, dt * 7.5));
      playerVel.set(0, 0, 0);
      bankRoll += (0 - bankRoll) * Math.min(1, dt * 6.0);
    } else if (autopilot.isActive()) {
      const ap = autopilot.update(dt, now, playerPos, playerVel, yaw, pitch, bankRoll, world, echoes, ringBoost.speedBonus);
      yaw = ap.yaw;
      pitch = ap.pitch;
      bankRoll = ap.bankRoll;
      playerPos.addScaledVector(playerVel, dt);
    } else if (surfRes && surfRes.surfing) {
      let dYaw = surfRes.yaw - yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const turnLerp = Math.min(1, dt * 5.5);
      yaw += dYaw * turnLerp;
      pitch += (surfRes.pitch - pitch) * turnLerp;
      bankRoll += (surfRes.bankRoll - bankRoll) * turnLerp;
    } else {
      const sMul = activeTrait ? (activeTrait.speedMul || 1.0) : 1.0;
      const uMul = activeTrait ? (activeTrait.updraftMul || 1.0) : 1.0;
      const baseSpeed = ((surging ? 16.5 : 7.5) * sMul) + ringBoost.speedBonus;
      desiredVel.set(0, 0, 0);
      if (hasMoveInput) {
        if (fwdIn !== 0) desiredVel.addScaledVector(fwdVec, fwdIn * baseSpeed);
        if (strafeIn !== 0) desiredVel.addScaledVector(rightVec, strafeIn * baseSpeed * 0.72);
        if (vertIn !== 0) desiredVel.y += vertIn * baseSpeed * 0.55;
        playerVel.lerp(desiredVel, Math.min(1, dt * (surging ? 5.2 : 4.0)));
        coastFlare += (0 - coastFlare) * Math.min(1, dt * 8.0);
      } else {
        // De-droned organic glide inertia (~0.6~0.8s soft coasting) + gentle nose-up flare & hover breathing
        const horizSpd = Math.hypot(playerVel.x, playerVel.z);
        const targetFlare = horizSpd > 0.42 ? Math.min(1.0, horizSpd / 5.2) : 0.0;
        coastFlare += (targetFlare - coastFlare) * Math.min(1, dt * (targetFlare > coastFlare ? 7.0 : 3.6));
        playerVel.lerp(desiredVel, Math.min(1, dt * 2.55));
        if (playerVel.lengthSq() < 0.0009 && !expRes.inUpdraft) playerVel.set(0, 0, 0);
      }
      if (expRes.windAccel.lengthSq() > 0.001) {
        playerVel.addScaledVector(expRes.windAccel, dt * uMul);
        if (playerVel.lengthSq() > 19.0 * 19.0) {
          playerVel.setLength(19.0);
        }
      }
      playerPos.addScaledVector(playerVel, dt);
      if (!hasMoveInput && !expRes.inUpdraft) {
        playerPos.y += Math.cos(now * 2.25) * 0.13 * dt;
      }
    }

    if (!perched) {
      const minY = world.activeRealmId === 'starlit_ruins' ? -9.15 : (world.activeRealmId === 'deep_forest' ? -10.35 : -8.5);
      if (playerPos.y < minY) {
        playerPos.y = minY;
        if (playerVel.y < 0) playerVel.y *= 0.2;
      } else if (playerPos.y > Y_HARD_TOP) {
        playerPos.y = Y_HARD_TOP;
        if (playerVel.y > 0) playerVel.y = 0;
      }

      const rHoriz = Math.hypot(playerPos.x, playerPos.z);
      if (rHoriz > R_SOFT) {
        const edgeF = Math.min(1, (rHoriz - R_SOFT) / (R_HARD - R_SOFT));
        const inx = -playerPos.x / rHoriz;
        const inz = -playerPos.z / rHoriz;
        const push = (5.2 + 19.0 * edgeF * edgeF) * dt;
        const swirlX = -inz * 0.28;
        const swirlZ = inx * 0.28;
        playerVel.x += (inx + swirlX) * push;
        playerVel.z += (inz + swirlZ) * push;

        if (Math.random() < 0.42 + edgeF * 0.48) {
          _tmpDustOrigin.copy(playerPos)
            .addScaledVector(fwdVec, 2.6 + Math.random() * 2.8);
          _tmpDustOrigin.x += (Math.random() - 0.5) * 5.0;
          _tmpDustOrigin.y += (Math.random() - 0.5) * 2.6;
          _tmpDustOrigin.z += (Math.random() - 0.5) * 5.0;
          _tmpDustVel.set((inx + swirlX * 1.4) * 5.6, 0.45 + Math.random() * 0.65, (inz + swirlZ * 1.4) * 5.6);
          stardust.emit(
            _tmpDustOrigin,
            _tmpDustVel,
            DEW_SPECTRA[selectedSpecIdx].glow,
            1.25,
            1,
          );
        }

        if (edgeF > 0.28 && breezeToastCooldown <= 0 && !autopilot.isActive()) {
          audio.swipeBreeze(0.45);
          showToast('夜风环流拂过 · 正轻托双翼折返秘境深处', 2.4);
          breezeToastCooldown = 6.5;
        }

        if (rHoriz > R_HARD) {
          const pull = R_HARD / rHoriz;
          playerPos.x *= pull;
          playerPos.z *= pull;
          const outDot = playerVel.x * (-inx) + playerVel.z * (-inz);
          if (outDot > 0) {
            playerVel.x -= (-inx) * outDot * 0.85;
            playerVel.z -= (-inz) * outDot * 0.85;
          }
        }
      }

      if (!autopilot.isActive()) {
        const targetRoll = -strafeIn * 0.34;
        bankRoll += (targetRoll - bankRoll) * Math.min(1, dt * 6.0);
        if (surging && playerVel.length() > 2.5) {
          audio.wingFlap(0.65);
        }
      }
    }
    }

    const entryU = entryAnim.active ? Math.min(1, entryAnim.age / entryAnim.duration) : 1;
    const targetFov = entryAnim.active
      ? (56 + entryU * 12)
      : ((!perched && surging && hasMoveInput)
        ? 78 + ringBoost.fovBonus * 0.45
        : (perched ? 60 : (68 + (hasMoveInput ? ringBoost.fovBonus : ringBoost.fovBonus * 0.4))));
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6.0);
      camera.updateProjectionMatrix();
    }

    const speed = playerVel.length();
    audio.setSpeed(speed);

    // Low-altitude water skimming (< 1.8m) glowing ripples + fine water-mist & canopy/flower pollen shedding
    if (skimSoundCooldown > 0) skimSoundCooldown -= dt;
    if (!perched) {
      const waterY = world.getWaterSurfaceY(playerPos.x, playerPos.z);
      const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
      const waterGap = waterY !== null ? (playerPos.y - waterY) : 999;
      if (waterY !== null && waterGap < 1.8 && waterGap > -0.45) {
        skimTimer -= dt;
        const interval = horizSpeed > 1.2 ? 0.13 : 0.28;
        if (skimTimer <= 0) {
          skimTimer = interval;
          _skimSurfPos.set(playerPos.x, waterY + 0.04, playerPos.z);
          const ringSize = 2.5 + Math.min(2.2, horizSpeed * 0.22);
          world.spawnCausticRing(_skimSurfPos, upVec, ringSize, DEW_SPECTRA[selectedSpecIdx].glow);
          const mistCount = horizSpeed > 1.5 ? 4 : 2;
          for (let k = 0; k < mistCount; k++) {
            _skimMistVel.set(
              (Math.random() - 0.5) * (1.2 + horizSpeed * 0.18),
              0.85 + Math.random() * 1.15,
              (Math.random() - 0.5) * (1.2 + horizSpeed * 0.18),
            );
            stardust.emit(_skimSurfPos, _skimMistVel, 0xa8f8ff, 0.58, 1);
          }
          if (horizSpeed > 1.4 && skimSoundCooldown <= 0) {
            skimSoundCooldown = 0.26;
            audio.plip(_skimSurfPos, 0.32);
          }
        }
      }

      // Shake loose fine luminous pollen motes when gliding past leaf canopies or flower clusters
      if (speed > 1.5) {
        let nearFlora = Boolean(aimedLeafHit && aimedLeafHit.distance < 3.6);
        if (!nearFlora && world.clusters) {
          for (let c = 0; c < world.clusters.length; c++) {
            if (playerPos.distanceToSquared(world.clusters[c].center) <= 6.8 * 6.8) {
              nearFlora = true;
              break;
            }
          }
        }
        if (!nearFlora && ecology.isNearPurifiedBloom(playerPos, 6.2)) {
          nearFlora = true;
        }
        if (nearFlora) {
          pollenTimer -= dt * (0.8 + speed * 0.24);
          if (pollenTimer <= 0) {
            pollenTimer = 0.16;
            for (let p = 0; p < 2; p++) {
              _pollenPos.set(
                playerPos.x + (Math.random() - 0.5) * 1.6,
                playerPos.y + (Math.random() - 0.5) * 0.8,
                playerPos.z + (Math.random() - 0.5) * 1.6,
              );
              _pollenVel.set(
                (Math.random() - 0.5) * 1.1,
                -0.32 - Math.random() * 0.45,
                (Math.random() - 0.5) * 1.1,
              );
              stardust.emit(_pollenPos, _pollenVel, p === 0 ? 0xffe68a : 0x7effc8, 0.68, 1);
            }
          }
        }
      }
    }

    // 3D Realm Portal proximity & fly-through warp
    const portal = world.activePortal;
    if (portal && !switchingRealm && portalCooldown <= 0) {
      const dPortal = playerPos.distanceTo(portal.pos);
      if (dPortal < 18.0) {
        const nextMeta = REALMS[(currentRealmIdx + 1) % REALMS.length];
        portalHintEl.textContent = `飞穿光门 → ${nextMeta.name}`;
        portalHintEl.classList.add('visible');
      } else {
        portalHintEl.classList.remove('visible');
      }
      if (dPortal < 4.2) {
        portalHintEl.classList.remove('visible');
        audio.portalWarp();
        stardust.burst(portal.pos, 32, 6.2);
        switchRealm(currentRealmIdx + 1, true);
      }
    } else {
      portalHintEl.classList.remove('visible');
    }

    // Dewdrop proximity awakening (Sanctuary Clusters)
    const touchRadius = surging ? 3.2 : 2.3;
    for (const d of world.allDrops) {
      if (d.pos.distanceToSquared(playerPos) < touchRadius * touchRadius) {
        if (!d.awakened || d.jiggleAmp <= 0.02) {
          world.awakenDrop(d, audio, stardust, onClusterAwaken);
          echoButterflies.recordNoteEvent('kalimba', d.id % 5, d.pos);
        }
      }
    }

    // Spatial whisper chime from nearest unawakened cluster
    whisperTimer -= dt;
    const nearestCl = world.getNearestUnawakenedCluster(playerPos);
    if (whisperTimer <= 0 && nearestCl) {
      whisperTimer = 4.6;
      const sc = audio.scale;
      audio.chime(nearestCl.center, sc[nearestCl.id % sc.length], 0.32, { decay: 1.5, send: 0.95 });
    }

    if (pulseCooldown > 0) pulseCooldown -= dt;
    if (pulseTimer > 0) {
      pulseTimer = Math.max(0, pulseTimer - dt);
      const u = 1.0 - pulseTimer / 1.3;
      const rad = 2.2 + 27.8 * (1 - Math.pow(1 - u, 1.8));
      pulseSphere.scale.setScalar(rad);
      pulseMat.uniforms.uOpacity.value = 0.36 * Math.pow(1 - u, 1.5);
      if (pulseTimer <= 0) pulseSphere.visible = false;
    }

    const lightTargetInt = (pulseTimer > 0 ? 3.3 : (surging ? 2.7 : 2.1)) + spectrum.bass * 0.72 + spectrum.beatPulse * 0.42;
    if (lightTargetInt > playerLight.intensity) {
      playerLight.intensity = lightTargetInt;
    } else {
      playerLight.intensity += (lightTargetInt - playerLight.intensity) * Math.min(1, dt * 18.0);
    }
    playerLight.color.lerp(targetLightColor, Math.min(1, dt * 5.0));
    playerLight.position.copy(playerPos).addScaledVector(fwdVec, 1.5);

    if (musicActive && !perched && spectrum.beatPulse > 0.85 && beatFxCooldown <= 0) {
      beatFxCooldown = 0.48;
      const wY = world.getWaterSurfaceY(playerPos.x, playerPos.z);
      if (wY !== null && playerPos.y - wY < 6.5) {
        _tmpWaterRingPos.set(playerPos.x, wY + 0.05, playerPos.z);
        world.spawnCausticRing(_tmpWaterRingPos, upVec, 4.4, activeAccentHex);
      }
    }

    if (musicActive && spectrum && spectrum.chorusOnset && !photoMode && realmEventToastCd <= 0) {
      const chorusMsgMap = {
        biolum_ocean: '✦ 副歌高潮 · 深海水母群脉冲共振，流光升腾',
        starlit_ruins: '✦ 副歌高潮 · 星河天幕流星雨降临，水晶共鸣',
        deep_forest: '✦ 副歌高潮 · 极光波浪增强，古林萤火光海翻涌',
        macro_leaf: '✦ 副歌高潮 · 极光流彩漫卷，露叶萤火光海升腾',
      };
      const cMsg = chorusMsgMap[world.activeRealmId] || chorusMsgMap.macro_leaf;
      realmEventToastCd = 8.0;
      showToast(cMsg, 3.0);
    }

    const realmEvt = world.stepRealmInteractions(dt, now, playerPos, playerVel, audio, stardust, {
      perched,
      justUnperched: justUnperchedFlag,
      flockBoids: flock.boids,
    });
    justUnperchedFlag = false;
    if (realmEvt && realmEvt.message && realmEventToastCd <= 0 && !autopilot.isActive()) {
      realmEventToastCd = 3.5;
      showToast(realmEvt.message, 2.1);
    }

    const tBonus = activeTrait ? (activeTrait.trailBonus || 0) : 0;
    const surfState = sonicSurf.getSurfState();
    const wingFlowState = {
      flowStrength: Math.max(ringBoost.flowStrength || 0, surfState.flowBoost || 0),
      trailLengthFactor: Math.min(1.0, Math.max(ringBoost.trailLengthFactor || 0.52, surfState.active ? (0.68 + (surfState.flowBoost || 0) * 0.32) : 0.52) + tBonus),
      iridescenceBoost: Math.max(ringBoost.iridescenceBoost || 0, surfState.flowBoost || 0),
      coastFlare,
    };
    playerWings.update(dt, playerPos, yaw, pitch, bankRoll, speed, surging || surfState.active || (ringBoost.active && hasMoveInput), stardust, perched, spectrum, wingFlowState);

    // Gentle reticle leaf highlight & perch prompt (throttled to ~15 Hz raycast)
    leafRaycastFrame += 1;
    if ((leafRaycastFrame & 3) === 0) {
      aimedLeafHit = castAtLeaf();
    }
    reticleEl.classList.toggle('on-leaf', Boolean(aimedLeafHit));
    if (!perched && !autopilot.isActive() && expRes.nearViewpoint) {
      perchHintEl.textContent = `按 G 落座绝景观景台 · ${expRes.nearViewpoint.name}`;
      perchHintEl.classList.add('visible');
    } else if (!perched && !autopilot.isActive() && aimedLeafHit && aimedLeafHit.distance <= 9.0) {
      perchHintEl.textContent = '按 G 停落栖息';
      perchHintEl.classList.add('visible');
    } else {
      perchHintEl.classList.remove('visible');
    }
  } else {
    exploration.update(dt, now, playerPos, playerVel, { playing: false });
    ecology.update(dt, now, playerPos, { playing: false });
    sonicSurf.update(dt, now, playerPos, playerVel, {
      musicActive,
      isPlaying: false,
      perched,
      realmId: world.activeRealmId,
      accentColor: activeAccentHex,
      spectrum,
    });
    playerLight.position.copy(playerPos).addScaledVector(fwdVec, 1.5);
    playerWings.update(dt, playerPos, yaw, pitch, 0, 1.2, false, stardust, perched, spectrum, ringBoost);
    reticleEl.classList.remove('on-leaf');
    perchHintEl.classList.remove('visible');
    portalHintEl.classList.remove('visible');
  }

  if (playing && entryAnim.active) {
    const rawU = Math.min(1, entryAnim.age / entryAnim.duration);
    const u = 1 - Math.pow(1 - rawU, 3);
    entryAnim.camStart.copy(playerPos).addScaledVector(fwdVec, -6.2).add(new THREE.Vector3(-2.6 * (1 - u), 2.4 * (1 - u) + 1.05, 0));
    if (thirdPerson) {
      entryAnim.camEnd.copy(playerPos).addScaledVector(fwdVec, -3.2).add(_camUpOff);
    } else {
      entryAnim.camEnd.copy(playerPos);
    }
    camTarget.lerpVectors(entryAnim.camStart, entryAnim.camEnd, u);
    camera.position.lerp(camTarget, Math.min(1, dt * 10.0));
    entryAnim.lookStart.copy(entryAnim.endPos).add(new THREE.Vector3(0, -1.2, -16.0));
    entryAnim.lookEnd.copy(playerPos).addScaledVector(fwdVec, 4.0);
    camLook.lerpVectors(entryAnim.lookStart, entryAnim.lookEnd, u);
    camera.lookAt(camLook);
  } else if (openingCg.isActive()) {
    const cgOrb = now * 0.14;
    camera.position.set(Math.sin(cgOrb) * 18.0, 9.5 + Math.sin(now * 0.35) * 1.2, 16.0 + Math.cos(cgOrb) * 8.0);
    camera.lookAt(0, 2.5, -14.0);
  } else if (playing && perched && activeViewpoint) {
    viewpointOrbitTime += dt;
    const toLookX = activeViewpoint.lookTargetVec.x - playerPos.x;
    const toLookZ = activeViewpoint.lookTargetVec.z - playerPos.z;
    const baseTheta = Math.atan2(-toLookX, -toLookZ);
    const orbitTheta = baseTheta + Math.sin(viewpointOrbitTime * 0.24) * 0.48;
    const camDist = 5.4;
    camTarget.set(
      playerPos.x + Math.sin(orbitTheta) * camDist,
      playerPos.y + 1.85 + Math.sin(viewpointOrbitTime * 0.35) * 0.32,
      playerPos.z + Math.cos(orbitTheta) * camDist,
    );
    camera.position.lerp(camTarget, Math.min(1, dt * 3.8));
    camLook.copy(activeViewpoint.lookTargetVec).lerp(playerPos, 0.34);
    camera.lookAt(camLook);
  } else if (!thirdPerson) {
    camera.position.copy(playerPos);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch, yaw, bankRoll * 0.45);
  } else {
    camTarget.copy(playerPos).addScaledVector(fwdVec, -3.2).add(_camUpOff);
    camera.position.lerp(camTarget, Math.min(1, dt * 8.0));
    camLook.copy(playerPos).addScaledVector(fwdVec, 4.0);
    camera.lookAt(camLook);
  }

  audio.updateListener(camera.position, fwdVec, upVec);

  const nearestCl = world.getNearestUnawakenedCluster(playerPos);
  const nearestCover = echoes.getNearestFixedCoverInfo(playerPos);
  const guideTargetPos = (nearestCover && nearestCover.dist > 26.0) ? nearestCover.pos : null;

  const expGuide = playing && !photoMode ? exploration.getGuidanceTarget(playerPos) : null;
  const ecoGuide = (playing && !photoMode && (exploration.beaconRevealTimer > 0 || ecology.revealTimer > 0))
    ? ecology.getNearestTarget(playerPos)
    : null;
  const unifiedGuide = (expGuide && ecoGuide)
    ? (expGuide.dist <= ecoGuide.dist ? expGuide : ecoGuide)
    : (expGuide || ecoGuide);

  if (playing && !photoMode && (unifiedGuide || (nearestCover && nearestCover.dist > 30.0))) {
    let txt = '';
    if (unifiedGuide) {
      const eArrow = computeWayfinderArrow(unifiedGuide.pos);
      txt = `${eArrow} ${unifiedGuide.label} ${Math.round(unifiedGuide.dist)}m`;
    } else if (nearestCover && nearestCover.dist > 30.0) {
      const arrow = computeWayfinderArrow(nearestCover.pos);
      txt = `${arrow} 音乐区 ${Math.round(nearestCover.dist)}m`;
    }
    const activePortal = world.activePortal;
    if (activePortal && playerPos.distanceTo(activePortal.pos) < 55.0) {
      const pDist = Math.round(playerPos.distanceTo(activePortal.pos));
      const pArrow = computeWayfinderArrow(activePortal.pos);
      txt += ` · ${pArrow} 光门 ${pDist}m`;
    }
    if (txt !== wayfinderLastText) {
      wayfinderLastText = txt;
      wayfinderPillEl.textContent = txt;
    }
    wayfinderPillEl.classList.add('visible');
  } else {
    wayfinderPillEl.classList.remove('visible');
  }

  world.update(dt, now, playerPos, audio, spectrum);
  nest.update(dt, now, playerPos, fwdVec, spectrum, audio, stardust);
  echoButterflies.update(dt, now, playerPos, yaw, pitch, camera.position, {
    playing,
    accentColor: activeAccentHex,
    audio,
    stardust,
  });
  skyHarp.update(dt, now, playerPos, {
    playing,
    perched,
    accentColor: activeAccentHex,
    world,
    exploration,
    nest,
    flockBoids: flock.boids,
    echoButterflyPositions: echoButterflies.getActivePositions(),
    audio,
    stardust,
  });
  const waterSurfaceY = world.getWaterSurfaceY(playerPos.x, playerPos.z);
  flock.update(dt, now, playerPos, nearestCl, stardust, guideTargetPos, {
    perched,
    perchPos,
    playerVel,
    waterY: waterSurfaceY,
    spectrum,
    world,
    audio,
    isPlaying: playing,
  });
  const curFlockMode = flock.getFormationMode();
  if (playing && !photoMode && curFlockMode !== lastFlockMode) {
    lastFlockMode = curFlockMode;
    if (flockModeToastCd <= 0 && !autopilot.isActive()) {
      const modeMsgs = {
        perch_theater: '🦋 蝶群围拢落息 · 进入栖息听歌剧场',
        spiral_tornado: '🦋 蝶群响应声浪 · 编织极光螺旋伴舞',
        water_skim: '🦋 蝶群低空掠水 · 齐划荧光涟漪阵',
      };
      if (modeMsgs[curFlockMode]) {
        flockModeToastCd = 10.0;
        showToast(modeMsgs[curFlockMode], 2.2);
      }
    }
  }
  lightPaint.update(dt, now, playerPos, camera.position, {
    isPlaying: playing,
    perched,
    speed: playing ? playerVel.length() : 0,
    surging: playing && (keys.has('ShiftLeft') || keys.has('ShiftRight')),
    accentColor: activeAccentHex,
    spectrum,
    photoMode: false,
    audio,
    stardust,
  });
  ecosystem.update(dt, now, playerPos, nearestCl, perched);
  echoes.update(dt, now, playerPos, camera.position, fwdVec, rightVec, spectrum, {
    lockActiveSong: Boolean(sonicSurf.isSurfing() && musicActive),
  });
  if (lxLiveActive) {
    if (!photoMode) syncLxPlayerCardAndLyrics(false);
  } else if (echoes.activeEchoId && !photoMode) {
    const prog = echoes.getPlaybackProgress();
    playerProgressFill.style.width = `${(prog.ratio * 100).toFixed(1)}%`;
    const curSec = Math.floor(prog.current);
    const durSec = Math.floor(prog.duration);
    if (curSec !== lastClockCur) {
      lastClockCur = curSec;
      playerTimeCurEl.textContent = formatClock(curSec);
    }
    if (durSec !== lastClockDur) {
      lastClockDur = durSec;
      playerTimeDurEl.textContent = formatClock(durSec);
    }
  }
  stardust.update(dt);

  if (!finaleTriggered && world.awakenedCount >= world.totalClusters) {
    finaleTriggered = true;
  }

  const targetFocus = perched
    ? 2.6
    : ((playing && aimedLeafHit) ? Math.max(4.5, aimedLeafHit.distance) : (thirdPerson ? 12.0 : 34.0));
  const targetAperture = perched
    ? 0.020
    : ((playing && aimedLeafHit && aimedLeafHit.distance < 16) ? 0.014 : 0.0065);
  focusDist += (targetFocus - focusDist) * Math.min(1, dt * 4.5);
  focusAperture += (targetAperture - focusAperture) * Math.min(1, dt * 4.5);
  cinemaPass.uniforms.uFocus.value = focusDist;
  cinemaPass.uniforms.uAperture.value = focusAperture;
  cinemaPass.uniforms.uTime.value = now;

  renderFrame();
}

animate();
