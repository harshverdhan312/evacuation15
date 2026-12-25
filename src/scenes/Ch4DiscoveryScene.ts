import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import {
  INTERACTABLE_SENSOR_GROUPS,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';
import { makeTileTexture } from '@/engine/ProceduralTextures';
import type {
  InteractableEntity,
  InteractionSystem,
} from '@/gameplay/InteractionSystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:ch4_discovery';

export interface Ch4Deps {
  assets: AssetManager;
  physics: PhysicsWorld;
  interaction: InteractionSystem;
  narrative: NarrativeSystem;
  audio: AudioManager;
  bus: EventBus;
  initialPreset: QualityPresetConfig;
  t: (key: string) => string;
  onAutoCheckpoint: (checkpointId: string) => void;
  onUnlockGraft: () => void;
  onComplete: () => void;
}

class SimpleUse implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 2.9;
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
 * Chapter 4 — The Discovery (12:40 PM, Metro Line 3 & Storm-Drain Cavern).
 * Dark emergency-red tiled subway transitioning into warm amber-jade
 * bioluminescence around a crashed Remnant survey pod and Vael.
 * Culminates in the Symbiotic Graft integration sequence & involuntary
 * first flash of Alien Perception revealing breaching Directive threats.
 */
export class Ch4DiscoveryScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 22];
  readonly spawnYaw = 0;

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: Ch4Deps;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly gateMesh: THREE.Mesh;
  private readonly vaelGroup: THREE.Group;
  private readonly glyphRing: THREE.Mesh;
  private readonly vaelVeinMat: THREE.MeshStandardMaterial;
  private readonly threatSilhouette: THREE.Mesh;
  private readonly breakerMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  private readonly exitLightMat: THREE.MeshStandardMaterial;

  private elapsed = 0;
  private introPlayed = false;
  private breakersOn = [false, false];
  private gateOpen = false;
  private graftDone = false;
  private vaelSinking = false;

  constructor(deps: Ch4Deps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f1216');
    this.scene.fog = new THREE.FogExp2('#10151b', 0.026);

    const hemi = new THREE.HemisphereLight('#5c3430', '#111618', 0.65);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#7ea8a0', 0.72);
    this.keyLight.position.set(0, 12, -20);
    this.scene.add(this.keyLight);

    const tileTex = this.assets.track(SCENE_SCOPE, makeTileTexture('#3b4448', '#22282c', 6, 10));

    // Metro platform & storm-drain tunnel floor.
    this.addStaticBox([0, -0.25, -4], [18, 0.5, 60], '#ffffff', 'tile', 0.35, 0.15, tileTex);
    this.addStaticBox([0, 4.4, -4], [18, 0.4, 60], '#262b30', 'concrete', 0.92);
    this.addStaticBox([-9, 2.1, -4], [0.5, 4.4, 60], '#3e464b', 'tile', 0.5);
    this.addStaticBox([9, 2.1, -4], [0.5, 4.4, 60], '#3e464b', 'tile', 0.5);
    this.addStaticBox([0, 2.1, 26], [18, 4.4, 0.5], '#343b40', 'concrete', 0.9);
    this.addStaticBox([0, 2.1, -34], [18, 4.4, 0.5], '#232b2d', 'concrete', 0.9);

    // Emergency backup red lights in metro section.
    for (const lz of [18, 8, -2]) {
      const rl = new THREE.PointLight('#d9382e', 14, 14, 1.8);
      rl.position.set(0, 3.8, lz);
      this.scene.add(rl);
      this.scene.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(0.8, 0.1, 0.25),
          new THREE.MeshBasicMaterial({ color: '#ff4238' })
        ).translateY(4.1).translateZ(lz)
      );
    }

    // --- 2 AUXILIARY BREAKERS ---
    this.breakerMats = [
      new THREE.MeshStandardMaterial({ color: '#451414', emissive: '#ff3b30', emissiveIntensity: 2.2 }),
      new THREE.MeshStandardMaterial({ color: '#451414', emissive: '#ff3b30', emissiveIntensity: 2.2 }),
    ];

    const addBreaker = (idx: 0 | 1, bx: number, bz: number): void => {
      this.addStaticBox([bx, 1.3, bz], [0.5, 1.1, 0.65], '#3c434a', 'metal_grate', 0.5);
      const ind = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), this.breakerMats[idx]);
      ind.position.set(bx < 0 ? bx + 0.28 : bx - 0.28, 1.5, bz);
      this.scene.add(ind);
      deps.interaction.register(
        new SimpleUse({
          id: `ch4_breaker_${idx}`,
          pos: { x: bx, y: 1.3, z: bz },
          half: { x: 0.75, y: 0.8, z: 0.75 },
          physics: this.physics,
          labelFn: () => deps.t('interact.flip_breaker'),
          enabledFn: () => !this.breakersOn[idx],
          onUse: () => {
            this.breakersOn[idx] = true;
            this.breakerMats[idx].emissive.set('#3fd1b2');
            this.breakerMats[idx].emissiveIntensity = 2.6;
            deps.audio.playSfx('pickup');
            if (this.breakersOn[0] && this.breakersOn[1]) {
              this.gateOpen = true;
              deps.narrative.setFlag('ch4.breakers_restored', true);
              deps.audio.playSfx('door_open');
              deps.narrative.showSubtitle(deps.t('sub.ch4_breakers_done'), 4.2, 'DAN');
              deps.onAutoCheckpoint('ch4_breakers_done');
            } else {
              deps.narrative.showSubtitle(deps.t('sub.ch4_breaker_1'), 2.6, 'DAN');
            }
          },
        })
      );
    };
    addBreaker(0, -8.35, 12);
    addBreaker(1, 8.35, 4);

    // Bulkhead gate sliding up when both breakers are flipped (z = -6).
    this.addStaticBox([-6.2, 2.2, -6], [5.8, 4.4, 0.4], '#394147', 'metal_grate', 0.55);
    this.addStaticBox([6.2, 2.2, -6], [5.8, 4.4, 0.4], '#394147', 'metal_grate', 0.55);
    this.gateMesh = new THREE.Mesh(
      new THREE.BoxGeometry(6.6, 4.2, 0.35),
      new THREE.MeshStandardMaterial({ color: '#454e56', metalness: 0.65, roughness: 0.4 })
    );
    this.gateMesh.position.set(0, 2.1, -6);
    this.scene.add(this.gateMesh);

    // --- BIOLUMINESCENT CAVERN: CRASHED REMNANT POD & VAEL ---
    const jadeGlow = new THREE.PointLight('#3fd1b2', 32, 22, 1.4);
    jadeGlow.position.set(0, 3.0, -21);
    this.scene.add(jadeGlow);
    const amberGlow = new THREE.PointLight('#f2b65a', 14, 14, 1.6);
    amberGlow.position.set(-2.5, 1.4, -18.5);
    this.scene.add(amberGlow);

    // Curved porcelain-bronze Remnant survey pod tilted into cavern floor.
    const podMat = new THREE.MeshStandardMaterial({
      color: '#a38a6d',
      roughness: 0.38,
      metalness: 0.55,
    });
    const pod = new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 12), podMat);
    pod.scale.set(1.5, 0.72, 1.1);
    pod.position.set(-3.2, 1.2, -23.5);
    pod.rotation.z = -0.35;
    pod.rotation.y = 0.4;
    this.scene.add(pod);

    // Vael — articulated porcelain-bronze alien scout with luminous jade-amber veins!
    this.vaelGroup = new THREE.Group();
    this.vaelGroup.position.set(0.6, 0, -20.5);
    this.vaelVeinMat = new THREE.MeshStandardMaterial({
      color: '#7ef0d6',
      emissive: '#3fd1b2',
      emissiveIntensity: 2.5,
      roughness: 0.2,
    });
    const carapace = new THREE.MeshStandardMaterial({
      color: '#d4c4ae',
      roughness: 0.32,
      metalness: 0.42,
    });
    this.vaelGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.35, 10), carapace).translateY(0.72));
    const vHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), carapace);
    vHead.scale.set(0.85, 1.25, 1.1);
    vHead.position.y = 1.62;
    this.vaelGroup.add(vHead);
    // Elongated harmonic eyes & ribbed shoulder fins.
    for (const sx of [-1, 1]) {
      this.vaelGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), this.vaelVeinMat).translateX(sx * 0.09).translateY(1.66).translateZ(0.2));
      this.vaelGroup.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.48, 5, 8), carapace).translateX(sx * 0.32).translateY(1.38).rotateZ(sx * -0.55));
      this.vaelGroup.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.42, 5, 8), carapace).translateX(sx * 0.42).translateY(0.95).rotateZ(sx * -0.25));
    }
    this.vaelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 20), this.vaelVeinMat).translateY(1.05));
    this.vaelGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 6, 18), this.vaelVeinMat).translateY(1.26));
    this.scene.add(this.vaelGroup);

    // Floating holographic Remnant glyph ring!
    this.glyphRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.04, 8, 36),
      new THREE.MeshBasicMaterial({ color: '#f2b65a', transparent: true, opacity: 0.72 })
    );
    this.glyphRing.position.set(0.6, 2.1, -20.5);
    this.scene.add(this.glyphRing);

    // Breaching Directive threat silhouette revealed through wall on Perception flash!
    this.threatSilhouette = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.2, 0),
      new THREE.MeshBasicMaterial({
        color: '#ff2e3a',
        transparent: true,
        opacity: 0,
        wireframe: true,
      })
    );
    this.threatSilhouette.position.set(6.5, 2.0, -29.5);
    this.scene.add(this.threatSilhouette);

    // Interact with Vael -> Symbiotic Graft integration sequence!
    deps.interaction.register(
      new SimpleUse({
        id: 'ch4_vael_interact',
        pos: { x: 0.6, y: 1.2, z: -20.5 },
        half: { x: 1.35, y: 1.2, z: 1.35 },
        physics: this.physics,
        labelFn: () => deps.t('interact.approach_vael'),
        enabledFn: () => !this.graftDone,
        onUse: () => this.playGraftSequence(),
      })
    );

    // Vertical maintenance exit shaft (opens after Graft integration!).
    this.exitLightMat = new THREE.MeshStandardMaterial({
      color: '#222b2e',
      emissive: '#3fd1b2',
      emissiveIntensity: 0.1,
    });
    const shaftDoor = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 0.25), this.exitLightMat);
    shaftDoor.position.set(0, 1.3, -33.6);
    this.scene.add(shaftDoor);

    deps.interaction.register(
      new SimpleUse({
        id: 'ch4_exit_shaft',
        pos: { x: 0, y: 1.4, z: -33.2 },
        half: { x: 1.1, y: 1.4, z: 0.8 },
        physics: this.physics,
        labelFn: () => deps.t('interact.climb_shaft'),
        enabledFn: () => this.graftDone,
        onUse: () => {
          deps.audio.playSfx('door_open');
          deps.narrative.setFlag('ch4.exited_to_ch5', true);
          deps.onAutoCheckpoint('ch4_complete');
          deps.onComplete();
        },
      })
    );

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
  }

  syncFromFlags(): void {
    if (this.deps.narrative.hasFlag('ch4.breakers_restored')) {
      this.breakersOn = [true, true];
      this.gateOpen = true;
      this.gateMesh.position.y = 6.2;
      this.breakerMats[0].emissive.set('#3fd1b2');
      this.breakerMats[1].emissive.set('#3fd1b2');
    }
    if (this.deps.narrative.hasFlag('ch4.graft_integrated')) {
      this.graftDone = true;
      this.exitLightMat.emissiveIntensity = 2.2;
      this.vaelGroup.visible = false;
      this.glyphRing.visible = false;
    }
    this.introPlayed = true;
  }

  fixedUpdate(fixedDt: number, _playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;

    if (!this.introPlayed) {
      this.introPlayed = true;
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch4_intro'), 4.6, 'DAN');
    }

    if (this.gateOpen && this.gateMesh.position.y < 6.2) {
      this.gateMesh.position.y += fixedDt * 2.4;
    }

    if (!this.graftDone) {
      this.vaelGroup.position.y = Math.sin(this.elapsed * 1.4) * 0.03;
      this.vaelVeinMat.emissiveIntensity = 1.6 + Math.sin(this.elapsed * 2.5) * 0.9;
      this.glyphRing.rotation.y += fixedDt * 0.85;
      this.glyphRing.rotation.x = Math.sin(this.elapsed * 0.7) * 0.4;
    } else if (this.vaelSinking && this.vaelGroup.position.y > -1.0) {
      this.vaelGroup.position.y -= fixedDt * 0.45;
      this.vaelVeinMat.emissiveIntensity = Math.max(0.1, this.vaelVeinMat.emissiveIntensity - fixedDt * 1.2);
    }
  }

  private playGraftSequence(): void {
    this.graftDone = true;
    this.deps.audio.setTension(0.9);
    this.deps.narrative.playSequence([
      {
        run: () => {
          this.deps.audio.playDirectivePulse();
          const line = this.deps.t('sub.ch4_vael_1');
          this.deps.narrative.showSubtitle(line, 4.4, 'VAEL (GLYPH ECHO)');
          this.deps.audio.speakLine(line, { pitch: 0.74, rate: 0.88, radioStatic: true });
        },
        waitSec: 3.4,
      },
      {
        run: () => {
          const line = this.deps.t('sub.ch4_vael_2');
          this.deps.narrative.showSubtitle(line, 4.4, 'VAEL (GLYPH ECHO)');
          this.deps.audio.speakLine(line, { pitch: 0.74, rate: 0.88 });
          this.deps.bus.emit('camera:shake', { intensity: 0.16, durationSec: 1.0 });
        },
        waitSec: 3.0,
      },
      {
        run: () => {
          this.deps.audio.playPowerCut();
          this.vaelSinking = true;
          this.glyphRing.visible = false;
          this.exitLightMat.emissiveIntensity = 2.6;
          this.deps.onUnlockGraft();
          this.deps.narrative.setFlag('ch4.graft_integrated', true);
          this.deps.narrative.showSubtitle(this.deps.t('sub.ch4_graft'), 4.6, 'DAN');
          // Brief involuntary Perception flash showing breaching threat through steel!
          (this.threatSilhouette.material as THREE.MeshBasicMaterial).opacity = 0.85;
          this.deps.onAutoCheckpoint('ch4_graft_integrated');
        },
      },
    ]);
  }

  private addStaticBox(
    pos: [number, number, number],
    size: [number, number, number],
    color: string,
    surface: SurfaceType,
    roughness = 0.85,
    metalness = 0.05,
    map?: THREE.Texture
  ): void {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshStandardMaterial({ color, roughness, metalness, map })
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
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
