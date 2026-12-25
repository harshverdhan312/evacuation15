import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { Settings } from './Settings';
import type { AppState, CapabilityReport, Disposable } from './Types';
import { AssetManager } from '@/engine/AssetManager';
import { RenderManager } from '@/engine/RenderManager';
import { BenchmarkScene } from '@/scenes/BenchmarkScene';
import type { ErrorOverlay } from '@/ui/ErrorOverlay';

interface I18nTable {
  [key: string]: string;
}

/**
 * Composition root coordinating engine lifecycle, app state machine,
 * quality preset propagation, context-loss recovery, and dev telemetry.
 */
export class GameCore implements Disposable {
  readonly bus: EventBus;
  readonly settings: Settings;
  readonly assets: AssetManager;
  readonly renderer: RenderManager;
  readonly loop: GameLoop;

  private readonly scene: BenchmarkScene;
  private readonly errorOverlay: ErrorOverlay;
  private readonly uiRoot: HTMLElement;
  private state: AppState = 'BOOT';
  private i18n: I18nTable = {};
  private debugDispose: (() => void) | null = null;
  private readonly unsubs: Array<() => void> = [];
  private shellEl: HTMLElement | null = null;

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
    this.scene = new BenchmarkScene(this.assets, this.settings.presetConfig);
    this.renderer.setActiveCamera(this.scene.camera);

    this.loop = new GameLoop({
      onFixedUpdate: (fixedDt) => this.scene.fixedUpdate(fixedDt),
      onUpdate: (dt) => this.scene.update(dt),
      onRender: () => this.renderer.render(this.scene.scene, this.scene.camera),
      onFrameStats: (stats) => {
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
        });
      },
    });

    this.unsubs.push(
      this.bus.on('settings:qualityChanged', () => {
        this.scene.applyQuality(this.settings.presetConfig);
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
        this.scene.applyQuality(this.settings.presetConfig);
        this.loop.setPaused(false);
        this.setState('PLAYING');
      })
    );
  }

  get appState(): AppState {
    return this.state;
  }

  async start(): Promise<void> {
    this.setState('LOADING');
    try {
      this.i18n = await this.assets.loadJson<I18nTable>('/data/i18n/en.json');
    } catch {
      this.i18n = {};
    }

    this.mountMinimalHud();

    if (import.meta.env.DEV) {
      const { DebugTools } = await import('@/debug/DebugTools');
      const tools = new DebugTools(this.uiRoot, this.bus, this.settings);
      this.debugDispose = () => tools.dispose();
    }

    this.setState('PLAYING');
    this.loop.start();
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
        'Milestone 1 — Core Shell & Benchmark Harness'
      )}</p>
    `;
    this.uiRoot.appendChild(shell);
    this.shellEl = shell;
  }

  dispose(): void {
    this.loop.stop();
    this.debugDispose?.();
    this.shellEl?.remove();
    for (const unsub of this.unsubs) unsub();
    this.scene.dispose();
    this.renderer.dispose();
    this.assets.dispose();
    this.bus.clear();
  }
}
