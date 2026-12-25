import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { Settings } from './Settings';
import type { AppState, CapabilityReport, Disposable } from './Types';
import { AssetManager } from '@/engine/AssetManager';
import { InputManager } from '@/engine/InputManager';
import { PhysicsWorld } from '@/engine/PhysicsWorld';
import { RenderManager } from '@/engine/RenderManager';
import { PlayerController } from '@/gameplay/PlayerController';
import { GreyboxGymScene } from '@/scenes/GreyboxGymScene';
import type { ErrorOverlay } from '@/ui/ErrorOverlay';
import { PlayerHud } from '@/ui/PlayerHud';

interface I18nTable {
  [key: string]: string;
}

/**
 * Composition root coordinating engine lifecycle, Rapier3D physics,
 * PlayerController, input/Pointer Lock, quality presets, context-loss
 * recovery, and dev telemetry.
 */
export class GameCore implements Disposable {
  readonly bus: EventBus;
  readonly settings: Settings;
  readonly assets: AssetManager;
  readonly renderer: RenderManager;
  readonly input: InputManager;
  readonly loop: GameLoop;

  private physics: PhysicsWorld | null = null;
  private scene: GreyboxGymScene | null = null;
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

    this.loop = new GameLoop({
      onFixedUpdate: (fixedDt) => this.handleFixedUpdate(fixedDt),
      onUpdate: (dt) => this.handleUpdate(dt),
      onRender: () => this.handleRender(),
      onFrameStats: (stats) => this.emitTelemetry(stats),
    });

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
    const [i18nData] = await Promise.all([
      this.assets.loadJson<I18nTable>('/data/i18n/en.json').catch(() => ({})),
      PhysicsWorld.ensureInitialized(),
    ]);
    this.i18n = i18nData;

    this.physics = new PhysicsWorld(-20.0);
    this.scene = new GreyboxGymScene(
      this.assets,
      this.physics,
      this.settings.presetConfig
    );
    this.player = new PlayerController(
      this.physics,
      this.input,
      this.settings,
      this.bus,
      this.scene.spawnPos,
      this.scene.spawnYaw
    );
    this.renderer.setActiveCamera(this.player.camera);

    this.mountMinimalHud();
    this.hud = new PlayerHud(this.uiRoot, this.bus, () =>
      this.input.requestPointerLock()
    );

    if (import.meta.env.DEV) {
      const { DebugTools } = await import('@/debug/DebugTools');
      const tools = new DebugTools(this.uiRoot, this.bus, this.settings);
      this.debugDispose = () => tools.dispose();
    }

    this.setState('PAUSED');
    this.loop.start();
  }

  private handleFixedUpdate(fixedDt: number): void {
    this.scene?.fixedUpdate(fixedDt);
    if (this.input.isPointerLocked) {
      this.player?.fixedUpdate(fixedDt);
    }
    this.physics?.step(fixedDt);
    if (this.showColliders && this.scene && this.physics) {
      this.physics.syncDebugWireframe(this.scene.scene, true);
    }
  }

  private handleUpdate(dt: number): void {
    if (this.input.isPointerLocked) {
      this.player?.update(dt);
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
      <p class="m1-subtitle">Milestone 2 — Player &amp; Physics Gym</p>
    `;
    this.uiRoot.appendChild(shell);
    this.shellEl = shell;
  }

  dispose(): void {
    this.loop.stop();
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
