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
  private readonly unsubSettings: () => void;
  private readonly unsubSimLoss: () => void;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private defaultEnvTexture: THREE.Texture | null = null;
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
    this.renderer.toneMappingExposure = settings.current.brightness;
    this.renderer.shadowMap.enabled = preset.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = true;

    this.buildProceduralSkyEnvironment();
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

    this.unsubSettings = this.bus.on('settings:updated', () => {
      this.renderer.toneMappingExposure = this.settings.current.brightness;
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
    if (this.defaultEnvTexture && !scene.environment) {
      scene.environment = this.defaultEnvTexture;
      scene.environmentIntensity = 0.72;
    }
    if (this.activeCamera !== camera) {
      this.activeCamera = camera;
    }
    this.renderer.render(scene, camera);
  }

  /**
   * Builds a lightweight procedural sky PMREM environment map once at boot so
   * metallic/rough PBR surfaces (cars, wet asphalt, steel, glass) catch vivid
   * sky & horizon bounce reflections with zero runtime GPU overhead.
   */
  private buildProceduralSkyEnvironment(): void {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const envScene = new THREE.Scene();
      const skyGeom = new THREE.SphereGeometry(20, 16, 12);
      const skyMat = new THREE.MeshBasicMaterial({
        side: THREE.BackSide,
        vertexColors: true,
      });
      const pos = skyGeom.attributes.position;
      if (!pos) {
        skyGeom.dispose();
        skyMat.dispose();
        pmrem.dispose();
        return;
      }
      const colors = new Float32Array(pos.count * 3);
      const tmp = new THREE.Color();
      const zenith = new THREE.Color('#8ec8ff');
      const horizon = new THREE.Color('#ffe2b8');
      const ground = new THREE.Color('#4a433d');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 20;
        if (y >= 0) {
          tmp.copy(horizon).lerp(zenith, Math.pow(y, 0.65));
        } else {
          tmp.copy(horizon).lerp(ground, Math.min(1, Math.pow(-y, 0.55) * 1.15));
        }
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }
      skyGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const dome = new THREE.Mesh(skyGeom, skyMat);
      envScene.add(dome);
      // Warm sun disc + cool opposite bounce panel for crisp highlights on cars & steel.
      const sun = new THREE.Mesh(
        new THREE.SphereGeometry(2.2, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#fff3d4' })
      );
      sun.position.set(10, 11, 6);
      envScene.add(sun);

      this.envTarget = pmrem.fromScene(envScene, 0.04);
      this.defaultEnvTexture = this.envTarget.texture;
      skyGeom.dispose();
      skyMat.dispose();
      sun.geometry.dispose();
      (sun.material as THREE.Material).dispose();
      pmrem.dispose();
    } catch {
      // Safe fallback on stripped WebGL2 environments.
    }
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
    this.unsubSettings();
    this.unsubSimLoss();
    this.envTarget?.dispose();
    this.envTarget = null;
    this.defaultEnvTexture = null;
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
