import * as THREE from 'three';

export interface VehicleOptions {
  type: 'police' | 'ambulance' | 'sedan';
  color?: string;
}

export interface DetailedVehicle {
  group: THREE.Group;
  redBarMat?: THREE.MeshStandardMaterial;
  blueBarMat?: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  hazardMat?: THREE.MeshStandardMaterial;
}

/**
 * Builds grounded, rounded multi-part vehicles (wheels with rims, recessed
 * tinted windshields, bumpers, side mirrors, light bars, and taillights)
 * replacing flat placeholder boxes in Port Halcyon streets.
 */
export function buildDetailedVehicle(opts: VehicleOptions): DetailedVehicle {
  const group = new THREE.Group();
  const isAmb = opts.type === 'ambulance';
  const isPolice = opts.type === 'police';

  const bodyColor = isAmb
    ? '#dde3e8'
    : isPolice
      ? '#18212c'
      : opts.color ?? '#4e5b68';

  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.34,
    metalness: 0.45,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#1b2633',
    roughness: 0.08,
    metalness: 0.8,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#202429',
    roughness: 0.65,
    metalness: 0.2,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#9ea6ae', metalness: 0.85, roughness: 0.28 });

  // Soft drop shadow underneath chassis.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(isAmb ? 2.9 : 2.5, isAmb ? 6.2 : 5.0),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.42, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.015;
  group.add(shadow);

  // Wheels (4 grounded tires + alloy rims).
  const wZ = isAmb ? 1.75 : 1.38;
  const wX = isAmb ? 1.12 : 0.96;
  const wheelGeom = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14);
  const rimGeom = new THREE.CylinderGeometry(0.2, 0.2, 0.28, 10);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tire = new THREE.Mesh(wheelGeom, tireMat);
      tire.rotation.z = Math.PI * 0.5;
      tire.position.set(sx * wX, 0.36, sz * wZ);
      group.add(tire);
      const rim = new THREE.Mesh(rimGeom, rimMat);
      rim.rotation.z = Math.PI * 0.5;
      rim.position.set(sx * wX, 0.36, sz * wZ);
      group.add(rim);
    }
  }

  if (isAmb) {
    // Ambulance box cargo + front cab + crimson stripe.
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.95, 3.8), paintMat);
    cargo.position.set(0, 1.5, -0.75);
    group.add(cargo);
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.22, 3.82),
      new THREE.MeshStandardMaterial({ color: '#c8342a', roughness: 0.4 })
    );
    stripe.position.set(0, 1.25, -0.75);
    group.add(stripe);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.15, 1.7), paintMat);
    cab.position.set(0, 1.05, 1.9);
    group.add(cab);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.58, 0.08), glassMat);
    windshield.position.set(0, 1.58, 2.48);
    windshield.rotation.x = -0.35;
    group.add(windshield);
  } else {
    // Lower body + hood/trunk + bumpers.
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.66, 4.42), paintMat);
    chassis.position.set(0, 0.72, 0);
    group.add(chassis);
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.22, 0.16), trimMat);
    bumperF.position.set(0, 0.46, 2.22);
    const bumperR = bumperF.clone();
    bumperR.position.z = -2.22;
    group.add(bumperF, bumperR);

    // Greenhouse cabin + sloped glass windshields.
    const cabinMat = isPolice
      ? new THREE.MeshStandardMaterial({ color: '#dde3e8', roughness: 0.34, metalness: 0.3 })
      : paintMat;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 2.1), cabinMat);
    cabin.position.set(0, 1.32, -0.15);
    group.add(cabin);
    const glassWrap = new THREE.Mesh(new THREE.BoxGeometry(1.69, 0.42, 1.85), glassMat);
    glassWrap.position.set(0, 1.31, -0.15);
    group.add(glassWrap);

    // Side mirrors.
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), trimMat);
      m.position.set(s * 1.04, 1.08, 0.78);
      group.add(m);
    }

    // Police front push-bar.
    if (isPolice) {
      const push = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, 0.12), trimMat);
      push.position.set(0, 0.66, 2.32);
      group.add(push);
    }
  }

  // Headlights & red taillights.
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff6de',
    emissive: '#ffe9b8',
    emissiveIntensity: 2.8,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#5a1212',
    emissive: '#d82820',
    emissiveIntensity: 1.4,
  });
  const frontZ = isAmb ? 2.76 : 2.22;
  const backZ = isAmb ? -2.66 : -2.22;
  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.08), headlightMat);
    hl.position.set(sx, 0.78, frontZ);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), tailMat);
    tl.position.set(sx, 0.78, backZ);
    group.add(hl, tl);
  }

  let redBarMat: THREE.MeshStandardMaterial | undefined;
  let blueBarMat: THREE.MeshStandardMaterial | undefined;
  let hazardMat: THREE.MeshStandardMaterial | undefined;

  if (isPolice || isAmb) {
    redBarMat = new THREE.MeshStandardMaterial({ color: '#381012', emissive: '#ff2e3a', emissiveIntensity: 0 });
    blueBarMat = new THREE.MeshStandardMaterial({ color: '#102138', emissive: '#2e7bff', emissiveIntensity: 0 });
    const barY = isAmb ? 2.58 : 1.68;
    const barZ = isAmb ? 0.8 : -0.05;
    group.add(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.24), redBarMat).translateX(-0.3).translateY(barY).translateZ(barZ));
    group.add(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.24), blueBarMat).translateX(0.3).translateY(barY).translateZ(barZ));
  } else {
    hazardMat = new THREE.MeshStandardMaterial({ color: '#4a2b0d', emissive: '#ff9a2e', emissiveIntensity: 0 });
    for (const sx of [-0.66, 0.66]) {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.09), hazardMat).translateX(sx).translateY(0.66).translateZ(frontZ + 0.01));
    }
  }

  return { group, redBarMat, blueBarMat, headlightMat, hazardMat };
}
