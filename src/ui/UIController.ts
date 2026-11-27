import * as THREE from 'three';
import { detectIsTouchDevice, QUALITY_PRESETS, type QualityTier } from '../config/qualityPresets';
import { type LightingPresetId } from '../config/lightingPresets';
import { CULTURAL_HOTSPOTS, type CulturalHotspot } from '../config/hotspots';
import { getInitialLocale, LOCALE_BUNDLES, type UiLocale } from '../config/i18n';
import { type SceneManifestViewpoint } from '../engine/AssetLoader';
import { type FilmProfileId } from '../engine/PostProcessPipeline';
import { ASPECT_RATIO_VALUES, type AspectRatioId } from '../photo/CaptureExporter';
import { type CompositionGridId, type PhotoModeState, type TimeScaleOption } from '../photo/PhotoModeController';
import { type ExplorationSettings } from '../controls/ExplorationController';
import { type BgmTrackId } from '../audio/SoundscapeEngine';

export interface UIHooks {
  onSelectLighting: (id: LightingPresetId) => void;
  onSelectQuality: (tier: QualityTier) => void;
  onAtmosphereChange: (patch: Partial<{ snow: number; fog: number; lantern: number; steam: number }>) => void;
  onModeChange: (mode: 'explore' | 'tour' | 'photo') => void;
  onSelectViewpoint: (vp: SceneManifestViewpoint) => void;
  onTogglePointerLock: () => void;
  onResetSpawn: () => void;
  onResetScene: () => void;
  onToggleAudio: () => Promise<boolean>;
  onSelectBgmTrack: (id: BgmTrackId) => Promise<void>;
  onVolumeChange: (v: number) => void;
  onTourControl: (action: 'prev' | 'next' | 'pause' | 'speed', value?: number) => void;
  onExplorationSettingsChange: (patch: Partial<ExplorationSettings>) => void;
  onPhotoStateChange: (patch: Partial<PhotoModeState>) => void;
  onCapturePhoto: () => Promise<void>;
  onToggleUiHidden: (hidden: boolean) => void;
  onVirtualMove: (forward: number, right: number) => void;
  onVirtualVertical: (up: number) => void;
}

/**
 * Minimalist Wabi-Sabi UI Controller adhering to modern HTML & WCAG AA accessibility guidelines.
 */
export class UIController {
  private readonly hooks: UIHooks;
  private readonly viewpoints: SceneManifestViewpoint[];
  private uiHidden = false;
  private isTouchDevice = false;
  private hotspotsVisible = false;
  private perfVisible = false;
  private locale: UiLocale = 'ja';
  private lastQualityTier: QualityTier = 'ultra';
  private lastAudioMuted = true;
  private lastPointerLocked = false;
  private lastTourState = { index: 0, total: 9, paused: false };
  private activeHotspotId: string | null = null;
  private hotspotButtons: Array<{ el: HTMLButtonElement; spec: CulturalHotspot; worldVec: THREE.Vector3 }> = [];
  private hintTimer: number | null = null;
  private focusReticleTimer: number | null = null;
  private openingTimer: number | null = null;
  private openingHideTimer: number | null = null;
  private joystickPointerId: number | null = null;
  private readonly projVec = new THREE.Vector3();

  constructor(hooks: UIHooks, viewpoints: SceneManifestViewpoint[]) {
    this.hooks = hooks;
    this.viewpoints = viewpoints;
    this.isTouchDevice = detectIsTouchDevice();
    document.body.classList.toggle('is-touch-device', this.isTouchDevice);
    document.body.dataset.mode = 'explore';
    this.locale = getInitialLocale();
    this.buildHotspotPins();
    this.bindControls();
    this.bindTouchMovePad();
    this.applyLocale(this.locale);
    this.scheduleHintFade();
  }

  public getLocale(): UiLocale {
    return this.locale;
  }

  public getText(key: 'loadingReady' | 'photoRendering' | 'photoFailed'): string {
    return LOCALE_BUNDLES[this.locale][key];
  }

  public setLocale(locale: UiLocale): void {
    this.locale = locale;
    try {
      localStorage.setItem('ginzan_locale', locale);
    } catch {
      // Ignore storage access restrictions
    }
    this.applyLocale(locale);
  }

  public syncBgmTrackButtons(trackId: BgmTrackId): void {
    document.querySelectorAll<HTMLButtonElement>('#bgm-track-grid .chip-btn').forEach((btn) => {
      const active = btn.dataset.track === trackId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  private applyLocale(locale: UiLocale): void {
    const b = LOCALE_BUNDLES[locale];
    document.documentElement.lang = b.htmlLang;
    document.title = b.pageTitle;
    this.el('brand-sub').textContent = b.brandSub;
    this.el('btn-locale').textContent = b.localeToggleLabel;

    for (const [id, text] of Object.entries(b.textById)) {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    }
    for (const [sel, text] of b.textBySelector) {
      const node = document.querySelector(sel);
      if (node) node.textContent = text;
    }
    for (const [sel, text] of b.optionTextBySelector) {
      const node = document.querySelector(sel);
      if (node) node.textContent = text;
    }

    this.el('btn-audio').textContent = this.lastAudioMuted ? b.audioOff : b.audioOn;
    this.el('btn-fullscreen').textContent = document.fullscreenElement ? b.fullscreenExit : b.fullscreenEnter;
    this.setPointerLockState(this.lastPointerLocked);
    this.syncQualityButtons(this.lastQualityTier);
    this.setTourReadout(this.lastTourState.index, this.lastTourState.total, this.lastTourState.paused);
    this.populateViewpoints();
    this.refreshHotspotLocale();

    if (this.isTouchDevice) {
      const hintSpan = document.querySelector('#hint-toast span');
      if (hintSpan) hintSpan.textContent = b.touchHint;
      const photoNote = document.querySelector('#panel-photo > .micro-note');
      if (photoNote) photoNote.textContent = b.touchPhotoNote;
    }
  }

  private el<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing UI element #${id}`);
    return node as T;
  }

  public setLoadingProgress(fraction: number, message: string): void {
    const prog = this.el<HTMLProgressElement>('load-progress');
    prog.value = Math.round(fraction * 100);
    this.el('load-status').textContent = message;
  }

  public finishLoading(): void {
    this.el('loading-curtain').classList.add('is-done');
  }

  /**
   * Restrained 2.5s vertical calligraphic opening title after curtain fade (non-blocking, auto-dismisses on interaction).
   */
  public showOpeningTitle(): void {
    if (this.uiHidden) return;
    const card = this.el('opening-title-card');
    card.hidden = false;
    requestAnimationFrame(() => {
      if (!this.uiHidden) card.classList.add('is-visible');
    });

    const dismissOnce = () => {
      this.dismissOpeningTitle();
      window.removeEventListener('keydown', dismissOnce);
      window.removeEventListener('pointerdown', dismissOnce);
    };
    window.addEventListener('keydown', dismissOnce, { once: true });
    window.addEventListener('pointerdown', dismissOnce, { once: true });

    if (this.openingTimer) window.clearTimeout(this.openingTimer);
    this.openingTimer = window.setTimeout(() => dismissOnce(), 2600);
  }

  public dismissOpeningTitle(): void {
    if (this.openingTimer) {
      window.clearTimeout(this.openingTimer);
      this.openingTimer = null;
    }
    const card = this.el('opening-title-card');
    card.classList.remove('is-visible');
    if (this.openingHideTimer) window.clearTimeout(this.openingHideTimer);
    this.openingHideTimer = window.setTimeout(() => {
      card.hidden = true;
    }, 980);
  }

  public showFocusReticle(clientX: number, clientY: number, distanceM: number): void {
    const reticle = this.el('photo-focus-reticle');
    this.el('photo-focus-label').textContent = `AF · ${distanceM.toFixed(1)} m`;
    reticle.style.left = `${Math.round(clientX)}px`;
    reticle.style.top = `${Math.round(clientY)}px`;
    reticle.hidden = false;
    reticle.classList.add('is-visible');

    if (this.focusReticleTimer) window.clearTimeout(this.focusReticleTimer);
    this.focusReticleTimer = window.setTimeout(() => {
      reticle.classList.remove('is-visible');
      this.focusReticleTimer = window.setTimeout(() => {
        reticle.hidden = true;
      }, 260);
    }, 1150);
  }

  public triggerShutterFlash(): void {
    const flash = this.el('photo-shutter-flash');
    flash.classList.add('is-flashing');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        flash.classList.remove('is-flashing');
      });
    });
  }

  public announce(text: string): void {
    const sr = this.el('sr-announcer');
    sr.textContent = '';
    window.setTimeout(() => {
      sr.textContent = text;
    }, 30);
  }

  public setPerfText(text: string): void {
    if (!this.perfVisible) return;
    this.el('perf-pill').textContent = text;
  }

  public setPointerLockState(locked: boolean): void {
    this.lastPointerLocked = locked;
    const b = LOCALE_BUNDLES[this.locale];
    const btn = this.el<HTMLButtonElement>('btn-pointer-lock');
    btn.textContent = locked ? b.pointerUnlock : b.pointerLock;
    btn.classList.toggle('is-active', locked);
  }

  public setModeUI(mode: 'explore' | 'tour' | 'photo'): void {
    const map: Record<string, string> = {
      explore: 'btn-mode-explore',
      tour: 'btn-mode-tour',
      photo: 'btn-mode-photo',
    };
    for (const [k, id] of Object.entries(map)) {
      const btn = this.el<HTMLButtonElement>(id);
      const active = k === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    document.body.dataset.mode = mode;
    this.el('tour-bar').hidden = mode !== 'tour';
    this.el('panel-photo').hidden = mode !== 'photo';
    this.el('photo-frame-overlay').hidden = mode !== 'photo';
    this.el('photo-elev-controls').hidden = !this.isTouchDevice || mode !== 'photo';

    this.hooks.onVirtualMove(0, 0);
    this.hooks.onVirtualVertical(0);

    if (mode === 'photo') {
      this.closeAllStandardDrawers();
    }
  }

  public setTouchDeviceOverride(isTouch: boolean): void {
    this.isTouchDevice = isTouch;
    document.body.classList.toggle('is-touch-device', isTouch);
    this.applyLocale(this.locale);
    const mode = (document.body.dataset.mode as 'explore' | 'tour' | 'photo') || 'explore';
    this.el('photo-elev-controls').hidden = !this.isTouchDevice || mode !== 'photo';
  }

  public setTourReadout(index: number, total: number, paused: boolean): void {
    this.lastTourState = { index, total, paused };
    const b = LOCALE_BUNDLES[this.locale];
    this.el('tour-node-readout').textContent = b.tourReadout(index, total);
    this.el('btn-tour-pause').textContent = paused ? b.tourResume : b.tourPause;
  }

  public syncAtmosphereSliders(vals: { snow: number; fog: number; lantern: number; steam: number }): void {
    this.el<HTMLInputElement>('slider-snow').value = String(vals.snow);
    this.el('val-snow').textContent = `${Math.round(vals.snow * 100)}%`;

    this.el<HTMLInputElement>('slider-fog').value = String(vals.fog);
    this.el('val-fog').textContent = `${Math.round(vals.fog * 100)}%`;

    this.el<HTMLInputElement>('slider-lantern').value = String(vals.lantern);
    this.el('val-lantern').textContent = `${Math.round(vals.lantern * 100)}%`;

    this.el<HTMLInputElement>('slider-steam').value = String(vals.steam);
    this.el('val-steam').textContent = `${Math.round(vals.steam * 100)}%`;
  }

  public syncLightingButtons(id: LightingPresetId): void {
    document.querySelectorAll<HTMLButtonElement>('#lighting-preset-grid .chip-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.lighting === id);
    });
  }

  public syncQualityButtons(tier: QualityTier): void {
    this.lastQualityTier = tier;
    document.querySelectorAll<HTMLButtonElement>('#quality-preset-grid .chip-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.quality === tier);
    });
    this.el('quality-desc').textContent = LOCALE_BUNDLES[this.locale].qualityDescriptions[tier] ?? QUALITY_PRESETS[tier].description;
  }

  public syncPhotoControls(state: PhotoModeState): void {
    this.el<HTMLInputElement>('photo-focal').value = String(state.focalLengthMm);
    this.el('val-photo-focal').textContent = `${state.focalLengthMm} mm`;

    this.el<HTMLInputElement>('photo-dof-toggle').checked = state.dofEnabled;

    this.el<HTMLInputElement>('photo-focus').value = String(state.focusDistance);
    this.el('val-photo-focus').textContent = `${state.focusDistance.toFixed(1)} m`;

    this.el<HTMLInputElement>('photo-aperture').value = String(state.apertureFStop);
    this.el('val-photo-aperture').textContent = `f/${state.apertureFStop.toFixed(1)}`;

    this.el<HTMLInputElement>('photo-ev').value = String(state.exposureEVOffset);
    this.el('val-photo-ev').textContent = `${state.exposureEVOffset >= 0 ? '+' : ''}${state.exposureEVOffset.toFixed(2)} EV`;

    this.el<HTMLInputElement>('photo-kelvin').value = String(state.whiteBalanceKelvin);
    this.el('val-photo-kelvin').textContent = `${state.whiteBalanceKelvin} K`;

    this.el<HTMLInputElement>('photo-tint').value = String(state.whiteBalanceTint);
    this.el('val-photo-tint').textContent = state.whiteBalanceTint.toFixed(2);

    this.el<HTMLInputElement>('photo-roll').value = String(state.rollDeg);
    this.el('val-photo-roll').textContent = `${state.rollDeg}°`;

    document.querySelectorAll<HTMLButtonElement>('#photo-film-grid .chip-btn').forEach((b) => {
      const active = b.dataset.film === state.filmProfile;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });

    this.el<HTMLInputElement>('photo-grain').value = String(state.filmGrain);
    this.el('val-photo-grain').textContent = `${Math.round(state.filmGrain * 100)}%`;
    this.el<HTMLInputElement>('photo-postcard-toggle').checked = state.postcardFrame;

    this.el<HTMLSelectElement>('photo-aspect').value = state.aspectRatio;
    this.el<HTMLSelectElement>('photo-grid').value = state.grid;
    this.el<HTMLSelectElement>('photo-res').value = String(state.captureResolution);
    this.el<HTMLSelectElement>('photo-ss').value = String(state.supersample);

    document.querySelectorAll<HTMLButtonElement>('#photo-time-grid .chip-btn').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.timescale) === state.timeScale);
    });

    this.updatePhotoCropOverlay(state.aspectRatio, state.grid);
  }

  public setPhotoCaptureStatus(msg: string): void {
    this.el('photo-capture-status').textContent = msg;
  }

  public setUiHidden(hidden: boolean, qaClean = false): void {
    this.uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
    document.body.classList.toggle('qa-clean-capture', hidden && qaClean);
    this.el('btn-restore-ui').hidden = !hidden || qaClean;

    // Apply inert on hidden UI chrome so hidden controls are excluded from keyboard tab flow
    for (const id of ['hud-header', 'hud-dock', 'panel-atmosphere', 'panel-viewpoints', 'panel-settings', 'panel-photo']) {
      (this.el(id) as HTMLElement & { inert: boolean }).inert = hidden;
    }
    if (hidden) {
      this.dismissOpeningTitle();
    }
    this.hooks.onToggleUiHidden(hidden);
  }

  public isUiHidden(): boolean {
    return this.uiHidden;
  }

  public updatePhotoCropOverlay(aspectId: AspectRatioId, gridId: CompositionGridId): void {
    const box = this.el('photo-crop-box');
    const ratio = ASPECT_RATIO_VALUES[aspectId];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let w = vw;
    let h = w / ratio;
    if (h > vh) {
      h = vh;
      w = h * ratio;
    }
    box.style.width = `${Math.round(w)}px`;
    box.style.height = `${Math.round(h)}px`;

    const svg = this.el('photo-grid-svg');
    const stroke = 'rgba(255, 245, 226, 0.35)';
    if (gridId === 'none') {
      svg.innerHTML = '';
    } else if (gridId === 'thirds') {
      svg.innerHTML = `
        <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="${stroke}" stroke-width="0.22"/>
        <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="${stroke}" stroke-width="0.22"/>
        <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="${stroke}" stroke-width="0.22"/>
        <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="${stroke}" stroke-width="0.22"/>
      `;
    } else if (gridId === 'center') {
      svg.innerHTML = `
        <line x1="50" y1="0" x2="50" y2="100" stroke="${stroke}" stroke-width="0.2"/>
        <line x1="0" y1="50" x2="100" y2="50" stroke="${stroke}" stroke-width="0.2"/>
        <circle cx="50" cy="50" r="6" fill="none" stroke="${stroke}" stroke-width="0.24"/>
      `;
    } else {
      // Golden ratio (Phi = 0.382 / 0.618)
      svg.innerHTML = `
        <line x1="38.2" y1="0" x2="38.2" y2="100" stroke="${stroke}" stroke-width="0.22"/>
        <line x1="61.8" y1="0" x2="61.8" y2="100" stroke="${stroke}" stroke-width="0.22"/>
        <line x1="0" y1="38.2" x2="100" y2="38.2" stroke="${stroke}" stroke-width="0.22"/>
        <line x1="0" y1="61.8" x2="100" y2="61.8" stroke="${stroke}" stroke-width="0.22"/>
      `;
    }
  }

  public updateHotspotProjections(camera: THREE.PerspectiveCamera): void {
    if (!this.hotspotsVisible || this.uiHidden) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const item of this.hotspotButtons) {
      this.projVec.copy(item.worldVec).project(camera);
      const inFront = this.projVec.z < 1 && this.projVec.z > -1;
      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;
      const visible = inFront && sx > 24 && sx < w - 24 && sy > 54 && sy < h - 84;
      item.el.hidden = !visible;
      if (visible) {
        item.el.style.left = `${Math.round(sx)}px`;
        item.el.style.top = `${Math.round(sy)}px`;
      }
    }
  }

  private populateViewpoints(): void {
    const list = this.el('viewpoint-list');
    list.innerHTML = '';
    const b = LOCALE_BUNDLES[this.locale];
    for (const vp of this.viewpoints) {
      const label = b.viewpoints[vp.id] ?? vp.label;
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'viewpoint-btn';
      btn.innerHTML = `<span>${label}</span><span class="vp-key">${vp.shortcut} · ${vp.focalMm}mm</span>`;
      btn.addEventListener('click', () => {
        this.hooks.onSelectViewpoint(vp);
        this.announce(b.vpAnnounce(label));
      });
      li.appendChild(btn);
      list.appendChild(li);
    }
  }

  private refreshHotspotLocale(): void {
    const b = LOCALE_BUNDLES[this.locale];
    for (const item of this.hotspotButtons) {
      item.el.textContent = b.hotspots[item.spec.id]?.title ?? item.spec.title;
    }
    if (this.activeHotspotId && !this.el('hotspot-card').hidden) {
      const hs = CULTURAL_HOTSPOTS.find((h) => h.id === this.activeHotspotId);
      if (hs) {
        const loc = b.hotspots[hs.id];
        this.el('hotspot-title').textContent = loc?.title ?? hs.title;
        this.el('hotspot-summary').textContent = loc?.summary ?? hs.summary;
      }
    }
  }

  private buildHotspotPins(): void {
    const layer = this.el('hotspots-layer');
    layer.innerHTML = '';
    this.hotspotButtons = [];
    for (const hs of CULTURAL_HOTSPOTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotspot-pin';
      btn.textContent = LOCALE_BUNDLES[this.locale].hotspots[hs.id]?.title ?? hs.title;
      btn.addEventListener('click', () => {
        this.activeHotspotId = hs.id;
        const loc = LOCALE_BUNDLES[this.locale].hotspots[hs.id];
        this.el('hotspot-jp').textContent = hs.japaneseTitle;
        this.el('hotspot-title').textContent = loc?.title ?? hs.title;
        this.el('hotspot-summary').textContent = loc?.summary ?? hs.summary;
        this.el('hotspot-card').hidden = false;
      });
      layer.appendChild(btn);
      this.hotspotButtons.push({ el: btn, spec: hs, worldVec: new THREE.Vector3(...hs.position) });
    }
  }

  private closeAllStandardDrawers(): void {
    for (const [panelId, btnId] of [
      ['panel-atmosphere', 'btn-panel-atmo'],
      ['panel-viewpoints', 'btn-panel-views'],
      ['panel-settings', 'btn-panel-settings'],
    ]) {
      this.el(panelId).hidden = true;
      this.el(btnId).setAttribute('aria-expanded', 'false');
    }
  }

  private toggleDrawer(panelId: string, btnId: string): void {
    const panel = this.el(panelId);
    const willOpen = panel.hidden;
    this.closeAllStandardDrawers();
    panel.hidden = !willOpen;
    this.el(btnId).setAttribute('aria-expanded', String(willOpen));
  }

  private scheduleHintFade(): void {
    const toast = this.el('hint-toast');
    toast.classList.remove('is-faded');
    if (this.hintTimer) window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => toast.classList.add('is-faded'), 6500);
  }

  private bindControls(): void {
    // Mode buttons
    this.el('btn-mode-explore').addEventListener('click', () => this.hooks.onModeChange('explore'));
    this.el('btn-mode-tour').addEventListener('click', () => this.hooks.onModeChange('tour'));
    this.el('btn-mode-photo').addEventListener('click', () => this.hooks.onModeChange('photo'));
    this.el('btn-exit-photo').addEventListener('click', () => this.hooks.onModeChange('explore'));

    // Standard Drawers
    this.el('btn-panel-atmo').addEventListener('click', () => this.toggleDrawer('panel-atmosphere', 'btn-panel-atmo'));
    this.el('btn-panel-views').addEventListener('click', () => this.toggleDrawer('panel-viewpoints', 'btn-panel-views'));
    this.el('btn-panel-settings').addEventListener('click', () => this.toggleDrawer('panel-settings', 'btn-panel-settings'));
    document.querySelectorAll<HTMLButtonElement>('[data-close-drawer]').forEach((b) => {
      b.addEventListener('click', () => this.closeAllStandardDrawers());
    });

    // Pointer lock, Spawn, Reset, UI hide, Fullscreen, Audio, Hotspots, Help
    this.el('btn-pointer-lock').addEventListener('click', () => this.hooks.onTogglePointerLock());
    this.el('btn-reset-spawn').addEventListener('click', () => this.hooks.onResetSpawn());
    this.el('btn-reset-scene').addEventListener('click', () => this.hooks.onResetScene());
    this.el('btn-hide-ui').addEventListener('click', () => this.setUiHidden(true));
    this.el('btn-photo-hide-ui').addEventListener('click', () => this.setUiHidden(true));
    this.el('btn-restore-ui').addEventListener('click', () => this.setUiHidden(false));
    this.el('btn-close-hotspot').addEventListener('click', () => {
      this.el('hotspot-card').hidden = true;
    });

    this.el('btn-help').addEventListener('click', () => this.scheduleHintFade());

    this.el('btn-hotspots').addEventListener('click', () => {
      this.hotspotsVisible = !this.hotspotsVisible;
      const btn = this.el('btn-hotspots');
      btn.setAttribute('aria-pressed', String(this.hotspotsVisible));
      this.el('hotspots-layer').hidden = !this.hotspotsVisible;
      if (!this.hotspotsVisible) this.el('hotspot-card').hidden = true;
    });

    this.el('btn-locale').addEventListener('click', () => {
      this.setLocale(this.locale === 'ja' ? 'zh-Hant' : 'ja');
    });

    this.el('btn-audio').addEventListener('click', async () => {
      const btn = this.el<HTMLButtonElement>('btn-audio');
      if (btn.getAttribute('aria-busy') === 'true') return;
      btn.setAttribute('aria-busy', 'true');
      try {
        const muted = await this.hooks.onToggleAudio();
        this.lastAudioMuted = muted;
        const b = LOCALE_BUNDLES[this.locale];
        btn.textContent = muted ? b.audioOff : b.audioOn;
        btn.setAttribute('aria-pressed', String(!muted));
      } finally {
        btn.removeAttribute('aria-busy');
      }
    });

    document.querySelectorAll<HTMLButtonElement>('#bgm-track-grid .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trackId = btn.dataset.track as BgmTrackId;
        if (!trackId) return;
        this.syncBgmTrackButtons(trackId);
        void this.hooks.onSelectBgmTrack(trackId);
      });
    });

    this.el('btn-fullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => undefined);
      } else {
        document.exitFullscreen?.().catch(() => undefined);
      }
    });
    document.addEventListener('fullscreenchange', () => {
      const isFs = Boolean(document.fullscreenElement);
      const b = LOCALE_BUNDLES[this.locale];
      const btn = this.el('btn-fullscreen');
      btn.setAttribute('aria-pressed', String(isFs));
      btn.textContent = isFs ? b.fullscreenExit : b.fullscreenEnter;
    });

    // 4 Lighting Presets
    document.querySelectorAll<HTMLButtonElement>('#lighting-preset-grid .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.lighting as LightingPresetId;
        this.hooks.onSelectLighting(id);
      });
    });

    // 4 Quality Tiers
    document.querySelectorAll<HTMLButtonElement>('#quality-preset-grid .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = btn.dataset.quality as QualityTier;
        this.hooks.onSelectQuality(tier);
      });
    });

    // Atmosphere Sliders
    this.el<HTMLInputElement>('slider-snow').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-snow').textContent = `${Math.round(v * 100)}%`;
      this.hooks.onAtmosphereChange({ snow: v });
    });
    this.el<HTMLInputElement>('slider-fog').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-fog').textContent = `${Math.round(v * 100)}%`;
      this.hooks.onAtmosphereChange({ fog: v });
    });
    this.el<HTMLInputElement>('slider-lantern').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-lantern').textContent = `${Math.round(v * 100)}%`;
      this.hooks.onAtmosphereChange({ lantern: v });
    });
    this.el<HTMLInputElement>('slider-steam').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-steam').textContent = `${Math.round(v * 100)}%`;
      this.hooks.onAtmosphereChange({ steam: v });
    });

    // Tour Transport
    this.el('btn-tour-prev').addEventListener('click', () => this.hooks.onTourControl('prev'));
    this.el('btn-tour-pause').addEventListener('click', () => this.hooks.onTourControl('pause'));
    this.el('btn-tour-next').addEventListener('click', () => this.hooks.onTourControl('next'));
    this.el<HTMLSelectElement>('select-tour-speed').addEventListener('change', (e) => {
      this.hooks.onTourControl('speed', Number((e.target as HTMLSelectElement).value));
    });

    // Comfort Settings
    this.el<HTMLInputElement>('slider-sens').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-sens').textContent = `${v.toFixed(2)}×`;
      this.hooks.onExplorationSettingsChange({ mouseSensitivity: v });
    });
    this.el<HTMLInputElement>('slider-speed').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-speed').textContent = `${v.toFixed(2)}×`;
      this.hooks.onExplorationSettingsChange({ moveSpeedMultiplier: v });
    });
    this.el<HTMLInputElement>('slider-fov').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-fov').textContent = `${v}°`;
      this.hooks.onExplorationSettingsChange({ fov: v });
    });
    this.el<HTMLInputElement>('slider-bob').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-bob').textContent = `${Math.round(v * 100)}%`;
      this.hooks.onExplorationSettingsChange({ headBobIntensity: v });
    });
    this.el<HTMLInputElement>('slider-damp').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-damp').textContent = v.toFixed(1);
      this.hooks.onExplorationSettingsChange({ cameraDamping: v });
    });
    this.el<HTMLInputElement>('slider-volume').addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.el('val-volume').textContent = `${Math.round(v * 100)}%`;
      this.hooks.onVolumeChange(v);
    });
    this.el<HTMLInputElement>('chk-perf-hud').addEventListener('change', (e) => {
      this.perfVisible = (e.target as HTMLInputElement).checked;
      this.el('perf-pill').hidden = !this.perfVisible;
    });

    // Photo Mode Controls
    this.el<HTMLInputElement>('photo-focal').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ focalLengthMm: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-dof-toggle').addEventListener('change', (e) => {
      this.hooks.onPhotoStateChange({ dofEnabled: (e.target as HTMLInputElement).checked });
    });
    this.el<HTMLInputElement>('photo-focus').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ focusDistance: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-aperture').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ apertureFStop: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-ev').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ exposureEVOffset: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-kelvin').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ whiteBalanceKelvin: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-tint').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ whiteBalanceTint: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-roll').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ rollDeg: Number((e.target as HTMLInputElement).value) });
    });
    document.querySelectorAll<HTMLButtonElement>('#photo-film-grid .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const film = btn.dataset.film as FilmProfileId;
        if (film) this.hooks.onPhotoStateChange({ filmProfile: film });
      });
    });
    this.el<HTMLInputElement>('photo-grain').addEventListener('input', (e) => {
      this.hooks.onPhotoStateChange({ filmGrain: Number((e.target as HTMLInputElement).value) });
    });
    this.el<HTMLInputElement>('photo-postcard-toggle').addEventListener('change', (e) => {
      this.hooks.onPhotoStateChange({ postcardFrame: (e.target as HTMLInputElement).checked });
    });
    this.el<HTMLSelectElement>('photo-aspect').addEventListener('change', (e) => {
      this.hooks.onPhotoStateChange({ aspectRatio: (e.target as HTMLSelectElement).value as AspectRatioId });
    });
    this.el<HTMLSelectElement>('photo-grid').addEventListener('change', (e) => {
      this.hooks.onPhotoStateChange({ grid: (e.target as HTMLSelectElement).value as CompositionGridId });
    });
    this.el<HTMLSelectElement>('photo-res').addEventListener('change', (e) => {
      this.hooks.onPhotoStateChange({ captureResolution: Number((e.target as HTMLSelectElement).value) as 1920 | 2560 | 3840 });
    });
    this.el<HTMLSelectElement>('photo-ss').addEventListener('change', (e) => {
      this.hooks.onPhotoStateChange({ supersample: Number((e.target as HTMLSelectElement).value) as 1 | 2 });
    });
    document.querySelectorAll<HTMLButtonElement>('#photo-time-grid .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.hooks.onPhotoStateChange({ timeScale: Number(btn.dataset.timescale) as TimeScaleOption });
      });
    });
    this.el('btn-photo-shutter').addEventListener('click', () => {
      void this.hooks.onCapturePhoto();
    });
  }

  private bindTouchMovePad(): void {
    const joy = this.el('touch-joystick');
    const knob = this.el('touch-joystick-knob');

    const updateStick = (clientX: number, clientY: number) => {
      const rect = joy.getBoundingClientRect();
      const maxR = Math.max(20, rect.width * 0.38);
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

      const nx = dx / maxR;
      const ny = -dy / maxR; // screen up -> positive forward
      if (Math.hypot(nx, ny) < 0.08) {
        this.hooks.onVirtualMove(0, 0);
      } else {
        this.hooks.onVirtualMove(ny, nx);
      }
    };

    const resetStick = () => {
      this.joystickPointerId = null;
      knob.style.transform = 'translate(0px, 0px)';
      joy.classList.remove('is-engaged');
      this.hooks.onVirtualMove(0, 0);
    };

    joy.addEventListener('pointerdown', (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      this.joystickPointerId = e.pointerId;
      joy.setPointerCapture?.(e.pointerId);
      joy.classList.add('is-engaged');
      updateStick(e.clientX, e.clientY);
    });
    joy.addEventListener('pointermove', (e: PointerEvent) => {
      if (this.joystickPointerId !== e.pointerId) return;
      e.stopPropagation();
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });
    joy.addEventListener('pointerup', (e: PointerEvent) => {
      if (this.joystickPointerId !== e.pointerId) return;
      e.stopPropagation();
      resetStick();
    });
    joy.addEventListener('pointercancel', (e: PointerEvent) => {
      if (this.joystickPointerId !== e.pointerId) return;
      resetStick();
    });

    const bindElevHold = (id: string, dir: number) => {
      const btn = this.el(id);
      const release = () => this.hooks.onVirtualVertical(0);
      btn.addEventListener('pointerdown', (e: PointerEvent) => {
        e.stopPropagation();
        e.preventDefault();
        this.hooks.onVirtualVertical(dir);
      });
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    };
    bindElevHold('btn-photo-up', 1);
    bindElevHold('btn-photo-down', -1);
  }
}
