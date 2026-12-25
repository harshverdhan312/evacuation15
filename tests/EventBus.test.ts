import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';

describe('EventBus', () => {
  it('delivers typed payloads and supports unsubscribe', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    const unsub = bus.on('app:stateChanged', fn);

    bus.emit('app:stateChanged', { prev: 'BOOT', next: 'LOADING' });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ prev: 'BOOT', next: 'LOADING' });

    unsub();
    bus.emit('app:stateChanged', { prev: 'LOADING', next: 'PLAYING' });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('supports once listeners that fire exactly once', () => {
    const bus = new EventBus();
    const fn = vi.fn();
    bus.once('renderer:contextLost', fn);

    bus.emit('renderer:contextLost', { timestamp: 1 });
    bus.emit('renderer:contextLost', { timestamp: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
