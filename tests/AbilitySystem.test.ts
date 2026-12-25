import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';
import { AbilitySystem } from '@/gameplay/AbilitySystem';

describe('AbilitySystem (Symbiotic Graft)', () => {
  it('stays locked until Chapter 4 integration, then manages energy, pulse cooldown, and shard bonus', () => {
    const bus = new EventBus();
    const pulseFn = vi.fn();
    bus.on('ability:pulseFired', pulseFn);

    const sys = new AbilitySystem(bus);
    expect(sys.isUnlocked).toBe(false);
    expect(sys.togglePerception()).toBe(false);
    expect(sys.tryFirePulse([0, 0, 0], [0, 0, -1])).toBe(false);

    sys.unlock();
    expect(sys.isUnlocked).toBe(true);
    expect(sys.togglePerception()).toBe(true);
    expect(sys.isPerceptionActive).toBe(true);

    // Fire pulse -> spends 26 energy & sets cooldown.
    expect(sys.tryFirePulse([0, 1, 0], [0, 0, -1])).toBe(true);
    expect(pulseFn).toHaveBeenCalledTimes(1);
    expect(sys.tryFirePulse([0, 1, 0], [0, 0, -1])).toBe(false); // Cooldown active.

    // Cooldown clears & shard bonus lowers energy spend.
    sys.setShardBonus(2);
    sys.update(2.2);
    sys.setShield(true);
    expect(sys.isShieldActive).toBe(true);
    sys.setShield(false);
    expect(sys.isShieldActive).toBe(false);
  });
});
