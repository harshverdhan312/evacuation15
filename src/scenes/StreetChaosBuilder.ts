import * as THREE from 'three';
import type { EventBus } from '@/core/EventBus';
import type { QualityPresetConfig } from '@/core/Types';
import {
  buildHumanCharacter,
  updateHumanIdle,
  updateHumanWalk,
  type ArticulatedHuman,
} from '@/engine/CharacterFactory';
import type { PhysicsWorld } from '@/engine/PhysicsWorld';
import { buildDetailedVehicle } from '@/engine/VehicleFactory';

interface RunningNpc {
  human: ArticulatedHuman;
  mode: 'sprint' | 'panic';
  baseX: number;
  baseZ: number;
  dirZ: number;
  speed: number;
  rangeZ: number;
  phase: number;
  laneX: number;
  swayAmp: number;
}

interface FireWreck {
  flames: THREE.Mesh[];
  light: THREE.PointLight | null;
  smoke: THREE.Mesh[];
  phase: number;
  baseSmokeY: number;
}

interface FlybyCraft {
  group: THREE.Group;
  trailMat: THREE.MeshBasicMaterial;
  startX: number;
  endX: number;
  y: number;
  z: number;
  speed: number;
  progress: number;
  cooldown: number;
}

export interface StreetChaosConfig {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  scope: string;
  smokeTex: THREE.Texture;
  bus: EventBus;
  preset: QualityPresetConfig;
  /** Z range where fleeing civilians actively sprint up and down the avenue. */
  zMin: number;
  zMax: number;
  /** Wreck specs: [x, z, rotY, tiltZ, color, burning] */
  wrecks: Array<[number, number, number, number, string, boolean]>;
  /** Lanes clear of buildings where running NPCs can flee cleanly. */
  runnerLanes: number[];
  /** Number of extra bystanders pointing / crouching in panic. */
  extraBystanderCount: number;
  /** Enable distant blast flashes with subtle shockwave rumble. */
  enableSkylineBlasts?: boolean;
}

const JACKET_PALETTE = [
  '#b54338',
  '#355c7d',
  '#4e7a5b',
  '#d48d2a',
  '#6a4c7a',
  '#2c343e',
  '#8c5b3e',
  '#d4d8dc',
  '#a63f5b',
  '#3b7a8c',
];
const SKIN_PALETTE = ['#e2bea2', '#d4ab8c', '#b98968', '#8d6247', '#efd0b6'];
const HAIR_PALETTE = ['#1b1715', '#32241c', '#543b2a', '#24201f', '#6b4d32'];

/**
 * Reusable, laptop-friendly daylight street-chaos system inspired by
 * classic downtown alien invasion set-pieces:
 *  - High-density fleeing/panicking NPC crowd (quality-preset scaled)
 *  - Tilted/flipped burning cars with capped dynamic fire lights
 *  - Single-draw-call instanced concrete rubble & blowing paper storm
 *  - Low-altitude Directive fighter flybys & distant blast flashes
 */
export class StreetChaosController {
  private readonly runners: RunningNpc[] = [];
  private readonly fires: FireWreck[] = [];
  private readonly flybys: FlybyCraft[] = [];
  private readonly papersInst: THREE.InstancedMesh;
  private readonly paperState: Array<{
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    phase: number;
  }> = [];
  private readonly blastLight: THREE.PointLight;
  private readonly dummy = new THREE.Object3D();
  private readonly bus: EventBus;
  private readonly enableBlasts: boolean;
  private blastTimer = 4.5;
  private elapsed = 0;

  constructor(cfg: StreetChaosConfig) {
    this.bus = cfg.bus;
    this.enableBlasts = cfg.enableSkylineBlasts ?? true;

    // 1. Scale crowd density cleanly to protect lower-end laptops.
    const densityScale = cfg.preset.particleDensity; // 0.4 / 0.75 / 1.0
    const runnerCount = Math.max(8, Math.round(18 * densityScale));
    const panicCount = Math.max(3, Math.round(cfg.extraBystanderCount * densityScale));

    // Spawn sprinting civilians darting along sidewalks and weaving traffic!
    for (let i = 0; i < runnerCount; i++) {
      const lane = cfg.runnerLanes[i % cfg.runnerLanes.length] ?? -7.5;
      const laneJitter = (Math.random() - 0.5) * 1.4;
      const x = lane + laneJitter;
      const z = cfg.zMin + Math.random() * (cfg.zMax - cfg.zMin);
      const y = Math.abs(x) > 8.2 ? 0.16 : 0;
      const dirZ = Math.random() > 0.3 ? -1 : 1;
      const speed = 3.2 + Math.random() * 1.9;
      const human = buildHumanCharacter({
        jacketColor: JACKET_PALETTE[i % JACKET_PALETTE.length] ?? '#355c7d',
        shirtColor: i % 2 === 0 ? '#e3e8ec' : '#c7cfd6',
        pantsColor: i % 3 === 0 ? '#272f38' : '#3a424c',
        skinColor: SKIN_PALETTE[i % SKIN_PALETTE.length] ?? '#d4ab8c',
        hairColor: HAIR_PALETTE[i % HAIR_PALETTE.length] ?? '#24201f',
        hairStyle: i % 4 === 0 ? 'cap' : i % 3 === 0 ? 'ponytail' : i % 2 === 0 ? 'bob' : 'short',
        accentStripe: i % 7 === 0 ? 'hi_vis' : 'none',
        scale: 0.94 + Math.random() * 0.12,
      });
      human.group.position.set(x, y, z);
      cfg.scene.add(human.group);

      this.runners.push({
        human,
        mode: 'sprint',
        baseX: x,
        baseZ: (cfg.zMin + cfg.zMax) * 0.5,
        dirZ,
        speed,
        rangeZ: (cfg.zMax - cfg.zMin) * 0.5,
        phase: Math.random() * Math.PI * 2,
        laneX: x,
        swayAmp: 0.25 + Math.random() * 0.45,
      });
    }

    // Spawn panicking bystanders gesturing up at the burning sky.
    for (let i = 0; i < panicCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (7.2 + Math.random() * 2.2);
      const z = cfg.zMin + 2 + Math.random() * Math.max(4, cfg.zMax - cfg.zMin - 4);
      const human = buildHumanCharacter({
        jacketColor: JACKET_PALETTE[(i + 4) % JACKET_PALETTE.length] ?? '#b54338',
        skinColor: SKIN_PALETTE[(i + 2) % SKIN_PALETTE.length] ?? '#e2bea2',
        hairColor: HAIR_PALETTE[(i + 1) % HAIR_PALETTE.length] ?? '#1b1715',
        hairStyle: i % 2 === 0 ? 'bob' : 'short',
        scale: 0.95 + Math.random() * 0.1,
      });
      human.group.position.set(x, 0.16, z);
      human.group.rotation.y = side < 0 ? Math.PI * 0.35 : -Math.PI * 0.35;
      cfg.scene.add(human.group);

      this.runners.push({
        human,
        mode: 'panic',
        baseX: x,
        baseZ: z,
        dirZ: 0,
        speed: 0,
        rangeZ: 0,
        phase: Math.random() * Math.PI * 2,
        laneX: x,
        swayAmp: 0,
      });
    }

    // 2. Wrecked/tilted cars & burning hoods (strictly cap PointLights to 3!).
    let fireLightsUsed = 0;
    const maxFireLights = cfg.preset.dynamicStrobeLights ? 3 : 1;
    const flameMatCore = new THREE.MeshBasicMaterial({
      color: '#ffdf6e',
      transparent: true,
      opacity: 0.92,
    });
    const flameMatOuter = new THREE.MeshBasicMaterial({
      color: '#ff5d1c',
      transparent: true,
      opacity: 0.85,
    });
    const wreckSmokeMat = new THREE.MeshBasicMaterial({
      map: cfg.smokeTex,
      color: '#34302c',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    cfg.wrecks.forEach(([x, z, rotY, tiltZ, color, burning], idx) => {
      const veh = buildDetailedVehicle({ type: 'sedan', color });
      veh.group.position.set(x, Math.abs(tiltZ) > 0.5 ? 0.88 : 0.04, z);
      veh.group.rotation.set(tiltZ * 0.25, rotY, tiltZ);
      cfg.scene.add(veh.group);

      cfg.physics.addStaticBox(cfg.scope, {
        center: { x, y: 0.9, z },
        halfExtents: { x: 1.05, y: 0.95, z: 2.15 },
        rotationEuler: { x: 0, y: rotY, z: 0 },
        surface: 'metal_grate',
      });

      if (burning) {
        const flames: THREE.Mesh[] = [];
        for (let f = 0; f < 3; f++) {
          const flame = new THREE.Mesh(
            new THREE.ConeGeometry(0.45 + f * 0.14, 1.35 + f * 0.4, 6),
            f === 0 ? flameMatCore : flameMatOuter
          );
          flame.position.set(x + (f - 1) * 0.35, 1.35 + f * 0.15, z + (f % 2) * 0.3);
          cfg.scene.add(flame);
          flames.push(flame);
        }
        const smoke: THREE.Mesh[] = [];
        for (let s = 0; s < 3; s++) {
          const puff = new THREE.Mesh(new THREE.PlaneGeometry(5.5 + s * 2.2, 5.5 + s * 2.2), wreckSmokeMat);
          puff.position.set(x + (s - 1) * 0.8, 3.2 + s * 2.4, z);
          cfg.scene.add(puff);
          smoke.push(puff);
        }
        let light: THREE.PointLight | null = null;
        if (fireLightsUsed < maxFireLights) {
          fireLightsUsed++;
          light = new THREE.PointLight('#ff7b24', 28, 22, 1.5);
          light.position.set(x, 2.2, z);
          cfg.scene.add(light);
        }
        this.fires.push({ flames, light, smoke, phase: idx * 1.9, baseSmokeY: 2.8 });
      }
    });

    // 3. Single-draw-call instanced street rubble, concrete chunks & shattered glass!
    const rubbleCount = Math.round(110 * densityScale);
    const rubbleGeom = new THREE.DodecahedronGeometry(0.22, 0);
    const rubbleMat = new THREE.MeshStandardMaterial({
      color: '#6e7278',
      roughness: 0.88,
      metalness: 0.08,
    });
    const rubbleInst = new THREE.InstancedMesh(rubbleGeom, rubbleMat, rubbleCount);
    const colTmp = new THREE.Color();
    for (let i = 0; i < rubbleCount; i++) {
      const rx = (Math.random() - 0.5) * 20;
      const rz = cfg.zMin + Math.random() * (cfg.zMax - cfg.zMin);
      this.dummy.position.set(rx, 0.08, rz);
      this.dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      const sc = 0.5 + Math.random() * 1.6;
      this.dummy.scale.set(sc * 1.4, sc * 0.65, sc);
      this.dummy.updateMatrix();
      rubbleInst.setMatrixAt(i, this.dummy.matrix);
      const shade = 0.45 + Math.random() * 0.4;
      colTmp.setRGB(shade, shade * 0.97, shade * 0.92);
      rubbleInst.setColorAt(i, colTmp);
    }
    rubbleInst.instanceMatrix.needsUpdate = true;
    if (rubbleInst.instanceColor) rubbleInst.instanceColor.needsUpdate = true;
    cfg.scene.add(rubbleInst);

    // 4. Single-draw-call instanced wind-blown newspapers/flyers swirling down the avenue!
    const paperCount = Math.round(64 * densityScale);
    const paperGeom = new THREE.PlaneGeometry(0.32, 0.22);
    const paperMat = new THREE.MeshBasicMaterial({
      color: '#f2efe4',
      side: THREE.DoubleSide,
    });
    this.papersInst = new THREE.InstancedMesh(paperGeom, paperMat, paperCount);
    for (let i = 0; i < paperCount; i++) {
      this.paperState.push({
        x: (Math.random() - 0.5) * 18,
        y: 0.4 + Math.random() * 8.5,
        z: cfg.zMin + Math.random() * (cfg.zMax - cfg.zMin),
        vx: 0.8 + Math.random() * 1.2,
        vy: -0.3 - Math.random() * 0.4,
        vz: 1.6 + Math.random() * 2.2,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
      });
    }
    cfg.scene.add(this.papersInst);

    // 5. Overhead streaking Directive fighters!
    const hullMat = new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.28,
      metalness: 0.85,
    });
    for (let i = 0; i < 3; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.6, 4), hullMat);
      body.rotation.z = -Math.PI * 0.5;
      body.scale.set(1.0, 1.0, 0.35);
      grp.add(body);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 6.2), hullMat);
      wing.position.set(-0.6, 0, 0);
      grp.add(wing);
      const trailMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#6ee2ff' : '#ff9f43',
        transparent: true,
        opacity: 0.78,
      });
      const trail = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.2, 0.4), trailMat);
      trail.position.set(-5.2, 0, 0);
      grp.add(trail);

      const dirRight = i % 2 === 0;
      grp.rotation.y = dirRight ? 0 : Math.PI;
      grp.position.set(dirRight ? -80 : 80, 18 + i * 7, -18 - i * 16);
      cfg.scene.add(grp);

      this.flybys.push({
        group: grp,
        trailMat,
        startX: dirRight ? -75 : 75,
        endX: dirRight ? 75 : -75,
        y: 18 + i * 6.5,
        z: -16 - i * 16,
        speed: 0.16 + i * 0.045,
        progress: i * 0.32,
        cooldown: i * 1.4,
      });
    }

    // 6. Distant skyline explosion flash light!
    this.blastLight = new THREE.PointLight('#ff9b3d', 0, 130, 1.1);
    this.blastLight.position.set(8, 18, -48);
    cfg.scene.add(this.blastLight);
  }

  update(fixedDt: number, freezeCrowdToSky = false, killedPower = false): void {
    this.elapsed += fixedDt;

    // Animate running civilians & panicked bystanders!
    for (let i = 0; i < this.runners.length; i++) {
      const npc = this.runners[i];
      if (!npc) continue;
      updateHumanIdle(npc.human, fixedDt, this.elapsed, npc.phase);
      if (freezeCrowdToSky) {
        npc.human.head.rotation.x = THREE.MathUtils.lerp(npc.human.head.rotation.x, -0.62, fixedDt * 3.0);
        npc.human.armR.rotation.x = THREE.MathUtils.lerp(npc.human.armR.rotation.x, -2.05, fixedDt * 2.8);
        npc.human.legL.rotation.x = THREE.MathUtils.lerp(npc.human.legL.rotation.x, 0, fixedDt * 4);
        npc.human.legR.rotation.x = THREE.MathUtils.lerp(npc.human.legR.rotation.x, 0, fixedDt * 4);
        npc.human.group.rotation.y = THREE.MathUtils.lerp(npc.human.group.rotation.y, 0, fixedDt * 2.5);
        continue;
      }

      if (npc.mode === 'sprint') {
        npc.phase += fixedDt * npc.speed * 2.8;
        npc.human.group.position.z += npc.dirZ * npc.speed * fixedDt;
        npc.human.group.position.x =
          npc.laneX + Math.sin(this.elapsed * 0.9 + npc.phase * 0.1) * npc.swayAmp;
        if (Math.abs(npc.human.group.position.z - npc.baseZ) > npc.rangeZ) {
          npc.dirZ *= -1;
        }
        npc.human.group.rotation.y = npc.dirZ < 0 ? 0 : Math.PI;
        updateHumanWalk(npc.human, npc.phase);
        // Pump arms slightly higher for panicked sprint silhouette!
        npc.human.forearmL.rotation.x = -0.85;
        npc.human.forearmR.rotation.x = -0.85;
      } else {
        // Panicked gesturing / looking wildly up at the sky.
        npc.phase += fixedDt * 3.4;
        npc.human.head.rotation.x = -0.45 + Math.sin(npc.phase * 0.5) * 0.15;
        npc.human.head.rotation.y = Math.sin(npc.phase * 0.7) * 0.35;
        npc.human.armR.rotation.x = -1.7 + Math.sin(npc.phase) * 0.25;
        npc.human.armL.rotation.z = 0.55 + Math.cos(npc.phase * 0.8) * 0.2;
      }
    }

    // Animate burning wrecks (fires stay burning even during power blackout!).
    for (const fire of this.fires) {
      const flick = 0.85 + Math.sin(this.elapsed * 14 + fire.phase) * 0.22 + Math.cos(this.elapsed * 23 + fire.phase) * 0.12;
      fire.flames.forEach((f, idx) => {
        f.scale.set(0.9 + Math.sin(this.elapsed * 11 + idx) * 0.18, flick * (1 + idx * 0.1), 0.9);
      });
      if (fire.light) {
        fire.light.intensity = 24 + flick * 18;
      }
      fire.smoke.forEach((puff, idx) => {
        puff.position.y += fixedDt * (0.9 + idx * 0.18);
        puff.position.x += Math.sin(this.elapsed * 0.5 + idx + fire.phase) * fixedDt * 0.4;
        if (puff.position.y > fire.baseSmokeY + 11) {
          puff.position.y = fire.baseSmokeY;
        }
      });
    }

    // Animate wind-blown newspapers/flyers in 1 batched instanced update!
    for (let i = 0; i < this.paperState.length; i++) {
      const p = this.paperState[i];
      if (!p) continue;
      p.x += (p.vx + Math.sin(this.elapsed * 2 + p.phase) * 0.8) * fixedDt;
      p.y += (p.vy + Math.cos(this.elapsed * 3 + p.phase) * 0.45) * fixedDt;
      p.z += p.vz * fixedDt;
      p.rx += fixedDt * 3.1;
      p.ry += fixedDt * 2.3;
      if (p.y < 0.2 || p.x > 14 || p.z > 24) {
        p.x = -12 + Math.random() * 20;
        p.y = 4 + Math.random() * 6;
        p.z = -24 + Math.random() * 14;
      }
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.phase);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.papersInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.papersInst.instanceMatrix.needsUpdate = true;

    // Overhead Directive fighters banking across the skyline canyon!
    for (const craft of this.flybys) {
      if (craft.cooldown > 0) {
        craft.cooldown -= fixedDt;
        craft.group.visible = false;
        continue;
      }
      craft.group.visible = true;
      craft.progress += fixedDt * craft.speed;
      if (craft.progress >= 1) {
        craft.progress = 0;
        craft.cooldown = 2.0 + Math.random() * 3.0;
        craft.z = -12 - Math.random() * 36;
        craft.y = 16 + Math.random() * 14;
      } else {
        const x = THREE.MathUtils.lerp(craft.startX, craft.endX, craft.progress);
        craft.group.position.set(
          x,
          craft.y + Math.sin(craft.progress * Math.PI) * 3.5,
          craft.z
        );
        craft.trailMat.opacity = killedPower ? 0.45 : 0.85;
      }
    }

    // Periodic distant explosion flash + subtle rumble shake!
    if (this.enableBlasts && !killedPower) {
      this.blastTimer -= fixedDt;
      if (this.blastTimer <= 0) {
        this.blastTimer = 6.5 + Math.random() * 5.0;
        this.blastLight.position.set((Math.random() - 0.5) * 32, 14 + Math.random() * 10, -38 - Math.random() * 20);
        this.blastLight.intensity = 180;
        this.bus.emit('camera:shake', { intensity: 0.035, durationSec: 0.35 });
      }
      if (this.blastLight.intensity > 0.5) {
        this.blastLight.intensity *= Math.pow(0.08, fixedDt);
      } else {
        this.blastLight.intensity = 0;
      }
    }
  }
}
