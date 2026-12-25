import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { PhysicsWorld } from '@/engine/PhysicsWorld';
import {
  CollectibleInteractable,
  HingedDoorInteractable,
  ReadableNoteInteractable,
  SlidingDrawerInteractable,
} from '@/gameplay/Interactables';
import type { InteractionSystem } from '@/gameplay/InteractionSystem';
import type { InventorySystem } from '@/gameplay/InventorySystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:m2_greybox_gym';

export interface GymSceneDeps {
  assets: AssetManager;
  physics: PhysicsWorld;
  interaction: InteractionSystem;
  inventory: InventorySystem;
  narrative: NarrativeSystem;
  bus: EventBus;
  initialPreset: QualityPresetConfig;
  t: (key: string) => string;
  onAutoCheckpoint: (checkpointId: string) => void;
}

function makeGridTexture(
  baseHex: string,
  lineHex: string,
  accentHex: string,
  repeat: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (size / 4) * i;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

function makeSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141a22';
    ctx.fillRect(0, 0, 512, 140);
    ctx.fillStyle = '#e89d3c';
    ctx.fillRect(0, 0, 10, 140);
    ctx.fillStyle = '#e8eef2';
    ctx.font = '700 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, 28, 60);
    ctx.fillStyle = '#9db0c0';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 28, 102);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Milestone 2 Greybox Test Gym set in EVACUATION 15's readable overcast
 * 10:00 AM lighting palette so bevels, steps, slopes, crouch tunnels, and
 * emergency accents remain crisp even on Low laptop presets.
 */
export class GreyboxGymScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 10];
  readonly spawnYaw = 0;

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly strobeRed: THREE.PointLight;
  private readonly strobeBlue: THREE.PointLight;
  private readonly strobeMatRed: THREE.MeshStandardMaterial;
  private readonly strobeMatBlue: THREE.MeshStandardMaterial;
  private readonly probeBeacon: THREE.Group;

  private elapsed = 0;
  private dynamicStrobesEnabled = true;

  constructor(deps: GymSceneDeps) {
    this.assets = deps.assets;
    this.physics = deps.physics;

    // Signature hazy 10:00 AM Port Halcyon overcast palette (high readability).
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6f8194');
    this.scene.fog = new THREE.FogExp2('#6e7f91', 0.017);

    const hemi = new THREE.HemisphereLight('#c8d9e8', '#4f4840', 1.15);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#fff1db', 1.8);
    this.keyLight.position.set(16, 26, 18);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 70;
    const d = 24;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // Main concrete gym floor.
    const floorTex = this.assets.track(
      SCENE_SCOPE,
      makeGridTexture('#4a525b', '#626c78', '#525b65', 22)
    );
    this.addStaticBlock(
      [0, -0.25, 0],
      [48, 0.5, 48],
      '#ffffff',
      'concrete',
      0.86,
      0.04,
      floorTex
    );

    // Perimeter containment walls.
    const wallTex = this.assets.track(
      SCENE_SCOPE,
      makeGridTexture('#606870', '#737c85', '#68717a', 6)
    );
    this.addStaticBlock([0, 2.2, -24], [48, 4.4, 0.6], '#cfd4d8', 'concrete', 0.9, 0.02, wallTex);
    this.addStaticBlock([0, 2.2, 24], [48, 4.4, 0.6], '#cfd4d8', 'concrete', 0.9, 0.02, wallTex);
    this.addStaticBlock([-24, 2.2, 0], [0.6, 4.4, 48], '#cfd4d8', 'concrete', 0.9, 0.02, wallTex);
    this.addStaticBlock([24, 2.2, 0], [0.6, 4.4, 48], '#cfd4d8', 'concrete', 0.9, 0.02, wallTex);

    // Distant skyline silhouettes beyond walls for urban sense of scale.
    const skylineMat = new THREE.MeshStandardMaterial({
      color: '#485666',
      roughness: 0.95,
    });
    const towers: [number, number, number, number, number][] = [
      [-28, -42, 12, 34, 10],
      [-12, -48, 10, 44, 10],
      [8, -46, 14, 38, 12],
      [26, -40, 11, 28, 10],
      [42, -20, 12, 32, 12],
      [-40, -18, 10, 26, 12],
    ];
    const towerGeom = new THREE.BoxGeometry(1, 1, 1);
    for (const [x, z, w, h, dz] of towers) {
      const m = new THREE.Mesh(towerGeom, skylineMat);
      m.position.set(x, h / 2 - 0.5, z);
      m.scale.set(w, h, dz);
      this.scene.add(m);
    }

    // --- ZONE 1: Staircase (visual steps + smooth <= 32° physics ramp) ---
    this.buildStaircaseZone(-10, -2);
    this.addSign([-10, 3.8, -0.5], 'STAIRCASE', 'Smooth ramp collider · 0 jitter', 0);

    // --- ZONE 2: Low Crouch Tunnel (1.30m clearance, blocks uncrouch!) ---
    this.buildCrouchTunnel(0, -8);
    this.addSign([0, 2.8, -4.4], 'CROUCH TUNNEL', '1.30 m ceiling · uncrouch guard', 0);

    // --- ZONE 3: Slopes (20°, 32°, and unwalkable 48°) ---
    this.buildSlope(10, -5, 20, '#5f7a67', 'SLOPE 20°');
    this.buildSlope(14, -5, 32, '#8a7a52', 'SLOPE 32°');
    this.buildSlope(18, -5, 48, '#8a4c44', 'SLOPE 48°');
    this.addSign([14, 4.0, -1.0], 'SLOPE TESTS', '20° / 32° walkable · 48° slides', 0);

    // --- ZONE 4: Ledge / Jump Course ---
    this.addStaticBlock([-14, 0.25, 6], [2.4, 0.5, 2.4], '#586e7d', 'concrete', 0.72);
    this.addStaticBlock([-14, 0.425, 9.2], [2.4, 0.85, 2.4], '#586e7d', 'concrete', 0.72);
    this.addStaticBlock([-14, 0.55, 12.6], [2.4, 1.1, 2.4], '#d99843', 'metal_grate', 0.55);
    this.addSign([-14, 2.5, 4.0], 'JUMP LEDGES', '0.50 m · 0.85 m · 1.10 m', Math.PI * 0.5);

    // --- ZONE 5: Doorway (1.10 m wide) & Corridor (2.20 m wide) ---
    this.buildDoorwayAndCorridor(10, 8, deps);
    this.addSign([10, 3.2, 5.2], 'CLEARANCES / DOOR', 'Locked — Find Keycard in Drawer', 0);

    // --- ZONE 7 (M3): Interaction Lab right ahead of spawn ---
    this.buildInteractionLab(0, 4.2, deps);
    this.addSign([0, 2.7, 2.3], 'INTERACTION LAB', '[E] Drawers · Loot · Memo · [F] Torch', 0);

    // --- ZONE 6: Footstep Surface Pads ---
    const surfaces: Array<[number, SurfaceType, string, string]> = [
      [-6, 'wood', '#7a583b', 'WOOD'],
      [-3, 'tile', '#a8b0b4', 'TILE'],
      [0, 'carpet', '#3d4c5c', 'CARPET'],
      [3, 'metal_grate', '#4d5761', 'METAL'],
      [6, 'asphalt', '#2d3238', 'ASPHALT'],
    ];
    for (const [x, surface, color, label] of surfaces) {
      this.addStaticBlock([x, 0.03, 16], [2.5, 0.06, 2.5], color, surface, 0.7);
      this.addSign([x, 0.85, 17.5], label, 'Footstep tag', Math.PI);
    }

    // Center visual landmark: hovering angular beacon + emergency strobes.
    this.probeBeacon = new THREE.Group();
    this.probeBeacon.position.set(0, 5.6, -15);
    const monolith = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({
        color: '#1b222c',
        roughness: 0.3,
        metalness: 0.8,
      })
    );
    monolith.scale.set(0.85, 1.5, 0.65);
    monolith.castShadow = true;
    this.probeBeacon.add(monolith);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.8, 0.05, 10, 42),
      new THREE.MeshStandardMaterial({
        color: '#6ee2ff',
        emissive: '#35bce6',
        emissiveIntensity: 2.0,
      })
    );
    ring.rotation.x = Math.PI * 0.42;
    this.probeBeacon.add(ring);
    this.scene.add(this.probeBeacon);

    this.strobeMatRed = new THREE.MeshStandardMaterial({
      color: '#451418',
      emissive: '#ff2e3a',
      emissiveIntensity: 0,
    });
    this.strobeMatBlue = new THREE.MeshStandardMaterial({
      color: '#142642',
      emissive: '#2e7bff',
      emissiveIntensity: 0,
    });

    const barGeom = new THREE.BoxGeometry(1.2, 0.22, 0.22);
    const redBar = new THREE.Mesh(barGeom, this.strobeMatRed);
    redBar.position.set(-4.2, 0.9, -15);
    this.scene.add(redBar);
    const blueBar = new THREE.Mesh(barGeom, this.strobeMatBlue);
    blueBar.position.set(4.2, 0.9, -15);
    this.scene.add(blueBar);

    this.strobeRed = new THREE.PointLight('#ff2e3a', 0, 18, 2);
    this.strobeRed.position.set(-4.2, 1.5, -14.2);
    this.scene.add(this.strobeRed);
    this.strobeBlue = new THREE.PointLight('#2e7bff', 0, 18, 2);
    this.strobeBlue.position.set(4.2, 1.5, -14.2);
    this.scene.add(this.strobeBlue);

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
    if (
      this.keyLight.shadow.mapSize.x !== preset.shadowMapSize ||
      this.keyLight.shadow.mapSize.y !== preset.shadowMapSize
    ) {
      this.keyLight.shadow.mapSize.set(
        preset.shadowMapSize,
        preset.shadowMapSize
      );
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }

    this.dynamicStrobesEnabled = preset.dynamicStrobeLights;
    if (!this.dynamicStrobesEnabled) {
      this.strobeRed.intensity = 0;
      this.strobeBlue.intensity = 0;
    }
  }

  fixedUpdate(fixedDt: number): void {
    this.elapsed += fixedDt;
    this.probeBeacon.rotation.y += fixedDt * 0.45;
    this.probeBeacon.position.y = 5.6 + Math.sin(this.elapsed * 1.1) * 0.28;

    const cycle = this.elapsed % 1.4;
    const redOn = cycle < 0.12 || (cycle > 0.22 && cycle < 0.34);
    const blueOn =
      (cycle > 0.7 && cycle < 0.82) || (cycle > 0.92 && cycle < 1.04);

    this.strobeMatRed.emissiveIntensity = redOn ? 4.5 : 0.25;
    this.strobeMatBlue.emissiveIntensity = blueOn ? 4.5 : 0.25;
    if (this.dynamicStrobesEnabled) {
      this.strobeRed.intensity = redOn ? 20 : 0;
      this.strobeBlue.intensity = blueOn ? 20 : 0;
    }
  }

  private buildStaircaseZone(cx: number, startZ: number): void {
    const steps = 10;
    const stepH = 0.22;
    const stepD = 0.42;
    const width = 3.2;

    // Visual steps only (no physics snagging!).
    const mat = new THREE.MeshStandardMaterial({
      color: '#6b727a',
      roughness: 0.78,
    });
    const geom = new THREE.BoxGeometry(width, stepH, stepD);
    for (let i = 0; i < steps; i++) {
      const m = new THREE.Mesh(geom, mat);
      m.position.set(cx, stepH * i + stepH * 0.5, startZ - i * stepD);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Smooth invisible ramp collider matching exact stair slope.
    const totalRise = steps * stepH;
    const totalRun = steps * stepD;
    const angle = Math.atan2(totalRise, totalRun);
    const rampLen = Math.hypot(totalRise, totalRun);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: {
        x: cx,
        y: totalRise * 0.5 - 0.08,
        z: startZ - totalRun * 0.5 + stepD * 0.5,
      },
      halfExtents: { x: width * 0.5, y: 0.08, z: rampLen * 0.5 },
      rotationEuler: { x: angle, y: 0, z: 0 },
      surface: 'concrete',
    });

    // Top landing platform.
    this.addStaticBlock(
      [cx, totalRise * 0.5, startZ - totalRun - 1.3],
      [width, totalRise, 3.0],
      '#5b6772',
      'tile',
      0.6
    );
  }

  private buildCrouchTunnel(cx: number, cz: number): void {
    const length = 7.0;
    const width = 2.6;
    const roofY = 1.3; // Standing 1.78m blocked; crouched 1.08m fits cleanly.
    this.addStaticBlock([cx - width * 0.5 - 0.2, 1.0, cz], [0.4, 2.0, length], '#586069', 'concrete');
    this.addStaticBlock([cx + width * 0.5 + 0.2, 1.0, cz], [0.4, 2.0, length], '#586069', 'concrete');
    this.addStaticBlock([cx, roofY + 0.25, cz], [width + 0.8, 0.5, length], '#e89d3c', 'metal_grate', 0.65);
  }

  private buildSlope(
    cx: number,
    cz: number,
    deg: number,
    color: string,
    _label: string
  ): void {
    const rad = THREE.MathUtils.degToRad(deg);
    const len = 5.4;
    const thick = 0.3;
    const centerY = Math.sin(rad) * (len * 0.5) - thick * 0.4;

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, thick, len),
      new THREE.MeshStandardMaterial({ color, roughness: 0.78 })
    );
    mesh.position.set(cx, centerY, cz);
    mesh.rotation.x = rad;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: cx, y: centerY, z: cz },
      halfExtents: { x: 1.3, y: thick * 0.5, z: len * 0.5 },
      rotationEuler: { x: rad, y: 0, z: 0 },
      surface: 'concrete',
    });
  }

  private buildDoorwayAndCorridor(
    cx: number,
    cz: number,
    deps: GymSceneDeps
  ): void {
    // 1.10m clear doorway frame.
    this.addStaticBlock([cx - 1.15, 1.4, cz - 2.2], [1.2, 2.8, 0.35], '#737c86', 'concrete');
    this.addStaticBlock([cx + 1.15, 1.4, cz - 2.2], [1.2, 2.8, 0.35], '#737c86', 'concrete');
    this.addStaticBlock([cx, 2.5, cz - 2.2], [1.1, 0.6, 0.35], '#737c86', 'concrete');

    // Interactive hinged security door mounted cleanly inside the frame.
    const pivot = new THREE.Group();
    pivot.position.set(cx - 0.55, 1.1, cz - 2.2);
    const doorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 2.2, 0.08),
      new THREE.MeshStandardMaterial({
        color: '#3f515e',
        roughness: 0.45,
        metalness: 0.55,
      })
    );
    doorMesh.position.set(0.55, 0, 0);
    doorMesh.castShadow = true;
    doorMesh.receiveShadow = true;
    pivot.add(doorMesh);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.04, 0.14),
      new THREE.MeshStandardMaterial({ color: '#e89d3c', metalness: 0.6, roughness: 0.3 })
    );
    handle.position.set(0.92, -0.05, 0.07);
    pivot.add(handle);
    this.scene.add(pivot);

    deps.interaction.register(
      new HingedDoorInteractable({
        id: 'm3_security_door',
        pivot,
        doorWidth: 1.1,
        doorHeight: 2.2,
        doorThickness: 0.08,
        openAngleRad: -Math.PI * 0.52,
        scope: SCENE_SCOPE,
        physics: this.physics,
        initiallyLocked: true,
        openLabel: deps.t('interact.open_door'),
        closeLabel: deps.t('interact.close_door'),
        unlockLabel: deps.t('interact.unlock_door'),
        lockedLabel: `${deps.t('interact.locked_needs')} ${deps.t('item.lab_keycard.name')}`,
        hasKey: () => deps.inventory.hasItem('lab_keycard'),
        onLockedAttempt: () => {
          deps.narrative.showSubtitle(deps.t('sub.m3_door_locked'), 2.8, 'DAN');
        },
        onUnlocked: () => {
          deps.narrative.setFlag('m3.door_unlocked', true);
          deps.narrative.playSequence([
            {
              run: () =>
                deps.narrative.showSubtitle(
                  deps.t('sub.m3_door_unlocked'),
                  4.5,
                  'SYSTEM'
                ),
            },
            {
              waitSec: 0.3,
              run: () => deps.onAutoCheckpoint('door_unlocked'),
            },
          ]);
        },
      })
    );

    // 2.20m wide corridor behind doorway.
    this.addStaticBlock([cx - 1.25, 1.4, cz + 1.8], [0.3, 2.8, 8.0], '#646e78', 'concrete');
    this.addStaticBlock([cx + 1.25, 1.4, cz + 1.8], [0.3, 2.8, 8.0], '#646e78', 'concrete');
  }

  private buildInteractionLab(cx: number, cz: number, deps: GymSceneDeps): void {
    // Workbench on left with Flashlight, Water, and Memo note.
    this.addStaticBlock([cx - 2.1, 0.44, cz], [2.4, 0.88, 0.9], '#6e523a', 'wood', 0.72);

    // Collectible Compact Flashlight.
    const flashGroup = new THREE.Group();
    flashGroup.position.set(cx - 2.75, 0.94, cz + 0.08);
    const flashBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: '#1b2026', metalness: 0.8, roughness: 0.3 })
    );
    flashBody.rotation.z = Math.PI * 0.5;
    flashGroup.add(flashBody);
    const flashLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#e89d3c', emissiveIntensity: 1.5 })
    );
    flashLens.rotation.z = Math.PI * 0.5;
    flashLens.position.x = 0.125;
    flashGroup.add(flashLens);
    this.scene.add(flashGroup);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'm3_flashlight',
        mesh: flashGroup,
        sensorPos: { x: cx - 2.75, y: 0.96, z: cz + 0.08 },
        halfExtents: { x: 0.22, y: 0.16, z: 0.18 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.flashlight.name')}`,
        onCollect: () => {
          deps.inventory.addItem('flashlight', 1);
          deps.narrative.setFlag('m3.flashlight_taken', true);
          deps.narrative.showSubtitle(deps.t('sub.m3_flashlight'), 3.2, 'DAN');
          deps.onAutoCheckpoint('flashlight_taken');
        },
      })
    );

    // Collectible Bottled Water.
    const waterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10),
      new THREE.MeshStandardMaterial({
        color: '#8bd0eb',
        roughness: 0.18,
        transparent: true,
        opacity: 0.85,
      })
    );
    waterMesh.position.set(cx - 2.05, 0.99, cz + 0.05);
    this.scene.add(waterMesh);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'm3_water',
        mesh: waterMesh,
        sensorPos: { x: cx - 2.05, y: 1.0, z: cz + 0.05 },
        halfExtents: { x: 0.16, y: 0.2, z: 0.16 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.water.name')}`,
        onCollect: () => {
          deps.inventory.addItem('water', 1);
        },
      })
    );

    // Readable Utility Memo Note.
    const noteMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.012, 0.32),
      new THREE.MeshStandardMaterial({ color: '#ece7da', roughness: 0.92 })
    );
    noteMesh.position.set(cx - 1.35, 0.89, cz + 0.1);
    noteMesh.rotation.y = 0.18;
    this.scene.add(noteMesh);

    deps.interaction.register(
      new ReadableNoteInteractable({
        id: 'm3_memo_note',
        sensorPos: { x: cx - 1.35, y: 0.95, z: cz + 0.1 },
        halfExtents: { x: 0.2, y: 0.14, z: 0.24 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.read')} ${deps.t('item.memo_evac.name')}`,
        onRead: () => {
          deps.inventory.addItem('memo_evac', 1);
          deps.bus.emit('note:open', {
            title: deps.t('note.m3_memo.title'),
            body: deps.t('note.m3_memo.body'),
          });
        },
      })
    );

    // Utility Desk on right with 2 sliding drawers (gating loot inside!).
    const deskX = cx + 2.1;
    this.addStaticBlock([deskX, 0.86, cz], [2.4, 0.08, 0.9], '#56606b', 'metal_grate', 0.55);
    this.addStaticBlock([deskX - 1.12, 0.41, cz], [0.12, 0.82, 0.86], '#3c434a', 'metal_grate', 0.6);
    this.addStaticBlock([deskX + 1.12, 0.41, cz], [0.12, 0.82, 0.86], '#3c434a', 'metal_grate', 0.6);
    this.addStaticBlock([deskX, 0.41, cz - 0.38], [2.12, 0.82, 0.1], '#3c434a', 'metal_grate', 0.6);

    const drawer1 = this.createSlidingDrawer(
      'm3_drawer_left',
      deskX - 0.5,
      0.66,
      cz + 0.04,
      deps
    );
    const batteryMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 0.11),
      new THREE.MeshStandardMaterial({ color: '#d89b32', metalness: 0.4, roughness: 0.35 })
    );
    batteryMesh.position.set(0, -0.02, 0.04);
    drawer1.group.add(batteryMesh);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'm3_battery',
        mesh: batteryMesh,
        sensorPos: { x: deskX - 0.5, y: 0.66, z: cz + 0.42 },
        halfExtents: { x: 0.18, y: 0.14, z: 0.18 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.battery.name')}`,
        isGateOpen: () => drawer1.controller.isAccessibleForLoot,
        onCollect: () => {
          deps.inventory.addItem('battery', 2);
        },
      })
    );

    const drawer2 = this.createSlidingDrawer(
      'm3_drawer_right',
      deskX + 0.5,
      0.66,
      cz + 0.04,
      deps
    );
    const keycardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.016, 0.095),
      new THREE.MeshStandardMaterial({
        color: '#5cc2d8',
        emissive: '#2e88a3',
        emissiveIntensity: 0.9,
        roughness: 0.25,
      })
    );
    keycardMesh.position.set(0, -0.04, 0.06);
    drawer2.group.add(keycardMesh);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'm3_keycard',
        mesh: keycardMesh,
        sensorPos: { x: deskX + 0.5, y: 0.66, z: cz + 0.44 },
        halfExtents: { x: 0.18, y: 0.14, z: 0.18 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.lab_keycard.name')}`,
        isGateOpen: () => drawer2.controller.isAccessibleForLoot,
        onCollect: () => {
          deps.inventory.addItem('lab_keycard', 1);
          deps.narrative.setFlag('m3.keycard_taken', true);
          deps.onAutoCheckpoint('keycard_taken');
        },
      })
    );
  }

  private createSlidingDrawer(
    id: string,
    x: number,
    y: number,
    z: number,
    deps: GymSceneDeps
  ): { group: THREE.Group; controller: SlidingDrawerInteractable } {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.18, 0.72),
      new THREE.MeshStandardMaterial({ color: '#454e57', roughness: 0.55, metalness: 0.3 })
    );
    group.add(body);

    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.22, 0.06),
      new THREE.MeshStandardMaterial({ color: '#6b7580', roughness: 0.5, metalness: 0.25 })
    );
    face.position.z = 0.36;
    group.add(face);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.04, 0.07),
      new THREE.MeshStandardMaterial({ color: '#e89d3c', metalness: 0.65, roughness: 0.3 })
    );
    handle.position.set(0, 0, 0.42);
    group.add(handle);

    this.scene.add(group);

    const controller = new SlidingDrawerInteractable({
      id,
      group,
      closedPos: new THREE.Vector3(x, y, z),
      slideDelta: new THREE.Vector3(0, 0, 0.38),
      halfExtents: { x: 0.46, y: 0.14, z: 0.44 },
      scope: SCENE_SCOPE,
      physics: this.physics,
      openLabel: deps.t('interact.open_drawer'),
      closeLabel: deps.t('interact.close_drawer'),
    });
    deps.interaction.register(controller);
    return { group, controller };
  }

  private addStaticBlock(
    pos: [number, number, number],
    size: [number, number, number],
    color: string,
    surface: SurfaceType,
    roughness = 0.82,
    metalness = 0.06,
    map?: THREE.Texture
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshStandardMaterial({ color, roughness, metalness, map })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = pos[1] > 0.1;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: pos[0], y: pos[1], z: pos[2] },
      halfExtents: { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      surface,
    });
  }

  private addSign(
    pos: [number, number, number],
    title: string,
    subtitle: string,
    rotY: number
  ): void {
    const tex = this.assets.track(SCENE_SCOPE, makeSignTexture(title, subtitle));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 0.85),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
  }

  dispose(): void {
    this.keyLight.shadow.map?.dispose();
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
