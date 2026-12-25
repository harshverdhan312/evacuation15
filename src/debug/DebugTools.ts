import type { EventBus } from '@/core/EventBus';
import type { Settings } from '@/core/Settings';
import type { QualityPreset, TelemetrySnapshot } from '@/core/Types';

/**
 * Development-only telemetry overlay. Dynamically imported behind
 * `import.meta.env.DEV` so production bundles exclude this file completely.
 */
export class DebugTools {
  private readonly root: HTMLElement;
  private readonly statsEl: HTMLElement;
  private readonly unsubs: Array<() => void> = [];
  private readonly bus: EventBus;
  private readonly settings: Settings;

  constructor(container: HTMLElement, bus: EventBus, settings: Settings) {
    this.bus = bus;
    this.settings = settings;

    this.root = document.createElement('aside');
    this.root.className = 'debug-panel';
    this.root.setAttribute('aria-label', 'Developer Telemetry');

    this.root.innerHTML = `
      <div class="debug-header">
        <span>EVAC-15 · DEV TELEMETRY</span>
        <span class="debug-badge">M1</span>
      </div>
      <div class="debug-stats" data-role="stats">Collecting frames…</div>
      <div class="debug-actions">
        <button type="button" data-preset="low">Low</button>
        <button type="button" data-preset="medium">Med</button>
        <button type="button" data-preset="high">High</button>
        <button type="button" data-action="lose-ctx" title="Simulate WebGL context loss and automatic recovery">Test Ctx Loss</button>
      </div>
    `;

    const stats = this.root.querySelector('[data-role="stats"]');
    if (!stats) throw new Error('Missing debug stats container');
    this.statsEl = stats as HTMLElement;

    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const preset = target.getAttribute('data-preset') as QualityPreset | null;
      if (preset) {
        this.settings.setQuality(preset);
        this.syncPresetButtons();
        return;
      }
      if (target.getAttribute('data-action') === 'lose-ctx') {
        this.bus.emit('debug:simulateContextLoss', {});
      }
    });

    container.appendChild(this.root);
    this.syncPresetButtons();

    this.unsubs.push(
      this.bus.on('debug:telemetry', (snap) => this.renderStats(snap)),
      this.bus.on('settings:qualityChanged', () => this.syncPresetButtons())
    );
  }

  private syncPresetButtons(): void {
    const active = this.settings.current.quality;
    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-preset') === active);
    });
  }

  private renderStats(s: TelemetrySnapshot): void {
    const heapLine =
      s.jsHeapMb !== null ? `${s.jsHeapMb.toFixed(1)} MB` : 'n/a';
    this.statsEl.innerHTML = `
      <div><span>FPS</span><strong>${s.fps.toFixed(1)}</strong></div>
      <div><span>Frame avg / p95</span><strong>${s.frameTimeMs.toFixed(1)} / ${s.frameTimeP95Ms.toFixed(1)} ms</strong></div>
      <div><span>CPU tick</span><strong>${s.updateTimeMs.toFixed(2)} ms</strong></div>
      <div><span>Draw calls</span><strong>${s.drawCalls}</strong></div>
      <div><span>Triangles</span><strong>${s.triangles.toLocaleString()}</strong></div>
      <div><span>Geom / Tex</span><strong>${s.geometries} / ${s.textures}</strong></div>
      <div><span>Buffer / DPR</span><strong>${s.renderWidth}×${s.renderHeight} (${s.pixelRatio.toFixed(2)})</strong></div>
      <div><span>JS Heap</span><strong>${heapLine}</strong></div>
      <div><span>State</span><strong>${s.appState}</strong></div>
    `;
  }

  dispose(): void {
    for (const unsub of this.unsubs) unsub();
    this.root.remove();
  }
}
