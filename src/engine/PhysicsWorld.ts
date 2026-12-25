import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Disposable, SurfaceType } from '@/core/Types';

/**
 * Collision layer bitmasks matching docs/TECHNICAL_ARCHITECTURE.md.
 */
export const CollisionLayer = {
  WORLD_STATIC: 1 << 0,
  PLAYER: 1 << 1,
  DYNAMIC_PROP: 1 << 2,
  INTERACTABLE: 1 << 3,
  TRIGGER: 1 << 4,
  NPC: 1 << 5,
} as const;

export function makeCollisionGroups(
  membership: number,
  filter: number
): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export const STATIC_WORLD_GROUPS = makeCollisionGroups(
  CollisionLayer.WORLD_STATIC,
  CollisionLayer.PLAYER |
    CollisionLayer.DYNAMIC_PROP |
    CollisionLayer.NPC |
    CollisionLayer.INTERACTABLE
);

export const PLAYER_GROUPS = makeCollisionGroups(
  CollisionLayer.PLAYER,
  CollisionLayer.WORLD_STATIC |
    CollisionLayer.DYNAMIC_PROP |
    CollisionLayer.TRIGGER |
    CollisionLayer.NPC
);

export const PLAYER_MOVEMENT_FILTER = makeCollisionGroups(
  CollisionLayer.PLAYER,
  CollisionLayer.WORLD_STATIC |
    CollisionLayer.DYNAMIC_PROP |
    CollisionLayer.NPC
);

export const INTERACTABLE_RAY_FILTER = makeCollisionGroups(
  CollisionLayer.INTERACTABLE,
  CollisionLayer.INTERACTABLE
);

export const INTERACTABLE_SENSOR_GROUPS = makeCollisionGroups(
  CollisionLayer.INTERACTABLE,
  CollisionLayer.INTERACTABLE
);

export interface StaticBoxParams {
  center: { x: number; y: number; z: number };
  halfExtents: { x: number; y: number; z: number };
  rotationEuler?: { x: number; y: number; z: number };
  surface?: SurfaceType;
  collisionGroups?: number;
  sensor?: boolean;
}

/**
 * Thin, deterministic wrapper over @dimforge/rapier3d-compat.
 * Keeps surface metadata mapped by collider handle and supports optional
 * debug wireframe geometry for DevTools inspection.
 */
export class PhysicsWorld implements Disposable {
  private static initPromise: Promise<void> | null = null;

  readonly world: RAPIER.World;
  private readonly surfaces = new Map<number, SurfaceType>();
  private readonly bodiesByScope = new Map<string, Set<RAPIER.RigidBody>>();
  private readonly bodyScopeByHandle = new Map<number, string>();
  private readonly removedHandles = new Set<number>();
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempEuler = new THREE.Euler();

  private debugLines: THREE.LineSegments | null = null;
  private currentTimestep: number;
  private poisoned = false;

  static ensureInitialized(): Promise<void> {
    if (!PhysicsWorld.initPromise) {
      PhysicsWorld.initPromise = RAPIER.init();
    }
    return PhysicsWorld.initPromise;
  }

  constructor(gravityY = -20.0, fixedDt = 1 / 60) {
    this.world = new RAPIER.World({ x: 0, y: gravityY, z: 0 });
    this.currentTimestep = fixedDt;
    this.world.timestep = fixedDt;
  }

  step(fixedDt: number): void {
    if (this.poisoned) return;
    try {
      if (this.currentTimestep !== fixedDt) {
        this.currentTimestep = fixedDt;
        this.world.timestep = fixedDt;
      }
      this.world.step();
    } catch (err) {
      this.poisoned = true;
      console.error('[PhysicsWorld] WASM step error; halting physics safely:', err);
    }
  }

  addStaticBox(scope: string, params: StaticBoxParams): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(
      params.center.x,
      params.center.y,
      params.center.z
    );
    if (params.rotationEuler) {
      this.tempEuler.set(
        params.rotationEuler.x,
        params.rotationEuler.y,
        params.rotationEuler.z,
        'XYZ'
      );
      this.tempQuat.setFromEuler(this.tempEuler);
      bodyDesc.setRotation({
        x: this.tempQuat.x,
        y: this.tempQuat.y,
        z: this.tempQuat.z,
        w: this.tempQuat.w,
      });
    }

    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(
      params.halfExtents.x,
      params.halfExtents.y,
      params.halfExtents.z
    )
      .setFriction(0.0)
      .setRestitution(0.0)
      .setSensor(Boolean(params.sensor))
      .setCollisionGroups(params.collisionGroups ?? STATIC_WORLD_GROUPS);

    const collider = this.world.createCollider(colDesc, body);
    if (!params.sensor) {
      this.surfaces.set(collider.handle, params.surface ?? 'concrete');
    }
    this.trackBody(scope, body);
    return collider;
  }

  castRayInteractable(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxDistance: number
  ): { colliderHandle: number; toi: number } | null {
    if (this.poisoned) return null;
    const ray = new RAPIER.Ray(origin, direction);
    const hit = this.world.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      INTERACTABLE_RAY_FILTER
    );
    if (!hit) return null;
    return { colliderHandle: hit.collider.handle, toi: hit.timeOfImpact };
  }

  /**
   * Checks unobstructed line of sight against solid WORLD_STATIC geometry
   * (pillars, walls, vehicles, barriers) for fair stealth detection.
   */
  hasLineOfSight(
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number }
  ): boolean {
    if (this.poisoned) return true;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= 0.15) return true;
    const ray = new RAPIER.Ray(from, {
      x: dx / dist,
      y: dy / dist,
      z: dz / dist,
    });
    const filter = makeCollisionGroups(
      CollisionLayer.WORLD_STATIC,
      CollisionLayer.WORLD_STATIC
    );
    const hit = this.world.castRay(ray, dist - 0.12, true, undefined, filter);
    return hit === null;
  }

  removeBody(body: RAPIER.RigidBody): void {
    if (this.poisoned) return;
    const handle = body.handle;
    if (this.removedHandles.has(handle)) return;
    this.removedHandles.add(handle);

    const scope = this.bodyScopeByHandle.get(handle);
    if (scope) {
      this.bodiesByScope.get(scope)?.delete(body);
      this.bodyScopeByHandle.delete(handle);
    }

    const count = body.numColliders();
    for (let i = 0; i < count; i++) {
      this.surfaces.delete(body.collider(i).handle);
    }
    this.world.removeRigidBody(body);
  }

  setBodyTransform(
    body: RAPIER.RigidBody,
    pos: { x: number; y: number; z: number },
    euler?: { x: number; y: number; z: number }
  ): void {
    body.setTranslation(pos, true);
    if (euler) {
      this.tempEuler.set(euler.x, euler.y, euler.z, 'XYZ');
      this.tempQuat.setFromEuler(this.tempEuler);
      body.setRotation(
        {
          x: this.tempQuat.x,
          y: this.tempQuat.y,
          z: this.tempQuat.z,
          w: this.tempQuat.w,
        },
        true
      );
    }
  }

  createKinematicCapsuleBody(
    position: { x: number; y: number; z: number },
    halfHeight: number,
    radius: number,
    collisionGroups: number
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      position.x,
      position.y,
      position.z
    );
    const body = this.world.createRigidBody(bodyDesc);
    this.removedHandles.delete(body.handle);
    const colDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius)
      .setFriction(0.0)
      .setRestitution(0.0)
      .setCollisionGroups(collisionGroups);
    const collider = this.world.createCollider(colDesc, body);
    return { body, collider };
  }

  createCharacterController(offset = 0.02): RAPIER.KinematicCharacterController {
    return this.world.createCharacterController(offset);
  }

  removeCharacterController(
    controller: RAPIER.KinematicCharacterController
  ): void {
    this.world.removeCharacterController(controller);
  }

  castRayDown(
    origin: { x: number; y: number; z: number },
    maxDistance: number,
    excludeCollider?: RAPIER.Collider
  ): { toi: number; surface: SurfaceType } | null {
    if (this.poisoned) return null;
    const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      PLAYER_MOVEMENT_FILTER,
      excludeCollider
    );
    if (!hit) return null;
    const surface = this.surfaces.get(hit.collider.handle) ?? 'concrete';
    return { toi: hit.timeOfImpact, surface };
  }

  /**
   * Checks upward clearance using a capsule shapecast so crouching players
   * cannot uncrouch through low ceilings, vents, or desks.
   */
  hasUpwardClearance(
    center: { x: number; y: number; z: number },
    halfHeight: number,
    radius: number,
    travelUp: number,
    excludeCollider: RAPIER.Collider
  ): boolean {
    if (this.poisoned || travelUp <= 0) return true;
    const shape = new RAPIER.Capsule(halfHeight, Math.max(0.05, radius - 0.03));
    const hit = this.world.castShape(
      center,
      { x: 0, y: 0, z: 0, w: 1 },
      { x: 0, y: 1, z: 0 },
      shape,
      0.01,
      travelUp,
      true,
      undefined,
      PLAYER_MOVEMENT_FILTER,
      excludeCollider
    );
    return hit === null;
  }

  getSurface(colliderHandle: number): SurfaceType {
    return this.surfaces.get(colliderHandle) ?? 'concrete';
  }

  disposeScope(scope: string): void {
    const bodies = this.bodiesByScope.get(scope);
    if (!bodies) return;
    for (const body of Array.from(bodies)) {
      this.removeBody(body);
    }
    this.bodiesByScope.delete(scope);
  }

  /**
   * Updates or creates a Three.js wireframe visualization of all Rapier colliders.
   */
  syncDebugWireframe(scene: THREE.Scene, visible: boolean): void {
    if (!visible) {
      if (this.debugLines) {
        this.debugLines.visible = false;
      }
      return;
    }

    const buffers = this.world.debugRender();
    if (!this.debugLines) {
      const geom = new THREE.BufferGeometry();
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
      });
      this.debugLines = new THREE.LineSegments(geom, mat);
      this.debugLines.frustumCulled = false;
      scene.add(this.debugLines);
    }

    this.debugLines.visible = true;
    const geom = this.debugLines.geometry;
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(buffers.vertices, 3)
    );
    geom.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 4));
  }

  private trackBody(scope: string, body: RAPIER.RigidBody): void {
    this.removedHandles.delete(body.handle);
    let bucket = this.bodiesByScope.get(scope);
    if (!bucket) {
      bucket = new Set();
      this.bodiesByScope.set(scope, bucket);
    }
    bucket.add(body);
    this.bodyScopeByHandle.set(body.handle, scope);
  }

  dispose(): void {
    if (this.debugLines) {
      this.debugLines.removeFromParent();
      this.debugLines.geometry.dispose();
      (this.debugLines.material as THREE.Material).dispose();
      this.debugLines = null;
    }
    this.surfaces.clear();
    this.bodiesByScope.clear();
    this.bodyScopeByHandle.clear();
    this.removedHandles.clear();
    if (!this.poisoned) {
      try {
        this.world.free();
      } catch {
        // Ignore teardown errors if WASM state was already invalidated.
      }
    }
  }
}
