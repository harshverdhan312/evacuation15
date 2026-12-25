import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';
import { Settings } from '@/core/Settings';

describe('Settings full controls & audio', () => {
  it('clamps volume channels, sensitivity, FOV, and emits settings:updated', () => {
    const bus = new EventBus();
    const updated = vi.fn();
    bus.on('settings:updated', updated);

    const settings = new Settings(bus, 'medium');
    settings.setVolume('master', 1.8);
    settings.setVolume('voice', -0.4);
    settings.setMouseSensitivity(5.0);
    settings.setFov(120);
    settings.setSubtitles(false);
    settings.setInvertY(true);
    settings.setToggleSprint(true);
    settings.setToggleCrouch(false);
    settings.setReducedMotion(true);

    expect(settings.current.masterVolume).toBe(1);
    expect(settings.current.voiceVolume).toBe(0);
    expect(settings.current.mouseSensitivity).toBe(3.0);
    expect(settings.current.fov).toBe(80);
    expect(settings.current.subtitles).toBe(false);
    expect(settings.current.invertY).toBe(true);
    expect(settings.current.toggleSprint).toBe(true);
    expect(settings.current.toggleCrouch).toBe(false);
    expect(settings.current.reducedMotion).toBe(true);
    expect(updated).toHaveBeenCalled();
  });
});
