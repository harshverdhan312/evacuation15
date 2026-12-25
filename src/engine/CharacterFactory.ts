import * as THREE from 'three';

export interface HumanCharacterOptions {
  jacketColor: string;
  shirtColor?: string;
  pantsColor?: string;
  skinColor?: string;
  hairColor?: string;
  hairStyle?: 'bob' | 'short' | 'cap' | 'ponytail';
  accentStripe?: 'none' | 'hi_vis' | 'police_badge' | 'nurse_scrubs';
  scale?: number;
}

export interface ArticulatedHuman {
  group: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  armL: THREE.Group;
  forearmL: THREE.Group;
  armR: THREE.Group;
  forearmR: THREE.Group;
  legL: THREE.Group;
  shinL: THREE.Group;
  legR: THREE.Group;
  shinR: THREE.Group;
  blinkTimer: number;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
    g.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

export function createContactShadow(radius = 0.52, opacity = 0.72): THREE.Mesh {
  if (!sharedShadowTex) sharedShadowTex = makeContactShadowTexture();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity,
      depthWrite: false,
    })
  );
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.y = 0.014;
  return mesh;
}

/**
 * Builds an anatomically proportioned, articulated stylized-realistic human
 * character with rounded limbs, neck, jawline/nose/eyes/brows, layered hair,
 * clothing collar/belt/boots, and a zero-cost soft contact AO shadow disc.
 */
export function buildHumanCharacter(opts: HumanCharacterOptions): ArticulatedHuman {
  const scale = opts.scale ?? 1.0;
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  // Soft ground shadow disc keeps characters firmly planted on every GPU preset.
  group.add(createContactShadow(0.46, 0.65));

  const skinMat = new THREE.MeshStandardMaterial({
    color: opts.skinColor ?? '#d6ae92',
    roughness: 0.58,
    metalness: 0.02,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: opts.jacketColor,
    roughness: 0.82,
    metalness: 0.04,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: opts.shirtColor ?? '#d8dce0',
    roughness: 0.86,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: opts.pantsColor ?? '#262d36',
    roughness: 0.88,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#1b1d20',
    roughness: 0.52,
    metalness: 0.12,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: opts.hairColor ?? '#221c18',
    roughness: 0.72,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: '#eef0f2',
    roughness: 0.2,
  });
  const irisMat = new THREE.MeshStandardMaterial({
    color: '#2d3b46',
    roughness: 0.12,
  });

  // --- HIPS & PELVIS ---
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  group.add(hips);

  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155, 0.145, 0.16, 12),
    pantsMat
  );
  pelvis.scale.set(1.18, 1.0, 0.82);
  hips.add(pelvis);

  // Belt & metallic buckle.
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.162, 0.162, 0.042, 12),
    bootMat
  );
  belt.scale.set(1.18, 1.0, 0.84);
  belt.position.y = 0.055;
  hips.add(belt);
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.046, 0.02),
    new THREE.MeshStandardMaterial({ color: '#b7bdc4', metalness: 0.85, roughness: 0.25 })
  );
  buckle.position.set(0, 0.055, 0.135);
  hips.add(buckle);

  // --- LEGS (thigh + knee + shin + boot) ---
  const makeLeg = (xSign: number): { hip: THREE.Group; shin: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(xSign * 0.098, -0.05, 0);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.072, 0.34, 6, 10),
      pantsMat
    );
    thigh.position.y = -0.22;
    hip.add(thigh);

    const shin = new THREE.Group();
    shin.position.y = -0.43;
    hip.add(shin);

    const calf = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.058, 0.3, 6, 10),
      pantsMat
    );
    calf.position.y = -0.19;
    shin.add(calf);

    // Boot / sneaker.
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.085, 0.22), bootMat);
    shoe.position.set(0, -0.395, 0.045);
    shin.add(shoe);
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), bootMat);
    toe.scale.set(1.0, 0.72, 1.05);
    toe.position.set(0, -0.40, 0.145);
    shin.add(toe);

    return { hip, shin };
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  hips.add(leftLeg.hip, rightLeg.hip);

  // --- TORSO (chest + shoulders + collar + detail) ---
  const torso = new THREE.Group();
  torso.position.y = 0.08;
  hips.add(torso);

  const abdomen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.145, 0.26, 12),
    jacketMat
  );
  abdomen.scale.set(1.16, 1.0, 0.8);
  abdomen.position.y = 0.13;
  torso.add(abdomen);

  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.165, 0.29, 12),
    jacketMat
  );
  chest.scale.set(1.18, 1.0, 0.82);
  chest.position.y = 0.37;
  torso.add(chest);

  // Inner shirt V-opening & jacket zipper/lapel.
  const shirtV = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.24, 0.04),
    shirtMat
  );
  shirtV.position.set(0, 0.4, 0.138);
  torso.add(shirtV);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.095, 0.025, 6, 14),
    jacketMat
  );
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0.515, 0.005);
  torso.add(collar);

  // Role-specific clothing signifiers.
  if (opts.accentStripe === 'hi_vis') {
    const vestMat = new THREE.MeshStandardMaterial({
      color: '#d9ec3a',
      emissive: '#6e7a12',
      emissiveIntensity: 0.35,
      roughness: 0.65,
    });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.192, 0.175, 0.06, 12), vestMat);
    band.scale.set(1.2, 1.0, 0.86);
    band.position.y = 0.26;
    torso.add(band);
  } else if (opts.accentStripe === 'police_badge') {
    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.012, 6),
      new THREE.MeshStandardMaterial({ color: '#e8c458', metalness: 0.9, roughness: 0.2 })
    );
    badge.rotation.x = Math.PI * 0.5;
    badge.position.set(0.095, 0.39, 0.16);
    torso.add(badge);
  } else if (opts.accentStripe === 'nurse_scrubs') {
    const idTag = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.036, 0.01),
      new THREE.MeshStandardMaterial({ color: '#f2f5f7', roughness: 0.4 })
    );
    idTag.position.set(-0.095, 0.39, 0.158);
    torso.add(idTag);
  }

  // --- NECK & SCULPTED HEAD ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.11, 10), skinMat);
  neck.position.set(0, 0.555, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.01);
  torso.add(head);

  // Cranium + tapered jaw.
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.12, 1.02);
  cranium.position.y = 0.095;
  head.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.052, 0.09, 10), skinMat);
  jaw.scale.set(1.0, 1.0, 0.95);
  jaw.position.set(0, 0.03, 0.018);
  head.add(jaw);

  // Nose bridge & ears.
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 6), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.088, 0.12);
  head.add(nose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
    ear.scale.set(0.5, 1.1, 0.7);
    ear.position.set(s * 0.105, 0.092, -0.005);
    head.add(ear);
  }

  // Eyes (with blinking iris scale!).
  const makeEye = (xSign: number): THREE.Mesh => {
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), scleraMat);
    white.position.set(xSign * 0.04, 0.108, 0.098);
    head.add(white);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), irisMat);
    iris.position.set(xSign * 0.04, 0.108, 0.111);
    head.add(iris);
    // Subtle eyebrow.
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.009, 0.012), hairMat);
    brow.position.set(xSign * 0.04, 0.132, 0.102);
    head.add(brow);
    return iris;
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);

  // Mouth line.
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.008, 0.01),
    new THREE.MeshStandardMaterial({ color: '#946256', roughness: 0.7 })
  );
  mouth.position.set(0, 0.044, 0.096);
  head.add(mouth);

  // Layered hair / cap styles.
  const hairStyle = opts.hairStyle ?? 'short';
  const scalp = new THREE.Mesh(new THREE.SphereGeometry(0.123, 14, 12), hairMat);
  scalp.scale.set(0.95, 0.92, 1.05);
  scalp.position.set(0, 0.128, -0.01);
  head.add(scalp);

  if (hairStyle === 'bob' || hairStyle === 'ponytail') {
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.12, 6, 8), hairMat);
      side.position.set(s * 0.098, 0.075, -0.025);
      head.add(side);
    }
    if (hairStyle === 'ponytail') {
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.14, 6, 8), hairMat);
      tail.position.set(0, 0.06, -0.135);
      tail.rotation.x = 0.28;
      head.add(tail);
    }
  } else if (hairStyle === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({ color: '#1a283d', roughness: 0.6 });
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.118, 0.075, 14), capMat);
    crown.position.set(0, 0.17, 0);
    head.add(crown);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.016, 0.12), bootMat);
    brim.position.set(0, 0.14, 0.12);
    brim.rotation.x = 0.12;
    head.add(brim);
  }

  // --- ARMS (shoulder + upper arm + elbow + forearm + sculpted hand/thumb) ---
  const makeArm = (xSign: number): { shoulder: THREE.Group; forearm: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xSign * 0.245, 0.46, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), jacketMat);
    shoulder.add(deltoid);

    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.054, 0.21, 6, 10),
      jacketMat
    );
    upper.position.y = -0.14;
    shoulder.add(upper);

    const forearm = new THREE.Group();
    forearm.position.y = -0.29;
    shoulder.add(forearm);

    const sleeve = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.044, 0.19, 6, 10),
      jacketMat
    );
    sleeve.position.y = -0.12;
    forearm.add(sleeve);

    // Wrist & sculpted hand (palm + fingers taper + thumb).
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.028, 0.05, 8), skinMat);
    wrist.position.y = -0.24;
    forearm.add(wrist);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.078, 0.032), skinMat);
    palm.position.y = -0.29;
    forearm.add(palm);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.03, 4, 6), skinMat);
    thumb.position.set(-xSign * 0.03, -0.275, 0.02);
    thumb.rotation.z = xSign * 0.45;
    forearm.add(thumb);

    return { shoulder, forearm };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torso.add(leftArm.shoulder, rightArm.shoulder);

  return {
    group,
    hips,
    torso,
    head,
    eyeL,
    eyeR,
    armL: leftArm.shoulder,
    forearmL: leftArm.forearm,
    armR: rightArm.shoulder,
    forearmR: rightArm.forearm,
    legL: leftLeg.hip,
    shinL: leftLeg.shin,
    legR: rightLeg.hip,
    shinR: rightLeg.shin,
    blinkTimer: 1.5 + Math.random() * 3.0,
  };
}

/**
 * Shared natural micro-animation helper (breathing, subtle blinking, weight shift).
 */
export function updateHumanIdle(human: ArticulatedHuman, dt: number, elapsed: number, phaseOffset = 0): void {
  const t = elapsed + phaseOffset;
  human.torso.position.y = 0.08 + Math.sin(t * 1.9) * 0.008;
  human.torso.rotation.x = 0.02 + Math.sin(t * 1.9) * 0.012;
  human.head.rotation.y = Math.sin(t * 0.65) * 0.14;
  human.blinkTimer -= dt;
  const isBlinking = human.blinkTimer < 0.11;
  human.eyeL.visible = !isBlinking;
  human.eyeR.visible = !isBlinking;
  if (human.blinkTimer <= 0) {
    human.blinkTimer = 2.6 + Math.random() * 3.2;
  }
}

/**
 * Shared smooth walking gait with arm swing and knee articulation.
 */
export function updateHumanWalk(human: ArticulatedHuman, phase: number): void {
  const swing = Math.sin(phase);
  human.legL.rotation.x = swing * 0.42;
  human.legR.rotation.x = -swing * 0.42;
  human.shinL.rotation.x = Math.max(0, -swing) * 0.48;
  human.shinR.rotation.x = Math.max(0, swing) * 0.48;
  human.armL.rotation.x = -swing * 0.28;
  human.armR.rotation.x = swing * 0.28;
  human.forearmL.rotation.x = -0.22;
  human.forearmR.rotation.x = -0.22;
  human.hips.position.y = 0.92 + Math.abs(Math.cos(phase)) * 0.025;
}
