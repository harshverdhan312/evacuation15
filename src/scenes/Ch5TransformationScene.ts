import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import {
  INTERACTABLE_SENSOR_GROUPS,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';
import type { AbilitySystem } from '@/gameplay/AbilitySystem';
import { CollectibleInteractable } from '@/gameplay/Interactables';
import type {
  InteractableEntity,
  InteractionSystem,
} from '@/gameplay/InteractionSystem';
import type { InventorySystem } from '@/gameplay/InventorySystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:ch5_transformation';

export interface Ch5Deps {
  assets: AssetManager;
  physics: PhysicsWorld;
  interaction: InteractionSystem;
  inventory: InventorySystem;
  narrative: NarrativeSystem;
  abilities: AbilitySystem;
  audio: AudioManager;
  bus: EventBus;
  initialPreset: QualityPresetConfig;
  t: (key: string) => string;
  onAutoCheckpoint: (checkpointId: string) => void;
  onPlayerDamage: (amount: number) => void;
  onComplete: () => void;
}

class CoreSocketUse implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 3.2;
  private readonly labelFn: () => string;
  private readonly enabledFn: () => boolean;
  private readonly onUse: () => void;

  constructor(opts: {
    id: string;
    pos: { x: number; y: number; z: number };
    half: { x: number; y: number; z: number };
    physics: PhysicsWorld;
    labelFn: () => string;
    enabledFn?: () => boolean;
    onUse: () => void;
  }) {
    this.id = opts.id;
    this.labelFn = opts.labelFn;
    this.enabledFn = opts.enabledFn ?? (() => true);
    this.onUse = opts.onUse;
    const c = opts.physics.addStaticBox(SCENE_SCOPE, {
      center: opts.pos,
      halfExtents: opts.half,
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = c.handle;
  }

  isEnabled(): boolean { return this.enabledFn(); }
  canInteract(): boolean { return this.isEnabled(); }
  getPromptText(): string { return this.labelFn(); }
  onInteract(): void { this.onUse(); }
}

/**
 * Chapter 5 — The Transformation (2:00 PM, ash twilight railyard & substation).
 * Gradual mastery of all 4 Symbiotic Graft powers:
 *  - [Q] Alien Perception reveals hidden conduits & Remnant Resonance Shard
 *  - [E/RMB] Telekinesis pulls & seats the glowing Power Core
 *  - [R] Energy Pulse shatters Directive barrier & stuns Hunter-Seeker
 *  - [V] Energy Shield blocks exposed catwalk turret bursts
 */
export class Ch5TransformationScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 26];
  readonly spawnYaw = 0;

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: Ch5Deps;
  private readonly keyLight: THREE.DirectionalLight;

  private readonly powerCore: THREE.Mesh;
  private readonly conduitMat: THREE.MeshBasicMaterial;
  private readonly sealBarrier: THREE.Mesh;
  private readonly sealBodyCollider;
  private readonly hunterGroup: THREE.Group;
  private readonly hunterEyeMat: THREE.MeshStandardMaterial;
  private readonly burstBeam: THREE.Mesh;

  private elapsed = 0;
  private introPlayed = false;
  private radioPlayed = false;
  private holdingCore = false;
  private coreSeated = false;
  private coreVel = new THREE.Vector3();
  private corePhysicsActive = false;
  private sealBroken = false;
  private hunterStunTimer = 0;
  private burstTimer = 0;
  private exited = false;
  private readonly unsubPulse: () => void;

  constructor(deps: Ch5Deps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;
    this.deps.abilities.unlock();

    // Dramatic smoky sunset sky over the railyard — crisp contrast & readability!
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6a5d66');
    this.scene.fog = new THREE.FogExp2('#806961', 0.0095);

    const hemi = new THREE.HemisphereLight('#d6d0e0', '#4a3a30', 1.32);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#ffd2a1', 2.15);
    this.keyLight.position.set(-16, 26, -12);
    this.scene.add(this.keyLight);

    // Rail yard floor, tracks & substation enclosure.
    this.addStaticBox([0, -0.25, -4], [32, 0.5, 68], '#4d525a', 'concrete', 0.72);
    this.addStaticBox([-16, 2.2, -4], [0.5, 4.4, 68], '#545b64', 'metal_grate', 0.6);
    this.addStaticBox([16, 2.2, -4], [0.5, 4.4, 68], '#545b64', 'metal_grate', 0.6);
    this.addStaticBox([0, 2.2, 30], [32, 4.4, 0.5], '#40454c', 'concrete', 0.88);
    this.addStaticBox([0, 2.2, -38], [32, 4.4, 0.5], '#343b45', 'concrete', 0.88);

    // Steel rail tracks guiding eye straight north toward E-15 approach.
    const railMat = new THREE.MeshStandardMaterial({ color: '#78808a', metalness: 0.85, roughness: 0.35 });
    for (const rx of [-2.2, -0.7, 0.7, 2.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 60), railMat);
      rail.position.set(rx, 0.07, -4);
      this.scene.add(rail);
    }

    // Perception-highlighted live conduit running from core to barrier!
    this.conduitMat = new THREE.MeshBasicMaterial({
      color: '#3fd1b2',
      transparent: true,
      opacity: 0.25,
    });
    const conduit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 22), this.conduitMat);
    conduit.position.set(-4.0, 0.05, 1.5);
    this.scene.add(conduit);

    // --- HIDDEN REMNANT RESONANCE SHARD (boosts Graft efficiency!) ---
    const shardMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({
        color: '#f2b65a',
        emissive: '#f2b65a',
        emissiveIntensity: 2.2,
      })
    );
    shardMesh.position.set(11.5, 1.0, 14);
    this.scene.add(shardMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'ch5_resonance_shard',
        mesh: shardMesh,
        sensorPos: { x: 11.5, y: 1.0, z: 14 },
        halfExtents: { x: 0.4, y: 0.4, z: 0.4 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.resonance_shard.name')}`,
        onCollect: () => {
          deps.inventory.addItem('resonance_shard', 1);
          deps.abilities.setShardBonus(deps.inventory.getItemCount('resonance_shard'));
          deps.audio.playSfx('pickup');
          deps.narrative.showSubtitle(deps.t('sub.ch5_shard'), 3.4, 'DAN');
        },
      })
    );

    // --- TELEKINESIS PUZZLE: POWER CORE -> CRANE SOCKET ---
    this.powerCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 16),
      new THREE.MeshStandardMaterial({
        color: '#7ef0d6',
        emissive: '#3fd1b2',
        emissiveIntensity: 2.8,
      })
    );
    this.powerCore.position.set(-9.5, 1.1, 14);
    this.scene.add(this.powerCore);

    deps.interaction.register(
      new CoreSocketUse({
        id: 'ch5_power_core',
        pos: { x: -9.5, y: 1.1, z: 14 },
        half: { x: 0.85, y: 0.85, z: 0.85 },
        physics: this.physics,
        enabledFn: () => !this.holdingCore && !this.coreSeated,
        labelFn: () => 'Pull Power Core (Telekinesis)',
        onUse: () => {
          if (deps.abilities.trySpend(12)) {
            this.holdingCore = true;
            deps.abilities.setHolding(true);
            deps.audio.playSfx('pickup');
          }
        },
      })
    );

    // Socket pedestal near center bridge.
    this.addStaticBox([-4.0, 0.5, 10.5], [1.4, 1.0, 1.4], '#3c444d', 'metal_grate', 0.5);
    deps.interaction.register(
      new CoreSocketUse({
        id: 'ch5_core_socket',
        pos: { x: -4.0, y: 1.1, z: 10.5 },
        half: { x: 1.1, y: 1.1, z: 1.1 },
        physics: this.physics,
        enabledFn: () => this.holdingCore && !this.coreSeated,
        labelFn: () => 'Seat Power Core in Relay Socket',
        onUse: () => {
          this.seatCore();
        },
      })
    );

    // --- ENERGY PULSE BARRIER (z = -6) ---
    this.addStaticBox([-9.5, 2.2, -6], [13, 4.4, 0.5], '#42484f', 'metal_grate', 0.65);
    this.addStaticBox([9.5, 2.2, -6], [13, 4.4, 0.5], '#42484f', 'metal_grate', 0.65);
    this.sealBarrier = new THREE.Mesh(
      new THREE.BoxGeometry(6.0, 4.0, 0.35),
      new THREE.MeshStandardMaterial({
        color: '#201818',
        emissive: '#ff5238',
        emissiveIntensity: 1.6,
        transparent: true,
        opacity: 0.78,
      })
    );
    this.sealBarrier.position.set(0, 2.0, -6);
    this.scene.add(this.sealBarrier);
    this.sealBodyCollider = this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: 0, y: 2.0, z: -6 },
      halfExtents: { x: 3.0, y: 2.0, z: 0.25 },
      surface: 'metal_grate',
    });

    // --- HUNTER-SEEKER & CATWALK BURST TURRET (north of barrier) ---
    this.hunterGroup = new THREE.Group();
    this.hunterGroup.position.set(0, 2.3, -18);
    const hMat = new THREE.MeshStandardMaterial({ color: '#141920', roughness: 0.25, metalness: 0.85 });
    this.hunterEyeMat = new THREE.MeshStandardMaterial({
      color: '#ff6c5c',
      emissive: '#ff2e3a',
      emissiveIntensity: 3.2,
    });
    this.hunterGroup.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), hMat));
    this.hunterGroup.add(new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.1, 8, 28), hMat).rotateX(Math.PI * 0.5));
    this.hunterGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), this.hunterEyeMat).translateZ(0.85));
    this.scene.add(this.hunterGroup);

    this.burstBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 18, 10),
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0 })
    );
    this.burstBeam.rotation.x = Math.PI * 0.5;
    this.burstBeam.position.set(0, 1.5, -14);
    this.scene.add(this.burstBeam);

    // E-15 Approach Gate (glowing green perimeter floodlights!).
    const gateSign = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.6, 0.25),
      new THREE.MeshStandardMaterial({
        color: '#e89d3c',
        emissive: '#e89d3c',
        emissiveIntensity: 2.0,
      })
    );
    gateSign.position.set(0, 4.2, -35.8);
    this.scene.add(gateSign);
    this.scene.add(new THREE.PointLight('#ffd89a', 36, 26, 1.4).translateY(6).translateZ(-34));

    // Listen to Energy Pulse [R] -> shatter barrier & stun Hunter-Seeker!
    this.unsubPulse = deps.bus.on('ability:pulseFired', ({ origin }) => {
      const distBarrier = Math.hypot(origin[0], origin[2] + 6);
      if (!this.sealBroken && distBarrier < 10.5) {
        this.shatterSeal();
      }
      const distHunter = Math.hypot(
        origin[0] - this.hunterGroup.position.x,
        origin[2] - this.hunterGroup.position.z
      );
      if (distHunter < 14) {
        this.hunterStunTimer = 4.0;
        this.hunterEyeMat.emissive.set('#6ee2ff');
        deps.narrative.showSubtitle('Hunter-Seeker disrupted!', 2.0, 'DAN');
      }
    });

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
  }

  syncFromFlags(): void {
    if (this.deps.narrative.hasFlag('ch5.core_seated')) {
      this.coreSeated = true;
      this.powerCore.position.set(-4.0, 1.4, 10.5);
    }
    if (this.deps.narrative.hasFlag('ch5.seal_broken')) {
      this.shatterSeal(true);
    }
    this.introPlayed = true;
  }

  private shatterSeal(silent = false): void {
    if (this.sealBroken) return;
    this.sealBroken = true;
    this.sealBarrier.visible = false;
    const parent = this.sealBodyCollider.parent();
    if (parent) this.physics.removeBody(parent);
    if (!silent) {
      this.deps.audio.playPowerCut();
      this.deps.bus.emit('camera:shake', { intensity: 0.14, durationSec: 0.5 });
      this.deps.narrative.setFlag('ch5.seal_broken', true);
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch5_seal'), 4.2, 'DAN');
      this.deps.onAutoCheckpoint('ch5_seal_broken');
    }
  }

  /**
   * True Telekinesis right-click magnetic grab along camera look ray (12 m range).
   */
  tryGrabCore(cameraPos: THREE.Vector3, lookDir: THREE.Vector3): boolean {
    if (this.coreSeated || this.holdingCore) return false;
    const toCore = this.powerCore.position.clone().sub(cameraPos);
    const dist = toCore.length();
    if (dist > 12.5) return false;
    const align = toCore.normalize().dot(lookDir);
    if (align < 0.78 && dist > 3.2) return false;
    if (!this.deps.abilities.trySpend(10)) return false;
    this.holdingCore = true;
    this.corePhysicsActive = false;
    this.coreVel.set(0, 0, 0);
    this.deps.abilities.setHolding(true);
    this.deps.audio.playSfx('pickup');
    return true;
  }

  releaseCore(): void {
    if (!this.holdingCore) return;
    this.holdingCore = false;
    this.corePhysicsActive = true;
    this.deps.abilities.setHolding(false);
  }

  launchCore(lookDir: THREE.Vector3): boolean {
    if (!this.holdingCore || this.coreSeated) return false;
    if (!this.deps.abilities.trySpend(12)) return false;
    this.holdingCore = false;
    this.corePhysicsActive = true;
    this.coreVel.copy(lookDir).normalize().multiplyScalar(16.0);
    this.coreVel.y += 2.2;
    this.deps.abilities.setHolding(false);
    this.deps.audio.playDirectivePulse();
    this.deps.bus.emit('camera:shake', { intensity: 0.06, durationSec: 0.2 });
    return true;
  }

  get isHoldingCore(): boolean {
    return this.holdingCore;
  }

  private seatCore(): void {
    if (this.coreSeated) return;
    this.holdingCore = false;
    this.corePhysicsActive = false;
    this.coreSeated = true;
    this.coreVel.set(0, 0, 0);
    this.deps.abilities.setHolding(false);
    this.powerCore.position.set(-4.0, 1.4, 10.5);
    this.deps.audio.playDirectivePulse();
    this.deps.narrative.setFlag('ch5.core_seated', true);
    this.deps.narrative.showSubtitle(this.deps.t('sub.ch5_core'), 4.2, 'DAN');
    this.deps.onAutoCheckpoint('ch5_core_seated');
  }

  fixedUpdate(
    fixedDt: number,
    playerPos: [number, number, number],
    cameraPos?: THREE.Vector3,
    lookDir?: THREE.Vector3
  ): void {
    this.elapsed += fixedDt;

    if (!this.introPlayed) {
      this.introPlayed = true;
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch5_intro'), 5.0, 'DAN');
    }

    // Alien Perception amplifies live conduit & shard visibility!
    this.conduitMat.opacity = this.deps.abilities.isPerceptionActive ? 0.95 : 0.22;

    // Telekinesis levitating Power Core smoothly along player's aim vector!
    if (this.holdingCore) {
      const targetPos =
        cameraPos && lookDir
          ? new THREE.Vector3(
              cameraPos.x + lookDir.x * 2.8,
              Math.max(0.55, cameraPos.y + lookDir.y * 2.8),
              cameraPos.z + lookDir.z * 2.8
            )
          : new THREE.Vector3(playerPos[0], playerPos[1] + 1.35, playerPos[2] - 2.2);
      this.powerCore.position.lerp(targetPos, Math.min(1, fixedDt * 12));
      if (this.powerCore.position.distanceTo(new THREE.Vector3(-4.0, 1.25, 10.5)) < 1.85) {
        this.seatCore();
      }
    } else if (this.corePhysicsActive && !this.coreSeated) {
      this.coreVel.y -= 18.0 * fixedDt;
      this.powerCore.position.addScaledVector(this.coreVel, fixedDt);
      // Bounce softly on floor & arena walls.
      if (this.powerCore.position.y < 0.44) {
        this.powerCore.position.y = 0.44;
        this.coreVel.y = -this.coreVel.y * 0.45;
        this.coreVel.x *= 0.78;
        this.coreVel.z *= 0.78;
      }
      this.powerCore.position.x = Math.max(-14.8, Math.min(14.8, this.powerCore.position.x));
      this.powerCore.position.z = Math.max(-36, Math.min(28, this.powerCore.position.z));
      if (this.powerCore.position.distanceTo(new THREE.Vector3(-4.0, 1.25, 10.5)) < 2.2) {
        this.seatCore();
      }
    }

    // Coded Elena Vance radio intercept mid-yard!
    if (!this.radioPlayed && playerPos[2] < 4) {
      this.radioPlayed = true;
      const line = this.deps.t('sub.ch5_radio');
      this.deps.narrative.showSubtitle(line, 5.2, 'ELENA (INTERCEPT)');
      this.deps.audio.speakLine(line, { pitch: 0.94, rate: 0.98, radioStatic: true });
    }

    // Hunter-Seeker burst logic (blocked cleanly by [V] Energy Shield!).
    if (this.hunterStunTimer > 0) {
      this.hunterStunTimer = Math.max(0, this.hunterStunTimer - fixedDt);
      this.hunterGroup.rotation.z = Math.sin(this.elapsed * 22) * 0.25;
      if (this.hunterStunTimer === 0) {
        this.hunterEyeMat.emissive.set('#ff2e3a');
        this.hunterGroup.rotation.z = 0;
      }
    } else if (this.sealBroken) {
      this.hunterGroup.position.x = Math.sin(this.elapsed * 0.7) * 5.5;
      this.burstTimer += fixedDt;
      if (playerPos[2] < -7 && this.burstTimer > 3.2) {
        this.burstTimer = 0;
        const bm = this.burstBeam.material as THREE.MeshBasicMaterial;
        bm.opacity = 0.85;
        this.burstBeam.position.set(this.hunterGroup.position.x, 1.5, -18);
        this.deps.audio.playSfx('glitch_spike');
        if (this.deps.abilities.isShieldActive) {
          this.deps.abilities.trySpend(14);
          this.deps.narrative.showSubtitle('Energy Shield absorbed the burst!', 1.8, 'DAN');
        } else {
          this.deps.onPlayerDamage(25);
        }
      }
      const bm = this.burstBeam.material as THREE.MeshBasicMaterial;
      bm.opacity = Math.max(0, bm.opacity - fixedDt * 2.5);
    }

    // Approach Zone E-15 threshold!
    if (!this.exited && playerPos[2] <= -32.5) {
      this.exited = true;
      this.deps.narrative.setFlag('ch5.exited_to_ch6', true);
      this.deps.onAutoCheckpoint('ch5_complete');
      this.deps.onComplete();
    }
  }

  private addStaticBox(
    pos: [number, number, number],
    size: [number, number, number],
    color: string,
    surface: SurfaceType,
    roughness = 0.85,
    metalness = 0.05
  ): void {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshStandardMaterial({ color, roughness, metalness })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.receiveShadow = true;
    this.scene.add(m);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: pos[0], y: pos[1], z: pos[2] },
      halfExtents: { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      surface,
    });
  }

  dispose(): void {
    this.unsubPulse();
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
