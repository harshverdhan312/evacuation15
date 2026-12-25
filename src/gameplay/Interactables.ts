import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { InteractableEntity } from './InteractionSystem';
import {
  INTERACTABLE_SENSOR_GROUPS,
  STATIC_WORLD_GROUPS,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';

export interface CollectibleOptions {
  id: string;
  mesh: THREE.Object3D;
  sensorPos: { x: number; y: number; z: number };
  halfExtents: { x: number; y: number; z: number };
  scope: string;
  physics: PhysicsWorld;
  promptText: string;
  isGateOpen?: () => boolean;
  onCollect: () => void;
  maxDistance?: number;
}

export class CollectibleInteractable implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance: number;

  private readonly mesh: THREE.Object3D;
  private readonly promptText: string;
  private readonly isGateOpen: () => boolean;
  private readonly onCollect: () => void;
  private collected = false;

  constructor(opts: CollectibleOptions) {
    this.id = opts.id;
    this.mesh = opts.mesh;
    this.promptText = opts.promptText;
    this.isGateOpen = opts.isGateOpen ?? (() => true);
    this.onCollect = opts.onCollect;
    this.maxDistance = opts.maxDistance ?? 2.35;

    const collider = opts.physics.addStaticBox(opts.scope, {
      center: opts.sensorPos,
      halfExtents: opts.halfExtents,
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = collider.handle;
  }

  isEnabled(): boolean {
    return !this.collected && this.isGateOpen();
  }

  canInteract(): boolean {
    return this.isEnabled();
  }

  getPromptText(): string {
    return this.promptText;
  }

  onInteract(): void {
    if (!this.isEnabled()) return;
    this.collected = true;
    this.mesh.visible = false;
    this.onCollect();
  }

  getState(): Record<string, boolean> {
    return { collected: this.collected };
  }

  applyState(state: Record<string, boolean | number>): void {
    this.collected = Boolean(state.collected);
    this.mesh.visible = !this.collected;
  }

  reset(): void {
    this.collected = false;
    this.mesh.visible = true;
  }
}

export interface SlidingDrawerOptions {
  id: string;
  group: THREE.Object3D;
  closedPos: THREE.Vector3;
  slideDelta: THREE.Vector3;
  halfExtents: { x: number; y: number; z: number };
  scope: string;
  physics: PhysicsWorld;
  openLabel: string;
  closeLabel: string;
  onToggle?: (open: boolean) => void;
}

export class SlidingDrawerInteractable implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 2.35;

  private readonly group: THREE.Object3D;
  private readonly closedPos: THREE.Vector3;
  private readonly slideDelta: THREE.Vector3;
  private readonly sensorBody: RAPIER.RigidBody;
  private readonly openLabel: string;
  private readonly closeLabel: string;
  private readonly physics: PhysicsWorld;
  private readonly onToggle?: (open: boolean) => void;

  private open = false;
  private progress = 0;

  constructor(opts: SlidingDrawerOptions) {
    this.id = opts.id;
    this.group = opts.group;
    this.closedPos = opts.closedPos.clone();
    this.slideDelta = opts.slideDelta.clone();
    this.openLabel = opts.openLabel;
    this.closeLabel = opts.closeLabel;
    this.physics = opts.physics;
    this.onToggle = opts.onToggle;

    const collider = opts.physics.addStaticBox(opts.scope, {
      center: {
        x: opts.closedPos.x,
        y: opts.closedPos.y,
        z: opts.closedPos.z,
      },
      halfExtents: opts.halfExtents,
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = collider.handle;
    const parent = collider.parent();
    if (!parent) throw new Error(`Drawer ${opts.id} missing parent body`);
    this.sensorBody = parent;
  }

  get isOpen(): boolean {
    return this.open;
  }

  get isAccessibleForLoot(): boolean {
    return this.open && this.progress > 0.6;
  }

  isEnabled(): boolean {
    return true;
  }

  canInteract(): boolean {
    return true;
  }

  getPromptText(): string {
    return this.open ? this.closeLabel : this.openLabel;
  }

  onInteract(): void {
    this.open = !this.open;
    this.onToggle?.(this.open);
  }

  update(dt: number): void {
    const target = this.open ? 1 : 0;
    if (this.progress === target) return;
    const speed = 3.2;
    this.progress =
      this.progress < target
        ? Math.min(target, this.progress + dt * speed)
        : Math.max(target, this.progress - dt * speed);

    // Smoothstep easing.
    const t = this.progress * this.progress * (3 - 2 * this.progress);
    const nx = this.closedPos.x + this.slideDelta.x * t;
    const ny = this.closedPos.y + this.slideDelta.y * t;
    const nz = this.closedPos.z + this.slideDelta.z * t;
    this.group.position.set(nx, ny, nz);
    this.physics.setBodyTransform(this.sensorBody, { x: nx, y: ny, z: nz });
  }

  getState(): Record<string, boolean> {
    return { open: this.open };
  }

  applyState(state: Record<string, boolean | number>): void {
    this.open = Boolean(state.open);
    this.progress = this.open ? 1 : 0;
    const nx = this.closedPos.x + this.slideDelta.x * this.progress;
    const ny = this.closedPos.y + this.slideDelta.y * this.progress;
    const nz = this.closedPos.z + this.slideDelta.z * this.progress;
    this.group.position.set(nx, ny, nz);
    this.physics.setBodyTransform(this.sensorBody, { x: nx, y: ny, z: nz });
  }

  reset(): void {
    this.applyState({ open: false });
  }
}

export interface HingedDoorOptions {
  id: string;
  pivot: THREE.Object3D;
  doorWidth: number;
  doorHeight: number;
  doorThickness: number;
  openAngleRad: number;
  scope: string;
  physics: PhysicsWorld;
  initiallyLocked: boolean;
  openLabel: string;
  closeLabel: string;
  unlockLabel: string;
  lockedLabel: string;
  hasKey: () => boolean;
  onLockedAttempt: () => void;
  onUnlocked?: () => void;
}

export class HingedDoorInteractable implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 2.55;

  private readonly pivot: THREE.Object3D;
  private readonly doorWidth: number;
  private readonly openAngleRad: number;
  private readonly physics: PhysicsWorld;
  private readonly solidBody: RAPIER.RigidBody;
  private readonly sensorBody: RAPIER.RigidBody;
  private readonly initiallyLocked: boolean;
  private readonly openLabel: string;
  private readonly closeLabel: string;
  private readonly unlockLabel: string;
  private readonly lockedLabel: string;
  private readonly hasKey: () => boolean;
  private readonly onLockedAttempt: () => void;
  private readonly onUnlocked?: () => void;

  private locked: boolean;
  private open = false;
  private angle = 0;
  private jiggleTimer = 0;

  constructor(opts: HingedDoorOptions) {
    this.id = opts.id;
    this.pivot = opts.pivot;
    this.doorWidth = opts.doorWidth;
    this.openAngleRad = opts.openAngleRad;
    this.physics = opts.physics;
    this.initiallyLocked = opts.initiallyLocked;
    this.locked = opts.initiallyLocked;
    this.openLabel = opts.openLabel;
    this.closeLabel = opts.closeLabel;
    this.unlockLabel = opts.unlockLabel;
    this.lockedLabel = opts.lockedLabel;
    this.hasKey = opts.hasKey;
    this.onLockedAttempt = opts.onLockedAttempt;
    this.onUnlocked = opts.onUnlocked;

    const solidCol = opts.physics.addStaticBox(opts.scope, {
      center: this.computeDoorCenter(0),
      halfExtents: {
        x: opts.doorWidth * 0.5,
        y: opts.doorHeight * 0.5,
        z: opts.doorThickness * 0.5,
      },
      surface: 'metal_grate',
      collisionGroups: STATIC_WORLD_GROUPS,
    });
    const solidParent = solidCol.parent();
    if (!solidParent) throw new Error(`Door ${opts.id} missing solid body`);
    this.solidBody = solidParent;

    const sensorCol = opts.physics.addStaticBox(opts.scope, {
      center: this.computeDoorCenter(0),
      halfExtents: {
        x: opts.doorWidth * 0.52,
        y: opts.doorHeight * 0.5,
        z: opts.doorThickness * 1.4,
      },
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    const sensorParent = sensorCol.parent();
    if (!sensorParent) throw new Error(`Door ${opts.id} missing sensor body`);
    this.sensorBody = sensorParent;
    this.colliderHandle = sensorCol.handle;
  }

  isEnabled(): boolean {
    return true;
  }

  canInteract(): boolean {
    return !this.locked || this.hasKey();
  }

  getPromptText(): string {
    if (this.locked) {
      return this.hasKey() ? this.unlockLabel : this.lockedLabel;
    }
    return this.open ? this.closeLabel : this.openLabel;
  }

  onInteract(): void {
    if (this.locked) {
      if (this.hasKey()) {
        this.locked = false;
        this.open = true;
        this.onUnlocked?.();
      } else {
        this.jiggleTimer = 0.24;
        this.onLockedAttempt();
      }
      return;
    }
    this.open = !this.open;
  }

  update(dt: number): void {
    const target = this.open ? this.openAngleRad : 0;
    if (Math.abs(this.angle - target) > 0.002) {
      const rate = 4.6;
      this.angle = THREE.MathUtils.lerp(
        this.angle,
        target,
        Math.min(1, dt * rate)
      );
      this.syncTransform(this.angle);
    } else if (this.jiggleTimer > 0) {
      this.jiggleTimer = Math.max(0, this.jiggleTimer - dt);
      const rattle = Math.sin(this.jiggleTimer * 52) * 0.035;
      this.pivot.rotation.y = rattle;
    } else if (this.pivot.rotation.y !== this.angle) {
      this.pivot.rotation.y = this.angle;
    }
  }

  getState(): Record<string, boolean> {
    return { locked: this.locked, open: this.open };
  }

  applyState(state: Record<string, boolean | number>): void {
    this.locked = Boolean(state.locked);
    this.open = Boolean(state.open);
    this.angle = this.open ? this.openAngleRad : 0;
    this.jiggleTimer = 0;
    this.syncTransform(this.angle);
  }

  reset(): void {
    this.applyState({ locked: this.initiallyLocked, open: false });
  }

  private computeDoorCenter(angleRad: number): { x: number; y: number; z: number } {
    const p = this.pivot.position;
    const half = this.doorWidth * 0.5;
    return {
      x: p.x + Math.cos(angleRad) * half,
      y: p.y,
      z: p.z - Math.sin(angleRad) * half,
    };
  }

  private syncTransform(angleRad: number): void {
    this.pivot.rotation.y = angleRad;
    const center = this.computeDoorCenter(angleRad);
    const euler = { x: 0, y: angleRad, z: 0 };
    this.physics.setBodyTransform(this.solidBody, center, euler);
    this.physics.setBodyTransform(this.sensorBody, center, euler);
  }
}

export interface ReadableNoteOptions {
  id: string;
  sensorPos: { x: number; y: number; z: number };
  halfExtents: { x: number; y: number; z: number };
  scope: string;
  physics: PhysicsWorld;
  promptText: string;
  onRead: () => void;
}

export class ReadableNoteInteractable implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 2.35;

  private readonly promptText: string;
  private readonly onRead: () => void;

  constructor(opts: ReadableNoteOptions) {
    this.id = opts.id;
    this.promptText = opts.promptText;
    this.onRead = opts.onRead;

    const collider = opts.physics.addStaticBox(opts.scope, {
      center: opts.sensorPos,
      halfExtents: opts.halfExtents,
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = collider.handle;
  }

  isEnabled(): boolean {
    return true;
  }

  canInteract(): boolean {
    return true;
  }

  getPromptText(): string {
    return this.promptText;
  }

  onInteract(): void {
    this.onRead();
  }
}
