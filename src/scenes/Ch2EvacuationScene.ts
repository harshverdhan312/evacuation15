import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import {
  buildHumanCharacter,
  updateHumanIdle,
  type ArticulatedHuman,
} from '@/engine/CharacterFactory';
import {
  INTERACTABLE_SENSOR_GROUPS,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';
import {
  makeSkylineWindowTexture,
  makeSmokePuffTexture,
} from '@/engine/ProceduralTextures';
import {
  CollectibleInteractable,
  HingedDoorInteractable,
} from '@/gameplay/Interactables';
import type {
  InteractableEntity,
  InteractionSystem,
} from '@/gameplay/InteractionSystem';
import type { InventorySystem } from '@/gameplay/InventorySystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';
import { StreetChaosController } from './StreetChaosBuilder';

const SCENE_SCOPE = 'scene:ch2_evacuation';

export interface Ch2Deps {
  assets: AssetManager;
  physics: PhysicsWorld;
  interaction: InteractionSystem;
  inventory: InventorySystem;
  narrative: NarrativeSystem;
  audio: AudioManager;
  bus: EventBus;
  initialPreset: QualityPresetConfig;
  t: (key: string) => string;
  onAutoCheckpoint: (checkpointId: string) => void;
  onComplete: () => void;
}

class ActionSensor implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 2.65;
  private readonly getLabel: () => string;
  private readonly onUse: () => void;
  private readonly enabledFn: () => boolean;

  constructor(opts: {
    id: string;
    pos: { x: number; y: number; z: number };
    half: { x: number; y: number; z: number };
    physics: PhysicsWorld;
    getLabel: () => string;
    onUse: () => void;
    enabledFn?: () => boolean;
  }) {
    this.id = opts.id;
    this.getLabel = opts.getLabel;
    this.onUse = opts.onUse;
    this.enabledFn = opts.enabledFn ?? (() => true);
    const col = opts.physics.addStaticBox(SCENE_SCOPE, {
      center: opts.pos,
      halfExtents: opts.half,
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = col.handle;
  }

  isEnabled(): boolean { return this.enabledFn(); }
  canInteract(): boolean { return this.isEnabled(); }
  getPromptText(): string { return this.getLabel(); }
  onInteract(): void { this.onUse(); }
}

/**
 * Chapter 2 — The Evacuation (10:25 AM, bruised storm-amber morning).
 * Commercial strip detour, civic radio booth with contradictory broadcast,
 * optional corner clinic Trauma Kit for Maya Lin (trust flag!),
 * makeshift triage bus, Marcus Hale encounter, Freight Yard pass gate,
 * and first panoramic sighting of THREE Directive craft sweeping downtown.
 */
export class Ch2EvacuationScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 26];
  readonly spawnYaw = 0;

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: Ch2Deps;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly directiveShips: THREE.Group[] = [];
  private readonly scanBeams: THREE.Mesh[] = [];
  private readonly smokePuffs: THREE.Mesh[] = [];
  private readonly chaos: StreetChaosController;
  private readonly radioBeaconMat: THREE.MeshStandardMaterial;
  private readonly mayaHuman: ArticulatedHuman;
  private readonly marcusHuman: ArticulatedHuman;
  private readonly strobeMatsRed: THREE.MeshStandardMaterial[] = [];
  private readonly strobeMatsBlue: THREE.MeshStandardMaterial[] = [];

  private elapsed = 0;
  private sightingTriggered = false;
  private introPlayed = false;

  constructor(deps: Ch2Deps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;

    // Bright golden-haze battle afternoon — crisp daylight like classic NYC invasion scenes.
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9cb3cc');
    this.scene.fog = new THREE.FogExp2('#baa994', 0.0085);

    const hemi = new THREE.HemisphereLight('#eef4ff', '#5c4b3d', 1.28);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#ffe4b8', 2.35);
    this.keyLight.position.set(18, 26, -14);
    this.scene.add(this.keyLight);

    const winTex = this.assets.track(SCENE_SCOPE, makeSkylineWindowTexture());
    const smokeTex = this.assets.track(SCENE_SCOPE, makeSmokePuffTexture());

    // Main commercial avenue & raised sidewalks.
    this.addStaticBox([0, -0.25, -4], [32, 0.5, 76], '#2e3236', 'asphalt', 0.5);
    this.addStaticBox([-11.5, 0.08, -4], [7, 0.24, 76], '#7c7e80', 'concrete', 0.86);
    this.addStaticBox([11.5, 0.08, -4], [7, 0.24, 76], '#7c7e80', 'concrete', 0.86);
    // Physical corridor bounds.
    this.physics.addStaticBox(SCENE_SCOPE, { center: { x: -15.2, y: 2, z: -4 }, halfExtents: { x: 0.4, y: 4, z: 38 } });
    this.physics.addStaticBox(SCENE_SCOPE, { center: { x: 15.2, y: 2, z: -4 }, halfExtents: { x: 0.4, y: 4, z: 38 } });
    this.physics.addStaticBox(SCENE_SCOPE, { center: { x: 0, y: 2, z: 32 }, halfExtents: { x: 16, y: 4, z: 0.4 } });

    // Commercial mid-rise facades + open corner pharmacy/clinic alcove on left!
    const boxGeom = new THREE.BoxGeometry(1, 1, 1);
    const matA = new THREE.MeshStandardMaterial({ map: winTex, color: '#a89f96', roughness: 0.88 });
    const matB = new THREE.MeshStandardMaterial({ map: winTex, color: '#847e7a', roughness: 0.9 });
    for (const [x, z, w, h, d] of [
      [-21, 18, 12, 20, 18],
      [-21, -22, 12, 26, 20],
      [21, 16, 12, 22, 18],
      [21, -6, 12, 28, 18],
      [21, -28, 12, 24, 18],
      [-10, -56, 16, 40, 16],
      [12, -62, 18, 48, 16],
    ] as Array<[number, number, number, number, number]>) {
      const m = new THREE.Mesh(boxGeom, x < 0 ? matA : matB);
      m.position.set(x, h * 0.5, z);
      m.scale.set(w, h, d);
      this.scene.add(m);
    }

    // --- 1. CIVIC RADIO BOOTH (x = 4.6, z = 14) ---
    this.addStaticBox([4.6, 1.1, 14], [1.4, 2.2, 1.4], '#394652', 'metal_grate', 0.45, 0.5);
    this.radioBeaconMat = new THREE.MeshStandardMaterial({
      color: '#ffd68a',
      emissive: '#e89d3c',
      emissiveIntensity: 2.2,
    });
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.14), this.radioBeaconMat);
    beacon.position.set(4.6, 1.65, 14.74);
    this.scene.add(beacon);

    deps.interaction.register(
      new ActionSensor({
        id: 'ch2_radio_booth',
        pos: { x: 4.6, y: 1.25, z: 14.9 },
        half: { x: 0.9, y: 0.9, z: 0.6 },
        physics: this.physics,
        getLabel: () => deps.t('interact.use_radio'),
        onUse: () => {
          deps.audio.playSfx('laptop_alert');
          const msg = deps.t('sub.ch2_radio');
          deps.narrative.showSubtitle(msg, 5.8, 'RADIO');
          deps.audio.speakLine(msg, { pitch: 0.9, rate: 0.97, radioStatic: true });
          if (!deps.narrative.hasFlag('ch2.radio_checked')) {
            deps.narrative.setFlag('ch2.radio_checked', true);
            deps.onAutoCheckpoint('ch2_radio_checked');
          }
        },
      })
    );

    // --- 2. OPTIONAL CORNER PHARMACY / CLINIC (x in [-14.5..-8.5], z in [-6..+4]) ---
    this.addStaticBox([-11.5, 2.8, -1], [6.2, 0.3, 10.2], '#d4dad8', 'tile', 0.7);
    this.addStaticBox([-14.5, 1.4, -1], [0.3, 2.8, 10.2], '#cfd6d2', 'tile', 0.7);
    this.addStaticBox([-11.5, 1.4, -6], [6.2, 2.8, 0.3], '#cfd6d2', 'tile', 0.7);
    // Pharmacy cross sign.
    const crossMat = new THREE.MeshStandardMaterial({ color: '#39b875', emissive: '#22a360', emissiveIntensity: 1.8 });
    this.scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.3), crossMat).translateX(-8.5).translateY(2.3).translateZ(2.2));
    this.scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 1.1), crossMat).translateX(-8.5).translateY(2.3).translateZ(2.2));

    // Counter + optional Trauma Kit pickup!
    this.addStaticBox([-12.4, 0.45, -1.5], [1.4, 0.9, 3.6], '#b8c4c0', 'tile', 0.4);
    const kitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.2, 0.26),
      new THREE.MeshStandardMaterial({ color: '#e6ecee', emissive: '#c83a32', emissiveIntensity: 0.4 })
    );
    kitMesh.position.set(-12.2, 1.0, -1.5);
    this.scene.add(kitMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'ch2_trauma_kit',
        mesh: kitMesh,
        sensorPos: { x: -12.2, y: 1.02, z: -1.5 },
        halfExtents: { x: 0.32, y: 0.24, z: 0.32 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.trauma_kit.name')}`,
        onCollect: () => {
          deps.inventory.addItem('trauma_kit', 1);
          deps.audio.playSfx('pickup');
          deps.onAutoCheckpoint('ch2_trauma_taken');
        },
      })
    );

    // --- 3. JACKKNIFED TANKER & MAKESHIFT TRIAGE BUS ---
    this.addStaticBox([-3.2, 1.7, 6.5], [2.8, 3.4, 6.8], '#5c6670', 'metal_grate', 0.5, 0.5);
    this.addStaticBox([4.8, 1.5, -14.5], [2.8, 3.0, 9.2], '#d6dce0', 'metal_grate', 0.45, 0.2);
    // Bus strobes.
    const rMat = new THREE.MeshStandardMaterial({ color: '#381012', emissive: '#ff2e3a', emissiveIntensity: 0 });
    const bMat = new THREE.MeshStandardMaterial({ color: '#102138', emissive: '#2e7bff', emissiveIntensity: 0 });
    this.strobeMatsRed.push(rMat);
    this.strobeMatsBlue.push(bMat);
    this.scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.25), rMat).translateX(4.3).translateY(3.15).translateZ(-11.2));
    this.scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.25), bMat).translateX(5.3).translateY(3.15).translateZ(-11.2));

    // --- 4. MAYA LIN (Optional survivor trust choice!) ---
    this.mayaHuman = buildHumanCharacter({
      jacketColor: '#36616c',
      shirtColor: '#e4eaed',
      pantsColor: '#253138',
      skinColor: '#e0b99e',
      hairStyle: 'ponytail',
      accentStripe: 'nurse_scrubs',
      scale: 0.96,
    });
    this.mayaHuman.group.position.set(2.6, 0, -13.0);
    this.scene.add(this.mayaHuman.group);
    deps.interaction.register(
      new ActionSensor({
        id: 'ch2_maya_npc',
        pos: { x: 2.6, y: 1.1, z: -13.0 },
        half: { x: 0.9, y: 1.2, z: 0.9 },
        physics: this.physics,
        getLabel: () =>
          deps.inventory.hasItem('trauma_kit') && !deps.narrative.hasFlag('ch2.helped_maya')
            ? deps.t('interact.talk_maya_ch2')
            : 'Talk to Maya Lin',
        onUse: () => {
          if (deps.inventory.hasItem('trauma_kit') && !deps.narrative.hasFlag('ch2.helped_maya')) {
            deps.inventory.removeItem('trauma_kit', 1);
            deps.inventory.addItem('gauze', 2);
            deps.narrative.setFlag('ch2.helped_maya', true);
            deps.audio.playSfx('pickup');
            const line = deps.t('sub.ch2_maya_helped');
            deps.narrative.showSubtitle(line, 5.2, 'MAYA');
            deps.audio.speakLine(line, { pitch: 1.08, rate: 1.02 });
          } else {
            const line = deps.t('sub.ch2_maya_no_kit');
            deps.narrative.showSubtitle(line, 3.8, 'MAYA');
            deps.audio.speakLine(line, { pitch: 1.08, rate: 1.02 });
          }
        },
      })
    );

    // --- 5. MARCUS HALE & FREIGHT YARD DETOUR GATE ---
    this.marcusHuman = buildHumanCharacter({
      jacketColor: '#c97b2c',
      shirtColor: '#d0d6dc',
      pantsColor: '#283038',
      skinColor: '#b58767',
      hairStyle: 'short',
      accentStripe: 'hi_vis',
      scale: 1.03,
    });
    this.marcusHuman.group.position.set(-3.4, 0, -23.5);
    this.scene.add(this.marcusHuman.group);
    deps.interaction.register(
      new ActionSensor({
        id: 'ch2_marcus_npc',
        pos: { x: -3.4, y: 1.1, z: -23.5 },
        half: { x: 1.0, y: 1.2, z: 1.0 },
        physics: this.physics,
        getLabel: () => deps.t('interact.talk_marcus'),
        onUse: () => {
          const line = deps.t('sub.ch2_marcus');
          deps.narrative.showSubtitle(line, 6.2, 'MARCUS');
          deps.audio.speakLine(line, { pitch: 0.85, rate: 0.98 });
          if (!deps.narrative.hasFlag('ch2.marcus_met')) {
            deps.inventory.addItem('yard_pass', 1);
            deps.narrative.setFlag('ch2.marcus_met', true);
            deps.audio.playSfx('pickup');
            deps.onAutoCheckpoint('ch2_marcus_met');
          }
        },
      })
    );

    // Collapsed overpass fence & locked Freight Yard gate (z = -31).
    this.addStaticBox([-8.8, 1.8, -31], [12.4, 3.6, 0.5], '#4b5259', 'metal_grate', 0.65);
    this.addStaticBox([8.8, 1.8, -31], [12.4, 3.6, 0.5], '#4b5259', 'metal_grate', 0.65);
    const pivot = new THREE.Group();
    pivot.position.set(-2.6, 1.4, -31);
    const gateSlab = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 2.8, 0.14),
      new THREE.MeshStandardMaterial({ color: '#e89d3c', metalness: 0.5, roughness: 0.45 })
    );
    gateSlab.position.x = 2.6;
    pivot.add(gateSlab);
    this.scene.add(pivot);

    deps.interaction.register(
      new HingedDoorInteractable({
        id: 'ch2_yard_gate',
        pivot,
        doorWidth: 5.2,
        doorHeight: 2.8,
        doorThickness: 0.14,
        openAngleRad: Math.PI * 0.45,
        scope: SCENE_SCOPE,
        physics: this.physics,
        initiallyLocked: true,
        openLabel: deps.t('interact.open_yard_gate'),
        closeLabel: 'Close Gate',
        unlockLabel: deps.t('interact.open_yard_gate'),
        lockedLabel: 'Locked — Talk to Marcus for Yard Pass',
        hasKey: () => deps.inventory.hasItem('yard_pass'),
        onLockedAttempt: () => {
          deps.audio.playSfx('door_locked');
          deps.narrative.showSubtitle('Needs a Freight Yard Pass from Marcus.', 2.8, 'DAN');
        },
        onUnlocked: () => {
          deps.audio.playSfx('door_open');
          deps.narrative.setFlag('ch2.exited_to_ch3', true);
          deps.onAutoCheckpoint('ch2_complete');
          deps.onComplete();
        },
      })
    );

    // --- 6. THREE DISTANT DIRECTIVE CRAFT DEPLOYING SCAN BEAMS ---
    for (const [sx, sy, sz] of [
      [-18, 38, -88],
      [2, 46, -98],
      [24, 34, -84],
    ] as Array<[number, number, number]>) {
      const ship = new THREE.Group();
      const hullMat = new THREE.MeshStandardMaterial({ color: '#141920', roughness: 0.3, metalness: 0.85 });
      const wedge = new THREE.Mesh(new THREE.ConeGeometry(7, 22, 4), hullMat);
      wedge.rotation.x = Math.PI * 0.5;
      wedge.scale.set(1.5, 0.35, 1.0);
      ship.add(wedge);

      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(5.5, 48, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#ff9f2e',
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.position.set(0, -24, 0);
      ship.add(beam);
      ship.position.set(sx, sy, sz);
      this.scene.add(ship);
      this.directiveShips.push(ship);
      this.scanBeams.push(beam);
    }

    // Smoke columns.
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), smokeMat);
      puff.position.set(-14 + i * 5.5, 6 + (i % 3) * 4, -54);
      this.scene.add(puff);
      this.smokePuffs.push(puff);
    }

    // --- 7. AVENGERS-STYLE EVACUATION CHAOS (fleeing crowds, burning taxis, rubble, papers, flybys) ---
    this.chaos = new StreetChaosController({
      scene: this.scene,
      physics: this.physics,
      scope: SCENE_SCOPE,
      smokeTex,
      bus: deps.bus,
      preset: deps.initialPreset,
      zMin: -26,
      zMax: 24,
      runnerLanes: [-6.8, -1.8, 1.5, 8.2, 10.6],
      extraBystanderCount: 6,
      wrecks: [
        [-2.2, 17.5, 0.62, 0.0, '#d9a520', true],    // burning yellow cab near entry
        [5.8, 4.0, -0.52, 2.8, '#87382e', true],     // flipped SUV burning opposite clinic
        [-5.2, -11.5, 0.44, 0.0, '#c8cfd6', true],   // burning wrecked hatchback near triage bus
        [9.0, -2.5, -0.18, 0.0, '#3e4d5e', false],   // stalled sedan on right lane
      ],
      enableSkylineBlasts: true,
    });

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
  }

  syncFromFlags(): void {
    this.sightingTriggered = this.deps.narrative.hasFlag('ch2.sighting_seen');
    this.introPlayed = true;
  }

  fixedUpdate(fixedDt: number, playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;
    if (!this.introPlayed) {
      this.introPlayed = true;
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch2_intro'), 4.2, 'DAN');
    }

    this.radioBeaconMat.emissiveIntensity = 1.2 + Math.sin(this.elapsed * 4.2) * 1.1;
    this.chaos.update(fixedDt, false, false);
    updateHumanIdle(this.mayaHuman, fixedDt, this.elapsed, 0.4);
    updateHumanIdle(this.marcusHuman, fixedDt, this.elapsed, 1.8);
    this.marcusHuman.armR.rotation.z = -0.62 + Math.sin(this.elapsed * 2.6) * 0.25;
    this.marcusHuman.forearmR.rotation.x = -0.45;

    const cycle = this.elapsed % 1.2;
    const redOn = cycle < 0.14 || (cycle > 0.24 && cycle < 0.36);
    const blueOn = (cycle > 0.6 && cycle < 0.74) || (cycle > 0.84 && cycle < 0.96);
    for (const m of this.strobeMatsRed) m.emissiveIntensity = redOn ? 4.5 : 0.2;
    for (const m of this.strobeMatsBlue) m.emissiveIntensity = blueOn ? 4.5 : 0.2;

    // Gentle menacing drift of the 3 distant Directive ships.
    this.directiveShips.forEach((ship, i) => {
      ship.position.y += Math.sin(this.elapsed * 0.45 + i) * fixedDt * 0.5;
      const beam = this.scanBeams[i];
      if (beam) beam.rotation.z = Math.sin(this.elapsed * 0.35 + i * 2) * 0.18;
    });

    if (!this.sightingTriggered && playerPos[2] <= -8) {
      this.sightingTriggered = true;
      this.deps.narrative.setFlag('ch2.sighting_seen', true);
      this.deps.audio.playDirectivePulse();
      this.deps.audio.setTension(0.78);
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch2_sighting'), 4.8, 'DAN');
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
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
