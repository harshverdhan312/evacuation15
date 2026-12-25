export type AppState =
  | 'BOOT'
  | 'MENU'
  | 'LOADING'
  | 'PLAYING'
  | 'PAUSED'
  | 'CUTSCENE'
  | 'CONTEXT_LOST'
  | 'ERROR';

export type QualityPreset = 'low' | 'medium' | 'high';

export interface QualityPresetConfig {
  readonly id: QualityPreset;
  readonly label: string;
  readonly resolutionScale: number;
  readonly maxDpr: number;
  readonly antialias: boolean;
  readonly shadowsEnabled: boolean;
  readonly shadowMapSize: number;
  readonly dynamicStrobeLights: boolean;
  readonly particleDensity: number;
  readonly anisotropy: number;
}

export interface GameSettingsData {
  quality: QualityPreset;
  resolutionScale: number;
  fov: number;
  reducedMotion: boolean;
  masterVolume: number;
  musicVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  subtitles: boolean;
  mouseSensitivity: number;
  invertY: boolean;
  toggleSprint: boolean;
  toggleCrouch: boolean;
}

export interface CapabilityReport {
  webgl2: boolean;
  wasm: boolean;
  indexedDb: boolean;
  rendererName: string;
  isSoftwareRenderer: boolean;
  recommendedPreset: QualityPreset;
  maxTextureSize: number;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
}

export type SurfaceType =
  | 'concrete'
  | 'wood'
  | 'tile'
  | 'carpet'
  | 'metal_grate'
  | 'asphalt'
  | 'water';

export interface PlayerTelemetry {
  position: [number, number, number];
  speed: number;
  grounded: boolean;
  crouched: boolean;
  sprinting: boolean;
  stamina: number;
  surface: SurfaceType;
  pointerLocked: boolean;
  colliderDebug: boolean;
}

export interface TelemetrySnapshot {
  fps: number;
  frameTimeMs: number;
  frameTimeP95Ms: number;
  updateTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  jsHeapMb: number | null;
  pixelRatio: number;
  renderWidth: number;
  renderHeight: number;
  appState: AppState;
  quality: QualityPreset;
  player?: PlayerTelemetry;
}

export interface Disposable {
  dispose(): void;
}
