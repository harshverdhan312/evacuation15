import { describe, expect, it, vi } from 'vitest';
import {
  FIXED_DT,
  GameLoop,
  MAX_DELTA_SEC,
  MAX_SUBSTEPS,
  clampDelta,
} from '@/core/GameLoop';

describe('GameLoop', () => {
  it('clamps invalid, negative, and huge delta values safely', () => {
    expect(clampDelta(-1)).toBe(0);
    expect(clampDelta(Number.NaN)).toBe(0);
    expect(clampDelta(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampDelta(10)).toBe(MAX_DELTA_SEC);
    expect(clampDelta(0.016)).toBeCloseTo(0.016);
  });

  it('runs fixed updates deterministically and caps substeps to avoid spiral-of-death', () => {
    const onFixedUpdate = vi.fn();
    const onUpdate = vi.fn();
    const loop = new GameLoop({
      onFixedUpdate,
      onUpdate,
      onRender: vi.fn(),
    });

    const singleSteps = loop.stepManual(FIXED_DT);
    expect(singleSteps).toBe(1);
    expect(onFixedUpdate).toHaveBeenCalledTimes(1);
    expect(onFixedUpdate).toHaveBeenCalledWith(FIXED_DT);
    expect(onUpdate).toHaveBeenCalledWith(FIXED_DT);

    // Huge 5-second hitch is clamped to 0.05s (3 steps max @ 1/60s).
    onFixedUpdate.mockClear();
    const hitchSteps = loop.stepManual(5.0);
    expect(hitchSteps).toBeLessThanOrEqual(MAX_SUBSTEPS);
    expect(onFixedUpdate).toHaveBeenCalledTimes(hitchSteps);
  });

  it('skips updates while paused', () => {
    const onFixedUpdate = vi.fn();
    const onUpdate = vi.fn();
    const loop = new GameLoop({
      onFixedUpdate,
      onUpdate,
      onRender: vi.fn(),
    });

    loop.setPaused(true);
    expect(loop.stepManual(0.032)).toBe(0);
    expect(onFixedUpdate).not.toHaveBeenCalled();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
