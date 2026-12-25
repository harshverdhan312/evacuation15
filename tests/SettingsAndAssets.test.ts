import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';
import { QUALITY_PRESETS, Settings } from '@/core/Settings';
import { AssetManager } from '@/engine/AssetManager';

describe('Settings', () => {
  it('propagates quality changes and clamps resolution scale', () => {
    const bus = new EventBus();
    const listener = vi.fn();
    bus.on('settings:qualityChanged', listener);

    const settings = new Settings(bus, 'medium');
    expect(settings.current.quality).toBe('medium');

    settings.setQuality('low', 0.2);
    expect(settings.current.quality).toBe('low');
    expect(settings.current.resolutionScale).toBe(0.6);
    expect(listener).toHaveBeenCalledWith({
      preset: 'low',
      resolutionScale: 0.6,
    });

    settings.setQuality('high');
    expect(settings.current.resolutionScale).toBe(
      QUALITY_PRESETS.high.resolutionScale
    );
  });
});

describe('AssetManager', () => {
  it('disposes tracked resources per scope exactly once', () => {
    const manager = new AssetManager();
    const geomDispose = vi.fn();
    const matDispose = vi.fn();

    manager.track('cell_a', { dispose: geomDispose } as never);
    manager.track('cell_a', { dispose: matDispose } as never);
    expect(manager.getStats().trackedResources).toBe(2);

    const disposed = manager.disposeScope('cell_a');
    expect(disposed).toBe(2);
    expect(geomDispose).toHaveBeenCalledTimes(1);
    expect(matDispose).toHaveBeenCalledTimes(1);
    expect(manager.getStats().activeScopes).toBe(0);
    expect(manager.disposeScope('cell_a')).toBe(0);
  });
});
