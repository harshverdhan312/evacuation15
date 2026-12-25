import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PLAYER_TUNING, PlayerMotor } from './PlayerMotor';
import { ViewmodelRig } from './ViewmodelRig';
import type { EventBus } from '@/core/EventBus';
import type { Settings } from '@/core/Settings';
import type { Disposable, SurfaceType } from '@/core/Types';
import type { InputManager } from '@/engine/InputManager';
import {
  PLAYER_GROUPS,
  PLAYER_MOVEMENT_FILTER,
  type PhysicsWorld,
} from '@/engine/PhysicsWorld';

const MAX_PITCH = THREE.MathUtils.degToRad(82);
const STAND_HALF_HEIGHT =
  PLAYER_TUNING.standingHeight * 0.5 - PLAYER_TUNING.capsuleRadius;
const CROUCH_HALF_HEIGHT =
  PLAYER_TUNING.crouchedHeight * 0.5 - PLAYER_TUNING.capsuleRadius;

/**
 * First-person kinematic capsule player controller using Rapier's
 * KinematicCharacterController with smooth crouch + ceiling shapecast guard,
 * head-bob, landing dip, sprint FOV kick, and surface-tagged footstep events.
 */
export class PlayerController implements Disposable {
  readonly camera: THREE.PerspectiveCamera;
  private readonly motor = new PlayerMotor();
  private readonly physics: PhysicsWorld;
  private readonly input: InputManager;
  private readonly settings: Settings;
  private readonly bus: EventBus;

  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;

  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private wasGrounded = true;
  private currentSurface: SurfaceType = 'concrete';
  private crouchT = 0; // 0 = standing, 1 = crouched
  private toggleCrouchActive = false;
  private toggleSprintActive = false;
  private bobPhase = 0;
  private stepAccum = 0;
  private landingDip = 0;
  private landingDipVel = 0;
  private currentFovOffset = 0;
  private lastSpeed = 0;
  private lastStaminaEmit = 100;
  private lastHalfHeight = STAND_HALF_HEIGHT;

  // Center of feet in world coordinates (derived from body translation).
  private feetX = 0;
  private feetY = 0;
  private feetZ = 0;
  private spawnPos: [number, number, number] = [0, 0, 8];
  private spawnYaw = 0;

  private readonly lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly viewmodel: ViewmodelRig;
  private readonly flashlightLight: THREE.SpotLight;
  private readonly flashlightTarget: THREE.Object3D;
  private flashlightOn = false;
  private hasFlashlightFn: () => boolean = () => false;
  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakeDuration = 0;

  constructor(
    physics: PhysicsWorld,
    input: InputManager,
    settings: Settings,
    bus: EventBus,
    spawnPos: [number, number, number] = [0, 0, 8],
    spawnYaw = 0
  ) {
    this.physics = physics;
    this.input = input;
    this.settings = settings;
    this.bus = bus;
    this.spawnPos = [...spawnPos];
    this.spawnYaw = spawnYaw;
    this.yaw = spawnYaw;

    this.camera = new THREE.PerspectiveCamera(
      settings.current.fov,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.08,
      220
    );

    const startCenterY = spawnPos[1] + PLAYER_TUNING.standingHeight * 0.5;
    const created = this.physics.createKinematicCapsuleBody(
      { x: spawnPos[0], y: startCenterY, z: spawnPos[2] },
      STAND_HALF_HEIGHT,
      PLAYER_TUNING.capsuleRadius,
      PLAYER_GROUPS
    );
    this.body = created.body;
    this.collider = created.collider;

    this.controller = this.physics.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setMaxSlopeClimbAngle(
      THREE.MathUtils.degToRad(PLAYER_TUNING.maxWalkableSlopeDeg)
    );
    this.controller.setMinSlopeSlideAngle(
      THREE.MathUtils.degToRad(PLAYER_TUNING.minSlideSlopeDeg)
    );
    this.controller.enableAutostep(PLAYER_TUNING.autoStepHeight, 0.2, false);
    this.controller.enableSnapToGround(0.28);
    this.controller.setApplyImpulsesToDynamicBodies(true);

    this.feetX = spawnPos[0];
    this.feetY = spawnPos[1];
    this.feetZ = spawnPos[2];

    // Handheld flashlight attached slightly offset from camera center.
    this.flashlightLight = new THREE.SpotLight('#fff6e0', 0, 28, 0.5, 0.52, 1.35);
    this.flashlightLight.position.set(0.18, -0.14, -0.05);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0.06, -0.08, -6);
    this.camera.add(this.flashlightLight);
    this.camera.add(this.flashlightTarget);
    this.flashlightLight.target = this.flashlightTarget;

    // Dan's visible first-person forearms & hands!
    this.viewmodel = new ViewmodelRig();
    this.camera.add(this.viewmodel.root);

    this.syncCamera(0);
  }

  setViewmodelVisible(visible: boolean): void {
    this.viewmodel.root.visible = visible;
  }

  setViewmodelGraft(unlocked: boolean, flaring: boolean): void {
    this.viewmodel.setGraftState(unlocked, flaring);
  }

  triggerHandReach(): void {
    this.viewmodel.triggerReach();
  }

  triggerPulseKick(): void {
    this.viewmodel.triggerPulseKick();
  }

  setFlashlightPredicate(fn: () => boolean): void {
    this.hasFlashlightFn = fn;
  }

  get isFlashlightOn(): boolean {
    return this.flashlightOn;
  }

  setFlashlightState(on: boolean): void {
    const allowed = this.hasFlashlightFn();
    const next = on && allowed;
    if (this.flashlightOn === next) return;
    this.flashlightOn = next;
    this.flashlightLight.intensity = next ? 14.0 : 0;
    this.bus.emit('player:flashlightChanged', { on: next, available: allowed });
  }

  addShake(intensity: number, durationSec: number): void {
    if (this.settings.current.reducedMotion) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(0.05, durationSec);
    this.shakeTimer = this.shakeDuration;
  }

  getLookAngles(): { yaw: number; pitch: number } {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  setTransform(
    pos: [number, number, number],
    yaw: number,
    pitch: number,
    crouched = false
  ): void {
    this.yaw = yaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
    this.motor.reset();
    this.motor.crouched = crouched;
    this.toggleCrouchActive = crouched;
    this.crouchT = crouched ? 1 : 0;
    const h = crouched
      ? PLAYER_TUNING.crouchedHeight
      : PLAYER_TUNING.standingHeight;
    const halfH = Math.max(0.08, h * 0.5 - PLAYER_TUNING.capsuleRadius);
    this.lastHalfHeight = halfH;
    this.collider.setShape(
      new RAPIER.Capsule(halfH, PLAYER_TUNING.capsuleRadius)
    );
    this.body.setTranslation(
      { x: pos[0], y: pos[1] + h * 0.5, z: pos[2] },
      true
    );
    this.feetX = pos[0];
    this.feetY = pos[1];
    this.feetZ = pos[2];
    this.syncCamera(0);
  }

  get position(): [number, number, number] {
    return [this.feetX, this.feetY, this.feetZ];
  }

  get speed(): number {
    return this.lastSpeed;
  }

  get isGrounded(): boolean {
    return this.grounded;
  }

  get isCrouched(): boolean {
    return this.motor.crouched;
  }

  get isSprinting(): boolean {
    return this.motor.sprinting;
  }

  get stamina(): number {
    return this.motor.stamina;
  }

  get surface(): SurfaceType {
    return this.currentSurface;
  }

  respawn(pos?: [number, number, number], yaw?: number): void {
    const target = pos ?? this.spawnPos;
    this.spawnPos = [...target];
    this.yaw = yaw ?? this.spawnYaw;
    this.pitch = 0;
    this.motor.reset();
    this.toggleCrouchActive = false;
    this.toggleSprintActive = false;
    this.crouchT = 0;
    this.landingDip = 0;
    this.landingDipVel = 0;
    this.currentFovOffset = 0;
    this.grounded = true;
    this.wasGrounded = true;

    this.lastHalfHeight = STAND_HALF_HEIGHT;
    this.collider.setShape(
      new RAPIER.Capsule(STAND_HALF_HEIGHT, PLAYER_TUNING.capsuleRadius)
    );
    const centerY = target[1] + PLAYER_TUNING.standingHeight * 0.5;
    this.body.setTranslation(
      { x: target[0], y: centerY, z: target[2] },
      true
    );
    this.feetX = target[0];
    this.feetY = target[1];
    this.feetZ = target[2];
    this.syncCamera(0);
  }

  fixedUpdate(fixedDt: number): void {
    // Handle toggle vs hold crouch/sprint cleanly.
    if (this.settings.current.toggleCrouch) {
      if (this.input.justPressed('crouch')) {
        this.toggleCrouchActive = !this.toggleCrouchActive;
      }
    } else {
      this.toggleCrouchActive = this.input.isPressed('crouch');
    }

    if (this.settings.current.toggleSprint) {
      if (this.input.justPressed('sprint')) {
        this.toggleSprintActive = !this.toggleSprintActive;
      }
      if (!this.input.isPressed('forward')) {
        this.toggleSprintActive = false;
      }
    } else {
      this.toggleSprintActive = this.input.isPressed('sprint');
    }

    const forward =
      (this.input.isPressed('forward') ? 1 : 0) -
      (this.input.isPressed('backward') ? 1 : 0);
    const strafe =
      (this.input.isPressed('right') ? 1 : 0) -
      (this.input.isPressed('left') ? 1 : 0);

    const canUncrouch = this.motor.crouched ? this.checkCanUncrouch() : true;
    const prevVelY = this.motor.velY;

    const result = this.motor.step(fixedDt, {
      forward,
      strafe,
      wantSprint: this.toggleSprintActive,
      wantCrouch: this.toggleCrouchActive,
      jumpJustPressed: this.input.justPressed('jump'),
      yaw: this.yaw,
      grounded: this.grounded,
      canUncrouch,
    });

    if (result.jumped) {
      this.toggleCrouchActive = false;
    }

    // Update capsule collider height smoothly when crouch state switches.
    const desiredT = result.crouched ? 1 : 0;
    const crouchRate = 1 / PLAYER_TUNING.crouchTransitionSec;
    if (this.crouchT < desiredT) {
      this.crouchT = Math.min(desiredT, this.crouchT + crouchRate * fixedDt);
    } else if (this.crouchT > desiredT) {
      this.crouchT = Math.max(desiredT, this.crouchT - crouchRate * fixedDt);
    }

    const currentHeight = THREE.MathUtils.lerp(
      PLAYER_TUNING.standingHeight,
      PLAYER_TUNING.crouchedHeight,
      this.crouchT
    );
    const halfHeight = Math.max(
      0.08,
      currentHeight * 0.5 - PLAYER_TUNING.capsuleRadius
    );
    const prevBottomY = this.feetY;
    if (Math.abs(halfHeight - this.lastHalfHeight) > 0.002) {
      this.lastHalfHeight = halfHeight;
      this.collider.setShape(
        new RAPIER.Capsule(halfHeight, PLAYER_TUNING.capsuleRadius)
      );
    }
    // Keep capsule bottom pinned to feet while shrinking/expanding height.
    const currTrans = this.body.translation();
    const pinnedCenterY = prevBottomY + currentHeight * 0.5;
    this.body.setTranslation(
      { x: currTrans.x, y: pinnedCenterY, z: currTrans.z },
      true
    );

    // Move character with Rapier collision resolution & auto-step.
    this.controller.computeColliderMovement(
      this.collider,
      { x: result.deltaX, y: result.deltaY, z: result.deltaZ },
      undefined,
      PLAYER_MOVEMENT_FILTER
    );
    const move = this.controller.computedMovement();
    const nextPos = {
      x: currTrans.x + move.x,
      y: pinnedCenterY + move.y,
      z: currTrans.z + move.z,
    };
    this.body.setTranslation(nextPos, true);

    this.feetX = nextPos.x;
    this.feetY = nextPos.y - currentHeight * 0.5;
    this.feetZ = nextPos.z;
    this.lastSpeed = result.horizontalSpeed;

    this.wasGrounded = this.grounded;
    this.grounded = this.controller.computedGrounded() && !result.jumped;

    // Detect ceiling bump to kill upward velocity immediately.
    if (result.deltaY > 0 && move.y < result.deltaY * 0.35 && this.motor.velY > 0) {
      this.motor.velY = 0;
    }

    // Landing dip & event.
    if (this.grounded && !this.wasGrounded) {
      const impactSpeed = Math.abs(prevVelY);
      if (impactSpeed > 2.2) {
        const dipStrength = this.settings.current.reducedMotion ? 0.02 : 1.0;
        this.landingDipVel -= Math.min(1.6, impactSpeed * 0.14) * dipStrength;
        this.bus.emit('player:landed', {
          impactSpeed,
          surface: this.currentSurface,
        });
      }
    }

    // Probe ground surface tag right beneath feet.
    if (this.grounded) {
      const groundHit = this.physics.castRayDown(
        { x: this.feetX, y: this.feetY + 0.35, z: this.feetZ },
        0.75,
        this.collider
      );
      if (groundHit) {
        this.currentSurface = groundHit.surface;
      }
    }

    // Footstep cadence.
    if (this.grounded && result.horizontalSpeed > 0.45) {
      this.stepAccum += result.horizontalSpeed * fixedDt;
      const stride = result.crouched ? 1.15 : result.sprinting ? 1.95 : 1.55;
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        this.bus.emit('player:footstep', {
          surface: this.currentSurface,
          intensity: result.crouched ? 0.3 : result.sprinting ? 1.0 : 0.65,
          isCrouched: result.crouched,
          position: [this.feetX, this.feetY, this.feetZ],
        });
      }
    } else if (!this.grounded) {
      this.stepAccum = 0;
    }

    // Emit stamina only when meaningfully changed to avoid spam.
    if (Math.abs(result.stamina - this.lastStaminaEmit) >= 0.4 || result.stamina === 100 || result.stamina === 0) {
      this.lastStaminaEmit = result.stamina;
      this.bus.emit('player:staminaChanged', {
        stamina: result.stamina,
        exhausted: result.exhausted,
      });
    }
  }

  update(dt: number): void {
    const { yawDelta, pitchDelta } = this.input.consumeLookDelta();
    this.yaw += yawDelta;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + pitchDelta));

    if (this.input.justPressed('flashlight') && this.hasFlashlightFn()) {
      this.setFlashlightState(!this.flashlightOn);
    }

    // Advance head-bob phase smoothly when walking/sprinting.
    if (this.grounded && this.lastSpeed > 0.3) {
      const bobFreq = this.motor.sprinting ? 11.5 : this.motor.crouched ? 5.8 : 8.2;
      this.bobPhase += dt * bobFreq;
    } else {
      this.bobPhase = THREE.MathUtils.lerp(this.bobPhase, 0, Math.min(1, dt * 6));
    }

    // Spring-return landing dip.
    const springK = 140;
    const damping = 18;
    const force = -springK * this.landingDip - damping * this.landingDipVel;
    this.landingDipVel += force * dt;
    this.landingDip += this.landingDipVel * dt;
    this.landingDip = Math.max(-0.14, Math.min(0.06, this.landingDip));

    this.syncCamera(dt);
  }

  private checkCanUncrouch(): boolean {
    const currentCenter = this.body.translation();
    const extraHeight =
      PLAYER_TUNING.standingHeight - PLAYER_TUNING.crouchedHeight;
    return this.physics.hasUpwardClearance(
      { x: currentCenter.x, y: currentCenter.y, z: currentCenter.z },
      CROUCH_HALF_HEIGHT,
      PLAYER_TUNING.capsuleRadius,
      extraHeight,
      this.collider
    );
  }

  private syncCamera(dt: number): void {
    const baseEye = THREE.MathUtils.lerp(
      PLAYER_TUNING.standingEyeHeight,
      PLAYER_TUNING.crouchedEyeHeight,
      this.crouchT
    );

    const motionScale = this.settings.current.reducedMotion ? 0 : 0.6;
    const movingFactor = this.grounded
      ? Math.min(1, this.lastSpeed / PLAYER_TUNING.walkSpeed)
      : 0;
    const bobAmpY = (this.motor.sprinting ? 0.055 : 0.032) * movingFactor * motionScale;
    const bobAmpX = (this.motor.sprinting ? 0.028 : 0.015) * movingFactor * motionScale;

    const bobY = Math.sin(this.bobPhase) * bobAmpY;
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmpX;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0 && !this.settings.current.reducedMotion) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / Math.max(0.05, this.shakeDuration);
      const amp = this.shakeIntensity * decay;
      shakeX = (Math.random() * 2 - 1) * amp;
      shakeY = (Math.random() * 2 - 1) * amp;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    this.camera.position.set(
      this.feetX + cosY * bobX + shakeX,
      this.feetY + baseEye + bobY + this.landingDip + shakeY,
      this.feetZ - sinY * bobX
    );

    this.lookEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.lookEuler);

    // Subtle sprint FOV kick (disabled when Reduced Motion is active).
    const targetFovOffset =
      this.motor.sprinting && !this.settings.current.reducedMotion ? 4.0 : 0.0;
    const fovLerp = dt > 0 ? Math.min(1, dt * 8) : 1;
    this.currentFovOffset += (targetFovOffset - this.currentFovOffset) * fovLerp;
    const nextFov = this.settings.current.fov + this.currentFovOffset;
    if (Math.abs(this.camera.fov - nextFov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Keep Dan's visible arms/hands, flashlight grip & Graft veins synced cleanly!
    this.viewmodel.setFlashlight(this.hasFlashlightFn(), this.flashlightOn);
    this.viewmodel.update(
      dt,
      this.lastSpeed,
      this.grounded,
      this.motor.sprinting,
      this.settings.current.reducedMotion
    );
  }

  dispose(): void {
    this.viewmodel.root.removeFromParent();
    this.flashlightLight.removeFromParent();
    this.flashlightTarget.removeFromParent();
    this.physics.removeCharacterController(this.controller);
    this.physics.removeBody(this.body);
  }
}
