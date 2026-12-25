import * as THREE from 'three';

/**
 * First-person visible arms & hands for Dan Mercer attached directly to the
 * camera rig:
 *  - Left forearm/hand with wristwatch + rolled utility sleeve
 *  - Left forearm Remnant Graft veins ignite jade-amber once Chapter 4 bonds!
 *  - Right forearm/hand gripping the anodized aluminum Compact Flashlight
 *    whenever collected & active
 *  - Subtle breathing sway, walk bob, sprint dip, interact reach & pulse kick!
 */
export class ViewmodelRig {
  readonly root: THREE.Group;
  private readonly leftArm: THREE.Group;
  private readonly rightArm: THREE.Group;
  private readonly torchMesh: THREE.Group;
  private readonly torchLensMat: THREE.MeshStandardMaterial;
  private readonly graftVeinMat: THREE.MeshStandardMaterial;

  private phase = 0;
  private reachTimer = 0;
  private pulseKick = 0;
  private hasFlashlight = false;
  private flashlightOn = false;
  private graftUnlocked = false;
  private graftFlaring = false;

  constructor() {
    this.root = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({
      color: '#d4ab8e',
      roughness: 0.56,
      metalness: 0.02,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: '#34404d',
      roughness: 0.85,
    });
    const watchMat = new THREE.MeshStandardMaterial({
      color: '#1b1e24',
      metalness: 0.72,
      roughness: 0.28,
    });
    this.graftVeinMat = new THREE.MeshStandardMaterial({
      color: '#5cc2d8',
      emissive: '#3fd1b2',
      emissiveIntensity: 0,
      transparent: true,
      opacity: 0,
      roughness: 0.15,
    });

    // Helper for sculpted forearm + wrist + palm + 4 curled fingers + thumb!
    const buildHandArm = (isRight: boolean): THREE.Group => {
      const sign = isRight ? 1 : -1;
      const g = new THREE.Group();

      // Rolled utility sleeve at back of forearm.
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.064, 0.24, 12),
        sleeveMat
      );
      sleeve.rotation.x = Math.PI * 0.5;
      sleeve.position.set(0, 0, 0.24);
      g.add(sleeve);

      // Bare forearm skin.
      const arm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.042, 0.24, 6, 10),
        skinMat
      );
      arm.rotation.x = Math.PI * 0.5;
      arm.position.set(0, 0, 0.03);
      g.add(arm);

      // Palm.
      const palm = new THREE.Mesh(
        new THREE.BoxGeometry(0.088, 0.042, 0.095),
        skinMat
      );
      palm.position.set(0, 0.005, -0.14);
      g.add(palm);

      // Four sculpted fingers with slight relaxed curl.
      const fingerOffsets = [-0.031, -0.011, 0.01, 0.03];
      const fingerLengths = [0.062, 0.072, 0.068, 0.056];
      fingerOffsets.forEach((fx, i) => {
        const len = fingerLengths[i] ?? 0.06;
        const f = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.0095, len, 4, 6),
          skinMat
        );
        f.rotation.x = Math.PI * 0.42;
        f.position.set(fx, -0.006, -0.195 - len * 0.35);
        g.add(f);
      });

      // Opposable thumb.
      const thumb = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.011, 0.048, 4, 6),
        skinMat
      );
      thumb.rotation.x = Math.PI * 0.38;
      thumb.rotation.z = sign * 0.55;
      thumb.position.set(-sign * 0.052, 0.004, -0.145);
      g.add(thumb);

      if (!isRight) {
        // Wristwatch on left arm (ordinary civilian anchor!).
        const strap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.044, 0.044, 0.024, 12),
          watchMat
        );
        strap.rotation.x = Math.PI * 0.5;
        strap.position.set(0, 0, -0.065);
        g.add(strap);
        const face = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.012, 0.032),
          new THREE.MeshStandardMaterial({
            color: '#1b222c',
            emissive: '#e89d3c',
            emissiveIntensity: 0.45,
          })
        );
        face.position.set(0, 0.042, -0.065);
        g.add(face);

        // Glowing Remnant Symbiotic Graft filaments along left forearm!
        for (let i = 0; i < 3; i++) {
          const vein = new THREE.Mesh(
            new THREE.BoxGeometry(0.009, 0.009, 0.22),
            this.graftVeinMat
          );
          vein.position.set(-0.016 + i * 0.016, 0.041, 0.04 - i * 0.018);
          vein.rotation.y = (i - 1) * 0.14;
          g.add(vein);
        }
      }

      return g;
    };

    this.leftArm = buildHandArm(false);
    this.leftArm.position.set(-0.27, -0.27, -0.34);
    this.leftArm.rotation.set(0.18, 0.16, 0.08);
    this.root.add(this.leftArm);

    this.rightArm = buildHandArm(true);
    this.rightArm.position.set(0.28, -0.26, -0.34);
    this.rightArm.rotation.set(0.2, -0.18, -0.08);
    this.root.add(this.rightArm);

    // Compact anodized aluminum Flashlight held naturally in right hand!
    this.torchMesh = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: '#1b2026', metalness: 0.85, roughness: 0.28 })
    );
    body.rotation.x = Math.PI * 0.5;
    this.torchMesh.add(body);
    const bezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.024, 0.036, 12),
      new THREE.MeshStandardMaterial({ color: '#39424b', metalness: 0.8, roughness: 0.25 })
    );
    bezel.rotation.x = Math.PI * 0.5;
    bezel.position.z = -0.095;
    this.torchMesh.add(bezel);
    this.torchLensMat = new THREE.MeshStandardMaterial({
      color: '#fff4d6',
      emissive: '#ffdf9e',
      emissiveIntensity: 0,
      roughness: 0.12,
    });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), this.torchLensMat);
    lens.position.z = -0.114;
    lens.rotation.y = Math.PI;
    this.torchMesh.add(lens);
    this.torchMesh.position.set(-0.012, 0.034, -0.16);
    this.torchMesh.visible = false;
    this.rightArm.add(this.torchMesh);

    // Subtle dedicated soft fill light so hands remain readable even in dark Metro Line 3!
    const handFill = new THREE.PointLight('#d8e2eb', 0.55, 1.5, 2);
    handFill.position.set(0, 0.22, -0.1);
    this.root.add(handFill);
  }

  setFlashlight(hasItem: boolean, on: boolean): void {
    this.hasFlashlight = hasItem;
    this.flashlightOn = on;
    this.torchMesh.visible = hasItem;
    this.torchLensMat.emissiveIntensity = on ? 3.2 : 0.0;
  }

  setGraftState(unlocked: boolean, flaring: boolean): void {
    this.graftUnlocked = unlocked;
    this.graftFlaring = flaring;
    this.graftVeinMat.opacity = unlocked ? (flaring ? 1.0 : 0.72) : 0;
  }

  triggerReach(): void {
    this.reachTimer = 0.28;
  }

  triggerPulseKick(): void {
    this.pulseKick = 1.0;
  }

  update(
    dt: number,
    speed: number,
    grounded: boolean,
    sprinting: boolean,
    reducedMotion: boolean
  ): void {
    const moveFactor = grounded ? Math.min(1, speed / 3.1) : 0;
    const freq = sprinting ? 10.5 : 7.0;
    this.phase += dt * (moveFactor > 0.05 ? freq : 1.6);

    const swayAmp = reducedMotion ? 0 : 1.0;
    const bobX = Math.cos(this.phase * 0.5) * (0.014 * moveFactor + 0.003) * swayAmp;
    const bobY = Math.sin(this.phase) * (0.018 * moveFactor + 0.004) * swayAmp;
    const sprintDrop = sprinting ? -0.055 : 0;

    // Right hand reach forward on [E] interact!
    let reachZ = 0;
    let reachY = 0;
    if (this.reachTimer > 0) {
      this.reachTimer = Math.max(0, this.reachTimer - dt);
      const t = Math.sin((this.reachTimer / 0.28) * Math.PI);
      reachZ = -t * 0.14;
      reachY = t * 0.04;
    }

    // Left forearm raises forward during Energy Pulse!
    this.pulseKick = Math.max(0, this.pulseKick - dt * 3.2);
    const leftLift = this.pulseKick * 0.12;
    const leftThrust = -this.pulseKick * 0.14;

    this.leftArm.position.set(
      -0.27 + bobX * 0.7,
      -0.27 + bobY + sprintDrop + leftLift,
      -0.34 + leftThrust
    );
    this.leftArm.rotation.x = 0.18 + this.pulseKick * 0.35;

    const torchRaise = this.hasFlashlight && this.flashlightOn ? 0.045 : 0;
    this.rightArm.position.set(
      0.28 + bobX,
      -0.26 + bobY + sprintDrop + torchRaise + reachY,
      -0.34 + reachZ
    );

    if (this.graftUnlocked) {
      const pulse = 0.5 + 0.5 * Math.sin(this.phase * 2.2);
      this.graftVeinMat.emissiveIntensity = this.graftFlaring
        ? 3.8
        : 0.9 + pulse * 1.1;
    }
  }
}
