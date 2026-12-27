import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import {
  INTERACTABLE_SENSOR_GROUPS,
  STATIC_WORLD_GROUPS,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';
import {
  makeEvacMapTexture,
  makePlasterWallTexture,
  makeRugTexture,
  makeSkylineWindowTexture,
  makeSmokePuffTexture,
  makeStickyNotesTexture,
  makeTileTexture,
  makeWoodFloorTexture,
} from '@/engine/ProceduralTextures';
import {
  CollectibleInteractable,
  HingedDoorInteractable,
  ReadableNoteInteractable,
  SlidingDrawerInteractable,
} from '@/gameplay/Interactables';
import type {
  InteractableEntity,
  InteractionSystem,
} from '@/gameplay/InteractionSystem';
import type { InventorySystem } from '@/gameplay/InventorySystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:apt_4b';

export interface Apt4BDeps {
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
  onExitApartment: () => void;
}

class SimpleActionInteractable implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance: number;
  private readonly getLabel: () => string;
  private readonly onUse: () => void;

  constructor(opts: {
    id: string;
    sensorPos: { x: number; y: number; z: number };
    halfExtents: { x: number; y: number; z: number };
    physics: PhysicsWorld;
    getLabel: () => string;
    onUse: () => void;
    maxDistance?: number;
  }) {
    this.id = opts.id;
    this.getLabel = opts.getLabel;
    this.onUse = opts.onUse;
    this.maxDistance = opts.maxDistance ?? 2.45;
    const col = opts.physics.addStaticBox(SCENE_SCOPE, {
      center: opts.sensorPos,
      halfExtents: opts.halfExtents,
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    this.colliderHandle = col.handle;
  }

  isEnabled(): boolean {
    return true;
  }
  canInteract(): boolean {
    return true;
  }
  getPromptText(): string {
    return this.getLabel();
  }
  onInteract(): void {
    this.onUse();
  }
}

class SlidingGlassDoor implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 2.6;
  private readonly panel: THREE.Object3D;
  private readonly closedX: number;
  private readonly slideX: number;
  private readonly solidBody;
  private readonly sensorBody;
  private readonly physics: PhysicsWorld;
  private readonly openLabel: string;
  private readonly closeLabel: string;
  private open = false;
  private progress = 0;
  private readonly onToggleOpen?: (open: boolean) => void;

  constructor(opts: {
    id: string;
    panel: THREE.Object3D;
    closedX: number;
    slideX: number;
    y: number;
    z: number;
    width: number;
    height: number;
    physics: PhysicsWorld;
    openLabel: string;
    closeLabel: string;
    onToggleOpen?: (open: boolean) => void;
  }) {
    this.id = opts.id;
    this.panel = opts.panel;
    this.closedX = opts.closedX;
    this.slideX = opts.slideX;
    this.physics = opts.physics;
    this.openLabel = opts.openLabel;
    this.closeLabel = opts.closeLabel;
    this.onToggleOpen = opts.onToggleOpen;

    const solid = opts.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: opts.closedX, y: opts.y, z: opts.z },
      halfExtents: { x: opts.width * 0.5, y: opts.height * 0.5, z: 0.05 },
      surface: 'tile',
      collisionGroups: STATIC_WORLD_GROUPS,
    });
    const sp = solid.parent();
    if (!sp) throw new Error('Balcony door missing solid body');
    this.solidBody = sp;

    const sensor = opts.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: opts.closedX, y: opts.y, z: opts.z },
      halfExtents: { x: opts.width * 0.5, y: opts.height * 0.5, z: 0.16 },
      collisionGroups: INTERACTABLE_SENSOR_GROUPS,
      sensor: true,
    });
    const senp = sensor.parent();
    if (!senp) throw new Error('Balcony door missing sensor body');
    this.sensorBody = senp;
    this.colliderHandle = sensor.handle;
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
    this.onToggleOpen?.(this.open);
  }
  update(dt: number): void {
    const target = this.open ? 1 : 0;
    if (this.progress === target) return;
    this.progress =
      this.progress < target
        ? Math.min(target, this.progress + dt * 2.2)
        : Math.max(target, this.progress - dt * 2.2);
    const t = this.progress * this.progress * (3 - 2 * this.progress);
    const nx = this.closedX + this.slideX * t;
    this.panel.position.x = nx;
    this.physics.setBodyTransform(this.solidBody, {
      x: nx,
      y: this.panel.position.y,
      z: this.panel.position.z,
    });
    this.physics.setBodyTransform(this.sensorBody, {
      x: nx,
      y: this.panel.position.y,
      z: this.panel.position.z,
    });
  }
  getState(): Record<string, boolean> {
    return { open: this.open };
  }
  applyState(state: Record<string, boolean | number>): void {
    this.open = Boolean(state.open);
    this.progress = this.open ? 1 : 0;
    const nx = this.closedX + this.slideX * this.progress;
    this.panel.position.x = nx;
    this.physics.setBodyTransform(this.solidBody, {
      x: nx,
      y: this.panel.position.y,
      z: this.panel.position.z,
    });
    this.physics.setBodyTransform(this.sensorBody, {
      x: nx,
      y: this.panel.position.y,
      z: this.panel.position.z,
    });
  }
  reset(): void {
    this.applyState({ open: false });
  }
}

/**
 * Milestone 4 — Apartment 4B vertical slice (Port Halcyon, 10:00 AM).
 * Includes bedroom wake-up, living room TV/laptop, kitchen drawers, compact
 * bathroom, entry hall evac map/keys, sliding glass balcony door, and a live
 * exterior vista with police strobes, smoke plumes, and helicopter flyover.
 */
export interface CompassWaypoint {
  x: number;
  z: number;
  kind: 'item' | 'objective' | 'exit';
  label: string;
}

interface AptBeacon {
  id: string;
  group: THREE.Group;
  baseY: number;
  x: number;
  z: number;
  kind: 'item' | 'objective' | 'exit';
  label: string;
  isActive: () => boolean;
}

export class Apartment4BScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [-3.0, 0, -2.5];
  readonly spawnYaw = -0.35; // Facing living room/balcony glow gently.

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: Apt4BDeps;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly laptopScreenMat: THREE.MeshStandardMaterial;
  private readonly phoneScreenMat: THREE.MeshStandardMaterial;
  private readonly tvCanvas: HTMLCanvasElement;
  private readonly tvCtx: CanvasRenderingContext2D | null;
  private readonly tvTexture: THREE.CanvasTexture;
  private readonly tvScreenMat: THREE.MeshStandardMaterial;
  private tvOn = true;
  private tvTick = 0;

  private readonly bedLamp: THREE.PointLight;
  private readonly livingLamp: THREE.PointLight;
  private readonly strobeMatsRed: THREE.MeshStandardMaterial[] = [];
  private readonly strobeMatsBlue: THREE.MeshStandardMaterial[] = [];
  private readonly streetStrobeRed: THREE.PointLight;
  private readonly streetStrobeBlue: THREE.PointLight;
  private readonly smokePuffs: THREE.Mesh[] = [];
  private readonly helicopter: THREE.Group;
  private readonly mainRotor: THREE.Object3D;
  private chopperActive = false;
  private chopperTime = 0;
  private dynamicStrobesEnabled = true;

  private elapsed = 0;
  private balconyTriggered = false;
  private readonly beacons: AptBeacon[] = [];

  constructor(deps: Apt4BDeps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9bc0e3');
    this.scene.fog = new THREE.FogExp2('#a6c1da', 0.0085);

    // Bright morning skylight vs. warm interior floor bounce.
    const hemi = new THREE.HemisphereLight('#deeeff', '#7d6249', 1.25);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#fff2da', 2.05);
    this.keyLight.position.set(12, 22, -26);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 70;
    const d = 14;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // Warm interior practical lamps for immediate cozy-vs-crisis contrast.
    this.bedLamp = new THREE.PointLight('#f5b971', 5.2, 8.5, 1.8);
    this.bedLamp.position.set(-2.9, 1.05, -3.55);
    this.scene.add(this.bedLamp);

    this.livingLamp = new THREE.PointLight('#f2c086', 7.5, 12, 1.6);
    this.livingLamp.position.set(2.1, 2.55, -1.2);
    this.scene.add(this.livingLamp);

    // Shared procedural textures.
    const woodTex = this.assets.track(SCENE_SCOPE, makeWoodFloorTexture(5, 4));
    const wallTex = this.assets.track(SCENE_SCOPE, makePlasterWallTexture('#cbc4b9', 3, 1));
    const bathTileTex = this.assets.track(SCENE_SCOPE, makeTileTexture('#b8c4c7', '#7f8c90', 3, 3));
    const kitchenTileTex = this.assets.track(SCENE_SCOPE, makeTileTexture('#c9c5bc', '#8b857c', 4, 3));
    const rugTex = this.assets.track(SCENE_SCOPE, makeRugTexture());
    const mapTex = this.assets.track(SCENE_SCOPE, makeEvacMapTexture());
    const stickyTex = this.assets.track(SCENE_SCOPE, makeStickyNotesTexture());

    // TV dynamic canvas texture.
    this.tvCanvas = document.createElement('canvas');
    this.tvCanvas.width = 256;
    this.tvCanvas.height = 144;
    this.tvCtx = this.tvCanvas.getContext('2d');
    this.tvTexture = this.assets.track(
      SCENE_SCOPE,
      new THREE.CanvasTexture(this.tvCanvas)
    );
    this.tvTexture.colorSpace = THREE.SRGBColorSpace;
    this.drawTvFrame(0);

    this.laptopScreenMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      emissive: '#e89d3c',
      emissiveIntensity: 1.6,
      roughness: 0.15,
    });
    this.phoneScreenMat = new THREE.MeshStandardMaterial({
      color: '#141a22',
      emissive: '#e89d3c',
      emissiveIntensity: 2.0,
      roughness: 0.12,
    });
    this.tvScreenMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: this.tvTexture,
      emissiveMap: this.tvTexture,
      emissive: '#ffffff',
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });

    // --- 1. FLOORS & CEILING ---
    this.addStaticBox([0, -0.15, 0], [11.2, 0.3, 8.6], '#ffffff', 'wood', 0.68, 0.04, woodTex);
    // Tile floor overlays (visual + physics tag via slight raised flush tile).
    this.addVisualBox([3.65, 0.008, 2.55], [3.6, 0.015, 3.3], '#ffffff', 0.45, 0.05, kitchenTileTex);
    this.addStaticBox([-3.95, 0.008, 2.55], [3.0, 0.015, 3.3], '#ffffff', 'tile', 0.38, 0.08, bathTileTex);
    // Balcony concrete slab.
    this.addStaticBox([2.1, -0.12, -5.05], [4.5, 0.24, 1.7], '#7f848a', 'concrete', 0.85);
    // Ceiling.
    this.addStaticBox([0, 3.12, 0], [11.4, 0.24, 8.8], '#d8d4cd', 'concrete', 0.94);

    // --- 2. EXTERIOR SHELL WALLS ---
    // West wall.
    this.addStaticBox([-5.6, 1.5, 0], [0.22, 3.0, 8.8], '#d2ccc2', 'concrete', 0.9, 0, wallTex);
    // East wall.
    this.addStaticBox([5.6, 1.5, 0], [0.22, 3.0, 8.8], '#d2ccc2', 'concrete', 0.9, 0, wallTex);
    // South wall with front door opening (x in [0.0, 1.1]).
    this.addStaticBox([-2.8, 1.5, 4.35], [5.6, 3.0, 0.22], '#d2ccc2', 'concrete', 0.9, 0, wallTex);
    this.addStaticBox([3.35, 1.5, 4.35], [4.5, 3.0, 0.22], '#d2ccc2', 'concrete', 0.9, 0, wallTex);
    this.addStaticBox([0.55, 2.6, 4.35], [1.1, 0.8, 0.22], '#d2ccc2', 'concrete', 0.9, 0, wallTex);

    // North window wall (z = -4.3):
    // Left pier, bedroom glass window, center pier, balcony sliding opening [0.6..2.5], right pier.
    this.addStaticBox([-5.0, 1.5, -4.3], [1.2, 3.0, 0.22], '#cbc5ba', 'concrete', 0.9, 0, wallTex);
    // Bedroom window sill + lintel + glass pane.
    this.addStaticBox([-3.15, 0.48, -4.3], [2.5, 0.96, 0.22], '#cbc5ba', 'concrete', 0.9);
    this.addStaticBox([-3.15, 2.68, -4.3], [2.5, 0.64, 0.22], '#cbc5ba', 'concrete', 0.9);
    this.addVisualBox([-3.15, 1.66, -4.3], [2.5, 1.4, 0.04], '#a4bfd1', 0.08, 0.1, undefined, 0.24);
    // Center pier.
    this.addStaticBox([-0.65, 1.5, -4.3], [2.5, 3.0, 0.22], '#cbc5ba', 'concrete', 0.9, 0, wallTex);
    // Balcony header lintel above opening [0.6..2.5].
    this.addStaticBox([1.55, 2.65, -4.3], [1.9, 0.7, 0.22], '#cbc5ba', 'concrete', 0.9);
    // Right living wall with fixed tall window.
    this.addStaticBox([3.1, 1.5, -4.3], [1.2, 3.0, 0.22], '#cbc5ba', 'concrete', 0.9, 0, wallTex);
    this.addStaticBox([4.6, 0.48, -4.3], [1.9, 0.96, 0.22], '#cbc5ba', 'concrete', 0.9);
    this.addStaticBox([4.6, 2.68, -4.3], [1.9, 0.64, 0.22], '#cbc5ba', 'concrete', 0.9);
    this.addVisualBox([4.6, 1.66, -4.3], [1.9, 1.4, 0.04], '#a4bfd1', 0.08, 0.1, undefined, 0.22);

    // Balcony sliding glass door!
    this.buildBalcony(deps);

    // --- 3. INTERIOR PARTITIONS ---
    // Bedroom / Living partition at x = -0.8 (doorway gap z in [-1.5, -0.3]).
    this.addStaticBox([-0.8, 1.5, -2.9], [0.16, 3.0, 2.8], '#d2ccc2', 'concrete', 0.9, 0, wallTex);
    this.addStaticBox([-0.8, 1.5, 0.3], [0.16, 3.0, 1.2], '#d2ccc2', 'concrete', 0.9, 0, wallTex);
    this.addStaticBox([-0.8, 2.6, -0.9], [0.16, 0.8, 1.2], '#d2ccc2', 'concrete', 0.9);

    // South bedroom / Bathroom divider at z = +0.9 (x in [-5.5, -2.4]).
    this.addStaticBox([-3.95, 1.5, 0.9], [3.1, 3.0, 0.16], '#c6c0b6', 'concrete', 0.9, 0, wallTex);
    // Bathroom east wall at x = -2.4 (doorway gap z in [1.95, 3.05]).
    this.addStaticBox([-2.4, 1.5, 1.42], [0.16, 3.0, 1.05], '#c6c0b6', 'concrete', 0.9);
    this.addStaticBox([-2.4, 1.5, 3.68], [0.16, 3.0, 1.25], '#c6c0b6', 'concrete', 0.9);
    this.addStaticBox([-2.4, 2.6, 2.5], [0.16, 0.8, 1.1], '#c6c0b6', 'concrete', 0.9);

    // --- 4. FURNISHINGS & INTERACTABLES ---
    this.buildBedroom(deps);
    this.buildBathroom(deps);
    this.buildLivingRoom(rugTex, deps);
    this.buildKitchen(stickyTex, deps);
    this.buildEntryHall(mapTex, deps);

    // --- 5. EXTERIOR PORT HALCYON VISTA & SCRIPTED HELICOPTER ---
    const chopperRefs = this.buildExteriorVista();
    this.helicopter = chopperRefs.group;
    this.mainRotor = chopperRefs.rotor;
    this.streetStrobeRed = chopperRefs.redLight;
    this.streetStrobeBlue = chopperRefs.blueLight;

    // Subtle sunlit dust motes drifting across living room light shaft.
    this.buildDustMotes();

    // Lived-in architectural trim (baseboards, window mullions, linen curtains).
    this.buildArchitecturalDetails();

    this.buildItemBeacons();
    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  /**
   * Adds glowing green floating diamond pointers + subtle rings above every
   * collectible item and objective inside Apartment 4B so players immediately
   * spot what to grab and where to go.
   */
  private buildItemBeacons(): void {
    const specs: Array<{
      id: string;
      x: number;
      y: number;
      z: number;
      kind: 'item' | 'objective' | 'exit';
      label: string;
      isActive: () => boolean;
    }> = [
      {
        id: 'phone',
        x: -2.78,
        y: 0.96,
        z: -3.44,
        kind: 'item',
        label: 'Phone',
        isActive: () => !this.deps.inventory.hasItem('phone'),
      },
      {
        id: 'gauze',
        x: -4.85,
        y: 1.24,
        z: 2.15,
        kind: 'item',
        label: 'Gauze',
        isActive: () => !this.deps.inventory.hasItem('gauze'),
      },
      {
        id: 'water',
        x: 3.85,
        y: 1.38,
        z: 3.72,
        kind: 'item',
        label: 'Water',
        isActive: () => !this.deps.inventory.hasItem('water'),
      },
      {
        id: 'flashlight',
        x: 2.55,
        y: 0.98,
        z: 3.38,
        kind: 'item',
        label: 'Flashlight',
        isActive: () => !this.deps.inventory.hasItem('flashlight'),
      },
      {
        id: 'battery',
        x: 3.45,
        y: 0.98,
        z: 3.38,
        kind: 'item',
        label: 'Battery',
        isActive: () => !this.deps.inventory.hasItem('battery'),
      },
      {
        id: 'apt_keys',
        x: 1.32,
        y: 1.66,
        z: 4.12,
        kind: 'item',
        label: 'Keys',
        isActive: () => !this.deps.inventory.hasItem('apt_keys'),
      },
      {
        id: 'balcony',
        x: 2.2,
        y: 1.48,
        z: -4.55,
        kind: 'objective',
        label: 'Balcony',
        isActive: () => !this.deps.narrative.hasFlag('prologue.balcony_seen'),
      },
      {
        id: 'laptop',
        x: 0.32,
        y: 1.32,
        z: -2.92,
        kind: 'objective',
        label: 'Laptop',
        isActive: () =>
          this.deps.narrative.hasFlag('prologue.balcony_seen') &&
          !this.deps.narrative.hasFlag('prologue.broadcast_watched'),
      },
      {
        id: 'exit',
        x: 0.55,
        y: 1.68,
        z: 4.12,
        kind: 'exit',
        label: 'Exit',
        isActive: () => this.checkSuppliesReady(),
      },
    ];

    const itemMat = new THREE.MeshBasicMaterial({ color: '#39f085' });
    const objMat = new THREE.MeshBasicMaterial({ color: '#38e8d6' });
    const exitMat = new THREE.MeshBasicMaterial({ color: '#ffbe4d' });
    const diamondGeom = new THREE.OctahedronGeometry(0.11, 0);
    const arrowGeom = new THREE.ConeGeometry(0.085, 0.19, 4);
    const ringGeom = new THREE.RingGeometry(0.16, 0.22, 20);

    for (const s of specs) {
      const grp = new THREE.Group();
      grp.position.set(s.x, s.y, s.z);
      const mat = s.kind === 'exit' ? exitMat : s.kind === 'objective' ? objMat : itemMat;

      const diamond = new THREE.Mesh(diamondGeom, mat);
      diamond.position.y = 0.22;
      grp.add(diamond);

      const arrow = new THREE.Mesh(arrowGeom, mat);
      arrow.rotation.x = Math.PI;
      arrow.position.y = 0.0;
      grp.add(arrow);

      const ringMat = mat.clone();
      ringMat.side = THREE.DoubleSide;
      ringMat.transparent = true;
      ringMat.opacity = 0.72;
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.y = -0.18;
      grp.add(ring);

      this.scene.add(grp);
      this.beacons.push({
        id: s.id,
        group: grp,
        baseY: s.y,
        x: s.x,
        z: s.z,
        kind: s.kind,
        label: s.label,
        isActive: s.isActive,
      });
    }
  }

  getCompassWaypoints(): CompassWaypoint[] {
    const out: CompassWaypoint[] = [];
    for (const b of this.beacons) {
      if (b.isActive()) {
        out.push({ x: b.x, z: b.z, kind: b.kind, label: b.label });
      }
    }
    return out;
  }

  private buildArchitecturalDetails(): void {
    // Soft linen curtains flanking the balcony glass sliding door.
    const curtainMat = new THREE.MeshStandardMaterial({
      color: '#d8d2c7',
      roughness: 0.94,
    });
    for (const cx of [0.42, 2.68]) {
      const drape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 2.55, 8),
        curtainMat
      );
      drape.position.set(cx, 1.45, -4.1);
      drape.scale.set(1.2, 1.0, 0.65);
      this.scene.add(drape);
    }
    // Curtain rod.
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 2.65, 8),
      new THREE.MeshStandardMaterial({ color: '#2b2f35', metalness: 0.7, roughness: 0.35 })
    );
    rod.rotation.z = Math.PI * 0.5;
    rod.position.set(1.55, 2.75, -4.1);
    this.scene.add(rod);

    // Dark walnut baseboard trims grounding every main wall cleanly.
    const trimMat = new THREE.MeshStandardMaterial({ color: '#3b2b1f', roughness: 0.72 });
    const baseSpecs: Array<[number, number, number, number, number]> = [
      [-5.48, 0.06, 0, 0.05, 8.5],
      [5.48, 0.06, 0, 0.05, 8.5],
      [-2.8, 0.06, 4.22, 5.4, 0.05],
      [3.3, 0.06, 4.22, 4.4, 0.05],
    ];
    for (const [x, y, z, w, d] of baseSpecs) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), trimMat);
      b.position.set(x, y, z);
      this.scene.add(b);
    }

    // Minimalist framed skyline print above sofa area.
    this.addVisualBox([-0.71, 1.72, -2.5], [0.04, 0.72, 1.15], '#24292e', 0.4);
    this.addVisualBox([-0.69, 1.72, -2.5], [0.03, 0.58, 1.0], '#5a7085', 0.75);
  }

  private buildDustMotes(): void {
    const count = 90;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 9.5;
      pos[i * 3 + 1] = 0.6 + Math.random() * 2.1;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 7.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      color: '#f2e8d5',
      size: 0.036,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(g, m));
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
      this.streetStrobeRed.intensity = 0;
      this.streetStrobeBlue.intensity = 0;
    }
  }

  syncFromFlags(): void {
    this.balconyTriggered = this.deps.narrative.hasFlag('prologue.balcony_seen');
    if (this.balconyTriggered) {
      this.chopperActive = true;
    }
  }

  resetSceneFlags(): void {
    this.balconyTriggered = false;
    this.chopperActive = false;
    this.chopperTime = 0;
  }

  checkSuppliesReady(): boolean {
    const inv = this.deps.inventory;
    const hasCore =
      inv.hasItem('phone') &&
      inv.hasItem('apt_keys') &&
      inv.hasItem('flashlight');
    const hasSupply =
      inv.hasItem('water') || inv.hasItem('battery') || inv.hasItem('gauze');
    return hasCore && hasSupply;
  }

  evaluateSupplyGoal(): void {
    if (
      this.deps.narrative.hasFlag('prologue.broadcast_watched') &&
      !this.deps.narrative.hasFlag('prologue.supplies_ready') &&
      this.checkSuppliesReady()
    ) {
      this.deps.narrative.setFlag('prologue.supplies_ready', true);
      this.deps.narrative.showSubtitle(
        this.deps.t('sub.supplies_done'),
        3.6,
        'DAN'
      );
      this.deps.onAutoCheckpoint('apt_supplies_ready');
    }
  }

  fixedUpdate(fixedDt: number, playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;

    // Animate glowing green item & objective pointer beacons!
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      if (!b) continue;
      const show = b.isActive();
      b.group.visible = show;
      if (show) {
        b.group.position.y = b.baseY + Math.sin(this.elapsed * 3.8 + i * 0.9) * 0.085;
        b.group.rotation.y += fixedDt * 1.9;
      }
    }

    // Subtle pulsing alert screens draw eye naturally.
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.5);
    if (!this.deps.narrative.hasFlag('prologue.broadcast_watched')) {
      this.laptopScreenMat.emissiveIntensity = 1.0 + pulse * 1.4;
    } else {
      this.laptopScreenMat.emissiveIntensity = 0.6;
    }
    if (!this.deps.inventory.hasItem('phone')) {
      this.phoneScreenMat.emissiveIntensity = 0.8 + pulse * 1.9;
    }

    // Exterior emergency cruiser strobes visible through windows & balcony.
    const cycle = this.elapsed % 1.3;
    const redOn = cycle < 0.14 || (cycle > 0.24 && cycle < 0.36);
    const blueOn =
      (cycle > 0.65 && cycle < 0.78) || (cycle > 0.88 && cycle < 1.0);
    for (const m of this.strobeMatsRed) m.emissiveIntensity = redOn ? 4.8 : 0.2;
    for (const m of this.strobeMatsBlue) m.emissiveIntensity = blueOn ? 4.8 : 0.2;
    if (this.dynamicStrobesEnabled) {
      this.streetStrobeRed.intensity = redOn ? 65 : 0;
      this.streetStrobeBlue.intensity = blueOn ? 65 : 0;
    }

    // Animate drifting smoke column billboards.
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const puff = this.smokePuffs[i];
      if (!puff) continue;
      puff.position.y += fixedDt * (0.45 + (i % 3) * 0.12);
      puff.position.x += fixedDt * 0.18;
      if (puff.position.y > 18) {
        puff.position.y = -9;
        puff.position.x = -10 + (i % 4) * 1.4;
      }
    }

    // Balcony vista trigger -> helicopter sweep!
    if (
      !this.balconyTriggered &&
      playerPos[2] < -4.25 &&
      playerPos[0] > 0.0 &&
      playerPos[0] < 4.5
    ) {
      this.balconyTriggered = true;
      this.chopperActive = true;
      this.chopperTime = 0;
      this.deps.audio.setExteriorOpenness(1.0);
      this.deps.audio.setChopperActive(true);
      this.deps.audio.setTension(0.48);
      this.deps.narrative.setFlag('prologue.balcony_seen', true);
      this.deps.narrative.showSubtitle(
        this.deps.t('sub.balcony_chopper'),
        4.2,
        'DAN'
      );
      this.deps.onAutoCheckpoint('apt_balcony_seen');
    }

    // Helicopter orbit / dramatic pass.
    this.mainRotor.rotation.y += fixedDt * 24;
    if (this.chopperActive) {
      this.chopperTime += fixedDt;
      const t = Math.min(1, this.chopperTime / 9.0);
      this.helicopter.position.set(
        THREE.MathUtils.lerp(-34, 38, t),
        10.5 + Math.sin(t * Math.PI) * -2.2,
        THREE.MathUtils.lerp(-22, -32, t)
      );
      this.helicopter.rotation.z = -0.14;
      this.helicopter.rotation.y = Math.PI * 0.08;
      if (t >= 1) {
        this.chopperTime = 0;
      }
    } else {
      // Distant idle loop until player steps onto balcony.
      this.helicopter.position.set(
        Math.cos(this.elapsed * 0.14) * 28,
        14.5,
        -38 + Math.sin(this.elapsed * 0.14) * 8
      );
      this.helicopter.rotation.z = -0.06;
    }

    // TV breaking-news ticker redraw at low 4 Hz (zero perf impact!).
    this.tvTick += fixedDt;
    if (this.tvOn && this.tvTick >= 0.25) {
      this.tvTick = 0;
      this.drawTvFrame(this.elapsed);
    }
  }

  private buildBalcony(deps: Apt4BDeps): void {
    // Glass sliding panel (slides left behind pier x = 0.6 -> -0.9).
    const panel = new THREE.Group();
    panel.position.set(1.55, 1.15, -4.3);
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#2c3238',
      metalness: 0.7,
      roughness: 0.3,
    });
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 2.18, 0.04),
      new THREE.MeshStandardMaterial({
        color: '#b6d0e2',
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.28,
      })
    );
    panel.add(glass);
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.08), frameMat);
    topRail.position.y = 1.11;
    panel.add(topRail);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.12), frameMat);
    handle.position.set(0.76, -0.1, 0.05);
    panel.add(handle);
    this.scene.add(panel);

    deps.interaction.register(
      new SlidingGlassDoor({
        id: 'apt_balcony_door',
        panel,
        closedX: 1.55,
        slideX: -1.55,
        y: 1.15,
        z: -4.3,
        width: 1.9,
        height: 2.25,
        physics: this.physics,
        openLabel: deps.t('interact.open_balcony'),
        closeLabel: deps.t('interact.close_balcony'),
        onToggleOpen: (open) => {
          deps.audio.playSfx(open ? 'drawer_open' : 'drawer_close');
          deps.audio.setExteriorOpenness(open ? 1.0 : 0.0);
          deps.audio.setChopperActive(open && this.chopperActive);
        },
      })
    );

    // Safety glass & aluminum balcony railings (prevents falling!).
    this.addStaticBox([2.1, 0.56, -5.85], [4.5, 1.12, 0.08], '#9fb4c4', 'metal_grate', 0.2, 0.2, undefined, 0.35);
    this.addStaticBox([-0.1, 0.56, -5.05], [0.08, 1.12, 1.7], '#9fb4c4', 'metal_grate', 0.2, 0.2, undefined, 0.35);
    this.addStaticBox([4.3, 0.56, -5.05], [0.08, 1.12, 1.7], '#9fb4c4', 'metal_grate', 0.2, 0.2, undefined, 0.35);
    this.addVisualBox([2.1, 1.13, -5.85], [4.5, 0.06, 0.1], '#2d333a', 0.35, 0.7);
  }

  private buildBedroom(deps: Apt4BDeps): void {
    // Bed frame + rumpled duvet + pillows.
    this.addStaticBox([-4.2, 0.28, -2.55], [1.9, 0.56, 2.25], '#4e392a', 'wood', 0.78);
    this.addVisualBox([-4.2, 0.58, -2.55], [1.82, 0.24, 2.15], '#354556', 0.9);
    this.addVisualBox([-4.55, 0.74, -3.32], [0.68, 0.14, 0.42], '#dad4ca', 0.95);
    this.addVisualBox([-3.8, 0.74, -3.32], [0.68, 0.14, 0.42], '#dad4ca', 0.95);

    // Nightstand + warm bedside lamp + buzzing Smartphone!
    this.addStaticBox([-2.9, 0.3, -3.55], [0.56, 0.6, 0.52], '#5e4330', 'wood', 0.72);
    this.addVisualBox([-2.9, 0.68, -3.66], [0.16, 0.18, 0.16], '#40454c', 0.4, 0.6);
    this.addVisualBox([-2.9, 0.88, -3.66], [0.28, 0.22, 0.28], '#f2d39c', 0.8);

    const phoneMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.014, 0.16),
      this.phoneScreenMat
    );
    phoneMesh.position.set(-2.78, 0.615, -3.44);
    phoneMesh.rotation.y = 0.3;
    this.scene.add(phoneMesh);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'apt_phone',
        mesh: phoneMesh,
        sensorPos: { x: -2.78, y: 0.66, z: -3.44 },
        halfExtents: { x: 0.22, y: 0.18, z: 0.22 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.phone.name')}`,
        onCollect: () => {
          deps.inventory.addItem('phone', 1);
          deps.audio.playSfx('pickup');
          deps.bus.emit('phone:open', {});
          this.evaluateSupplyGoal();
        },
      })
    );

    // Drafting desk + rolled blueprint tubes (tells Dan's profession silently).
    this.addStaticBox([-4.95, 0.4, -0.15], [0.95, 0.8, 1.85], '#6b4d38', 'wood', 0.7);
    const tubeMat = new THREE.MeshStandardMaterial({ color: '#e2dcd0', roughness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.68, 10), tubeMat);
      tube.rotation.x = Math.PI * 0.5;
      tube.position.set(-5.05 + i * 0.11, 0.85, -0.25);
      this.scene.add(tube);
    }

    // Bedroom light switch placeholder lamp toggle on partition wall.
    deps.interaction.register(
      new SimpleActionInteractable({
        id: 'apt_bed_lamp',
        sensorPos: { x: -2.9, y: 0.88, z: -3.66 },
        halfExtents: { x: 0.2, y: 0.22, z: 0.2 },
        physics: this.physics,
        getLabel: () => deps.t('interact.toggle_light'),
        onUse: () => {
          this.bedLamp.intensity = this.bedLamp.intensity > 0 ? 0 : 5.2;
        },
      })
    );
  }

  private buildBathroom(deps: Apt4BDeps): void {
    // Sink vanity counter.
    this.addStaticBox([-4.95, 0.44, 2.55], [0.9, 0.88, 1.8], '#d4d8da', 'tile', 0.4);
    // Frosted baked mirror (zero expensive real-time planar reflection!).
    this.addVisualBox([-5.44, 1.55, 2.55], [0.04, 0.92, 1.35], '#8da0ad', 0.28, 0.6);
    // Overhead cool bath light fixture.
    const bathGlow = new THREE.PointLight('#dceef5', 3.4, 6.0, 2);
    bathGlow.position.set(-4.1, 2.6, 2.55);
    this.scene.add(bathGlow);

    // Sterile Gauze pickup on vanity counter.
    const gauzeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.08, 0.14),
      new THREE.MeshStandardMaterial({ color: '#f0f2f4', roughness: 0.65 })
    );
    gauzeMesh.position.set(-4.85, 0.92, 2.15);
    this.scene.add(gauzeMesh);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'apt_gauze',
        mesh: gauzeMesh,
        sensorPos: { x: -4.85, y: 0.96, z: 2.15 },
        halfExtents: { x: 0.22, y: 0.18, z: 0.22 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.gauze.name')}`,
        onCollect: () => {
          deps.inventory.addItem('gauze', 1);
          deps.audio.playSfx('pickup');
          this.evaluateSupplyGoal();
        },
      })
    );
  }

  private buildLivingRoom(rugTex: THREE.Texture, deps: Apt4BDeps): void {
    // Area rug.
    this.addVisualBox([3.1, 0.012, -1.65], [3.0, 0.02, 2.5], '#ffffff', 0.95, 0, rugTex);

    // Walnut sofa facing east TV unit.
    this.addStaticBox([2.45, 0.25, -1.65], [0.95, 0.5, 2.2], '#33404f', 'carpet', 0.92);
    this.addStaticBox([2.06, 0.55, -1.65], [0.22, 0.68, 2.2], '#2c3745', 'carpet', 0.92);

    // Coffee table + half-drunk ceramic mug & paperback.
    this.addStaticBox([3.55, 0.22, -1.65], [0.7, 0.44, 1.25], '#6b4d38', 'wood', 0.66);
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.045, 0.11, 10),
      new THREE.MeshStandardMaterial({ color: '#dcd4c5', roughness: 0.3 })
    );
    mug.position.set(3.52, 0.5, -1.42);
    this.scene.add(mug);
    this.addVisualBox([3.56, 0.46, -1.92], [0.18, 0.04, 0.24], '#8f3f36', 0.8);

    // TV console + live animated breaking-news TV screen.
    this.addStaticBox([5.08, 0.32, -1.65], [0.62, 0.64, 2.1], '#3b332d', 'wood', 0.62);
    this.addVisualBox([5.28, 1.25, -1.65], [0.06, 0.96, 1.65], '#11151b', 0.25, 0.5);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.88), this.tvScreenMat);
    screen.position.set(5.24, 1.25, -1.65);
    screen.rotation.y = -Math.PI * 0.5;
    this.scene.add(screen);

    deps.interaction.register(
      new SimpleActionInteractable({
        id: 'apt_tv',
        sensorPos: { x: 5.15, y: 1.25, z: -1.65 },
        halfExtents: { x: 0.28, y: 0.58, z: 0.9 },
        physics: this.physics,
        getLabel: () => deps.t('interact.toggle_tv'),
        onUse: () => {
          this.tvOn = !this.tvOn;
          this.tvScreenMat.emissiveIntensity = this.tvOn ? 1.0 : 0.0;
          if (!this.tvOn && this.tvCtx) {
            this.tvCtx.fillStyle = '#0c1016';
            this.tvCtx.fillRect(0, 0, 256, 144);
            this.tvTexture.needsUpdate = true;
          }
        },
      })
    );

    // Laptop Desk directly along return sightline from balcony!
    this.addStaticBox([0.32, 0.38, -2.95], [1.15, 0.76, 0.66], '#5e4330', 'wood', 0.68);
    // Laptop base & angled glowing alert screen.
    this.addVisualBox([0.32, 0.78, -2.9], [0.42, 0.025, 0.28], '#222831', 0.35, 0.7);
    const laptopLid = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.28, 0.02),
      this.laptopScreenMat
    );
    laptopLid.position.set(0.32, 0.91, -3.02);
    laptopLid.rotation.x = 0.22;
    this.scene.add(laptopLid);

    deps.interaction.register(
      new SimpleActionInteractable({
        id: 'apt_laptop',
        sensorPos: { x: 0.32, y: 0.92, z: -2.92 },
        halfExtents: { x: 0.32, y: 0.26, z: 0.28 },
        physics: this.physics,
        getLabel: () => deps.t('interact.use_laptop'),
        onUse: () => {
          deps.bus.emit('laptop:open', {});
        },
      })
    );
  }

  private buildKitchen(stickyTex: THREE.Texture, deps: Apt4BDeps): void {
    // Counter along south kitchen wall (x in [2.1, 4.35], z = +3.85).
    this.addStaticBox([3.15, 0.45, 3.8], [2.4, 0.9, 0.78], '#464d54', 'metal_grate', 0.6);
    this.addVisualBox([3.15, 0.92, 3.8], [2.46, 0.06, 0.82], '#d4d0c7', 0.32);

    // Bottled water on counter.
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.22, 10),
      new THREE.MeshStandardMaterial({
        color: '#8bd0eb',
        transparent: true,
        opacity: 0.86,
        roughness: 0.16,
      })
    );
    water.position.set(3.85, 1.06, 3.72);
    this.scene.add(water);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'apt_water',
        mesh: water,
        sensorPos: { x: 3.85, y: 1.08, z: 3.72 },
        halfExtents: { x: 0.18, y: 0.2, z: 0.18 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.water.name')}`,
        onCollect: () => {
          deps.inventory.addItem('water', 1);
          deps.audio.playSfx('pickup');
          this.evaluateSupplyGoal();
        },
      })
    );

    // Refrigerator covered in sticky notes!
    this.addStaticBox([4.95, 1.02, 3.65], [0.92, 2.04, 0.88], '#cfd4d8', 'metal_grate', 0.28, 0.35);
    const notesPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.76),
      new THREE.MeshStandardMaterial({ map: stickyTex, roughness: 0.65 })
    );
    notesPlane.position.set(4.95, 1.38, 3.2);
    notesPlane.rotation.y = Math.PI;
    this.scene.add(notesPlane);

    // 2 sliding kitchen drawers holding Flashlight & AA Batteries!
    const leftDrawer = this.createDrawer('apt_drawer_flash', 2.55, 0.64, 3.78, deps);
    const flashMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: '#1b2026', metalness: 0.8, roughness: 0.3 })
    );
    flashMesh.rotation.z = Math.PI * 0.5;
    flashMesh.position.set(0, -0.02, -0.04);
    leftDrawer.group.add(flashMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'apt_flashlight',
        mesh: flashMesh,
        sensorPos: { x: 2.55, y: 0.66, z: 3.38 },
        halfExtents: { x: 0.22, y: 0.16, z: 0.22 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.flashlight.name')}`,
        isGateOpen: () => leftDrawer.controller.isAccessibleForLoot,
        onCollect: () => {
          deps.inventory.addItem('flashlight', 1);
          deps.audio.playSfx('pickup');
          this.evaluateSupplyGoal();
        },
      })
    );

    const rightDrawer = this.createDrawer('apt_drawer_battery', 3.45, 0.64, 3.78, deps);
    const battMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 0.11),
      new THREE.MeshStandardMaterial({ color: '#e89d3c', metalness: 0.4, roughness: 0.35 })
    );
    battMesh.position.set(0, -0.02, -0.04);
    rightDrawer.group.add(battMesh);
    deps.interaction.register(
      new CollectibleInteractable({
        id: 'apt_battery',
        mesh: battMesh,
        sensorPos: { x: 3.45, y: 0.66, z: 3.38 },
        halfExtents: { x: 0.2, y: 0.16, z: 0.2 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.battery.name')}`,
        isGateOpen: () => rightDrawer.controller.isAccessibleForLoot,
        onCollect: () => {
          deps.inventory.addItem('battery', 2);
          deps.audio.playSfx('pickup');
          this.evaluateSupplyGoal();
        },
      })
    );
  }

  private createDrawer(
    id: string,
    x: number,
    y: number,
    z: number,
    deps: Apt4BDeps
  ): { group: THREE.Group; controller: SlidingDrawerInteractable } {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.18, 0.66),
        new THREE.MeshStandardMaterial({ color: '#3b424a', roughness: 0.55 })
      )
    );
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.22, 0.06),
      new THREE.MeshStandardMaterial({ color: '#5c6670', roughness: 0.45 })
    );
    face.position.z = -0.34;
    group.add(face);
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.04, 0.06),
      new THREE.MeshStandardMaterial({ color: '#e89d3c', metalness: 0.65, roughness: 0.3 })
    );
    handle.position.set(0, 0, -0.4);
    group.add(handle);
    this.scene.add(group);

    const controller = new SlidingDrawerInteractable({
      id,
      group,
      closedPos: new THREE.Vector3(x, y, z),
      slideDelta: new THREE.Vector3(0, 0, -0.38),
      halfExtents: { x: 0.42, y: 0.16, z: 0.42 },
      scope: SCENE_SCOPE,
      physics: this.physics,
      openLabel: deps.t('interact.open_drawer'),
      closeLabel: deps.t('interact.close_drawer'),
      onToggle: (open) => deps.audio.playSfx(open ? 'drawer_open' : 'drawer_close'),
    });
    deps.interaction.register(controller);
    return { group, controller };
  }

  private buildEntryHall(mapTex: THREE.Texture, deps: Apt4BDeps): void {
    // Framed District 4 Evacuation Map pinned on south wall.
    const mapMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.88),
      new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.85 })
    );
    mapMesh.position.set(-0.92, 1.56, 4.21);
    mapMesh.rotation.y = Math.PI;
    this.scene.add(mapMesh);

    deps.interaction.register(
      new ReadableNoteInteractable({
        id: 'apt_evac_map',
        sensorPos: { x: -0.92, y: 1.56, z: 4.18 },
        halfExtents: { x: 0.48, y: 0.48, z: 0.16 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.read')} ${deps.t('note.evac_map.title')}`,
        onRead: () => {
          deps.bus.emit('note:open', {
            title: deps.t('note.evac_map.title'),
            body: deps.t('note.evac_map.body'),
          });
        },
      })
    );

    // Key hook + collectible Apartment Keys.
    const keyMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.012, 8, 16),
      new THREE.MeshStandardMaterial({ color: '#e8b954', metalness: 0.9, roughness: 0.2 })
    );
    keyMesh.position.set(1.32, 1.38, 4.2);
    this.scene.add(keyMesh);

    deps.interaction.register(
      new CollectibleInteractable({
        id: 'apt_keys',
        mesh: keyMesh,
        sensorPos: { x: 1.32, y: 1.38, z: 4.12 },
        halfExtents: { x: 0.22, y: 0.22, z: 0.2 },
        scope: SCENE_SCOPE,
        physics: this.physics,
        promptText: `${deps.t('interact.take')} ${deps.t('item.apt_keys.name')}`,
        onCollect: () => {
          deps.inventory.addItem('apt_keys', 1);
          deps.audio.playSfx('pickup');
          this.evaluateSupplyGoal();
        },
      })
    );

    // Apartment Front Door (checks readiness & gates corridor exit!).
    const pivot = new THREE.Group();
    pivot.position.set(0.0, 1.1, 4.35);
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 2.2, 0.09),
      new THREE.MeshStandardMaterial({ color: '#5c3c2a', roughness: 0.62 })
    );
    slab.position.set(0.55, 0, 0);
    pivot.add(slab);
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#d9b56a', metalness: 0.85, roughness: 0.22 })
    );
    knob.position.set(0.95, -0.06, -0.07);
    pivot.add(knob);
    this.scene.add(pivot);

    deps.interaction.register(
      new HingedDoorInteractable({
        id: 'apt_front_door',
        pivot,
        doorWidth: 1.1,
        doorHeight: 2.2,
        doorThickness: 0.09,
        openAngleRad: Math.PI * 0.48,
        scope: SCENE_SCOPE,
        physics: this.physics,
        initiallyLocked: true,
        openLabel: deps.t('interact.exit_apt'),
        closeLabel: deps.t('interact.close_door'),
        unlockLabel: deps.t('interact.exit_apt'),
        lockedLabel: deps.t('interact.exit_apt'),
        hasKey: () => this.checkSuppliesReady(),
        onLockedAttempt: () => {
          deps.audio.playSfx('door_locked');
          const missing: string[] = [];
          if (!deps.inventory.hasItem('phone')) missing.push('Phone');
          if (!deps.inventory.hasItem('apt_keys')) missing.push('Keys');
          if (!deps.inventory.hasItem('flashlight')) missing.push('Flashlight');
          const hasSupply =
            deps.inventory.hasItem('water') ||
            deps.inventory.hasItem('battery') ||
            deps.inventory.hasItem('gauze');
          if (!hasSupply) missing.push('Water/Batteries/Gauze');
          deps.narrative.showSubtitle(
            `${deps.t('sub.door_missing_gear')}: ${missing.join(', ')}.`,
            3.6,
            'DAN'
          );
        },
        onUnlocked: () => {
          deps.audio.playSfx('door_open');
          deps.narrative.setFlag('prologue.apt_exited', true);
          deps.onAutoCheckpoint('apt_exited');
          deps.onExitApartment();
        },
      })
    );
  }

  private buildExteriorVista(): {
    group: THREE.Group;
    rotor: THREE.Object3D;
    redLight: THREE.PointLight;
    blueLight: THREE.PointLight;
  } {
    const winTex = this.assets.track(SCENE_SCOPE, makeSkylineWindowTexture());
    const smokeTex = this.assets.track(SCENE_SCOPE, makeSmokePuffTexture());

    // Street plane 4 stories below (y = -11.5m).
    const street = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 140),
      new THREE.MeshStandardMaterial({ color: '#2b3036', roughness: 0.48, metalness: 0.12 })
    );
    street.rotation.x = -Math.PI * 0.5;
    street.position.set(0, -11.5, -36);
    this.scene.add(street);

    // Opposing mid-rises & skyline framing Alderwood Ave canyon.
    const buildingMat = new THREE.MeshStandardMaterial({
      map: winTex,
      roughness: 0.85,
      color: '#aeb9c4',
    });
    const boxGeom = new THREE.BoxGeometry(1, 1, 1);
    const buildings: Array<[number, number, number, number, number]> = [
      [-20, -32, 14, 34, 14],
      [-5, -48, 12, 46, 14],
      [18, -32, 15, 30, 14],
      [34, -46, 16, 42, 16],
      [-36, -42, 16, 38, 16],
      [6, -72, 22, 54, 18],
    ];
    for (const [x, z, w, h, d] of buildings) {
      const b = new THREE.Mesh(boxGeom, buildingMat);
      b.position.set(x, -11.5 + h * 0.5, z);
      b.scale.set(w, h, d);
      this.scene.add(b);
    }

    // Stalled cars + 2 emergency vehicles below with strobing bars!
    const carBodyGeom = new THREE.BoxGeometry(2.1, 1.35, 4.4);
    const carSpecs: Array<[number, number, number, string, boolean]> = [
      [-3.5, -18, 0.08, '#4a5560', false],
      [2.8, -21, -0.14, '#7a3f3a', false],
      [0.2, -14.5, 0.42, '#1f2833', true], // Police cruiser
      [6.4, -17.5, -0.22, '#dce2e6', true], // Ambulance
      [-7.2, -24, 0.04, '#5a636d', false],
    ];
    for (const [x, z, ry, col, isEmergency] of carSpecs) {
      const car = new THREE.Mesh(
        carBodyGeom,
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.35 })
      );
      car.position.set(x, -10.8, z);
      car.rotation.y = ry;
      this.scene.add(car);
      if (isEmergency) {
        const rm = new THREE.MeshStandardMaterial({
          color: '#3a1114',
          emissive: '#ff2e3a',
          emissiveIntensity: 0,
        });
        const bm = new THREE.MeshStandardMaterial({
          color: '#11223a',
          emissive: '#2e7bff',
          emissiveIntensity: 0,
        });
        this.strobeMatsRed.push(rm);
        this.strobeMatsBlue.push(bm);
        const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.3), rm);
        rBar.position.set(x - 0.38, -10.0, z);
        const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.3), bm);
        bBar.position.set(x + 0.38, -10.0, z);
        this.scene.add(rBar, bBar);
      }
    }

    const redLight = new THREE.PointLight('#ff2e3a', 0, 34, 1.5);
    redLight.position.set(-0.5, -8.5, -14.5);
    const blueLight = new THREE.PointLight('#2e7bff', 0, 34, 1.5);
    blueLight.position.set(6.4, -8.5, -17.5);
    this.scene.add(redLight, blueLight);

    // Distant smoke column billboards.
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(new THREE.PlaneGeometry(9 + i * 0.9, 9 + i * 0.9), smokeMat);
      puff.position.set(-9 + (i % 3) * 1.6, -8 + i * 3.1, -36 - (i % 2) * 3);
      this.scene.add(puff);
      this.smokePuffs.push(puff);
    }

    // Military Helicopter silhouette + spinning rotor + subtle searchlight cone.
    const heli = new THREE.Group();
    const heliMat = new THREE.MeshStandardMaterial({
      color: '#252c33',
      roughness: 0.55,
      metalness: 0.5,
    });
    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 5.2), heliMat);
    heli.add(fuselage);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 5.4), heliMat);
    tail.position.set(0, 0.25, -4.6);
    heli.add(tail);
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.08, 0.34), heliMat);
    rotor.position.set(0, 1.05, 0.2);
    heli.add(rotor);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 16, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#e6f0ff',
        transparent: true,
        opacity: 0.09,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    cone.position.set(0, -8.2, 3.0);
    cone.rotation.x = 0.24;
    heli.add(cone);

    heli.position.set(-22, 13.5, -34);
    this.scene.add(heli);

    return { group: heli, rotor, redLight, blueLight };
  }

  private drawTvFrame(t: number): void {
    const ctx = this.tvCtx;
    if (!ctx) return;
    ctx.fillStyle = '#141d28';
    ctx.fillRect(0, 0, 256, 144);
    ctx.fillStyle = '#c8342a';
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 13px sans-serif';
    ctx.fillText('LIVE · BREAKING NEWS', 12, 17);
    ctx.fillStyle = '#dce6f0';
    ctx.font = '600 14px monospace';
    ctx.fillText('SIGNAL ANOMALY', 16, 62);
    ctx.fillStyle = '#8fa3b5';
    ctx.font = '500 11px monospace';
    ctx.fillText('AWAIT CIVIL DEFENSE NOTICE', 16, 84);
    // Subtle flickering scan bar.
    const barY = Math.floor((t * 48) % 144);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, barY, 256, 10);
    ctx.fillStyle = '#e89d3c';
    ctx.fillRect(0, 118, 256, 26);
    ctx.fillStyle = '#11151b';
    ctx.font = '700 11px sans-serif';
    ctx.fillText('PORT HALCYON · STANDBY', 12, 135);
    this.tvTexture.needsUpdate = true;
  }

  private addStaticBox(
    pos: [number, number, number],
    size: [number, number, number],
    color: string,
    surface: SurfaceType,
    roughness = 0.85,
    metalness = 0.05,
    map?: THREE.Texture,
    opacity = 1
  ): void {
    this.addVisualBox(pos, size, color, roughness, metalness, map, opacity);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: pos[0], y: pos[1], z: pos[2] },
      halfExtents: { x: size[0] * 0.5, y: size[1] * 0.5, z: size[2] * 0.5 },
      surface,
    });
  }

  private addVisualBox(
    pos: [number, number, number],
    size: [number, number, number],
    color: string,
    roughness = 0.85,
    metalness = 0.05,
    map?: THREE.Texture,
    opacity = 1
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        map,
        transparent: opacity < 1,
        opacity,
      })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.castShadow = opacity >= 1 && pos[1] > 0.25 && size[1] < 2.8;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  dispose(): void {
    this.keyLight.shadow.map?.dispose();
    this.physics.disposeScope(SCENE_SCOPE);
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
