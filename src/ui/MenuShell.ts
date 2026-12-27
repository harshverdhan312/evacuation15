import type { EventBus } from '@/core/EventBus';
import type { Settings } from '@/core/Settings';
import type { Disposable, QualityPreset } from '@/core/Types';
import { MANUAL_SLOT_IDS, type SaveSlotSummary } from '@/persistence/SaveManager';

type SettingsTab = 'graphics' | 'audio' | 'controls' | 'saves';

/**
 * Production UI shell for EVACUATION 15 Prologue (v0.1.0-prologue):
 * - Weighted Loading Screen with real stage labels
 * - Full-bleed Atmospheric Main Menu (Continue / Play / New Game / Settings / Credits)
 * - Clean Pause Menu (Resume / Restart Checkpoint / Settings / Main Menu)
 * - Persistent Tabbed Settings (Graphics / Audio / Controls & Accessibility)
 * - Credits modal
 */
export class MenuShell implements Disposable {
  private readonly bus: EventBus;
  private readonly settings: Settings;
  private readonly loadingEl: HTMLElement;
  private readonly mainMenuEl: HTMLElement;
  private readonly pauseEl: HTMLElement;
  private readonly controlsEl: HTMLElement;
  private readonly settingsEl: HTMLElement;
  private readonly creditsEl: HTMLElement;
  private readonly vignetteEl: HTMLElement;

  private activeMode: 'loading' | 'main' | 'pause' | 'playing' = 'loading';
  private activeSettingsTab: SettingsTab = 'graphics';
  private returnTo: 'main' | 'pause' = 'main';
  private pendingStartAction: 'play' | 'continue' | 'new_game' | null = null;
  private hasSave = false;
  private unlockedChapter = 1;
  private confirmWipe = false;
  private saveSummaries: SaveSlotSummary[] = [];

  constructor(container: HTMLElement, bus: EventBus, settings: Settings) {
    this.bus = bus;
    this.settings = settings;

    // Subtle filmic vignette layer (zero GPU cost even on Low laptops!).
    this.vignetteEl = document.createElement('div');
    this.vignetteEl.className = 'cinematic-vignette';
    this.vignetteEl.setAttribute('aria-hidden', 'true');

    this.loadingEl = document.createElement('div');
    this.loadingEl.className = 'shell-loading';
    this.loadingEl.innerHTML = `
      <div class="loading-inner">
        <p class="shell-eyebrow">PORT HALCYON · 10:00 AM</p>
        <h1 class="shell-wordmark">EVACUATION 15</h1>
        <div class="loading-bar"><div class="loading-fill" data-role="lfill"></div></div>
        <p class="loading-label" data-role="llabel">Initializing engine…</p>
      </div>
    `;

    this.mainMenuEl = document.createElement('div');
    this.mainMenuEl.className = 'shell-main is-hidden';
    this.mainMenuEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('[data-chapter]');
      if (btn && !btn.disabled) {
        const ch = btn.getAttribute('data-chapter');
        if (ch) {
          this.bus.emit('chapter:jump', { chapterId: ch });
        }
        return;
      }
      const action = target?.getAttribute('data-action');
      if (!action) return;
      if (action === 'play' || action === 'continue' || action === 'new_game') {
        this.openControlsBriefing(action);
      } else if (action === 'settings') this.openSettings('main');
      else if (action === 'credits') this.openCredits();
    });

    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'shell-pause is-hidden';
    this.pauseEl.innerHTML = `
      <div class="pause-card" role="dialog" aria-label="Paused">
        <p class="shell-eyebrow">PAUSED</p>
        <h2>EVACUATION 15</h2>
        <div class="pause-buttons">
          <button type="button" class="btn-amber" data-action="resume">Resume</button>
          <button type="button" class="btn-menu" data-action="controls">Controls Guide</button>
          <button type="button" class="btn-menu" data-action="restart">Restart Checkpoint</button>
          <button type="button" class="btn-menu" data-action="settings">Settings</button>
          <button type="button" class="btn-menu" data-action="main_menu">Main Menu</button>
        </div>
        <p class="pause-hint"><kbd>WASD</kbd> Move · <kbd>E</kbd> Interact · <kbd>F</kbd> Flashlight · <kbd>Tab</kbd> Backpack · <kbd>M</kbd> Mute</p>
      </div>
    `;
    this.pauseEl.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement | null)?.getAttribute('data-action');
      if (!action) return;
      if (action === 'resume') this.bus.emit('menu:action', { action: 'resume' });
      else if (action === 'controls') this.openControlsBriefing(null);
      else if (action === 'restart') this.bus.emit('menu:action', { action: 'restart' });
      else if (action === 'settings') this.openSettings('pause');
      else if (action === 'main_menu') this.bus.emit('menu:action', { action: 'main_menu' });
    });

    this.controlsEl = document.createElement('div');
    this.controlsEl.className = 'modal-overlay is-hidden';
    this.controlsEl.innerHTML = `
      <div class="controls-card" role="dialog" aria-label="Controls &amp; Instructions">
        <div class="inv-header">
          <div>
            <p class="note-eyebrow">MISSION BRIEFING · PORT HALCYON</p>
            <h3>Controls &amp; Commands</h3>
          </div>
          <button type="button" class="btn-ghost" data-action="close-controls">Back</button>
        </div>
        <div class="controls-grid">
          <section class="ctrl-group">
            <h4>Navigation</h4>
            <div class="ctrl-row"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Move (or Arrow Keys)</span></div>
            <div class="ctrl-row"><span><kbd>Mouse</kbd></span><span>Look around</span></div>
            <div class="ctrl-row"><span><kbd>Shift</kbd></span><span>Sprint</span></div>
            <div class="ctrl-row"><span><kbd>C</kbd> / <kbd>Ctrl</kbd></span><span>Crouch / Stealth</span></div>
            <div class="ctrl-row"><span><kbd>Space</kbd></span><span>Jump</span></div>
          </section>
          <section class="ctrl-group">
            <h4>Gear &amp; Interaction</h4>
            <div class="ctrl-row"><span><kbd>E</kbd></span><span>Interact / Pick Up / Open</span></div>
            <div class="ctrl-row"><span><kbd>F</kbd></span><span>Toggle Flashlight</span></div>
            <div class="ctrl-row"><span><kbd>Tab</kbd> / <kbd>I</kbd></span><span>Open Backpack</span></div>
            <div class="ctrl-row"><span><kbd>H</kbd></span><span>Quick Heal (Gauze / Kit)</span></div>
            <div class="ctrl-row"><span><kbd>M</kbd></span><span>Mute / Unmute Audio</span></div>
          </section>
          <section class="ctrl-group">
            <h4>Stealth &amp; Abilities (Ch 3–6)</h4>
            <div class="ctrl-row"><span><kbd>G</kbd></span><span>Throw Distraction</span></div>
            <div class="ctrl-row"><span><kbd>Q</kbd></span><span>Alien Perception</span></div>
            <div class="ctrl-row"><span><kbd>RMB</kbd> / <kbd>LMB</kbd></span><span>Telekinesis Grab / Launch</span></div>
            <div class="ctrl-row"><span><kbd>R</kbd></span><span>Energy Pulse</span></div>
            <div class="ctrl-row"><span><kbd>V</kbd></span><span>Hold Energy Shield</span></div>
          </section>
          <section class="ctrl-group">
            <h4>Saves &amp; System</h4>
            <div class="ctrl-row"><span><kbd>F5</kbd></span><span>Quick Save</span></div>
            <div class="ctrl-row"><span><kbd>F9</kbd></span><span>Quick Load</span></div>
            <div class="ctrl-row"><span><kbd>Esc</kbd></span><span>Pause / Menu</span></div>
            <div class="ctrl-tip">
              <span class="dot-green"></span>
              <span>Follow <strong>green floating pointers</strong> and the <strong>top-right radar compass</strong> to find supplies and your next objective.</span>
            </div>
          </section>
        </div>
        <div class="controls-footer">
          <button type="button" class="btn-amber btn-hero" data-action="confirm-controls">Start Mission</button>
        </div>
      </div>
    `;
    this.controlsEl.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement | null)?.getAttribute('data-action');
      if (action === 'close-controls') {
        this.pendingStartAction = null;
        this.controlsEl.classList.add('is-hidden');
      } else if (action === 'confirm-controls') {
        this.confirmControlsStart();
      }
    });

    this.settingsEl = document.createElement('div');
    this.settingsEl.className = 'modal-overlay is-hidden';
    this.settingsEl.addEventListener('click', (e) => this.handleSettingsClick(e));
    this.settingsEl.addEventListener('input', (e) => this.handleSettingsInput(e));
    this.settingsEl.addEventListener('change', (e) => this.handleSettingsChange(e));

    this.creditsEl = document.createElement('div');
    this.creditsEl.className = 'modal-overlay is-hidden';
    this.creditsEl.innerHTML = `
      <div class="settings-card" role="dialog" aria-label="Credits">
        <div class="inv-header">
          <div>
            <p class="note-eyebrow">CREDITS &amp; LICENSING</p>
            <h3>EVACUATION 15 — Episode 1</h3>
          </div>
          <button type="button" class="btn-ghost" data-action="close-credits">Close</button>
        </div>
        <div class="credits-list">
          <div><strong>Game Design &amp; Architecture</strong><span>Independent Production</span></div>
          <div><strong>3D Rendering</strong><span>Three.js (MIT License)</span></div>
          <div><strong>Physics Engine</strong><span>Rapier3D WASM (Apache-2.0 License)</span></div>
          <div><strong>Build Toolchain</strong><span>TypeScript &amp; Vite (MIT License)</span></div>
          <div><strong>Audio &amp; Textures</strong><span>Procedural Web Audio &amp; Canvas PBR</span></div>
          <div><strong>Voice Preview</strong><span>Browser Web Speech API</span></div>
        </div>
        <p class="credits-foot">Full third-party license tracking documented in <code>docs/ASSET_CREDITS_LEDGER.md</code>.</p>
      </div>
    `;
    this.creditsEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement | null)?.getAttribute('data-action') === 'close-credits') {
        this.creditsEl.classList.add('is-hidden');
      }
    });

    container.appendChild(this.vignetteEl);
    container.appendChild(this.loadingEl);
    container.appendChild(this.mainMenuEl);
    container.appendChild(this.pauseEl);
    container.appendChild(this.controlsEl);
    container.appendChild(this.settingsEl);
    container.appendChild(this.creditsEl);

    this.renderMainMenu();
  }

  get isBlocking(): boolean {
    return (
      this.activeMode !== 'playing' ||
      !this.controlsEl.classList.contains('is-hidden') ||
      !this.settingsEl.classList.contains('is-hidden') ||
      !this.creditsEl.classList.contains('is-hidden')
    );
  }

  get isControlsOpen(): boolean {
    return !this.controlsEl.classList.contains('is-hidden');
  }

  private openControlsBriefing(pending: 'play' | 'continue' | 'new_game' | null): void {
    this.pendingStartAction = pending;
    const btn = this.controlsEl.querySelector<HTMLButtonElement>('[data-action="confirm-controls"]');
    if (btn) {
      btn.textContent =
        pending === 'continue'
          ? 'Continue Mission'
          : pending === 'new_game'
            ? 'Start Fresh Game'
            : pending === 'play'
              ? 'Start Prologue'
              : 'Resume Game';
    }
    this.controlsEl.classList.remove('is-hidden');
  }

  confirmControlsStart(): void {
    const action = this.pendingStartAction;
    this.pendingStartAction = null;
    this.controlsEl.classList.add('is-hidden');
    if (action) {
      this.bus.emit('menu:action', { action });
    } else {
      this.bus.emit('menu:action', { action: 'resume' });
    }
  }

  setLoadingProgress(pct01: number, label: string): void {
    const fill = this.loadingEl.querySelector<HTMLElement>('[data-role="lfill"]');
    const txt = this.loadingEl.querySelector<HTMLElement>('[data-role="llabel"]');
    if (fill) fill.style.width = `${Math.round(Math.max(0, Math.min(1, pct01)) * 100)}%`;
    if (txt) txt.textContent = label;
  }

  setHasSave(hasSave: boolean): void {
    this.hasSave = hasSave;
    this.renderMainMenu();
  }

  setUnlockedChapter(chapterNum: number): void {
    this.unlockedChapter = Math.max(1, Math.min(6, chapterNum));
    this.renderMainMenu();
  }

  setSaveSummaries(summaries: SaveSlotSummary[]): void {
    this.saveSummaries = summaries;
    if (!this.settingsEl.classList.contains('is-hidden') && this.activeSettingsTab === 'saves') {
      this.renderSettings();
    }
  }

  showMainMenu(): void {
    this.activeMode = 'main';
    this.loadingEl.classList.add('is-hidden');
    this.mainMenuEl.classList.remove('is-hidden');
    this.pauseEl.classList.add('is-hidden');
    this.settingsEl.classList.add('is-hidden');
    this.creditsEl.classList.add('is-hidden');
    this.renderMainMenu();
  }

  showPauseMenu(): void {
    this.activeMode = 'pause';
    this.loadingEl.classList.add('is-hidden');
    this.mainMenuEl.classList.add('is-hidden');
    this.pauseEl.classList.remove('is-hidden');
  }

  hideAll(): void {
    this.activeMode = 'playing';
    this.loadingEl.classList.add('is-hidden');
    this.mainMenuEl.classList.add('is-hidden');
    this.pauseEl.classList.add('is-hidden');
    this.controlsEl.classList.add('is-hidden');
    this.settingsEl.classList.add('is-hidden');
    this.creditsEl.classList.add('is-hidden');
  }

  closeSubModals(): boolean {
    let closed = false;
    if (!this.controlsEl.classList.contains('is-hidden')) {
      this.pendingStartAction = null;
      this.controlsEl.classList.add('is-hidden');
      closed = true;
    }
    if (!this.settingsEl.classList.contains('is-hidden')) {
      this.settingsEl.classList.add('is-hidden');
      closed = true;
    }
    if (!this.creditsEl.classList.contains('is-hidden')) {
      this.creditsEl.classList.add('is-hidden');
      closed = true;
    }
    return closed;
  }

  private renderMainMenu(): void {
    const primaryBtn = this.hasSave
      ? `<button type="button" class="btn-amber btn-hero" data-action="continue">Continue Prologue</button>
         <button type="button" class="btn-menu" data-action="new_game">New Game</button>`
      : `<button type="button" class="btn-amber btn-hero" data-action="play">Play Prologue</button>`;

    const chapterButtons =
      this.unlockedChapter <= 1
        ? ''
        : `<div class="chapter-strip" aria-label="Unlocked Chapters">
            ${([
              [2, 'ch2', 'Ch 2 · Evac'],
              [3, 'ch3', 'Ch 3 · Contact'],
              [4, 'ch4', 'Ch 4 · Vael'],
              [5, 'ch5', 'Ch 5 · Powers'],
              [6, 'ch6', 'Ch 6 · Vault 15'],
            ] as Array<[number, string, string]>)
              .map(([num, id, label]) => {
                const locked = num > this.unlockedChapter;
                return `<button type="button" data-chapter="${id}" ${
                  locked ? 'disabled class="is-locked" title="Complete previous chapter to unlock"' : ''
                }>${locked ? '🔒 ' : ''}${label}</button>`;
              })
              .join('')}
          </div>`;

    this.mainMenuEl.innerHTML = `
      <div class="main-menu-panel">
        <p class="shell-eyebrow">PORT HALCYON · COMPLETE EPISODE 1</p>
        <h1 class="main-title">EVACUATION 15</h1>
        <p class="main-tagline">10:00 AM. The sirens won’t stop. Evacuation Zone E-15 is 15 kilometres northeast.</p>
        <div class="main-buttons">
          ${primaryBtn}
          <button type="button" class="btn-menu" data-action="settings">Settings</button>
          <button type="button" class="btn-menu" data-action="credits">Credits</button>
        </div>
        ${chapterButtons}
        <p class="main-foot">v1.0.0-episode1 · Play Chapter by Chapter · Headphones Recommended</p>
      </div>
    `;
  }

  private openSettings(returnTo: 'main' | 'pause'): void {
    this.returnTo = returnTo;
    this.confirmWipe = false;
    this.settingsEl.classList.remove('is-hidden');
    this.renderSettings();
  }

  private openCredits(): void {
    this.creditsEl.classList.remove('is-hidden');
  }

  private renderSettings(): void {
    const s = this.settings.current;
    const tabBtn = (tab: SettingsTab, label: string): string =>
      `<button type="button" class="stab${this.activeSettingsTab === tab ? ' is-active' : ''}" data-tab="${tab}">${label}</button>`;

    let body = '';
    if (this.activeSettingsTab === 'graphics') {
      body = `
        <div class="srow">
          <label>Quality Preset</label>
          <div class="preset-group">
            ${(['low', 'medium', 'high'] as QualityPreset[])
              .map(
                (p) =>
                  `<button type="button" class="pbtn${s.quality === p ? ' is-active' : ''}" data-preset="${p}">${p.toUpperCase()}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="srow">
          <label>Brightness / Exposure <strong>${Math.round(s.brightness * 100)}%</strong></label>
          <input type="range" min="0.8" max="1.8" step="0.05" value="${s.brightness}" data-range="brightness" />
        </div>
        <div class="srow">
          <label>Resolution Scale <strong>${Math.round(s.resolutionScale * 100)}%</strong></label>
          <input type="range" min="0.6" max="1" step="0.05" value="${s.resolutionScale}" data-range="res" />
        </div>
        <div class="srow">
          <label>Field of View <strong>${Math.round(s.fov)}°</strong></label>
          <input type="range" min="55" max="80" step="1" value="${s.fov}" data-range="fov" />
        </div>
        <label class="scheck">
          <input type="checkbox" ${s.reducedMotion ? 'checked' : ''} data-toggle="reducedMotion" />
          <span>Reduced Motion (disables head-bob, FOV kick &amp; camera shake)</span>
        </label>
      `;
    } else if (this.activeSettingsTab === 'audio') {
      const slider = (ch: 'master' | 'music' | 'ambience' | 'sfx' | 'voice', label: string, val: number): string => `
        <div class="srow">
          <label>${label} <strong>${Math.round(val * 100)}%</strong></label>
          <input type="range" min="0" max="1" step="0.05" value="${val}" data-vol="${ch}" />
        </div>
      `;
      body = `
        ${slider('master', 'Master Volume', s.masterVolume)}
        ${slider('ambience', 'Ambience & Sirens', s.ambienceVolume)}
        ${slider('sfx', 'Sound Effects', s.sfxVolume)}
        ${slider('voice', 'Voice & Broadcast', s.voiceVolume)}
        ${slider('music', 'Tension Score', s.musicVolume)}
        <label class="scheck">
          <input type="checkbox" ${s.subtitles ? 'checked' : ''} data-toggle="subtitles" />
          <span>Show Subtitles</span>
        </label>
      `;
    } else if (this.activeSettingsTab === 'controls') {
      body = `
        <div class="srow">
          <label>Mouse Sensitivity <strong>${s.mouseSensitivity.toFixed(1)}×</strong></label>
          <input type="range" min="0.2" max="3" step="0.1" value="${s.mouseSensitivity}" data-range="sens" />
        </div>
        <label class="scheck">
          <input type="checkbox" ${s.invertY ? 'checked' : ''} data-toggle="invertY" />
          <span>Invert Vertical Look (Y-Axis)</span>
        </label>
        <label class="scheck">
          <input type="checkbox" ${s.toggleCrouch ? 'checked' : ''} data-toggle="toggleCrouch" />
          <span>Toggle Crouch (uncheck for Hold)</span>
        </label>
        <label class="scheck">
          <input type="checkbox" ${s.toggleSprint ? 'checked' : ''} data-toggle="toggleSprint" />
          <span>Toggle Sprint (uncheck for Hold)</span>
        </label>
      `;
    } else {
      const byId = new Map(this.saveSummaries.map((sm) => [sm.slotId, sm]));
      const rows = MANUAL_SLOT_IDS.map((slotId, i) => {
        const info = byId.get(slotId);
        const meta = info
          ? `${info.cellId.replace('cell_', '')} · ${Math.floor(info.playtimeSeconds / 60)}m ${info.playtimeSeconds % 60}s`
          : 'Empty Slot';
        return `
          <div class="save-slot-row">
            <div>
              <strong>Slot ${i + 1}</strong>
              <span>${meta}</span>
            </div>
            <div class="save-slot-btns">
              <button type="button" class="pbtn" data-slot-act="save" data-slot="${slotId}">Save</button>
              <button type="button" class="pbtn" data-slot-act="load" data-slot="${slotId}" ${info ? '' : 'disabled'}>Load</button>
              <button type="button" class="pbtn" data-slot-act="delete" data-slot="${slotId}" ${info ? '' : 'disabled'}>Del</button>
            </div>
          </div>
        `;
      }).join('');
      body = `
        <div class="save-slots">${rows}</div>
        <div class="save-io-row">
          <button type="button" class="btn-menu" data-slot-act="export" data-slot="autosave_apt4b">Export Save (.json)</button>
          <label class="btn-menu save-import-lbl">
            Import Save (.json)
            <input type="file" accept=".json,application/json" data-import-save="1" hidden />
          </label>
        </div>
      `;
    }

    this.settingsEl.innerHTML = `
      <div class="settings-card" role="dialog" aria-label="Settings">
        <div class="inv-header">
          <div>
            <p class="note-eyebrow">CONFIGURATION</p>
            <h3>Settings &amp; Saves</h3>
          </div>
          <button type="button" class="btn-ghost" data-action="close-settings">Done</button>
        </div>
        <div class="stabs stabs-4">
          ${tabBtn('graphics', 'Graphics')}
          ${tabBtn('audio', 'Audio')}
          ${tabBtn('controls', 'Controls')}
          ${tabBtn('saves', 'Saves')}
        </div>
        <div class="sbody">${body}</div>
        <div class="s-danger-zone">
          <span>Wipe saves, unlocked chapters &amp; settings</span>
          <button type="button" class="btn-danger${this.confirmWipe ? ' is-confirm' : ''}" data-action="clear-all-data">
            ${this.confirmWipe ? 'Confirm Fresh Start' : 'Clear Game Data'}
          </button>
        </div>
      </div>
    `;
  }

  private handleSettingsClick(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const action = target.getAttribute('data-action');
    if (action === 'close-settings') {
      this.confirmWipe = false;
      this.settingsEl.classList.add('is-hidden');
      void this.returnTo;
      return;
    }
    if (action === 'clear-all-data') {
      if (!this.confirmWipe) {
        this.confirmWipe = true;
        this.renderSettings();
        return;
      }
      this.confirmWipe = false;
      this.settingsEl.classList.add('is-hidden');
      this.bus.emit('menu:action', { action: 'clear_all_data' });
      return;
    }
    const tab = target.getAttribute('data-tab') as SettingsTab | null;
    if (tab) {
      this.confirmWipe = false;
      this.activeSettingsTab = tab;
      this.renderSettings();
      return;
    }
    const slotAct = target.getAttribute('data-slot-act') as
      | 'save'
      | 'load'
      | 'delete'
      | 'export'
      | null;
    const slotId = target.getAttribute('data-slot');
    if (slotAct && slotId) {
      this.bus.emit('save:slotAction', { action: slotAct, slotId });
      if (slotAct === 'load') {
        this.settingsEl.classList.add('is-hidden');
      }
      return;
    }
    const preset = target.getAttribute('data-preset') as QualityPreset | null;
    if (preset) {
      this.settings.setQuality(preset);
      this.renderSettings();
    }
  }

  private handleSettingsInput(e: Event): void {
    const input = e.target as HTMLInputElement | null;
    if (!input) return;
    const range = input.getAttribute('data-range');
    const val = parseFloat(input.value);
    if (range === 'res') {
      this.settings.setResolutionScale(val);
      this.updateRangeLabel(input, `${Math.round(val * 100)}%`);
    } else if (range === 'brightness') {
      this.settings.setBrightness(val);
      this.updateRangeLabel(input, `${Math.round(val * 100)}%`);
    } else if (range === 'fov') {
      this.settings.setFov(val);
      this.updateRangeLabel(input, `${Math.round(val)}°`);
    } else if (range === 'sens') {
      this.settings.setMouseSensitivity(val);
      this.updateRangeLabel(input, `${val.toFixed(1)}×`);
    }

    const vol = input.getAttribute('data-vol') as
      | 'master'
      | 'music'
      | 'ambience'
      | 'sfx'
      | 'voice'
      | null;
    if (vol) {
      this.settings.setVolume(vol, val);
      this.updateRangeLabel(input, `${Math.round(val * 100)}%`);
    }
  }

  private handleSettingsChange(e: Event): void {
    const input = e.target as HTMLInputElement | null;
    if (!input) return;
    if (input.getAttribute('data-import-save') === '1' && input.files?.[0]) {
      const file = input.files[0];
      void file.text().then((json) => {
        this.bus.emit('save:slotAction', {
          action: 'import',
          slotId: 'slot_1',
          json,
        });
        this.settingsEl.classList.add('is-hidden');
      });
      return;
    }
    const toggle = input.getAttribute('data-toggle');
    if (toggle === 'reducedMotion') this.settings.setReducedMotion(input.checked);
    else if (toggle === 'subtitles') this.settings.setSubtitles(input.checked);
    else if (toggle === 'invertY') this.settings.setInvertY(input.checked);
    else if (toggle === 'toggleCrouch') this.settings.setToggleCrouch(input.checked);
    else if (toggle === 'toggleSprint') this.settings.setToggleSprint(input.checked);
  }

  private updateRangeLabel(input: HTMLInputElement, formatted: string): void {
    const strong = input.closest('.srow')?.querySelector('strong');
    if (strong) strong.textContent = formatted;
  }

  dispose(): void {
    this.vignetteEl.remove();
    this.loadingEl.remove();
    this.mainMenuEl.remove();
    this.pauseEl.remove();
    this.controlsEl.remove();
    this.settingsEl.remove();
    this.creditsEl.remove();
  }
}
