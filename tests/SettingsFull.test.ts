import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';
import { Settings, getUnlockedChapter, unlockChapter } from '@/core/Settings';

describe('Settings full controls & audio', () => {
  it('clamps volume channels, sensitivity, FOV, and emits settings:updated', () => {
    const bus = new EventBus();
    const updated = vi.fn();
    bus.on('settings:updated', updated);

    const settings = new Settings(bus, 'medium');
    settings.setVolume('master', 1.8);
    settings.setVolume('voice', -0.4);
    settings.setBrightness(2.5);
    settings.setMouseSensitivity(5.0);
    settings.setFov(120);
    settings.setSubtitles(false);
    settings.setInvertY(true);
    settings.setToggleSprint(true);
    settings.setToggleCrouch(false);
    settings.setReducedMotion(true);

    expect(settings.current.masterVolume).toBe(1);
    expect(settings.current.voiceVolume).toBe(0);
    expect(settings.current.brightness).toBe(1.8);
    expect(settings.current.mouseSensitivity).toBe(3.0);
    expect(settings.current.fov).toBe(80);
    expect(settings.current.subtitles).toBe(false);
    expect(settings.current.invertY).toBe(true);
    expect(settings.current.toggleSprint).toBe(true);
    expect(settings.current.toggleCrouch).toBe(false);
    expect(settings.current.reducedMotion).toBe(true);
    expect(updated).toHaveBeenCalled();
  });

  it('defaults unlocked chapter to 1 and clamps chapter unlocks to 1..6', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };
    try {
      expect(getUnlockedChapter()).toBe(1);
      expect(unlockChapter(99)).toBe(6);
      expect(unlockChapter(0)).toBe(6); // Never downgrades earned progress
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
