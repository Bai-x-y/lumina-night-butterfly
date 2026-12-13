/**
 * 6-Petal Glassmorphic Radial Menu ("花瓣环形轮盘")
 * Summoned by holding Tab or Middle Mouse Button.
 * Supports both PointerLock relative movement (movementX/Y) and unlocked screen cursor (clientX/Y).
 */

export const RADIAL_SLOTS = [
  { id: 'nest', label: '光之巢布置', keyHint: 'J', icon: '#ic-sparkle' },
  { id: 'sky_harp', label: '空中织弦', keyHint: 'N', icon: '#ic-music' },
  { id: 'echo_butterfly', label: '回声之蝶', keyHint: '按住 E', icon: '#ic-butterfly' },
  { id: 'photo', label: '摄影明信片', keyHint: 'P', icon: '#ic-camera' },
  { id: 'weather', label: '天气氛围', keyHint: 'T', icon: '#ic-sliders' },
  { id: 'autopilot', label: '自动漫游', keyHint: 'O', icon: '#ic-compass' },
];

const DEADZONE_PX = 28;
const MAX_CURSOR_R = 132;

export class RadialMenu {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.openState = false;
    this.selectedIdx = -1;
    this.vx = 0;
    this.vy = 0;
    this.triggerSource = null; // 'tab' | 'mmb'

    this.rootEl = document.getElementById('radial-menu');
    this.cursorEl = document.getElementById('radial-cursor');
    this.centerTitleEl = document.getElementById('radial-center-title');
    this.centerSubEl = document.getElementById('radial-center-sub');
    this.petalEls = [];

    if (this.rootEl) {
      this._buildPetals();
    }
  }

  _buildPetals() {
    const ringEl = document.getElementById('radial-petals');
    if (!ringEl) return;
    ringEl.innerHTML = '';
    this.petalEls = [];

    const radius = 116;
    for (let i = 0; i < RADIAL_SLOTS.length; i++) {
      const slot = RADIAL_SLOTS[i];
      // Start at -90 deg (top) and go clockwise every 60 deg
      const angRad = (-90 + i * 60) * (Math.PI / 180);
      const px = Math.cos(angRad) * radius;
      const py = Math.sin(angRad) * radius;

      const btn = document.createElement('div');
      btn.className = 'radial-petal';
      btn.dataset.slot = slot.id;
      btn.style.transform = `translate(calc(-50% + ${px.toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px))`;
      btn.innerHTML = `
        <svg class="ui-icon" aria-hidden="true"><use href="${slot.icon}"/></svg>
        <span class="radial-petal-title">${slot.label}</span>
        <span class="radial-petal-badge" data-badge-for="${slot.id}">${slot.keyHint}</span>
      `;
      ringEl.appendChild(btn);
      this.petalEls.push(btn);
    }
  }

  isOpen() {
    return this.openState;
  }

  open(source = 'tab', statusMap = null) {
    if (!this.rootEl) return;
    this.openState = true;
    this.triggerSource = source;
    this.vx = 0;
    this.vy = 0;
    this.selectedIdx = -1;
    if (statusMap) this.syncBadges(statusMap);
    this._updateVisuals();
    this.rootEl.classList.remove('hidden');
  }

  syncBadges(statusMap = {}) {
    if (!this.rootEl) return;
    for (let i = 0; i < RADIAL_SLOTS.length; i++) {
      const slot = RADIAL_SLOTS[i];
      const petal = this.petalEls[i];
      if (!petal) continue;
      const info = statusMap[slot.id];
      const badgeEl = petal.querySelector('.radial-petal-badge');
      if (badgeEl) {
        badgeEl.textContent = (info && info.badge) ? info.badge : slot.keyHint;
      }
      petal.classList.toggle('is-on', Boolean(info && info.active));
    }
  }

  handleMouseMove(e, isPointerLocked) {
    if (!this.openState) return;
    if (isPointerLocked) {
      this.vx += (e.movementX || 0) * 0.85;
      this.vy += (e.movementY || 0) * 0.85;
    } else {
      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.5;
      this.vx = e.clientX - cx;
      this.vy = e.clientY - cy;
    }
    const r = Math.hypot(this.vx, this.vy);
    if (r > MAX_CURSOR_R) {
      const s = MAX_CURSOR_R / r;
      this.vx *= s;
      this.vy *= s;
    }

    if (r < DEADZONE_PX) {
      this.selectedIdx = -1;
    } else {
      // Map angle so -90 deg is sector 0, each sector spans 60 deg
      let deg = Math.atan2(this.vy, this.vx) * (180 / Math.PI); // -180..180
      let shifted = (deg + 90 + 360) % 360; // 0 at top, clockwise 0..360
      this.selectedIdx = Math.floor(((shifted + 30) % 360) / 60) % RADIAL_SLOTS.length;
    }
    this._updateVisuals();
  }

  _updateVisuals() {
    if (this.cursorEl) {
      this.cursorEl.style.transform = `translate(calc(-50% + ${this.vx.toFixed(1)}px), calc(-50% + ${this.vy.toFixed(1)}px))`;
    }
    for (let i = 0; i < this.petalEls.length; i++) {
      this.petalEls[i].classList.toggle('selected', i === this.selectedIdx);
    }
    if (this.selectedIdx >= 0) {
      const slot = RADIAL_SLOTS[this.selectedIdx];
      if (this.centerTitleEl) this.centerTitleEl.textContent = slot.label;
      if (this.centerSubEl) this.centerSubEl.textContent = `松手触发 · 快捷键 ${slot.keyHint}`;
    } else {
      if (this.centerTitleEl) this.centerTitleEl.textContent = '花瓣轮盘';
      if (this.centerSubEl) this.centerSubEl.textContent = '移向花瓣松手触发 · 中央松手取消';
    }
  }

  closeAndConfirm() {
    if (!this.openState) return null;
    const picked = this.selectedIdx >= 0 ? RADIAL_SLOTS[this.selectedIdx] : null;
    this.cancel();
    if (picked && this.callbacks && typeof this.callbacks.onSelect === 'function') {
      this.callbacks.onSelect(picked.id, picked);
    }
    return picked;
  }

  cancel() {
    this.openState = false;
    this.selectedIdx = -1;
    this.triggerSource = null;
    if (this.rootEl) {
      this.rootEl.classList.add('hidden');
    }
  }
}
