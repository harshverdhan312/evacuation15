import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld } from '@/engine/PhysicsWorld';

describe('PhysicsWorld lifecycle & Rapier safety', () => {
  let physics: PhysicsWorld | null = null;

  beforeAll(async () => {
    await PhysicsWorld.ensureInitialized();
  });

  afterEach(() => {
    physics?.dispose();
    physics = null;
  });

  it('ignores double removeBody and subsequent disposeScope without poisoning WASM', () => {
    const world = new PhysicsWorld(-20, 1 / 60);
    physics = world;
    const scope = 'scene:ch5_transformation';
    const collider = world.addStaticBox(scope, {
      center: { x: 0, y: 2, z: -6 },
      halfExtents: { x: 3, y: 2, z: 0.25 },
      surface: 'metal_grate',
    });
    const body = collider.parent();
    expect(body).not.toBeNull();
    if (!body) throw new Error('Expected parent rigid body');

    // Exact Ch5 sequence: shatterSeal removes body directly, then scene dispose calls disposeScope.
    world.removeBody(body);
    world.removeBody(body);
    world.disposeScope(scope);

    expect(() => world.step(1 / 60)).not.toThrow();
    expect(() => world.step(1 / 120)).not.toThrow();
    expect(
      world.hasLineOfSight({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: -10 })
    ).toBe(true);
  });

  it('handles repeated mount and disposeScope cycles cleanly', () => {
    const world = new PhysicsWorld(-20, 1 / 60);
    physics = world;
    for (let i = 0; i < 4; i++) {
      const scope = 'scene:ch5_transformation';
      const c1 = world.addStaticBox(scope, {
        center: { x: 0, y: 0, z: 0 },
        halfExtents: { x: 5, y: 0.5, z: 5 },
      });
      const c2 = world.addStaticBox(scope, {
        center: { x: 0, y: 2, z: -6 },
        halfExtents: { x: 3, y: 2, z: 0.25 },
      });
      const b1 = c1.parent();
      const b2 = c2.parent();
      expect(b1).not.toBeNull();
      expect(b2).not.toBeNull();
      if (!b2) throw new Error('Expected parent rigid body');
      world.removeBody(b2);
      world.disposeScope(scope);
      expect(() => world.step(1 / 60)).not.toThrow();
    }
  });
});
