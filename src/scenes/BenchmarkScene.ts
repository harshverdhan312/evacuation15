import * as THREE from 'three';
import type { AssetManager } from '@/engine/AssetManager';
import type { Disposable, QualityPresetConfig } from '@/core/Types';

const SCENE_SCOPE = 'scene:m1_benchmark';

/**
 * Milestone 1 minimal lit benchmark scene echoing EVACUATION 15's mood:
 * overcast Port Halcyon slate haze, angular Directive-inspired monolith probe,
 * subtle warm/cool contrast lighting, and pulsing emergency red/blue wash.
 */
export class BenchmarkScene implements Disposable {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly assets: AssetManager;
  private readonly monolith: THREE.Group;
  private readonly coreRing: THREE.Mesh;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly strobeRed: THREE.PointLight;
  private readonly strobeBlue: THREE.PointLight;
  private readonly strobeBarRed: THREE.MeshStandardMaterial;
  private readonly strobeBarBlue: THREE.MeshStandardMaterial;
  private readonly dustPoints: THREE.Points;

  private elapsed = 0;
  private dynamicStrobesEnabled = true;

  constructor(assets: AssetManager, initialPreset: QualityPresetConfig) {
    this.assets = assets;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f141c');
    this.scene.fog = new THREE.FogExp2('#131a24', 0.042);

    this.camera = new THREE.PerspectiveCamera(
      65,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      120
    );
    this.camera.position.set(0, 2.3, 7.6);
    this.camera.lookAt(0, 1.55, 0);

    // Subtle atmospheric lighting rig: cool overcast sky + warm sodium ground bounce.
    const hemi = new THREE.HemisphereLight('#8fb0cf', '#3c3128', 0.72);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#dce8f5', 1.65);
    this.keyLight.position.set(6, 11, 7);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 28;
    const d = 8;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // Ground plane simulating wet slate asphalt.
    const floorGeom = new THREE.PlaneGeometry(60, 60);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#232931',
      roughness: 0.42,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(floorGeom, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Subtle reference grid to judge spatial scale and DPR clarity.
    const grid = new THREE.GridHelper(32, 32, '#2d3b4a', '#1b222c');
    grid.position.y = 0.005;
    this.scene.add(grid);

    // Plinth & distant barricade beacons.
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.4, 0.36, 6),
      new THREE.MeshStandardMaterial({
        color: '#343b44',
        roughness: 0.68,
        metalness: 0.25,
      })
    );
    plinth.position.y = 0.18;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    this.scene.add(plinth);

    // Angular Directive-inspired hovering monolith for silhouette & shadow testing.
    this.monolith = new THREE.Group();
    this.monolith.position.set(0, 1.9, 0);

    const hullMat = new THREE.MeshStandardMaterial({
      color: '#191f28',
      roughness: 0.32,
      metalness: 0.78,
    });

    const coreHull = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      hullMat
    );
    coreHull.scale.set(0.85, 1.45, 0.62);
    coreHull.castShadow = true;
    coreHull.receiveShadow = true;
    this.monolith.add(coreHull);

    const wingGeom = new THREE.BoxGeometry(0.24, 1.85, 0.72);
    const leftWing = new THREE.Mesh(wingGeom, hullMat);
    leftWing.position.set(-1.12, -0.05, 0);
    leftWing.rotation.z = 0.14;
    leftWing.castShadow = true;
    this.monolith.add(leftWing);

    const rightWing = new THREE.Mesh(wingGeom, hullMat);
    rightWing.position.set(1.12, -0.05, 0);
    rightWing.rotation.z = -0.14;
    rightWing.castShadow = true;
    this.monolith.add(rightWing);

    const coreGlowMat = new THREE.MeshStandardMaterial({
      color: '#6ee2ff',
      emissive: '#35bce6',
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.1,
    });
    this.coreRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.032, 12, 48),
      coreGlowMat
    );
    this.coreRing.rotation.x = Math.PI * 0.44;
    this.monolith.add(this.coreRing);

    this.scene.add(this.monolith);

    // Distant stylized skyline silhouettes framing horizon haze.
    const cityMat = new THREE.MeshStandardMaterial({
      color: '#161d26',
      roughness: 0.9,
      metalness: 0.05,
    });
    const blockGeom = new THREE.BoxGeometry(1, 1, 1);
    const towerSpecs: [number, number, number, number, number][] = [
      [-14, -18, 4.5, 14, 4.5],
      [-7.5, -21, 5.2, 19, 4.0],
      [7.8, -20, 4.8, 16, 4.5],
      [15, -17, 5.5, 12, 4.2],
      [-21, -13, 4.2, 10, 4.2],
      [21, -14, 4.8, 13, 4.2],
    ];
    for (const [x, z, w, h, dTower] of towerSpecs) {
      const tower = new THREE.Mesh(blockGeom, cityMat);
      tower.position.set(x, h / 2, z);
      tower.scale.set(w, h, dTower);
      this.scene.add(tower);
    }

    // Emergency vehicle strobe stand-ins (tests dynamic PointLight vs emissive Low mode).
    this.strobeBarRed = new THREE.MeshStandardMaterial({
      color: '#3a1114',
      emissive: '#ff2e3a',
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    this.strobeBarBlue = new THREE.MeshStandardMaterial({
      color: '#11223a',
      emissive: '#2e7bff',
      emissiveIntensity: 0,
      roughness: 0.25,
    });

    const barGeom = new THREE.BoxGeometry(0.9, 0.14, 0.18);
    const redBar = new THREE.Mesh(barGeom, this.strobeBarRed);
    redBar.position.set(-4.1, 0.65, -2.8);
    this.scene.add(redBar);

    const blueBar = new THREE.Mesh(barGeom, this.strobeBarBlue);
    blueBar.position.set(4.1, 0.65, -2.8);
    this.scene.add(blueBar);

    this.strobeRed = new THREE.PointLight('#ff2e3a', 0, 14, 2);
    this.strobeRed.position.set(-4.1, 1.3, -2.2);
    this.scene.add(this.strobeRed);

    this.strobeBlue = new THREE.PointLight('#2e7bff', 0, 14, 2);
    this.strobeBlue.position.set(4.1, 1.3, -2.2);
    this.scene.add(this.strobeBlue);

    // Subtle floating dust/ash motes.
    this.dustPoints = this.createDustField(260);
    this.scene.add(this.dustPoints);

    this.assets.trackObject3D(SCENE_SCOPE, this.scene);
    this.applyQuality(initialPreset);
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

    const totalPoints = this.dustPoints.geometry.getAttribute('position').count;
    this.dustPoints.geometry.setDrawRange(
      0,
      Math.max(1, Math.floor(totalPoints * preset.particleDensity))
    );
  }

  fixedUpdate(fixedDt: number): void {
    this.elapsed += fixedDt;
    this.monolith.rotation.y += fixedDt * 0.42;
    this.monolith.position.y = 1.9 + Math.sin(this.elapsed * 1.15) * 0.14;
    this.coreRing.rotation.z -= fixedDt * 0.65;

    // Gentle dual-phase emergency strobe cadence.
    const cycle = this.elapsed % 1.4;
    const redOn = cycle < 0.12 || (cycle > 0.22 && cycle < 0.34);
    const blueOn =
      (cycle > 0.7 && cycle < 0.82) || (cycle > 0.92 && cycle < 1.04);

    this.strobeBarRed.emissiveIntensity = redOn ? 4.2 : 0.25;
    this.strobeBarBlue.emissiveIntensity = blueOn ? 4.2 : 0.25;

    if (this.dynamicStrobesEnabled) {
      this.strobeRed.intensity = redOn ? 16 : 0;
      this.strobeBlue.intensity = blueOn ? 16 : 0;
    }
  }

  update(dt: number): void {
    this.dustPoints.rotation.y += dt * 0.015;
  }

  private createDustField(count: number): THREE.Points {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      positions[i3] = (Math.random() - 0.5) * 24;
      positions[i3 + 1] = Math.random() * 8 + 0.3;
      positions[i3 + 2] = (Math.random() - 0.5) * 20;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setDrawRange(0, count);
    const mat = new THREE.PointsMaterial({
      color: '#a8b7c2',
      size: 0.048,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    return new THREE.Points(geom, mat);
  }

  dispose(): void {
    this.keyLight.shadow.map?.dispose();
    this.assets.disposeScope(SCENE_SCOPE);
  }
}
