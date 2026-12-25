import type { EventBus } from './EventBus';
import type {
  GameSettingsData,
  QualityPreset,
  QualityPresetConfig,
} from './Types';

export const QUALITY_PRESETS: Record<QualityPreset, QualityPresetConfig> = {
  low: {
    id: 'low',
    label: 'Low (30 FPS Laptop)',
    resolutionScale: 0.85,
    maxDpr: 1.0,
    antialias: false,
    shadowsEnabled: false,
    shadowMapSize: 1024,
    dynamicStrobeLights: false,
    particleDensity: 0.4,
    anisotropy: 1,
  },
  medium: {
    id: 'medium',
    label: 'Medium (60 FPS)',
    resolutionScale: 1.0,
    maxDpr: 1.25,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    dynamicStrobeLights: true,
    particleDensity: 0.75,
    anisotropy: 4,
  },
  high: {
    id: 'high',
    label: 'High (Desktop)',
    resolutionScale: 1.0,
    maxDpr: 1.75,
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    dynamicStrobeLights: true,
    particleDensity: 1.0,
    anisotropy: 8,
  },
};

const BOOT_STORAGE_KEY = 'evac15.boot_settings.v1';
const UNLOCK_STORAGE_KEY = 'evac15.unlocked_chapter.v1';

export function getUnlockedChapter(): number {
  try {
    const raw = window.localStorage.getItem(UNLOCK_STORAGE_KEY);
    const num = raw ? parseInt(raw, 10) : 1;
    if (!Number.isFinite(num)) return 1;
    return Math.max(1, Math.min(6, num));
  } catch {
    return 1;
  }
}

export function unlockChapter(chapterNum: number): number {
  const target = Math.max(1, Math.min(6, Math.floor(chapterNum)));
  const current = getUnlockedChapter();
  const next = Math.max(current, target);
  try {
    window.localStorage.setItem(UNLOCK_STORAGE_KEY, String(next));
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
  return next;
}

export function createDefaultSettings(
  recommendedPreset: QualityPreset = 'medium'
): GameSettingsData {
  return {
    quality: recommendedPreset,
    resolutionScale: QUALITY_PRESETS[recommendedPreset].resolutionScale,
    brightness: 1.32,
    fov: 65,
    reducedMotion: false,
    masterVolume: 0.85,
    musicVolume: 0.75,
    ambienceVolume: 0.9,
    sfxVolume: 0.9,
    voiceVolume: 1.0,
    subtitles: true,
    mouseSensitivity: 1.0,
    invertY: false,
    toggleSprint: false,
    toggleCrouch: true,
  };
}

function isValidPreset(value: unknown): value is QualityPreset {
  return value === 'low' || value === 'medium' || value === 'high';
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export class Settings {
  private data: GameSettingsData;
  private readonly bus: EventBus;

  constructor(bus: EventBus, recommendedPreset: QualityPreset = 'medium') {
    this.bus = bus;
    this.data = this.loadBootHints(recommendedPreset);
  }

  get current(): Readonly<GameSettingsData> {
    return this.data;
  }

  get presetConfig(): QualityPresetConfig {
    return QUALITY_PRESETS[this.data.quality];
  }

  setQuality(preset: QualityPreset, resolutionScale?: number): void {
    const nextScale = clamp(
      resolutionScale ?? QUALITY_PRESETS[preset].resolutionScale,
      0.6,
      1.0
    );
    if (
      this.data.quality === preset &&
      this.data.resolutionScale === nextScale
    ) {
      return;
    }
    this.data = {
      ...this.data,
      quality: preset,
      resolutionScale: nextScale,
    };
    this.saveBootHints();
    this.bus.emit('settings:qualityChanged', {
      preset,
      resolutionScale: nextScale,
    });
  }

  setResolutionScale(scale: number): void {
    const clamped = clamp(scale, 0.6, 1.0);
    if (this.data.resolutionScale === clamped) return;
    this.data = { ...this.data, resolutionScale: clamped };
    this.saveBootHints();
    this.bus.emit('settings:qualityChanged', {
      preset: this.data.quality,
      resolutionScale: clamped,
    });
  }

  setBrightness(brightness: number): void {
    const clamped = clamp(brightness, 0.8, 1.8);
    if (this.data.brightness === clamped) return;
    this.data = { ...this.data, brightness: clamped };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setFov(fov: number): void {
    this.data = { ...this.data, fov: clamp(fov, 55, 80) };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setReducedMotion(enabled: boolean): void {
    if (this.data.reducedMotion === enabled) return;
    this.data = { ...this.data, reducedMotion: enabled };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setToggleCrouch(enabled: boolean): void {
    if (this.data.toggleCrouch === enabled) return;
    this.data = { ...this.data, toggleCrouch: enabled };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setToggleSprint(enabled: boolean): void {
    if (this.data.toggleSprint === enabled) return;
    this.data = { ...this.data, toggleSprint: enabled };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setMouseSensitivity(sensitivity: number): void {
    this.data = { ...this.data, mouseSensitivity: clamp(sensitivity, 0.2, 3.0) };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setInvertY(invert: boolean): void {
    if (this.data.invertY === invert) return;
    this.data = { ...this.data, invertY: invert };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setSubtitles(enabled: boolean): void {
    if (this.data.subtitles === enabled) return;
    this.data = { ...this.data, subtitles: enabled };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  setVolume(
    channel: 'master' | 'music' | 'ambience' | 'sfx' | 'voice',
    value: number
  ): void {
    const v = clamp(value, 0, 1);
    const key = `${channel}Volume` as const;
    if (this.data[key] === v) return;
    this.data = { ...this.data, [key]: v };
    this.saveBootHints();
    this.bus.emit('settings:updated', {});
  }

  resetAllData(): void {
    this.data = createDefaultSettings('medium');
    try {
      window.localStorage.removeItem(BOOT_STORAGE_KEY);
      window.localStorage.removeItem(UNLOCK_STORAGE_KEY);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
    this.bus.emit('settings:qualityChanged', {
      preset: this.data.quality,
      resolutionScale: this.data.resolutionScale,
    });
    this.bus.emit('settings:updated', {});
  }

  private loadBootHints(recommendedPreset: QualityPreset): GameSettingsData {
    const defaults = createDefaultSettings(recommendedPreset);
    try {
      const raw = window.localStorage.getItem(BOOT_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<GameSettingsData>;
      const quality = isValidPreset(parsed.quality)
        ? parsed.quality
        : defaults.quality;
      return {
        ...defaults,
        ...parsed,
        quality,
        resolutionScale: clamp(
          typeof parsed.resolutionScale === 'number'
            ? parsed.resolutionScale
            : QUALITY_PRESETS[quality].resolutionScale,
          0.6,
          1.0
        ),
        brightness: clamp(
          typeof parsed.brightness === 'number'
            ? parsed.brightness
            : defaults.brightness,
          0.8,
          1.8
        ),
        fov: clamp(
          typeof parsed.fov === 'number' ? parsed.fov : defaults.fov,
          55,
          80
        ),
      };
    } catch {
      return defaults;
    }
  }

  private saveBootHints(): void {
    try {
      window.localStorage.setItem(BOOT_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota/privacy mode failures; IndexedDB is primary from M3.
    }
  }
}
