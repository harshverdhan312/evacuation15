import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { Disposable, QualityPresetConfig, SurfaceType } from '@/core/Types';
import type { AssetManager } from '@/engine/AssetManager';
import type { AudioManager } from '@/engine/AudioManager';
import type { PhysicsWorld } from '@/engine/PhysicsWorld';
import {
  makeSkylineWindowTexture,
  makeSmokePuffTexture,
} from '@/engine/ProceduralTextures';
import type { NarrativeSystem } from '@/gameplay/NarrativeSystem';

const SCENE_SCOPE = 'scene:alderwood_street';

export interface StreetDeps {
  assets: AssetManager;
  physics: PhysicsWorld;
  narrative: NarrativeSystem;
  audio: AudioManager;
  bus: EventBus;
  initialPreset: QualityPresetConfig;
  t: (key: string) => string;
  onAutoCheckpoint: (checkpointId: string) => void;
}

interface StreetNpc {
  group: THREE.Group;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  mode: 'walk' | 'officer' | 'idle';
  baseX: number;
  baseZ: number;
  walkDir: number;
  walkSpeed: number;
  walkRange: number;
  phase: number;
}

/**
 * Milestone 6 — Alderwood Avenue bounded city street slice & Prologue climax.
 * Features wet slate asphalt, emergency vehicles with strobing light bars,
 * natural barricade boundaries, 6 animated NPCs, streetlights connected to a
 * simultaneous blackout, and the Directive Scout Craft arrival cliffhanger.
 */
export class AlderwoodStreetScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly spawnPos: [number, number, number] = [0, 0, 10.5];
  readonly spawnYaw = 0; // Facing straight northeast down Alderwood Ave (-Z)!

  private readonly assets: AssetManager;
  private readonly physics: PhysicsWorld;
  private readonly deps: StreetDeps;

  private readonly hemi: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor: THREE.Color;

  private readonly strobeMatsRed: THREE.MeshStandardMaterial[] = [];
  private readonly strobeMatsBlue: THREE.MeshStandardMaterial[] = [];
  private readonly hazardMats: THREE.MeshStandardMaterial[] = [];
  private readonly headlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly streetlightMats: THREE.MeshStandardMaterial[] = [];
  private readonly streetlights: THREE.PointLight[] = [];
  private readonly cruiserLightRed: THREE.PointLight;
  private readonly cruiserLightBlue: THREE.PointLight;

  private readonly npcs: StreetNpc[] = [];
  private readonly smokePuffs: THREE.Mesh[] = [];
  private readonly scoutCraft: THREE.Group;
  private readonly scoutCoreMat: THREE.MeshStandardMaterial;
  private readonly scoutBeam: THREE.Mesh;
  private readonly shockwaveRing: THREE.Mesh;

  private elapsed = 0;
  private officerGreeted = false;
  private cliffhangerStarted = false;
  private craftRevealed = false;
  private craftProgress = 0;
  private pulseActive = false;
  private pulseRadius = 1;
  private powerBlackout = false;
  private dynamicStrobesEnabled = true;

  constructor(deps: StreetDeps) {
    this.deps = deps;
    this.assets = deps.assets;
    this.physics = deps.physics;

    this.scene = new THREE.Scene();
    this.bgColor = new THREE.Color('#778b9f');
    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2('#7c8fa3', 0.013);
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight('#c9daeb', '#403c38', 0.92);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight('#e3edf7', 1.45);
    this.keyLight.position.set(16, 28, 12);
    this.scene.add(this.keyLight);

    const winTex = this.assets.track(SCENE_SCOPE, makeSkylineWindowTexture());
    const smokeTex = this.assets.track(SCENE_SCOPE, makeSmokePuffTexture());

    // --- 1. ROADWAY & SIDEWALKS (bounded naturally by buildings & barricades) ---
    this.addStaticBox([0, -0.25, -10], [42, 0.5, 68], '#2d333a', 'asphalt', 0.42, 0.12);
    // Left & right raised concrete sidewalks.
    this.addStaticBox([-10.5, 0.08, -8], [7.0, 0.24, 58], '#7c8187', 'concrete', 0.85);
    this.addStaticBox([10.5, 0.08, -8], [7.0, 0.24, 58], '#7c8187', 'concrete', 0.85);
    // Lane markings.
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#c4a962', roughness: 0.8 });
    for (let z = 14; z >= -36; z -= 5.2) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.4), stripeMat);
      s.rotation.x = -Math.PI * 0.5;
      s.position.set(0, 0.015, z);
      this.scene.add(s);
    }

    // --- 2. ARCHITECTURAL CANYON (guides eyes straight to Scout Craft!) ---
    // Alderwood Terrace behind player spawn.
    this.addStaticBox([0, 7.5, 16.5], [32, 15, 6], '#73655b', 'concrete', 0.88, 0, winTex);
    // Left & right mid-rise street canyon walls.
    const bldgMatA = new THREE.MeshStandardMaterial({ map: winTex, color: '#a5b0ba', roughness: 0.86 });
    const bldgMatB = new THREE.MeshStandardMaterial({ map: winTex, color: '#8f847c', roughness: 0.9 });
    const leftSpecs: Array<[number, number, number, number, number]> = [
      [-19.5, 6, 12, 24, 18],
      [-19.5, -14, 12, 30, 18],
      [-19.5, -36, 12, 26, 20],
    ];
    const rightSpecs: Array<[number, number, number, number, number]> = [
      [19.5, 6, 12, 22, 18],
      [19.5, -14, 12, 28, 18],
      [19.5, -36, 12, 34, 20],
    ];
    const boxGeom = new THREE.BoxGeometry(1, 1, 1);
    leftSpecs.forEach(([x, z, w, h, d], idx) => {
      const m = new THREE.Mesh(boxGeom, idx % 2 === 0 ? bldgMatA : bldgMatB);
      m.position.set(x, h * 0.5, z);
      m.scale.set(w, h, d);
      this.scene.add(m);
    });
    rightSpecs.forEach(([x, z, w, h, d], idx) => {
      const m = new THREE.Mesh(boxGeom, idx % 2 === 0 ? bldgMatB : bldgMatA);
      m.position.set(x, h * 0.5, z);
      m.scale.set(w, h, d);
      this.scene.add(m);
    });
    // Invisible physical containment matching sidewalk walls.
    this.physics.addStaticBox(SCENE_SCOPE, { center: { x: -13.6, y: 2, z: -6 }, halfExtents: { x: 0.4, y: 3, z: 26 } });
    this.physics.addStaticBox(SCENE_SCOPE, { center: { x: 13.6, y: 2, z: -6 }, halfExtents: { x: 0.4, y: 3, z: 26 } });

    // --- 3. STREETLIGHTS (all linked to cliffhanger blackout!) ---
    for (const [lx, lz] of [
      [-7.4, 4.0],
      [7.4, -2.0],
      [-7.4, -12.0],
      [7.4, -20.0],
    ] as Array<[number, number]>) {
      this.buildStreetlight(lx, lz);
    }

    // --- 4. EMERGENCY VEHICLES, STALLED CARS & BARRICADES ---
    // Police cruiser angled across avenue ahead.
    this.buildEmergencyVehicle(-2.6, -9.2, 0.36, 'police');
    // Ambulance parked right side.
    this.buildEmergencyVehicle(4.4, -14.8, -0.22, 'ambulance');
    // Stalled civilian sedans + box truck framing distant edge cleanly.
    this.buildCivilianCar(-4.8, 1.5, 0.08, '#4e5b68');
    this.buildCivilianCar(4.6, -2.8, -0.14, '#7d4039');
    this.buildCivilianCar(-1.6, -22.5, 0.25, '#59636b');
    // Box truck blocking far end naturally.
    this.addStaticBox([2.4, 1.8, -28], [3.2, 3.6, 8.2], '#cfd4d8', 'metal_grate', 0.65);

    // Police barricades & orange traffic cones closing perimeter cleanly.
    this.buildBarricade(-5.4, -18.5);
    this.buildBarricade(0.0, -18.5);
    this.buildBarricade(5.4, -18.5);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x: 0, y: 1.0, z: -18.5 },
      halfExtents: { x: 14, y: 1.5, z: 0.4 },
    });

    this.cruiserLightRed = new THREE.PointLight('#ff2e3a', 0, 22, 1.6);
    this.cruiserLightRed.position.set(-3.0, 2.2, -9.0);
    this.cruiserLightBlue = new THREE.PointLight('#2e7bff', 0, 22, 1.6);
    this.cruiserLightBlue.position.set(4.2, 2.5, -14.4);
    this.scene.add(this.cruiserLightRed, this.cruiserLightBlue);

    // --- 5. DRIFTING SMOKE PLUMES ---
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(
        new THREE.PlaneGeometry(11 + i, 11 + i),
        smokeMat
      );
      puff.position.set(-10 + (i % 3) * 2.4, 4 + i * 3.2, -48 - (i % 2) * 5);
      this.scene.add(puff);
      this.smokePuffs.push(puff);
    }

    // --- 6. SIX ANIMATED NPCs (Officer + Pedestrians + Anxious Civilians) ---
    this.npcs.push(
      this.createNpc(-4.8, 0.2, -6.4, '#1b2b42', '#d4b096', 'officer', 0, 0, 0.1),
      this.createNpc(-8.4, 0.2, 2.0, '#6e473b', '#c69a7c', 'walk', -1, 1.85, 6.5),
      this.createNpc(8.2, 0.2, 5.5, '#3b5c58', '#d8b49a', 'walk', -1, 1.6, 5.8),
      this.createNpc(6.4, 0.0, -7.2, '#4d465a', '#c9a086', 'idle', 0, 0, 0),
      this.createNpc(-7.6, 0.2, -11.5, '#7a633c', '#b98f72', 'idle', 0, 0, 0),
      this.createNpc(8.5, 0.2, -12.8, '#384b63', '#d9b59a', 'idle', 0, 0, 0)
    );

    // --- 7. THE DIRECTIVE SCOUT CRAFT (hidden high in mist until cliffhanger!) ---
    const craftRefs = this.buildDirectiveScoutCraft();
    this.scoutCraft = craftRefs.group;
    this.scoutCoreMat = craftRefs.coreMat;
    this.scoutBeam = craftRefs.beam;
    this.scoutCraft.position.set(0, 56, -155);
    this.scoutCraft.visible = false;
    this.scene.add(this.scoutCraft);

    // Expanding shockwave ring during pulse.
    this.shockwaveRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: '#6ee2ff',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.shockwaveRing.rotation.x = Math.PI * 0.5;
    this.shockwaveRing.position.set(0, 12, -52);
    this.scene.add(this.shockwaveRing);

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(deps.initialPreset);
  }

  applyQuality(preset: QualityPresetConfig): void {
    this.keyLight.castShadow = preset.shadowsEnabled;
    this.dynamicStrobesEnabled = preset.dynamicStrobeLights;
    if (!this.dynamicStrobesEnabled || this.powerBlackout) {
      this.cruiserLightRed.intensity = 0;
      this.cruiserLightBlue.intensity = 0;
    }
  }

  syncFromFlags(): void {
    this.officerGreeted = this.deps.narrative.hasFlag('prologue.officer_seen');
    this.cliffhangerStarted = this.deps.narrative.hasFlag('prologue.cliffhanger_done');
  }

  fixedUpdate(fixedDt: number, playerPos: [number, number, number]): void {
    this.elapsed += fixedDt;

    // Emergency strobes & hazards (cut instantly during blackout!).
    if (!this.powerBlackout) {
      const cycle = this.elapsed % 1.2;
      const redOn = cycle < 0.14 || (cycle > 0.24 && cycle < 0.36);
      const blueOn =
        (cycle > 0.6 && cycle < 0.74) || (cycle > 0.84 && cycle < 0.96);
      const hazardOn = Math.floor(this.elapsed * 2.2) % 2 === 0;

      for (const m of this.strobeMatsRed) m.emissiveIntensity = redOn ? 5.2 : 0.2;
      for (const m of this.strobeMatsBlue) m.emissiveIntensity = blueOn ? 5.2 : 0.2;
      for (const m of this.hazardMats) m.emissiveIntensity = hazardOn ? 2.6 : 0.15;
      if (this.dynamicStrobesEnabled) {
        this.cruiserLightRed.intensity = redOn ? 32 : 0;
        this.cruiserLightBlue.intensity = blueOn ? 32 : 0;
      }
    }

    // Smoke drift.
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const puff = this.smokePuffs[i];
      if (!puff) continue;
      puff.position.y += fixedDt * 0.5;
      puff.position.x += fixedDt * 0.2;
      if (puff.position.y > 32) puff.position.y = 3;
    }

    // NPC animation (freeze & point/look upward during cliffhanger!).
    for (const npc of this.npcs) {
      if (this.cliffhangerStarted) {
        npc.head.rotation.x = THREE.MathUtils.lerp(npc.head.rotation.x, -0.68, fixedDt * 3.5);
        npc.armR.rotation.x = THREE.MathUtils.lerp(npc.armR.rotation.x, -1.9, fixedDt * 3.0);
        npc.legL.rotation.x = THREE.MathUtils.lerp(npc.legL.rotation.x, 0, fixedDt * 4);
        npc.legR.rotation.x = THREE.MathUtils.lerp(npc.legR.rotation.x, 0, fixedDt * 4);
        npc.group.rotation.y = THREE.MathUtils.lerp(npc.group.rotation.y, 0, fixedDt * 2.5);
        continue;
      }

      if (npc.mode === 'walk') {
        npc.phase += fixedDt * npc.walkSpeed * 2.4;
        npc.group.position.z += npc.walkDir * npc.walkSpeed * fixedDt;
        if (Math.abs(npc.group.position.z - npc.baseZ) > npc.walkRange) {
          npc.walkDir *= -1;
        }
        npc.group.rotation.y = npc.walkDir < 0 ? 0 : Math.PI;
        npc.legL.rotation.x = Math.sin(npc.phase) * 0.45;
        npc.legR.rotation.x = -Math.sin(npc.phase) * 0.45;
        npc.armL.rotation.x = -Math.sin(npc.phase) * 0.3;
        npc.armR.rotation.x = Math.sin(npc.phase) * 0.3;
      } else if (npc.mode === 'officer') {
        npc.phase += fixedDt * 3.4;
        npc.armR.rotation.z = -0.6 + Math.sin(npc.phase) * 0.45;
        npc.head.rotation.y = Math.sin(this.elapsed * 0.8) * 0.3;
      } else {
        npc.phase += fixedDt * 1.8;
        npc.head.rotation.y = Math.sin(npc.phase) * 0.38;
        npc.group.position.y =
          npc.group.position.y * 0.9 + Math.sin(npc.phase * 1.2) * 0.008;
      }
    }

    // Officer warning trigger near sidewalk.
    if (!this.officerGreeted && !this.cliffhangerStarted && playerPos[2] <= 2.5) {
      this.officerGreeted = true;
      this.deps.narrative.setFlag('prologue.officer_seen', true);
      const line = this.deps.t('sub.officer_street');
      this.deps.narrative.showSubtitle(line, 4.0, 'OFFICER');
      this.deps.audio.speakLine(line, { pitch: 0.88, rate: 1.04 });
    }

    // Cliffhanger trigger crossing past the cruiser curb!
    if (!this.cliffhangerStarted && playerPos[2] <= -6.2) {
      this.startCliffhangerSequence();
    }

    // Scout craft ominous glide straight down NE skyline canyon.
    if (this.craftRevealed) {
      this.craftProgress = Math.min(1, this.craftProgress + fixedDt * 0.14);
      const ease = 1 - Math.pow(1 - this.craftProgress, 2.2);
      this.scoutCraft.position.set(
        0,
        THREE.MathUtils.lerp(48, 22, ease),
        THREE.MathUtils.lerp(-145, -52, ease)
      );
      this.scoutCraft.rotation.z = Math.sin(this.elapsed * 0.4) * 0.035;
      this.scoutCoreMat.emissiveIntensity = 1.6 + Math.sin(this.elapsed * 5.0) * 0.9;
      // Darken overcast sky mood smoothly as craft arrives.
      this.bgColor.lerp(new THREE.Color('#273342'), fixedDt * 0.6);
      this.fog.color.copy(this.bgColor);
      this.hemi.intensity = THREE.MathUtils.lerp(this.hemi.intensity, 0.35, fixedDt * 0.5);
    }

    // Expanding shockwave ring during pulse beat.
    if (this.pulseActive) {
      this.pulseRadius += fixedDt * 58;
      this.shockwaveRing.scale.setScalar(this.pulseRadius);
      const mat = this.shockwaveRing.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.68 - this.pulseRadius * 0.0085);
      if (mat.opacity <= 0.01) {
        this.pulseActive = false;
      }
    }
  }

  private startCliffhangerSequence(): void {
    this.cliffhangerStarted = true;
    this.deps.audio.setTension(1.0);
    this.deps.audio.setSirenWarble(true);

    this.deps.narrative.playSequence([
      {
        run: () => {
          const line = this.deps.t('sub.cliff_sky');
          this.deps.narrative.showSubtitle(line, 3.0, 'OFFICER');
          this.deps.audio.speakLine(line, { pitch: 0.9, rate: 0.96 });
        },
        waitSec: 1.6,
      },
      {
        run: () => {
          this.craftRevealed = true;
          this.scoutCraft.visible = true;
        },
        waitSec: 4.5,
      },
      {
        run: () => {
          // Massive Directive shockwave pulse!
          this.deps.audio.playDirectivePulse();
          this.deps.bus.emit('camera:shake', { intensity: 0.14, durationSec: 1.3 });
          this.pulseActive = true;
          this.pulseRadius = 1.5;
          (this.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = 0.72;
          (this.scoutBeam.material as THREE.MeshBasicMaterial).opacity = 0.24;
        },
        waitSec: 1.2,
      },
      {
        run: () => {
          // SIMULTANEOUS BLACKOUT + DEAD SILENCE!
          this.triggerBlackout();
        },
        waitSec: 1.9,
      },
      {
        run: () => {
          const radioLine = this.deps.t('sub.cliff_radio');
          this.deps.narrative.showSubtitle(radioLine, 2.8, 'RADIO');
          this.deps.audio.speakLine(radioLine, {
            pitch: 0.82,
            rate: 0.92,
            radioStatic: true,
          });
        },
        waitSec: 2.4,
      },
      {
        run: () => {
          this.deps.narrative.setFlag('prologue.cliffhanger_done', true);
          this.deps.onAutoCheckpoint('prologue_complete');
          this.deps.bus.emit('wakeup:fade', { opacity: 1.0 });
          this.deps.bus.emit('prologue:complete', {});
        },
      },
    ]);
  }

  private triggerBlackout(): void {
    this.powerBlackout = true;
    this.deps.audio.playPowerCut();
    this.deps.audio.setSirensKilled(true);
    for (const l of this.streetlights) l.intensity = 0;
    for (const m of this.streetlightMats) m.emissiveIntensity = 0;
    for (const m of this.strobeMatsRed) m.emissiveIntensity = 0;
    for (const m of this.strobeMatsBlue) m.emissiveIntensity = 0;
    for (const m of this.hazardMats) m.emissiveIntensity = 0;
    for (const m of this.headlightMats) m.emissiveIntensity = 0;
    this.cruiserLightRed.intensity = 0;
    this.cruiserLightBlue.intensity = 0;
    this.keyLight.intensity = 0.25;
    this.hemi.intensity = 0.14;
  }

  private buildStreetlight(x: number, z: number): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2b3138', metalness: 0.7, roughness: 0.4 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 8), poleMat);
    pole.position.set(x, 3.1, z);
    this.scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.12), poleMat);
    arm.position.set(x + (x < 0 ? 0.7 : -0.7), 6.1, z);
    this.scene.add(arm);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffdfaa',
      emissive: '#ffbe6e',
      emissiveIntensity: 3.0,
    });
    this.streetlightMats.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.24), bulbMat);
    bulb.position.set(x + (x < 0 ? 1.3 : -1.3), 6.02, z);
    this.scene.add(bulb);

    const light = new THREE.PointLight('#ffd096', 14, 15, 1.8);
    light.position.set(x + (x < 0 ? 1.3 : -1.3), 5.6, z);
    this.scene.add(light);
    this.streetlights.push(light);
  }

  private buildEmergencyVehicle(
    x: number,
    z: number,
    rotY: number,
    type: 'police' | 'ambulance'
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    const isAmb = type === 'ambulance';
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isAmb ? '#dfe5ea' : '#1b2430',
      roughness: 0.38,
      metalness: 0.4,
    });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(isAmb ? 2.4 : 2.05, isAmb ? 2.3 : 1.0, isAmb ? 5.6 : 4.5),
      bodyMat
    );
    base.position.y = isAmb ? 1.45 : 0.78;
    g.add(base);

    if (!isAmb) {
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.62, 2.2),
        new THREE.MeshStandardMaterial({ color: '#cfd6dc', roughness: 0.35 })
      );
      cabin.position.set(0, 1.56, -0.2);
      g.add(cabin);
    }

    const rMat = new THREE.MeshStandardMaterial({ color: '#381012', emissive: '#ff2e3a', emissiveIntensity: 0 });
    const bMat = new THREE.MeshStandardMaterial({ color: '#102138', emissive: '#2e7bff', emissiveIntensity: 0 });
    this.strobeMatsRed.push(rMat);
    this.strobeMatsBlue.push(bMat);
    const barY = isAmb ? 2.68 : 1.94;
    const barR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 0.24), rMat);
    barR.position.set(-0.34, barY, 0.2);
    const barB = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 0.24), bMat);
    barB.position.set(0.34, barY, 0.2);
    g.add(barR, barB);

    const hlMat = new THREE.MeshStandardMaterial({
      color: '#fff6de',
      emissive: '#ffe9b8',
      emissiveIntensity: 2.8,
    });
    this.headlightMats.push(hlMat);
    for (const sx of [-0.65, 0.65]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), hlMat);
      hl.position.set(sx, 0.78, isAmb ? 2.8 : 2.26);
      g.add(hl);
    }

    this.scene.add(g);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x, y: 1.0, z },
      halfExtents: { x: isAmb ? 1.25 : 1.05, y: 1.1, z: isAmb ? 2.8 : 2.25 },
      rotationEuler: { x: 0, y: rotY, z: 0 },
      surface: 'metal_grate',
    });
  }

  private buildCivilianCar(x: number, z: number, rotY: number, color: string): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.48, metalness: 0.35 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.92, 4.2), mat);
    base.position.y = 0.72;
    g.add(base);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.58, 2.0), mat);
    cab.position.set(0, 1.42, -0.15);
    g.add(cab);

    const hzMat = new THREE.MeshStandardMaterial({
      color: '#4a2b0d',
      emissive: '#ff9a2e',
      emissiveIntensity: 0,
    });
    this.hazardMats.push(hzMat);
    for (const sx of [-0.65, 0.65]) {
      const hz = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), hzMat);
      hz.position.set(sx, 0.75, 2.11);
      g.add(hz);
    }

    this.scene.add(g);
    this.physics.addStaticBox(SCENE_SCOPE, {
      center: { x, y: 0.9, z },
      halfExtents: { x: 1.0, y: 0.9, z: 2.1 },
      rotationEuler: { x: 0, y: rotY, z: 0 },
      surface: 'metal_grate',
    });
  }

  private buildBarricade(x: number, z: number): void {
    const frameMat = new THREE.MeshStandardMaterial({ color: '#c9ced2', roughness: 0.55 });
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.28, 0.14),
      new THREE.MeshStandardMaterial({ color: '#e87e2e', roughness: 0.5 })
    );
    stripe.position.set(x, 0.95, z);
    this.scene.add(stripe);
    for (const lx of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), frameMat);
      leg.position.set(x + lx, 0.55, z);
      this.scene.add(leg);
    }
  }

  private createNpc(
    x: number,
    y: number,
    z: number,
    jacketHex: string,
    skinHex: string,
    mode: 'walk' | 'officer' | 'idle',
    walkDir: number,
    walkSpeed: number,
    walkRange: number
  ): StreetNpc {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const coatMat = new THREE.MeshStandardMaterial({ color: jacketHex, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#222830', roughness: 0.9 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.65 });

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.14), pantsMat);
    legL.position.set(-0.09, 0.4, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.14), pantsMat);
    legR.position.set(0.09, 0.4, 0);
    group.add(legL, legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.58, 0.24), coatMat);
    torso.position.y = 1.1;
    group.add(torso);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.11), coatMat);
    armL.position.set(-0.27, 1.12, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.11), coatMat);
    armR.position.set(0.27, 1.12, 0);
    group.add(armL, armR);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 12), skinMat);
    head.position.y = 1.56;
    group.add(head);

    this.scene.add(group);
    return {
      group,
      head,
      armL,
      armR,
      legL,
      legR,
      mode,
      baseX: x,
      baseZ: z,
      walkDir,
      walkSpeed,
      walkRange,
      phase: Math.random() * Math.PI * 2,
    };
  }

  private buildDirectiveScoutCraft(): {
    group: THREE.Group;
    coreMat: THREE.MeshStandardMaterial;
    beam: THREE.Mesh;
  } {
    const group = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: '#11161e',
      roughness: 0.26,
      metalness: 0.86,
    });

    // Massive brutalist split-wedge silhouette (56 m wingspan!).
    const spine = new THREE.Mesh(new THREE.ConeGeometry(8, 28, 4), hullMat);
    spine.rotation.x = Math.PI * 0.5;
    spine.scale.set(1.2, 0.35, 1.0);
    group.add(spine);

    const wingGeom = new THREE.BoxGeometry(24, 1.6, 12);
    const leftWing = new THREE.Mesh(wingGeom, hullMat);
    leftWing.position.set(-16, 0.6, -2);
    leftWing.rotation.y = 0.38;
    leftWing.rotation.z = -0.06;
    const rightWing = new THREE.Mesh(wingGeom, hullMat);
    rightWing.position.set(16, 0.6, -2);
    rightWing.rotation.y = -0.38;
    rightWing.rotation.z = 0.06;
    group.add(leftWing, rightWing);

    const coreMat = new THREE.MeshStandardMaterial({
      color: '#9bf0ff',
      emissive: '#4dd6f5',
      emissiveIntensity: 2.0,
      roughness: 0.1,
    });
    const fissure = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 20), coreMat);
    fissure.position.set(0, -1.1, 0);
    group.add(fissure);

    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(16, 46, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#6ee2ff',
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.set(0, -24, 0);
    group.add(beam);

    return { group, coreMat, beam };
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
