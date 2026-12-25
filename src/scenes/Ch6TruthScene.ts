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
import type {
  InteractableEntity,
  InteractionSystem,
} from '@/gameplay/InteractionSystem';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:ch6_truth';

export interface Ch6Deps {
  assets: AssetManager;
  physics: PhysicsWorld;
  interaction: InteractionSystem;
  narrative: NarrativeSystem;
  abilities: AbilitySystem;
  audio: AudioManager;
  bus: EventBus;
  initialPreset: QualityPresetConfig;
  t: (key: string) => string;
  onAutoCheckpoint: (checkpointId: string) => void;
  onPlayerDamage: (amount: number) => void;
  onOpenEndingChoice: () => void;
}

class VaultAction implements InteractableEntity {
  readonly id: string;
  readonly colliderHandle: number;
  readonly maxDistance = 3.4;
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
 * Chapter 6 — The Truth (04:30 PM, Evacuation Zone E-15 & Vault 15 Finale).
 * Human steel perimeter bolted atop ancient glowing alien masonry.
 * Multi-phase Directive Warden encounter (disable 3 harmonic pylons using
 * [R] Energy Pulse or [E] overload while shielding sweeping bursts with [V]).
 * Unlocks the Vault 15 Console for the 3-way Episode 1 climax choice
 * (SEAL / BROADCAST / OVERRIDE) and Episode 2 orbital beacon stinger!
 */
export class Ch6TruthScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 15];
  readonly spawnYaw = 0;

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: Ch6Deps;
  private readonly keyLight: THREE.DirectionalLight;

  private readonly wardenGroup: THREE.Group;
  private readonly wardenRing: THREE.Mesh;
  private readonly wardenEyeMat: THREE.MeshStandardMaterial;
  private readonly sweepBeam: THREE.Mesh;
  private readonly pylonMats: THREE.MeshStandardMaterial[] = [];
  private readonly pylonLights: THREE.PointLight[] = [];
  private readonly pylonDisabled = [false, false, false];
  private readonly consoleMat: THREE.MeshStandardMaterial;
  private readonly orbitalStars: THREE.Points;

  private elapsed = 0;
  private introPlayed = false;
  private elenaPlayed = false;
  private wardenDefeated = false;
  private burstTimer = 0;
  private readonly unsubPulse: () => void;

  constructor(deps: Ch6Deps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;
    this.deps.abilities.unlock();

    // High-contrast subterranean cathedral: vivid cyan alien masonry vs sodium E-15 steel.
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1a2738');
    this.scene.fog = new THREE.FogExp2('#1d2d40', 0.01);

    const hemi = new THREE.HemisphereLight('#a2d2eb', '#3d332a', 1.38);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#e3f4ff', 1.9);
    this.keyLight.position.set(14, 28, 12);
    this.scene.add(this.keyLight);

    // Central subterranean cyan vault uplight for strong boss-arena silhouette contrast.
    const vaultFill = new THREE.PointLight('#4de6c6', 44, 48, 1.2);
    vaultFill.position.set(0, 8.5, -4);
    this.scene.add(vaultFill);

    // Circular Vault 15 chamber floor & outer perimeter ring.
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 28, 0.5, 24),
      new THREE.MeshStandardMaterial({ color: '#1d242e', roughness: 0.45, metalness: 0.3 })
    );
    floor.position.set(0, -0.25, -4);
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: 0, y: -0.25, z: -4 },
      halfExtents: { x: 28, y: 0.25, z: 28 },
      surface: 'metal_grate',
    });

    // Empty quarantine floodlight pillars at southern E-15 entry.
    for (const [fx, fz] of [[-8, 18], [8, 18]] as Array<[number, number]>) {
      this.addStaticBox([fx, 3.0, fz], [0.4, 6.0, 0.4], '#394048', 'metal_grate', 0.5);
      this.scene.add(new THREE.PointLight('#ffdfaa', 18, 18, 1.6).translateX(fx).translateY(5.6).translateZ(fz));
    }
    // Perimeter steel walls enclosing Vault 15 arena (radius 25.5 -> southern inner wall at z = 20.7).
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const wx = Math.cos(a) * 25.5;
      const wz = -4 + Math.sin(a) * 25.5;
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(14.0, 16, 1.2),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? '#3b4a5c' : '#2a3748',
          roughness: 0.65,
          metalness: 0.35,
        })
      );
      seg.position.set(wx, 8, wz);
      seg.rotation.y = -a + Math.PI * 0.5;
      this.scene.add(seg);
      this.physics.addStaticBox(SCENE_SCOPE, {
        center: { x: wx, y: 4, z: wz },
        halfExtents: { x: 7.0, y: 4.5, z: 0.8 },
        rotationEuler: { x: 0, y: -a + Math.PI * 0.5, z: 0 },
      });
    }

    // Ancient Remnant / Vault core dome glowing overhead!
    const vaultHalo = new THREE.Mesh(
      new THREE.TorusGeometry(11.5, 0.28, 10, 48),
      new THREE.MeshBasicMaterial({ color: '#3fd1b2', transparent: true, opacity: 0.42 })
    );
    vaultHalo.rotation.x = Math.PI * 0.5;
    vaultHalo.position.set(0, 11.5, -4);
    this.scene.add(vaultHalo);

    // High orbital golden-white beacon stars (lit up on ending stinger!).
    const starCount = 240;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 44;
      starPos[i * 3 + 1] = 16 + Math.random() * 14;
      starPos[i * 3 + 2] = -4 + (Math.random() - 0.5) * 44;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.orbitalStars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: '#ffe5a3', size: 0.24, transparent: true, opacity: 0.14 })
    );
    this.scene.add(this.orbitalStars);

    // --- 3 HARMONIC RELAY PYLONS (disable all 3 to expose Console!) ---
    const pylonCoords: Array<[number, number]> = [
      [-11.5, 3],
      [0, -16],
      [11.5, 3],
    ];
    pylonCoords.forEach(([px, pz], idx) => {
      this.addStaticBox([px, 2.0, pz], [1.4, 4.0, 1.4], '#2c343d', 'metal_grate', 0.45, 0.6);
      const pMat = new THREE.MeshStandardMaterial({
        color: '#6ee2ff',
        emissive: '#ff4238',
        emissiveIntensity: 2.6,
      });
      this.pylonMats.push(pMat);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), pMat);
      orb.position.set(px, 4.7, pz);
      this.scene.add(orb);
      const pLight = new THREE.PointLight('#ff4c3d', 22, 18, 1.5);
      pLight.position.set(px, 4.5, pz);
      this.scene.add(pLight);
      this.pylonLights.push(pLight);

      deps.interaction.register(
        new VaultAction({
          id: `ch6_pylon_${idx}`,
          pos: { x: px, y: 1.5, z: pz },
          half: { x: 1.4, y: 1.8, z: 1.4 },
          physics: this.physics,
          enabledFn: () => !this.pylonDisabled[idx],
          labelFn: () => `${deps.t('interact.disrupt_pylon')} (${idx + 1}/3)`,
          onUse: () => this.disablePylon(idx),
        })
      );
    });

    // --- DIRECTIVE WARDEN CONSTRUCT ---
    this.wardenGroup = new THREE.Group();
    this.wardenGroup.position.set(0, 5.2, -4);
    const wHull = new THREE.MeshStandardMaterial({ color: '#11161e', roughness: 0.2, metalness: 0.9 });
    this.wardenEyeMat = new THREE.MeshStandardMaterial({
      color: '#ff9080',
      emissive: '#ff2e3a',
      emissiveIntensity: 3.4,
    });
    this.wardenGroup.add(new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), wHull));
    this.wardenRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.24, 10, 40), wHull);
    this.wardenGroup.add(this.wardenRing);
    this.wardenGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 16), this.wardenEyeMat).translateZ(1.9));
    this.scene.add(this.wardenGroup);

    this.sweepBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 22, 12),
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0 })
    );
    this.sweepBeam.rotation.x = Math.PI * 0.5;
    this.sweepBeam.position.set(0, 2.0, 4);
    this.scene.add(this.sweepBeam);

    // --- VAULT 15 CENTRAL CONSOLE (unlocked when Warden falls!) ---
    this.addStaticBox([0, 0.65, -4], [2.4, 1.3, 1.8], '#2d353e', 'metal_grate', 0.4, 0.6);
    this.consoleMat = new THREE.MeshStandardMaterial({
      color: '#253138',
      emissive: '#3fd1b2',
      emissiveIntensity: 0.2,
    });
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.85, 0.14), this.consoleMat);
    screen.position.set(0, 1.65, -4);
    screen.rotation.x = -0.35;
    this.scene.add(screen);

    deps.interaction.register(
      new VaultAction({
        id: 'ch6_vault_console',
        pos: { x: 0, y: 1.5, z: -4 },
        half: { x: 1.8, y: 1.4, z: 1.6 },
        physics: this.physics,
        enabledFn: () => this.wardenDefeated,
        labelFn: () => deps.t('interact.use_vault_console'),
        onUse: () => {
          this.deps.onOpenEndingChoice();
        },
      })
    );

    // Allow [R] Energy Pulse to disable pylons from medium range!
    this.unsubPulse = deps.bus.on('ability:pulseFired', ({ origin }) => {
      pylonCoords.forEach(([px, pz], idx) => {
        if (!this.pylonDisabled[idx] && Math.hypot(origin[0] - px, origin[2] - pz) < 9.5) {
          this.disablePylon(idx);
        }
      });
    });

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
  }

  syncFromFlags(): void {
    if (this.deps.narrative.hasFlag('ch6.warden_defeated')) {
      this.pylonDisabled[0] = true;
      this.pylonDisabled[1] = true;
      this.pylonDisabled[2] = true;
      this.pylonMats.forEach((m) => m.emissive.set('#3fd1b2'));
      this.pylonLights.forEach((l) => l.color.set('#3fd1b2'));
      this.wardenDefeated = true;
      this.wardenGroup.visible = false;
      this.consoleMat.emissiveIntensity = 3.0;
    }
    this.introPlayed = true;
  }

  igniteOrbitalBeacons(): void {
    const m = this.orbitalStars.material as THREE.PointsMaterial;
    m.opacity = 1.0;
    m.size = 0.55;
  }

  private disablePylon(idx: number): void {
    if (this.pylonDisabled[idx]) return;
    this.pylonDisabled[idx] = true;
    const mat = this.pylonMats[idx];
    if (mat) mat.emissive.set('#3fd1b2');
    const light = this.pylonLights[idx];
    if (light) light.color.set('#3fd1b2');
    this.deps.audio.playDirectivePulse();
    this.deps.bus.emit('camera:shake', { intensity: 0.12, durationSec: 0.45 });

    if (this.pylonDisabled.every(Boolean)) {
      this.wardenDefeated = true;
      this.wardenGroup.visible = false;
      this.consoleMat.emissiveIntensity = 3.0;
      this.deps.audio.playPowerCut();
      this.deps.narrative.setFlag('ch6.warden_defeated', true);
      this.deps.narrative.showSubtitle(this.deps.t('sub.ch6_warden_down'), 5.2, 'DAN');
      this.deps.onAutoCheckpoint('ch6_warden_defeated');
    }
  }

  fixedUpdate(fixedDt: number, playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;

    if (!this.introPlayed) {
      this.introPlayed = true;
      const line = this.deps.t('sub.ch6_intro');
      this.deps.narrative.showSubtitle(line, 4.4, 'DAN');
      this.deps.audio.speakLine(line, { pitch: 0.94, rate: 0.96 });
    }

    if (!this.elenaPlayed && playerPos[2] < 14) {
      this.elenaPlayed = true;
      this.deps.narrative.playSequence([
        {
          run: () => {
            const reyes = this.deps.t('sub.ch6_reyes');
            this.deps.narrative.showSubtitle(reyes, 5.4, 'CMDR. REYES');
            this.deps.audio.speakLine(reyes, { pitch: 0.78, rate: 0.96, radioStatic: true });
          },
          waitSec: 5.8,
        },
        {
          run: () => {
            const elena = this.deps.t('sub.ch6_elena');
            this.deps.narrative.showSubtitle(elena, 4.6, 'ELENA VANCE');
            this.deps.audio.speakLine(elena, { pitch: 1.0, rate: 1.0, radioStatic: true });
          },
        },
      ]);
    }

    if (!this.wardenDefeated) {
      this.wardenGroup.rotation.y += fixedDt * 0.55;
      this.wardenRing.rotation.x += fixedDt * 1.1;
      this.wardenGroup.position.y = 5.2 + Math.sin(this.elapsed * 1.6) * 0.4;

      this.burstTimer += fixedDt;
      // Telegraph the Warden's sweeping burst for the final 0.8s so players can raise [V] Shield!
      if (this.burstTimer > 2.8) {
        const charge = (this.burstTimer - 2.8) / 0.8;
        this.wardenEyeMat.emissiveIntensity = 3.4 + charge * 4.0;
      } else {
        this.wardenEyeMat.emissiveIntensity = 3.4;
      }
      if (this.burstTimer > 3.6) {
        this.burstTimer = 0;
        const bm = this.sweepBeam.material as THREE.MeshBasicMaterial;
        bm.opacity = 0.85;
        this.sweepBeam.position.set(playerPos[0], 1.5, 4);
        this.deps.audio.playSfx('glitch_spike');
        if (this.deps.abilities.isShieldActive) {
          this.deps.abilities.trySpend(16);
          this.deps.narrative.showSubtitle('Shield deflected the Warden burst!', 1.8, 'DAN');
        } else {
          this.deps.onPlayerDamage(25);
        }
      }
      const bm = this.sweepBeam.material as THREE.MeshBasicMaterial;
      bm.opacity = Math.max(0, bm.opacity - fixedDt * 2.2);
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
