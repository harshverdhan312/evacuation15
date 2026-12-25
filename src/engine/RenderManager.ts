import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Settings } from '@/core/Settings';
import type { Disposable } from '@/core/Types';

export interface RenderMemoryStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  pixelRatio: number;
  renderWidth: number;
  renderHeight: number;
}

/**
 * Owns the Three.js WebGL2 renderer, DPR/resolution clamping, shadow budgets,
 * resize handling, and WebGL context loss/restoration lifecycle.
 */
export class RenderManager implements Disposable {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  private readonly bus: EventBus;
  private readonly settings: Settings;
  private readonly onResizeBound = (): void => this.handleResize();
  private readonly onContextLostBound = (e: Event): void =>
    this.handleContextLost(e);
  private readonly onContextRestoredBound = (): void =>
    this.handleContextRestored();
  private readonly unsubQuality: () => void;
  private readonly unsubSimLoss: () => void;
  private activeCamera: THREE.PerspectiveCamera | null = null;
  private contextLost = false;
  private readonly sizeVec = new THREE.Vector2();

  constructor(
    canvas: HTMLCanvasElement,
    settings: Settings,
    bus: EventBus
  ) {
    this.canvas = canvas;
    this.settings = settings;
    this.bus = bus;

    const preset = settings.presetConfig;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: preset.antialias,
      powerPreference: 'default',
      stencil: false,
      depth: true,
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = true;

    this.applyQualitySettings();

    window.addEventListener('resize', this.onResizeBound);
    this.canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.addEventListener(
      'webglcontextrestored',
      this.onContextRestoredBound
    );

    this.unsubQuality = this.bus.on('settings:qualityChanged', () => {
      this.applyQualitySettings();
    });

    this.unsubSimLoss = this.bus.on('debug:simulateContextLoss', () => {
      this.simulateContextLossAndRestore();
    });
  }

  get isContextLost(): boolean {
    return this.contextLost;
  }

  setActiveCamera(camera: THREE.PerspectiveCamera): void {
    this.activeCamera = camera;
    this.handleResize();
  }

  applyQualitySettings(): void {
    const preset = this.settings.presetConfig;
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.renderer.shadowMap.needsUpdate = preset.shadowsEnabled;
    this.handleResize();
  }

  handleResize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const preset = this.settings.presetConfig;
    const rawDpr = window.devicePixelRatio || 1;
    const clampedDpr = Math.min(rawDpr, preset.maxDpr) * this.settings.current.resolutionScale;
    const effectiveDpr = Math.max(0.5, clampedDpr);

    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(width, height, false);

    if (this.activeCamera) {
      this.activeCamera.aspect = width / height;
      this.activeCamera.fov = this.settings.current.fov;
      this.activeCamera.updateProjectionMatrix();
    }

    this.bus.emit('renderer:resized', {
      width,
      height,
      dpr: effectiveDpr,
    });
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (this.contextLost) return;
    if (this.activeCamera !== camera) {
      this.activeCamera = camera;
    }
    this.renderer.render(scene, camera);
  }

  getStats(): RenderMemoryStats {
    this.renderer.getDrawingBufferSize(this.sizeVec);
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      pixelRatio: this.renderer.getPixelRatio(),
      renderWidth: this.sizeVec.x,
      renderHeight: this.sizeVec.y,
    };
  }

  private handleContextLost(event: Event): void {
    event.preventDefault();
    this.contextLost = true;
    this.bus.emit('renderer:contextLost', { timestamp: performance.now() });
  }

  private handleContextRestored(): void {
    this.contextLost = false;
    this.applyQualitySettings();
    this.bus.emit('renderer:contextRestored', { timestamp: performance.now() });
  }

  /**
   * Dev-only diagnostic helper invoked from DebugTools to verify recovery UI.
   */
  private simulateContextLossAndRestore(): void {
    const ext = this.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!ext) return;
    ext.loseContext();
    window.setTimeout(() => {
      ext.restoreContext();
    }, 1500);
  }

  dispose(): void {
    this.unsubQuality();
    this.unsubSimLoss();
    window.removeEventListener('resize', this.onResizeBound);
    this.canvas.removeEventListener(
      'webglcontextlost',
      this.onContextLostBound
    );
    this.canvas.removeEventListener(
      'webglcontextrestored',
      this.onContextRestoredBound
    );
    this.renderer.dispose();
  }
}
