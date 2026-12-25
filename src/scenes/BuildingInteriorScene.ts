import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import {
  INTERACTABLE_SENSOR_GROUPS,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';
import {
  makePlasterWallTexture,
  makeTileTexture,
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

const SCENE_SCOPE = 'scene:bldg_interior';

export interface BldgInteriorDeps {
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
  onExitToStreet?: () => void;
}

function makeSign(text: string, sub = '', bg = '#1a2026', fg = '#e8eef2', accent = '#d83a2e'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 140;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 140);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 12, 140);
    ctx.fillStyle = fg;
    ctx.font = '700 38px system-ui, sans-serif';
    ctx.fillText(text, 30, sub ? 62 : 84);
    if (sub) {
      ctx.fillStyle = '#b4c0ca';
      ctx.font = '500 24px system-ui, sans-serif';
      ctx.fillText(sub, 30, 104);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class ElevatorButton implements InteractableEntity {
  readonly id = 'bldg_elevator_btn';
  readonly colliderHandle: number;
  readonly maxDistance = 2.2;
  private readonly label: string;
  private readonly onPress: () => void;

  constructor(physics: PhysicsWorld, pos: { x: number; y: number; z: number }, label: string, onPress: () => void) {
    this.label = label;
    this.onPress = onPress;
    const col = physics.addStaticBox(SCENE_SCOPE, {
      center: pos,
      halfExtents: { x: 0.22, y: 0.26, z: 0.16 },
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = col.handle;
  }

  isEnabled(): boolean { return true; }
  canInteract(): boolean { return true; }
  getPromptText(): string { return this.label; }
  onInteract(): void { this.onPress(); }
}

/**
 * Milestone 5 — Alderwood Terrace Interior (cell_bldg_interior).
 * 4th-floor corridor with flickering fluorescents, Maya Lin (Apt 4A),
 * out-of-order elevator, spilled groceries by ajar Apt 4C, switchback
 * concrete stairwell with smooth physics ramps, and ground-floor lobby
 * vestibule lit by red/blue street strobes outside.
 */
export class BuildingInteriorScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [-6.4, 0, 0.2];
  readonly spawnYaw = -Math.PI * 0.5; // Facing east down corridor toward Maya & EXIT!

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: BldgInteriorDeps;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly flickerLight: THREE.PointLight;
  private readonly flickerMat: THREE.MeshStandardMaterial;
  private readonly mayaGroup: THREE.Group;
  private readonly mayaArm: THREE.Object3D;
  private readonly lobbyStrobeRed: THREE.PointLight;
  private readonly lobbyStrobeBlue: THREE.PointLight;
  private readonly outsideRedMat: THREE.MeshStandardMaterial;
  private readonly outsideBlueMat: THREE.MeshStandardMaterial;

  private elapsed = 0;
  private mayaSpoken = false;
  private lobbyReached = false;
  private streetPrompted = false;
  private dynamicStrobesEnabled = true;

  constructor(deps: BldgInteriorDeps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#273036');
    this.scene.fog = new THREE.FogExp2('#273036', 0.022);

    const hemi = new THREE.HemisphereLight('#c0d2c8', '#3c3a37', 0.72);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#d7e6de', 0.85);
    this.keyLight.position.set(8, 12, 6);
    this.scene.add(this.keyLight);

    const wallTex = this.assets.track(SCENE_SCOPE, makePlasterWallTexture('#7a827d', 4, 1));
    const tileTex = this.assets.track(SCENE_SCOPE, makeTileTexture('#8b908d', '#5c605e', 6, 2));
    const lobbyTileTex = this.assets.track(SCENE_SCOPE, makeTileTexture('#9ea3a1', '#5a5f5d', 5, 4));

    // --- 1. 4TH FLOOR CORRIDOR (x in [-11..+10.5], z in [-1.35..+1.35], y=0) ---
    this.addStaticBox([-0.25, -0.15, 0], [21.5, 0.3, 2.8], '#ffffff', 'tile', 0.55, 0.05, tileTex);
    this.addStaticBox([-0.25, 3.05, 0], [21.5, 0.2, 2.9], '#cfd3cf', 'concrete', 0.92);
    // North corridor wall (Apt 4A, Elevator Bay, Apt 4C).
    this.addStaticBox([-0.25, 1.5, -1.45], [21.5, 3.0, 0.2], '#8e9690', 'concrete', 0.88, 0, wallTex);
    // South corridor wall (Apt 4B).
    this.addStaticBox([-0.25, 1.5, 1.45], [21.5, 3.0, 0.2], '#8e9690', 'concrete', 0.88, 0, wallTex);
    // West end wall behind Apt 4C.
    this.addStaticBox([-11.0, 1.5, 0], [0.2, 3.0, 3.0], '#767e79', 'concrete', 0.9);

    // Overhead fluorescent strips (one flickers!).
    this.flickerMat = new THREE.MeshStandardMaterial({
      color: '#e6f5ec',
      emissive: '#cce8d6',
      emissiveIntensity: 2.2,
    });
    const stripGeom = new THREE.BoxGeometry(1.8, 0.06, 0.22);
    for (const sx of [-7.0, -1.0, 5.2]) {
      const strip = new THREE.Mesh(
        stripGeom,
        sx === -1.0 ? this.flickerMat : new THREE.MeshStandardMaterial({ color: '#e6f5ec', emissive: '#cce8d6', emissiveIntensity: 1.6 })
      );
      strip.position.set(sx, 2.92, 0);
      this.scene.add(strip);
    }
    this.flickerLight = new THREE.PointLight('#d8f0e0', 5.2, 11, 1.8);
    this.flickerLight.position.set(-1.0, 2.65, 0);
    this.scene.add(this.flickerLight);

    const endLight = new THREE.PointLight('#e3ede6', 4.6, 12, 1.8);
    endLight.position.set(6.4, 2.6, 0);
    this.scene.add(endLight);

    // Apt 4B closed door behind player.
    this.addDoorDeco(-6.5, 1.33, '#5c3c2a', '4B', Math.PI);
    // Apt 4A open-frame recess & Maya Lin!
    this.addDoorDeco(-2.8, -1.33, '#56392a', '4A', 0);
    const mayaRefs = this.buildMaya(-2.75, 0, -0.82);
    this.mayaGroup = mayaRefs.group;
    this.mayaArm = mayaRefs.arm;
    this.scene.add(this.mayaGroup);

    // Apt 4C ajar door + spilled grocery bag storytelling!
    this.addVisualBox(-9.5, 1.1, -1.25, [1.05, 2.2, 0.08], '#4e3528', 0.72, 0, undefined, 0.4);
    this.addVisualBox(-9.1, 0.14, -0.78, [0.34, 0.28, 0.26], '#b89464', 0.9);
    const can1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.13, 10),
      new THREE.MeshStandardMaterial({ color: '#c44b3d', roughness: 0.4 })
    );
    can1.rotation.z = Math.PI * 0.5;
    can1.position.set(-8.62, 0.05, -0.58);
    this.scene.add(can1);
    const box2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.16, 0.16),
      new THREE.MeshStandardMaterial({ color: '#d8b468', roughness: 0.8 })
    );
    box2.position.set(-8.85, 0.08, -0.4);
    box2.rotation.y = 0.5;
    this.scene.add(box2);

    // Out-of-service Elevator Bay + Maintenance notice + dead buzzer button.
    this.addVisualBox(2.2, 1.15, -1.33, [1.8, 2.3, 0.08], '#42494f', 0.42, 0.65);
    this.addVisualBox(2.2, 1.15, -1.28, [0.04, 2.3, 0.09], '#23282c', 0.3);
    const elevSign = this.assets.track(
      SCENE_SCOPE,
      makeSign('OUT OF SERVICE', 'Maintenance Tue–Thu · Use Stairs', '#1c2228', '#f0f3f5', '#e89d3c')
    );
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.38),
      new THREE.MeshBasicMaterial({ map: elevSign })
    );
    signMesh.position.set(2.2, 1.72, -1.23);
    this.scene.add(signMesh);

    deps.interaction.register(
      new ElevatorButton(
        this.physics,
        { x: 3.35, y: 1.2, z: -1.28 },
        deps.t('interact.call_elevator'),
        () => {
          deps.audio.playSfx('elevator_buzz');
          deps.narrative.showSubtitle(deps.t('sub.elevator_dead'), 2.8, 'DAN');
        }
      )
    );
    this.addVisualBox(3.35, 1.2, -1.33, [0.16, 0.24, 0.04], '#2c333a', 0.3, 0.6);

    // Glowing Red EXIT sign leading into stairwell!
    const exitTex = this.assets.track(
      SCENE_SCOPE,
      makeSign('EXIT  →  STAIRS', '', '#380f0d', '#ffd6d4', '#ff3b30')
    );
    const exitSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.34),
      new THREE.MeshBasicMaterial({ map: exitTex })
    );
    exitSign.position.set(9.8, 2.55, 0);
    exitSign.rotation.y = -Math.PI * 0.5;
    this.scene.add(exitSign);

    const exitGlow = new THREE.PointLight('#ff3b30', 3.4, 7.5, 2);
    exitGlow.position.set(9.4, 2.35, 0);
    this.scene.add(exitGlow);

    // --- 2. SWITCHBACK CONCRETE STAIRWELL (x in [10.4..17.6], descends 4F→1F) ---
    this.buildStairwell(10.5, 0, deps);

    // --- 3. GROUND-FLOOR LOBBY VESTIBULE (y = -9.6m, x in [4..16], z in [-5..5]) ---
    const lobbyRefs = this.buildLobby(-9.6, lobbyTileTex, deps);
    this.lobbyStrobeRed = lobbyRefs.redLight;
    this.lobbyStrobeBlue = lobbyRefs.blueLight;
    this.outsideRedMat = lobbyRefs.redMat;
    this.outsideBlueMat = lobbyRefs.blueMat;

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
    this.dynamicStrobesEnabled = preset.dynamicStrobeLights;
    if (!this.dynamicStrobesEnabled) {
      this.lobbyStrobeRed.intensity = 0;
      this.lobbyStrobeBlue.intensity = 0;
    }
  }

  syncFromFlags(): void {
    this.mayaSpoken = this.deps.narrative.hasFlag('prologue.maya_met');
    this.lobbyReached = this.deps.narrative.hasFlag('prologue.lobby_reached');
    this.streetPrompted = this.deps.narrative.hasFlag('prologue.street_entered');
  }

  fixedUpdate(fixedDt: number, playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;

    // Flickering fluorescent hallway buzz light.
    const flickerNoise =
      Math.sin(this.elapsed * 29) * Math.sin(this.elapsed * 13.7);
    const dim = flickerNoise > 0.88;
    this.flickerLight.intensity = dim ? 1.1 : 5.2;
    this.flickerMat.emissiveIntensity = dim ? 0.35 : 2.2;

    // Subtle anxious breathing + gesturing for Maya.
    this.mayaGroup.position.y = Math.sin(this.elapsed * 2.2) * 0.015;
    this.mayaArm.rotation.x = -0.35 + Math.sin(this.elapsed * 3.1) * 0.14;

    // Maya proximity trigger (fires once with live spoken voice!).
    if (!this.mayaSpoken && playerPos[1] > -1.0 && playerPos[0] > -4.6) {
      this.mayaSpoken = true;
      this.deps.narrative.setFlag('prologue.maya_met', true);
      const line = this.deps.t('sub.maya_corridor');
      this.deps.narrative.showSubtitle(line, 5.2, 'MAYA');
      this.deps.audio.speakLine(line, { pitch: 1.08, rate: 1.02 });
      this.deps.onAutoCheckpoint('bldg_maya_met');
    }

    // Lobby arrival trigger (y <= -8.2m).
    if (!this.lobbyReached && playerPos[1] <= -8.2) {
      this.lobbyReached = true;
      this.deps.narrative.setFlag('prologue.lobby_reached', true);
      this.deps.audio.setExteriorOpenness(0.55);
      this.deps.audio.setTension(0.65);
      this.deps.narrative.showSubtitle(
        this.deps.t('sub.lobby_arrival'),
        3.5,
        'DAN'
      );
      this.deps.onAutoCheckpoint('bldg_lobby_reached');
    }

    // Street strobe wash pulsing outside glass lobby exit doors!
    const cycle = this.elapsed % 1.25;
    const redOn = cycle < 0.14 || (cycle > 0.24 && cycle < 0.36);
    const blueOn =
      (cycle > 0.62 && cycle < 0.76) || (cycle > 0.86 && cycle < 0.98);
    this.outsideRedMat.emissiveIntensity = redOn ? 4.5 : 0.2;
    this.outsideBlueMat.emissiveIntensity = blueOn ? 4.5 : 0.2;
    if (this.dynamicStrobesEnabled) {
      this.lobbyStrobeRed.intensity = redOn ? 24 : 0;
      this.lobbyStrobeBlue.intensity = blueOn ? 24 : 0;
    }

    // Street exit threshold note for M5 -> M6 bridge.
    if (!this.streetPrompted && playerPos[1] <= -8.5 && playerPos[2] <= -3.7) {
      this.streetPrompted = true;
      this.deps.narrative.setFlag('prologue.street_entered', true);
      this.deps.onAutoCheckpoint('bldg_lobby_exit');
      if (this.deps.onExitToStreet) {
        this.deps.onExitToStreet();
      } else {
        this.deps.narrative.showSubtitle(
          this.deps.t('sub.street_tease'),
          5.0,
          'SYSTEM'
        );
      }
    }
  }

  private buildMaya(x: number, y: number, z: number): {
    group: THREE.Group;
    arm: THREE.Object3D;
  } {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const coatMat = new THREE.MeshStandardMaterial({ color: '#395a63', roughness: 0.82 }); // Teal scrub/jacket
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#272e35', roughness: 0.9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#d8b49c', roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#1b1715', roughness: 0.7 });

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.84, 0.22), pantsMat);
    legs.position.y = 0.42;
    group.add(legs);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.24), coatMat);
    torso.position.y = 1.12;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 14), skinMat);
    head.position.y = 1.56;
    group.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.28), hairMat);
    hair.position.set(0, 1.62, -0.02);
    group.add(hair);

    // Expressive raised warning arm.
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.1), coatMat);
    arm.position.set(-0.26, 1.24, 0.14);
    group.add(arm);

    group.rotation.y = -Math.PI * 0.32;
    return { group, arm };
  }

  private buildStairwell(startX: number, topY: number, deps: BldgInteriorDeps): void {
    // Stairwell enclosure walls wrapping x in [10.4..17.6], z in [-2.6..+4.2], y down to -9.6!
    this.addStaticBox([17.6, -3.5, 0.8], [0.25, 13.5, 7.2], '#666d70', 'concrete', 0.9);
    this.addStaticBox([14.0, -3.5, -2.7], [7.4, 13.5, 0.25], '#62696c', 'concrete', 0.9);
    this.addStaticBox([14.0, -3.5, 4.3], [7.4, 13.5, 0.25], '#62696c', 'concrete', 0.9);
    // West dividing wall above lobby entry opening.
    this.addStaticBox([10.4, 1.5, -2.0], [0.2, 3.0, 1.4], '#62696c', 'concrete', 0.9);
    this.addStaticBox([10.4, 1.5, 2.8], [0.2, 3.0, 2.8], '#62696c', 'concrete', 0.9);
    // Ceiling cap.
    this.addStaticBox([14.0, 3.05, 0.8], [7.4, 0.2, 7.2], '#5f6669', 'concrete', 0.95);

    // Three clean broad concrete descending flights + flat landings (smooth invisible ramp colliders!).
    // Landing 4F (entry): x=[10.5..12.8], y=0, z=[-1.3..1.3]
    this.addStaticBox([11.65, topY - 0.15, 0], [2.4, 0.3, 2.8], '#686e70', 'concrete', 0.85);

    // Flight 1 (4F -> 3F): descends +X from x=12.8 to x=16.8? Actually wide switchback descending -Y along +X then back -X!
    this.buildRampFlight(12.8, 0.0, 0.0, 16.0, -3.2, 0.0, 2.4, '4F → 3F');
    // Landing 3F: x=[16.0..17.5], y=-3.2, z=[-1.3..+3.8]
    this.addStaticBox([16.75, -3.35, 1.2], [1.6, 0.3, 5.4], '#686e70', 'concrete', 0.85);

    // Flight 2 (3F -> 2F): descends -X along z=+2.6 from x=16.0 down to x=12.0!
    this.buildRampFlight(16.0, -3.2, 2.6, 12.0, -6.4, 2.6, 2.4, '3F → 2F');
    // Landing 2F: x=[10.5..12.0], y=-6.4, z=[-1.3..+3.9]
    this.addStaticBox([11.25, -6.55, 1.2], [1.6, 0.3, 5.4], '#686e70', 'concrete', 0.85);

    // Spare Lithium Battery on 2F landing utility box!
    this.addStaticBox([10.9, -6.12, 3.6], [0.65, 0.56, 0.55], '#4e5559', 'metal_grate', 0.6);
    const battMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 0.12),
      new THREE.MeshStandardMaterial({ color: '#e89d3c', metalness: 0.4, roughness: 0.35 })
    );
    battMesh.position.set(10.9, -5.8, 3.6);
    this.scene.add(battMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'bldg_spare_battery',
        mesh: battMesh,
        sensorPos: { x: 10.9, y: -5.78, z: 3.6 },
        halfExtents: { x: 0.22, y: 0.2, z: 0.22 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.battery.name')}`,
        onCollect: () => {
          deps.inventory.addItem('battery', 2);
          deps.audio.playSfx('pickup');
        },
      })
    );

    // Flight 3 (2F -> 1F Lobby): descends +X along z=-0.4 from x=12.0 down to x=15.6!
    this.buildRampFlight(12.0, -6.4, -0.4, 15.6, -9.6, -0.4, 2.4, '2F → 1F');

    // Stairwell ambient warm safety lights so descent is dramatic & readable.
    for (const [lx, ly, lz] of [
      [14.2, 1.8, 0],
      [16.4, -1.6, 1.2],
      [11.4, -4.6, 2.2],
      [14.2, -7.8, -0.4],
    ]) {
      const l = new THREE.PointLight('#f0c890', 4.8, 9.5, 1.8);
      l.position.set(lx ?? 0, ly ?? 0, lz ?? 0);
      this.scene.add(l);
    }

    // Floor level signs.
    for (const [txt, yPos, zPos] of [
      ['4F', 1.4, -2.54],
      ['3F', -1.8, -2.54],
      ['2F', -5.0, 4.12],
      ['1F LOBBY', -8.0, -2.54],
    ] as Array<[string, number, number]>) {
      const tex = this.assets.track(SCENE_SCOPE, makeSign(txt, '', '#22282d', '#e8eef2', '#e89d3c'));
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 0.34),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
      );
      m.position.set(14.0, yPos, zPos);
      this.scene.add(m);
    }

    // Guard wall preventing jumping back off landing edge.
    void startX;
  }

  private buildRampFlight(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    width: number,
    _tag: string
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const horizLen = Math.hypot(dx, dz);
    const totalLen = Math.hypot(horizLen, dy);
    const slopeAngle = Math.atan2(-dy, horizLen); // positive = sloping downward along dir
    const dir = Math.sign(dx) >= 0 ? 1 : -1;

    // Visual concrete steps (no physics jitter!).
    const stepCount = 12;
    const stepRun = horizLen / stepCount;
    const stepDrop = Math.abs(dy) / stepCount;
    const mat = new THREE.MeshStandardMaterial({ color: '#6b7073', roughness: 0.85 });
    const geom = new THREE.BoxGeometry(stepRun + 0.04, stepDrop, width);
    for (let i = 0; i < stepCount; i++) {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(
        x0 + dir * (i + 0.5) * stepRun,
        y0 - (i + 0.5) * stepDrop,
        z0
      );
      this.scene.add(m);
    }

    // Smooth invisible ramp physics collider matching exact slope!
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: {
        x: (x0 + x1) * 0.5,
        y: (y0 + y1) * 0.5 - 0.12,
        z: z0,
      },
      halfExtents: { x: totalLen * 0.5, y: 0.12, z: width * 0.5 },
      rotationEuler: { x: 0, y: 0, z: -dir * slopeAngle },
      surface: 'concrete',
    });
  }

  private buildLobby(
    floorY: number,
    tileTex: THREE.Texture,
    deps: BldgInteriorDeps
  ): {
    redLight: THREE.PointLight;
    blueLight: THREE.PointLight;
    redMat: THREE.MeshStandardMaterial;
    blueMat: THREE.MeshStandardMaterial;
  } {
    // Ground-floor lobby room (x in [8..17.6], z in [-5..+4.2]).
    this.addStaticBox([12.8, floorY - 0.15, -0.4], [9.8, 0.3, 9.4], '#ffffff', 'tile', 0.45, 0.06, tileTex);
    this.addStaticBox([8.0, floorY + 1.6, -0.4], [0.25, 3.2, 9.4], '#787f82', 'concrete', 0.88);
    // North glass lobby wall facing Alderwood Ave!
    this.addStaticBox([9.6, floorY + 1.6, -5.0], [3.2, 3.2, 0.2], '#787f82', 'concrete', 0.88);
    this.addStaticBox([15.2, floorY + 1.6, -5.0], [4.6, 3.2, 0.2], '#787f82', 'concrete', 0.88);
    const glassHeader = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.7, 0.08),
      new THREE.MeshStandardMaterial({
        color: '#9ab4c8',
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.24,
      })
    );
    glassHeader.position.set(12.0, floorY + 1.35, -5.0);
    this.scene.add(glassHeader);

    // Double push-bar glass exit door (opens toward Alderwood Ave).
    const pivot = new THREE.Group();
    pivot.position.set(11.35, floorY + 1.15, -4.95);
    const doorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 2.3, 0.08),
      new THREE.MeshStandardMaterial({
        color: '#a9c0d1',
        transparent: true,
        opacity: 0.45,
        roughness: 0.12,
      })
    );
    doorMesh.position.set(0.65, 0, 0);
    pivot.add(doorMesh);
    const pushBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.08, 0.12),
      new THREE.MeshStandardMaterial({ color: '#d9b56a', metalness: 0.8, roughness: 0.2 })
    );
    pushBar.position.set(0.65, -0.1, 0.06);
    pivot.add(pushBar);
    this.scene.add(pivot);

    deps.interaction.register(
      new HingedDoorInteractable({
        id: 'lobby_exit_door',
        pivot,
        doorWidth: 1.3,
        doorHeight: 2.3,
        doorThickness: 0.08,
        openAngleRad: Math.PI * 0.5,
        scope: SCENE_SCOPE,
        physics: this.physics,
        initiallyLocked: false,
        openLabel: deps.t('interact.exit_street'),
        closeLabel: deps.t('interact.close_door'),
        unlockLabel: deps.t('interact.exit_street'),
        lockedLabel: deps.t('interact.exit_street'),
        hasKey: () => true,
        onLockedAttempt: () => undefined,
        onUnlocked: () => deps.audio.playSfx('door_open'),
      })
    );

    // Mailbox bank prop.
    this.addStaticBox([8.45, floorY + 1.25, -1.8], [0.55, 1.5, 2.6], '#4d555c', 'metal_grate', 0.45, 0.55);

    // Exterior ambulance/cruiser glow peeking through lobby glass!
    const redMat = new THREE.MeshStandardMaterial({ color: '#381012', emissive: '#ff2e3a', emissiveIntensity: 0 });
    const blueMat = new THREE.MeshStandardMaterial({ color: '#102138', emissive: '#2e7bff', emissiveIntensity: 0 });
    const rBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.25), redMat);
    rBar.position.set(10.6, floorY + 1.5, -8.5);
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.25), blueMat);
    bBar.position.set(13.8, floorY + 1.5, -8.5);
    this.scene.add(rBar, bBar);

    const redLight = new THREE.PointLight('#ff2e3a', 0, 18, 1.6);
    redLight.position.set(10.6, floorY + 1.8, -6.2);
    const blueLight = new THREE.PointLight('#2e7bff', 0, 18, 1.6);
    blueLight.position.set(13.8, floorY + 1.8, -6.2);
    this.scene.add(redLight, blueLight);

    const streetBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 16),
      new THREE.MeshBasicMaterial({ color: '#3c4a58' })
    );
    streetBackdrop.position.set(12.5, floorY + 3.0, -14.5);
    this.scene.add(streetBackdrop);

    return { redLight, blueLight, redMat, blueMat };
  }

  private addDoorDeco(
    x: number,
    z: number,
    color: string,
    aptLabel: string,
    rotY: number
  ): void {
    this.addVisualBox(x, 1.1, z, [1.05, 2.2, 0.08], color, 0.72);
    const plaque = this.assets.track(
      SCENE_SCOPE,
      makeSign(aptLabel, '', '#2c2520', '#f0dec2', '#e89d3c')
    );
    const pm = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.14),
      new THREE.MeshBasicMaterial({ map: plaque })
    );
    pm.position.set(x, 1.65, z + (rotY === 0 ? 0.06 : -0.06));
    pm.rotation.y = rotY;
    this.scene.add(pm);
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
    this.addVisualBox(pos[0], pos[1], pos[2], size, color, roughness, metalness, map);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: pos[0], y: pos[1], z: pos[2] },
      halfExtents: { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      surface,
    });
  }

  private addVisualBox(
    x: number,
    y: number,
    z: number,
    size: [number, number, number],
    color: string,
    roughness = 0.85,
    metalness = 0.05,
    map?: THREE.Texture,
    rotY = 0
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshStandardMaterial({ color, roughness, metalness, map })
    );
    mesh.position.set(x, y, z);
    if (rotY !== 0) mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  dispose(): void {
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
