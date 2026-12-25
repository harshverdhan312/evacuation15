import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { EntityStateMap } from '@/core/Types';
import type { InputManager } from '@/engine/InputManager';
import type { PhysicsWorld } from '@/engine/PhysicsWorld';

export interface InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance: number;
  isEnabled(): boolean;
  canInteract(): boolean;
  getPromptText(): string;
  onInteract(): void;
  update?(dt: number): void;
  getState?(): Record<string, boolean | number>;
  applyState?(state: Record<string, boolean | number>): void;
  reset?(): void;
}

const DEFAULT_MAX_DIST = 2.45;
const STICKY_HYSTERESIS_SEC = 0.08;

/**
 * Center-screen raycast interaction dispatcher with sticky focus hysteresis
 * and unified entity-state snapshot hooks for IndexedDB saves.
 */
export class InteractionSystem {
  private readonly bus: EventBus;
  private readonly physics: PhysicsWorld;
  private readonly input: InputManager;

  private readonly byCollider = new Map<number, InteractableEntity>();
  private readonly entities = new Map<string, InteractableEntity>();

  private focused: InteractableEntity | null = null;
  private lastPromptText = '';
  private lastCanInteract = false;
  private graceTimer = 0;

  private readonly forwardVec = new THREE.Vector3();

  constructor(bus: EventBus, physics: PhysicsWorld, input: InputManager) {
    this.bus = bus;
    this.physics = physics;
    this.input = input;
  }

  register(entity: InteractableEntity): void {
    this.entities.set(entity.id, entity);
    this.byCollider.set(entity.colliderHandle, entity);
  }

  unregister(entityId: string): void {
    const existing = this.entities.get(entityId);
    if (!existing) return;
    this.byCollider.delete(existing.colliderHandle);
    this.entities.delete(entityId);
    if (this.focused?.id === entityId) {
      this.clearFocus();
    }
  }

  clear(): void {
    this.entities.clear();
    this.byCollider.clear();
    this.clearFocus();
  }

  update(dt: number, camera: THREE.PerspectiveCamera, allowInteract: boolean): void {
    for (const entity of this.entities.values()) {
      entity.update?.(dt);
    }

    if (!allowInteract) {
      if (this.focused) this.clearFocus();
      return;
    }

    camera.getWorldDirection(this.forwardVec);
    const hit = this.physics.castRayInteractable(
      {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
      },
      {
        x: this.forwardVec.x,
        y: this.forwardVec.y,
        z: this.forwardVec.z,
      },
      DEFAULT_MAX_DIST
    );

    let next: InteractableEntity | null = null;
    if (hit) {
      const candidate = this.byCollider.get(hit.colliderHandle);
      if (
        candidate &&
        candidate.isEnabled() &&
        hit.toi <= candidate.maxDistance
      ) {
        next = candidate;
      }
    }

    if (next) {
      this.graceTimer = STICKY_HYSTERESIS_SEC;
      this.setFocus(next);
    } else if (this.focused) {
      this.graceTimer -= dt;
      if (this.graceTimer <= 0 || !this.focused.isEnabled()) {
        this.clearFocus();
      }
    }

    if (this.focused && this.input.justPressed('interact')) {
      this.focused.onInteract();
      // Refresh prompt text immediately after interaction (e.g., Open -> Close).
      if (this.focused.isEnabled()) {
        this.setFocus(this.focused);
      } else {
        this.clearFocus();
      }
    }
  }

  captureStates(): EntityStateMap {
    const out: EntityStateMap = {};
    for (const entity of this.entities.values()) {
      if (entity.getState) {
        out[entity.id] = entity.getState();
      }
    }
    return out;
  }

  applyStates(states: EntityStateMap): void {
    for (const [id, state] of Object.entries(states)) {
      const entity = this.entities.get(id);
      entity?.applyState?.(state);
    }
    this.clearFocus();
  }

  resetAll(): void {
    for (const entity of this.entities.values()) {
      entity.reset?.();
    }
    this.clearFocus();
  }

  private setFocus(entity: InteractableEntity): void {
    const promptText = entity.getPromptText();
    const canInteract = entity.canInteract();
    if (
      this.focused?.id === entity.id &&
      this.lastPromptText === promptText &&
      this.lastCanInteract === canInteract
    ) {
      return;
    }
    this.focused = entity;
    this.lastPromptText = promptText;
    this.lastCanInteract = canInteract;
    this.bus.emit('interaction:focusChanged', {
      id: entity.id,
      promptText,
      canInteract,
    });
  }

  private clearFocus(): void {
    if (!this.focused) return;
    this.focused = null;
    this.lastPromptText = '';
    this.lastCanInteract = false;
    this.bus.emit('interaction:focusChanged', null);
  }
}
