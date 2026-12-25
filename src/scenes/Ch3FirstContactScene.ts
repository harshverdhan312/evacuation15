import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import type { PhysicsWorld } from '@/engine/PhysicsWorld';
import {
  CollectibleInteractable,
  HingedDoorInteractable,
} from '@/gameplay/Interactables';
import type { InteractionSystem } from '@/gameplay/InteractionSystem';
import type { InventorySystem } from '@/gameplay/InventorySystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:ch3_first_contact';

export interface Ch3Deps {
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
  onPlayerDamage: (amount: number) => void;
  onComplete: () => void;
  getPlayerState: () => { crouched: boolean; flashlightOn: boolean };
}

interface HostileUnit {
  kind: 'drone' | 'stalker';
  group: THREE.Group;
  eyeMat: THREE.MeshStandardMaterial;
  coneMat: THREE.MeshBasicMaterial;
  waypoints: THREE.Vector3[];
  wpIndex: number;
  speed: number;
  detectRange: number;
  detectLevel: number;
  investigatePos: THREE.Vector3 | null;
  investigateTimer: number;
  attackCooldown: number;
  state: 'patrol' | 'suspicious' | 'chase';
}

/**
 * Chapter 3 — First Contact (11:15 AM, invasion begins).
 * Parking structure & loading dock stealth gauntlet: zero weapons,
 * crouch cover, flashlight stealth penalty, [G] distraction throws,
 * hostile Observer Drone + Stalker AI with fair detection fill meter,
 * Marcus Hale diversion beat, and Metro Service Hatch escape to Chapter 4.
 */
export class Ch3FirstContactScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 20];
  readonly spawnYaw = 0;

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: Ch3Deps;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly units: HostileUnit[] = [];
  private readonly podGlow: THREE.Mesh;
  private readonly thrownVisual: THREE.Mesh;
  private thrownTimer = 0;

  private elapsed = 0;
  private introPlayed = false;
  private droneCleared = false;
  private marcusCalled = false;

  constructor(deps: Ch3Deps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;

    // Burning orange-slate invasion noon spilling into the parking deck!
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#4b3d33');
    this.scene.fog = new THREE.FogExp2('#4d3e33', 0.015);

    const hemi = new THREE.HemisphereLight('#c4a487', '#352e28', 1.22);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#ffb982', 1.85);
    this.keyLight.position.set(-14, 18, 12);
    this.scene.add(this.keyLight);

    // Parking structure floor & ceiling decks.
    this.addStaticBox([0, -0.25, -4], [28, 0.5, 58], '#3b3d40', 'concrete', 0.85);
    this.addStaticBox([0, 4.1, -4], [28, 0.35, 58], '#303236', 'concrete', 0.92);
    // Side walls.
    this.addStaticBox([-14, 2, -4], [0.5, 4.2, 58], '#46494e', 'concrete', 0.9);
    this.addStaticBox([14, 2, -4], [0.5, 4.2, 58], '#46494e', 'concrete', 0.9);
    this.addStaticBox([0, 2, 25], [28, 4.2, 0.5], '#46494e', 'concrete', 0.9);
    this.addStaticBox([0, 2, -33], [28, 4.2, 0.5], '#46494e', 'concrete', 0.9);

    // Overhead dim amber sodium garage lights.
    for (const [lx, lz] of [
      [-6, 14],
      [6, 6],
      [-6, -4],
      [6, -14],
      [0, -26],
    ] as Array<[number, number]>) {
      const pl = new THREE.PointLight('#ffbd75', 22, 20, 1.5);
      pl.position.set(lx, 3.6, lz);
      this.scene.add(pl);
    }

    // Distant orbital pod crater glow outside entrance behind player.
    const podLight = new THREE.PointLight('#ff6a2b', 28, 22, 1.5);
    podLight.position.set(-8.5, 2.4, 16);
    this.scene.add(podLight);
    this.podGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.8, 3.2, 6),
      new THREE.MeshStandardMaterial({
        color: '#1b1d20',
        emissive: '#ff5e22',
        emissiveIntensity: 2.8,
        roughness: 0.4,
      })
    );
    this.podGlow.position.set(-8.5, 1.2, 16);
    this.podGlow.rotation.z = 0.25;
    this.scene.add(this.podGlow);

    // Structural concrete pillars & crouch-cover parked sedans (<= 6m spacing!).
    for (const [px, pz] of [
      [-5.5, 10],
      [5.5, 10],
      [-5.5, 0],
      [5.5, 0],
      [-5.5, -10],
      [5.5, -10],
      [-5.5, -20],
      [5.5, -20],
    ] as Array<[number, number]>) {
      this.addStaticBox([px, 2, pz], [1.3, 4.0, 1.3], '#585c62', 'concrete', 0.88);
    }

    // Low crouch-cover vehicles & concrete Jersey barriers.
    this.addStaticBox([-1.2, 0.72, 11.5], [2.0, 1.35, 4.2], '#4b5661', 'metal_grate', 0.55);
    this.addStaticBox([2.4, 0.72, 4.2], [2.0, 1.35, 4.2], '#6e3d36', 'metal_grate', 0.55);
    this.addStaticBox([-2.2, 0.62, -3.5], [3.6, 1.2, 0.7], '#7e8082', 'concrete', 0.85);
    this.addStaticBox([2.2, 0.72, -11.5], [2.0, 1.35, 4.2], '#3f4b44', 'metal_grate', 0.55);
    this.addStaticBox([-2.5, 0.62, -18.5], [3.6, 1.2, 0.7], '#7e8082', 'concrete', 0.85);

    // Guard booth holding Metro Service Keycard!
    this.addStaticBox([9.8, 0.5, -16], [2.4, 1.0, 2.4], '#4b525a', 'metal_grate', 0.6);
    const cardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.025, 0.12),
      new THREE.MeshStandardMaterial({
        color: '#5cc2d8',
        emissive: '#3cc7e8',
        emissiveIntensity: 2.2,
      })
    );
    cardMesh.position.set(9.8, 1.06, -15.6);
    this.scene.add(cardMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'ch3_metro_keycard',
        mesh: cardMesh,
        sensorPos: { x: 9.8, y: 1.08, z: -15.6 },
        halfExtents: { x: 0.35, y: 0.3, z: 0.35 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.metro_keycard.name')}`,
        onCollect: () => {
          deps.inventory.addItem('metro_keycard', 1);
          deps.audio.playSfx('pickup');
          deps.narrative.setFlag('ch3.metro_keycard_taken', true);
          deps.onAutoCheckpoint('ch3_keycard');
        },
      })
    );

    // Spare Gauze near entry pillar.
    const gauzeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.1, 0.16),
      new THREE.MeshStandardMaterial({ color: '#eef2f5', roughness: 0.6 })
    );
    gauzeMesh.position.set(5.5, 0.62, 13.0);
    this.addStaticBox([5.5, 0.28, 13.0], [0.8, 0.56, 0.8], '#635141', 'wood', 0.8);
    this.scene.add(gauzeMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'ch3_gauze',
        mesh: gauzeMesh,
        sensorPos: { x: 5.5, y: 0.68, z: 13.0 },
        halfExtents: { x: 0.3, y: 0.28, z: 0.3 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.gauze.name')}`,
        onCollect: () => {
          deps.inventory.addItem('gauze', 1);
          deps.audio.playSfx('pickup');
        },
      })
    );

    // Heavy Metro Service Hatch (north wall z = -32.6).
    const pivot = new THREE.Group();
    pivot.position.set(-0.9, 1.15, -32.6);
    const hatchSlab = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 2.3, 0.18),
      new THREE.MeshStandardMaterial({ color: '#3b4a4d', metalness: 0.65, roughness: 0.4 })
    );
    hatchSlab.position.x = 0.9;
    pivot.add(hatchSlab);
    const greenSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.28, 0.1),
      new THREE.MeshStandardMaterial({ color: '#39d18d', emissive: '#22c27a', emissiveIntensity: 1.8 })
    );
    greenSign.position.set(0, 2.75, -32.5);
    this.scene.add(greenSign, pivot);

    deps.interaction.register(
      new HingedDoorInteractable({
        id: 'ch3_metro_hatch',
        pivot,
        doorWidth: 1.8,
        doorHeight: 2.3,
        doorThickness: 0.18,
        openAngleRad: Math.PI * 0.5,
        scope: SCENE_SCOPE,
        physics: this.physics,
        initiallyLocked: true,
        openLabel: 'Descend into Metro Line 3',
        closeLabel: 'Close Hatch',
        unlockLabel: 'Unlock Metro Hatch',
        lockedLabel: 'Locked — Needs Metro Service Keycard',
        hasKey: () => deps.inventory.hasItem('metro_keycard'),
        onLockedAttempt: () => {
          deps.audio.playSfx('door_locked');
          deps.narrative.showSubtitle('Needs the Metro Service Keycard from the guard booth.', 2.8, 'DAN');
        },
        onUnlocked: () => {
          deps.audio.playSfx('door_open');
          deps.narrative.setFlag('ch3.exited_to_ch4', true);
          deps.narrative.showSubtitle(deps.t('sub.ch3_hatch'), 3.2, 'DAN');
          deps.onAutoCheckpoint('ch3_complete');
          deps.onComplete();
        },
      })
    );

    // Thrown distraction visual ping marker.
    this.thrownVisual = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshStandardMaterial({
        color: '#ffd68a',
        emissive: '#e89d3c',
        emissiveIntensity: 3.0,
      })
    );
    this.thrownVisual.visible = false;
    this.scene.add(this.thrownVisual);

    // --- HOSTILE DIRECTIVE AI UNITS ---
    this.units.push(
      this.createHostileUnit('drone', [
        new THREE.Vector3(-8, 2.1, 4),
        new THREE.Vector3(8, 2.1, 4),
        new THREE.Vector3(8, 2.1, -6),
        new THREE.Vector3(-8, 2.1, -6),
      ]),
      this.createHostileUnit('stalker', [
        new THREE.Vector3(-9, 0.9, -24),
        new THREE.Vector3(7, 0.9, -24),
        new THREE.Vector3(7, 0.9, -15),
        new THREE.Vector3(-9, 0.9, -22),
      ])
    );

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
  }

  syncFromFlags(): void {
    this.droneCleared = this.deps.narrative.hasFlag('ch3.drone_bypassed');
    this.introPlayed = true;
  }

  throwDistraction(origin: [number, number, number], dir: THREE.Vector3): void {
    const target = new THREE.Vector3(
      origin[0] + dir.x * 9.5,
      0.2,
      origin[2] + dir.z * 9.5
    );
    target.x = Math.max(-12, Math.min(12, target.x));
    target.z = Math.max(-30, Math.min(22, target.z));

    this.thrownVisual.position.copy(target);
    this.thrownVisual.visible = true;
    this.thrownTimer = 4.2;
    this.deps.audio.playSfx('door_locked');

    // Lure nearby Directive units cleanly toward noise point!
    for (const u of this.units) {
      if (u.group.position.distanceTo(target) < 24) {
        u.investigatePos = target.clone();
        u.investigateTimer = 5.5;
        u.state = 'suspicious';
        u.detectLevel = Math.min(0.6, u.detectLevel);
      }
    }
  }

  fixedUpdate(fixedDt: number, playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;

    if (!this.introPlayed) {
      this.introPlayed = true;
      this.deps.audio.playDirectivePulse();
      this.deps.bus.emit('camera:shake', { intensity: 0.11, durationSec: 0.9 });
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch3_pod'), 4.8, 'DAN');
    }

    if (this.thrownTimer > 0) {
      this.thrownTimer = Math.max(0, this.thrownTimer - fixedDt);
      if (this.thrownTimer === 0) this.thrownVisual.visible = false;
    }

    const pState = this.deps.getPlayerState();
    const pVec = new THREE.Vector3(playerPos[0], 1.1, playerPos[2]);
    let maxDetect = 0;

    for (const u of this.units) {
      u.attackCooldown = Math.max(0, u.attackCooldown - fixedDt);
      const dist = u.group.position.distanceTo(pVec);
      const effRange =
        u.detectRange * (pState.crouched ? 0.65 : 1.0) * (pState.flashlightOn ? 1.38 : 1.0);

      // True physical line-of-sight check: pillars, barriers, and cars block vision!
      const losOrigin = {
        x: u.group.position.x,
        y: u.group.position.y,
        z: u.group.position.z,
      };
      const losTarget = {
        x: pVec.x,
        y: pState.crouched ? 0.72 : 1.4,
        z: pVec.z,
      };
      const inRange = dist < effRange && !(pState.crouched && dist > 7.5);
      const canSee = inRange && this.physics.hasLineOfSight(losOrigin, losTarget);
      if (canSee) {
        const fillRate = (1.15 - dist / effRange) * (pState.crouched ? 0.65 : 1.25);
        u.detectLevel = Math.min(1, u.detectLevel + fillRate * fixedDt);
        if (u.detectLevel >= 0.95) {
          if (u.state !== 'chase') {
            this.deps.audio.playSfx('glitch_spike');
            this.deps.narrative.showSubtitle(this.deps.t('sub.ch3_spotted'), 2.2, 'DAN');
          }
          u.state = 'chase';
          u.investigatePos = pVec.clone();
          u.investigateTimer = 3.0;
        } else if (u.detectLevel > 0.25) {
          u.state = 'suspicious';
        }
      } else {
        u.detectLevel = Math.max(0, u.detectLevel - 0.28 * fixedDt);
        if (u.investigateTimer > 0) {
          u.investigateTimer -= fixedDt;
          if (u.investigateTimer <= 0) {
            u.investigatePos = null;
            u.state = 'patrol';
          }
        } else if (u.detectLevel <= 0.05) {
          u.state = 'patrol';
        }
      }

      maxDetect = Math.max(maxDetect, u.detectLevel);

      // Steering.
      const goal =
        u.state === 'chase'
          ? pVec
          : u.investigatePos ?? u.waypoints[u.wpIndex] ?? u.group.position;
      const moveSpeed = u.state === 'chase' ? u.speed * 1.48 : u.speed;
      const dx = goal.x - u.group.position.x;
      const dz = goal.z - u.group.position.z;
      const dHoriz = Math.hypot(dx, dz);
      if (dHoriz > 0.45) {
        u.group.position.x += (dx / dHoriz) * moveSpeed * fixedDt;
        u.group.position.z += (dz / dHoriz) * moveSpeed * fixedDt;
        u.group.rotation.y = Math.atan2(dx, dz);
      } else if (u.state === 'patrol' && u.waypoints.length > 0) {
        u.wpIndex = (u.wpIndex + 1) % u.waypoints.length;
      }

      // Hover bob for drone / tense pulse for stalker.
      if (u.kind === 'drone') {
        u.group.position.y = 2.1 + Math.sin(this.elapsed * 2.4) * 0.14;
      }

      // Color signifier: cyan patrol -> amber suspicious -> red chase!
      const color =
        u.state === 'chase'
          ? '#ff2e3a'
          : u.state === 'suspicious'
            ? '#ffaa33'
            : '#5ce0ff';
      u.eyeMat.emissive.set(color);
      u.coneMat.color.set(color);

      // Contact hit damage.
      if (u.state === 'chase' && dist < 1.85 && u.attackCooldown <= 0) {
        u.attackCooldown = 1.6;
        this.deps.audio.playPowerCut();
        this.deps.bus.emit('camera:shake', { intensity: 0.18, durationSec: 0.4 });
        this.deps.onPlayerDamage(35);
      }
    }

    this.deps.bus.emit('player:detectionChanged', {
      level01: maxDetect,
      spotted: maxDetect >= 0.95,
    });

    if (!this.droneCleared && playerPos[2] <= -8.5) {
      this.droneCleared = true;
      this.deps.narrative.setFlag('ch3.drone_bypassed', true);
      this.deps.onAutoCheckpoint('ch3_drone_cleared');
    }

    if (!this.marcusCalled && playerPos[2] <= -16.5) {
      this.marcusCalled = true;
      const line = this.deps.t('sub.ch3_marcus');
      this.deps.narrative.showSubtitle(line, 5.2, 'MARCUS (RADIO)');
      this.deps.audio.speakLine(line, { pitch: 0.85, rate: 1.0, radioStatic: true });
    }
  }

  private createHostileUnit(
    kind: 'drone' | 'stalker',
    waypoints: THREE.Vector3[]
  ): HostileUnit {
    const group = new THREE.Group();
    const start = waypoints[0] ?? new THREE.Vector3();
    group.position.copy(start);

    const hullMat = new THREE.MeshStandardMaterial({
      color: '#171c22',
      roughness: 0.28,
      metalness: 0.82,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: '#a8f0ff',
      emissive: '#5ce0ff',
      emissiveIntensity: 3.0,
    });
    const coneMat = new THREE.MeshBasicMaterial({
      color: '#5ce0ff',
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    if (kind === 'drone') {
      group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), hullMat));
      group.add(new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.08, 8, 24), hullMat).rotateX(Math.PI * 0.5));
      group.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), eyeMat).translateZ(0.54));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8.5, 16, 1, true), coneMat);
      cone.rotation.x = -Math.PI * 0.5;
      cone.position.z = 4.6;
      group.add(cone);
    } else {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.65, 1.8), hullMat));
      for (const [lx, lz] of [[-0.55, 0.6], [0.55, 0.6], [-0.55, -0.6], [0.55, -0.6]]) {
        group.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), hullMat).translateX(lx ?? 0).translateY(-0.45).translateZ(lz ?? 0));
      }
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.25), eyeMat).translateY(0.18).translateZ(0.92));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1, 6.5, 14, 1, true), coneMat);
      cone.rotation.x = -Math.PI * 0.5;
      cone.position.z = 3.6;
      group.add(cone);
    }

    this.scene.add(group);
    return {
      kind,
      group,
      eyeMat,
      coneMat,
      waypoints,
      wpIndex: 1 % waypoints.length,
      speed: kind === 'drone' ? 2.55 : 2.35,
      detectRange: kind === 'drone' ? 12.5 : 10.5,
      detectLevel: 0,
      investigatePos: null,
      investigateTimer: 0,
      attackCooldown: 0,
      state: 'patrol',
    };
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
    this.deps.bus.emit('player:detectionChanged', { level01: 0, spotted: false });
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
