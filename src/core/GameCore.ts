import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { Settings } from './Settings';
import type {
  AppState,
  CapabilityReport,
  Disposable,
  ItemDefinition,
  ObjectiveDefinition,
  SaveSnapshot,
} from './Types';
import { AssetManager } from '@/engine/AssetManager';
import { InputManager } from '@/engine/InputManager';
import { PhysicsWorld } from '@/engine/PhysicsWorld';
import { RenderManager } from '@/engine/RenderManager';
import { InteractionSystem } from '@/gameplay/InteractionSystem';
import { InventorySystem } from '@/gameplay/InventorySystem';
import { NarrativeSystem } from '@/gameplay/NarrativeSystem';
import { ObjectiveSystem } from '@/gameplay/ObjectiveSystem';
import { PlayerController } from '@/gameplay/PlayerController';
import {
  AUTOSAVE_SLOT_ID,
  SAVE_SCHEMA_VERSION,
  SaveManager,
} from '@/persistence/SaveManager';
import { Apartment4BScene } from '@/scenes/Apartment4BScene';
import type { ErrorOverlay } from '@/ui/ErrorOverlay';
import { PlayerHud } from '@/ui/PlayerHud';

interface I18nTable {
  [key: string]: string;
}

/**
 * Composition root coordinating engine lifecycle, Rapier3D physics,
 * PlayerController, Interaction/Inventory/Narrative/Objective/Save systems,
 * Pointer Lock, quality presets, context-loss recovery, and dev telemetry.
 */
export class GameCore implements Disposable {
  readonly bus: EventBus;
  readonly settings: Settings;
  readonly assets: AssetManager;
  readonly renderer: RenderManager;
  readonly input: InputManager;
  readonly loop: GameLoop;
  readonly inventory: InventorySystem;
  readonly objectives: ObjectiveSystem;
  readonly narrative: NarrativeSystem;
  readonly saves: SaveManager;

  private physics: PhysicsWorld | null = null;
  private interaction: InteractionSystem | null = null;
  private scene: Apartment4BScene | null = null;
  private player: PlayerController | null = null;
  private hud: PlayerHud | null = null;

  private readonly errorOverlay: ErrorOverlay;
  private readonly uiRoot: HTMLElement;
  private state: AppState = 'BOOT';
  private i18n: I18nTable = {};
  private debugDispose: (() => void) | null = null;
  private readonly unsubs: Array<() => void> = [];
  private shellEl: HTMLElement | null = null;
  private showColliders = false;
  private playtimeSec = 0;

  private readonly onGlobalKeyBound = (e: KeyboardEvent): void =>
    this.handleGlobalShortcuts(e);

  constructor(
    canvas: HTMLCanvasElement,
    uiRoot: HTMLElement,
    errorOverlay: ErrorOverlay,
    capabilities: CapabilityReport
  ) {
    this.uiRoot = uiRoot;
    this.errorOverlay = errorOverlay;
    this.bus = new EventBus();
    this.settings = new Settings(this.bus, capabilities.recommendedPreset);
    this.assets = new AssetManager();
    this.renderer = new RenderManager(canvas, this.settings, this.bus);
    this.input = new InputManager(canvas, this.bus, this.settings);
    this.inventory = new InventorySystem(this.bus);
    this.objectives = new ObjectiveSystem(this.bus, (k) => this.t(k, k));
    this.narrative = new NarrativeSystem(this.bus, this.objectives);
    this.saves = new SaveManager();

    this.loop = new GameLoop({
      onFixedUpdate: (fixedDt) => this.handleFixedUpdate(fixedDt),
      onUpdate: (dt) => this.handleUpdate(dt),
      onRender: () => this.handleRender(),
      onFrameStats: (stats) => this.emitTelemetry(stats),
    });

    window.addEventListener('keydown', this.onGlobalKeyBound);

    this.unsubs.push(
      this.bus.on('settings:qualityChanged', () => {
        this.scene?.applyQuality(this.settings.presetConfig);
      }),
      this.bus.on('settings:updated', () => {
        this.renderer.handleResize();
      }),
      this.bus.on('debug:toggleColliders', () => {
        this.showColliders = !this.showColliders;
        if (this.scene && this.physics) {
          this.physics.syncDebugWireframe(this.scene.scene, this.showColliders);
        }
      }),
      this.bus.on('debug:resetPlayer', () => {
        this.player?.respawn();
      }),
      this.bus.on('debug:quickSave', () => {
        void this.saveCheckpoint('manual_quick');
      }),
      this.bus.on('debug:quickLoad', () => {
        void this.loadCheckpoint();
      }),
      this.bus.on('debug:clearSave', () => {
        void this.clearCheckpointAndReset();
      }),
      this.bus.on('note:open', () => {
        this.input.exitPointerLock();
        this.setState('PAUSED');
      }),
      this.bus.on('laptop:open', () => {
        this.input.exitPointerLock();
        this.setState('PAUSED');
      }),
      this.bus.on('laptop:close', ({ completedBroadcast }) => {
        if (completedBroadcast && !this.narrative.hasFlag('prologue.broadcast_watched')) {
          this.narrative.setFlag('prologue.broadcast_watched', true);
          this.narrative.showSubtitle(
            this.t(
              'sub.broadcast_done',
              'Evacuation Zone E-15… 15 km northeast. I need my phone, keys, flashlight, and supplies.'
            ),
            4.5,
            'DAN'
          );
          this.scene?.evaluateSupplyGoal();
          void this.saveCheckpoint('apt_broadcast_done');
        }
      }),
      this.bus.on('phone:open', () => {
        this.input.exitPointerLock();
        this.setState('PAUSED');
      }),
      this.bus.on('input:pointerLockChanged', ({ locked }) => {
        if (this.state === 'CONTEXT_LOST' || this.state === 'ERROR') return;
        this.setState(locked ? 'PLAYING' : 'PAUSED');
      }),
      this.bus.on('renderer:contextLost', () => {
        this.loop.setPaused(true);
        this.setState('CONTEXT_LOST');
        this.errorOverlay.show(
          this.t('meta.title', 'EVACUATION 15'),
          this.t(
            'status.context_lost',
            'Graphics context interrupted — recovering…'
          ),
          true
        );
      }),
      this.bus.on('renderer:contextRestored', () => {
        this.errorOverlay.hide();
        this.scene?.applyQuality(this.settings.presetConfig);
        this.loop.setPaused(false);
        this.setState(this.input.isPointerLocked ? 'PLAYING' : 'PAUSED');
      })
    );
  }

  get appState(): AppState {
    return this.state;
  }

  async start(): Promise<void> {
    this.setState('LOADING');
    const [i18nData, itemCatalog, objectiveDefs] = await Promise.all([
      this.assets.loadJson<I18nTable>('/data/i18n/en.json').catch(() => ({})),
      this.assets
        .loadJson<Record<string, ItemDefinition>>('/data/items/items.json')
        .catch(() => ({})),
      this.assets
        .loadJson<ObjectiveDefinition[]>('/data/objectives/prologue_apt.json')
        .catch(() => []),
      PhysicsWorld.ensureInitialized(),
    ]);
    this.i18n = i18nData;
    this.inventory.loadCatalog(itemCatalog);
    this.objectives.setTranslator((k) => this.t(k, k));
    this.objectives.loadDefinitions(objectiveDefs);

    this.physics = new PhysicsWorld(-20.0);
    this.interaction = new InteractionSystem(
      this.bus,
      this.physics,
      this.input
    );
    this.scene = new Apartment4BScene({
      assets: this.assets,
      physics: this.physics,
      interaction: this.interaction,
      inventory: this.inventory,
      narrative: this.narrative,
      bus: this.bus,
      initialPreset: this.settings.presetConfig,
      t: (k) => this.t(k, k),
      onAutoCheckpoint: (id) => {
        void this.saveCheckpoint(id);
      },
    });
    this.player = new PlayerController(
      this.physics,
      this.input,
      this.settings,
      this.bus,
      this.scene.spawnPos,
      this.scene.spawnYaw
    );
    this.player.setFlashlightPredicate(() =>
      this.inventory.hasItem('flashlight')
    );
    this.renderer.setActiveCamera(this.player.camera);

    this.mountMinimalHud();
    this.hud = new PlayerHud(
      this.uiRoot,
      this.bus,
      this.inventory,
      (k) => this.t(k, k),
      () => this.input.requestPointerLock(),
      () => this.input.requestPointerLock()
    );

    // Restore persisted checkpoint from IndexedDB automatically if present.
    const restored = await this.loadCheckpoint(true);
    if (!restored) {
      this.objectives.evaluateFlags(this.narrative.getAllFlags());
      this.playWakeUpSequence();
    }

    if (import.meta.env.DEV) {
      const { DebugTools } = await import('@/debug/DebugTools');
      const tools = new DebugTools(this.uiRoot, this.bus, this.settings);
      this.debugDispose = () => tools.dispose();
    }

    this.setState('PAUSED');
    this.loop.start();
  }

  private handleGlobalShortcuts(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (e.code === 'Tab' || e.code === 'KeyI') {
      e.preventDefault();
      if (this.hud?.hasOpenModal) {
        this.bus.emit('inventory:toggle', {});
      } else {
        this.input.exitPointerLock();
        this.bus.emit('inventory:toggle', {});
      }
      return;
    }
    if (e.code === 'KeyE' && this.hud?.hasOpenModal) {
      this.bus.emit('note:close', {});
      return;
    }
    if (e.code === 'Escape' && this.hud?.hasOpenModal) {
      this.hud.closeModals();
      return;
    }
    if (e.code === 'F5') {
      e.preventDefault();
      void this.saveCheckpoint('manual_f5');
      return;
    }
    if (e.code === 'F9') {
      e.preventDefault();
      void this.loadCheckpoint();
    }
  }

  private buildSnapshot(checkpointId: string): SaveSnapshot | null {
    if (!this.player || !this.interaction) return null;
    const angles = this.player.getLookAngles();
    const inv = this.inventory.toSnapshot();
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: AUTOSAVE_SLOT_ID,
      savedAtIso: new Date().toISOString(),
      chapterId: 'prologue_ch1',
      cellId: 'cell_apt_4b',
      checkpointId,
      playtimeSeconds: Math.round(this.playtimeSec),
      player: {
        position: this.player.position,
        yaw: angles.yaw,
        pitch: angles.pitch,
        crouched: this.player.isCrouched,
        health: 100,
        stamina: this.player.stamina,
        flashlightOn: this.player.isFlashlightOn,
        flashlightBattery: 100,
      },
      inventory: inv.inventory,
      keyring: inv.keyring,
      flags: this.narrative.getAllFlags(),
      objectives: this.objectives.toSnapshot(),
      entityStates: this.interaction.captureStates(),
    };
  }

  private async saveCheckpoint(checkpointId: string): Promise<void> {
    const snap = this.buildSnapshot(checkpointId);
    if (!snap) return;
    try {
      await this.saves.save(snap);
      this.bus.emit('save:toast', { text: this.t('status.saved', 'Checkpoint saved') });
    } catch {
      // Ignore storage errors silently in restricted private browsing sessions.
    }
  }

  private async loadCheckpoint(silentIfMissing = false): Promise<boolean> {
    const snap = await this.saves.load(AUTOSAVE_SLOT_ID);
    if (!snap || !this.player || !this.interaction) {
      if (!silentIfMissing) {
        this.bus.emit('save:toast', { text: 'No saved checkpoint found' });
      }
      return false;
    }

    this.playtimeSec = snap.playtimeSeconds;
    this.inventory.restoreSnapshot(snap.inventory, snap.keyring);
    this.interaction.applyStates(snap.entityStates);
    this.narrative.restoreFlags(snap.flags);
    this.scene?.syncFromFlags();
    this.objectives.restoreSnapshot(
      snap.objectives.active,
      snap.objectives.completed
    );
    this.player.setTransform(
      snap.player.position,
      snap.player.yaw,
      snap.player.pitch,
      snap.player.crouched
    );
    this.player.setFlashlightState(snap.player.flashlightOn);
    this.bus.emit('save:toast', {
      text: this.t('status.loaded', 'Checkpoint restored'),
    });
    return true;
  }

  private async clearCheckpointAndReset(): Promise<void> {
    await this.saves.delete(AUTOSAVE_SLOT_ID).catch(() => undefined);
    this.playtimeSec = 0;
    this.inventory.reset();
    this.interaction?.resetAll();
    this.narrative.reset();
    this.scene?.resetSceneFlags();
    this.player?.setFlashlightState(false);
    this.player?.respawn();
    this.bus.emit('save:toast', { text: 'Save cleared — reset complete' });
  }

  private playWakeUpSequence(): void {
    this.bus.emit('wakeup:fade', { opacity: 1.0 });
    this.narrative.playSequence([
      {
        waitSec: 0.45,
        run: () => {
          this.bus.emit('wakeup:fade', { opacity: 0.45 });
          this.narrative.showSubtitle(
            this.t('sub.wake_1', '10:00 AM… Are those civil-defense sirens?'),
            2.6,
            'DAN'
          );
        },
      },
      {
        waitSec: 1.4,
        run: () => {
          this.bus.emit('wakeup:fade', { opacity: 0.0 });
        },
      },
      {
        waitSec: 1.5,
        run: () => {
          this.narrative.showSubtitle(
            this.t('sub.wake_2', "Sounds like it's coming from Alderwood Ave."),
            3.0,
            'DAN'
          );
          this.narrative.setFlag('prologue.woke_up', true);
        },
      },
    ]);
  }

  private handleFixedUpdate(fixedDt: number): void {
    if (this.scene && this.player) {
      this.scene.fixedUpdate(fixedDt, this.player.position);
    }
    const active = this.input.isPointerLocked && !this.hud?.hasOpenModal;
    if (active) {
      this.playtimeSec += fixedDt;
      this.player?.fixedUpdate(fixedDt);
    }
    this.physics?.step(fixedDt);
    if (this.showColliders && this.scene && this.physics) {
      this.physics.syncDebugWireframe(this.scene.scene, true);
    }
  }

  private handleUpdate(dt: number): void {
    const active = this.input.isPointerLocked && !this.hud?.hasOpenModal;
    if (active) {
      this.player?.update(dt);
      this.narrative.update(dt);
    }
    if (this.player && this.interaction) {
      this.interaction.update(dt, this.player.camera, active);
    }
    this.input.endFrame();
  }

  private handleRender(): void {
    if (!this.scene || !this.player) return;
    this.renderer.render(this.scene.scene, this.player.camera);
  }

  private emitTelemetry(stats: {
    fps: number;
    avgFrameMs: number;
    p95FrameMs: number;
    updateMs: number;
  }): void {
    const mem = this.renderer.getStats();
    const perfWithMem = performance as Performance & {
      memory?: { usedJSHeapSize: number };
    };
    const jsHeapMb = perfWithMem.memory
      ? perfWithMem.memory.usedJSHeapSize / (1024 * 1024)
      : null;

    this.bus.emit('debug:telemetry', {
      fps: stats.fps,
      frameTimeMs: stats.avgFrameMs,
      frameTimeP95Ms: stats.p95FrameMs,
      updateTimeMs: stats.updateMs,
      drawCalls: mem.drawCalls,
      triangles: mem.triangles,
      geometries: mem.geometries,
      textures: mem.textures,
      jsHeapMb,
      pixelRatio: mem.pixelRatio,
      renderWidth: mem.renderWidth,
      renderHeight: mem.renderHeight,
      appState: this.state,
      quality: this.settings.current.quality,
      player: this.player
        ? {
            position: this.player.position,
            speed: this.player.speed,
            grounded: this.player.isGrounded,
            crouched: this.player.isCrouched,
            sprinting: this.player.isSprinting,
            stamina: this.player.stamina,
            surface: this.player.surface,
            pointerLocked: this.input.isPointerLocked,
            colliderDebug: this.showColliders,
          }
        : undefined,
    });
  }

  private setState(next: AppState): void {
    if (this.state === next) return;
    const prev = this.state;
    this.state = next;
    this.bus.emit('app:stateChanged', { prev, next });
  }

  private t(key: string, fallback: string): string {
    return this.i18n[key] ?? fallback;
  }

  private mountMinimalHud(): void {
    const shell = document.createElement('header');
    shell.className = 'm1-banner';
    shell.innerHTML = `
      <div class="m1-brand">
        <span class="m1-dot" aria-hidden="true"></span>
        <span>${this.t('meta.title', 'EVACUATION 15')}</span>
      </div>
      <p class="m1-subtitle">${this.t(
        'meta.milestone',
        'Milestone 4 — Apartment 4B Vertical Slice'
      )}</p>
    `;
    this.uiRoot.appendChild(shell);
    this.shellEl = shell;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onGlobalKeyBound);
    this.loop.stop();
    this.narrative.cancelAllSequences();
    this.interaction?.clear();
    this.debugDispose?.();
    this.hud?.dispose();
    this.shellEl?.remove();
    for (const unsub of this.unsubs) unsub();
    this.player?.dispose();
    this.scene?.dispose();
    this.physics?.dispose();
    this.input.dispose();
    this.renderer.dispose();
    this.assets.dispose();
    this.bus.clear();
  }
}
