/**
 * Pure, deterministic first-person movement, stamina, coyote-time, and
 * jump-buffer solver tuned to docs/GAMEPLAY_SYSTEMS.md (civilian feel).
 * Decoupled from Three.js/Rapier/DOM so unit tests run directly in Node.
 */
export const PLAYER_TUNING = {
  standingHeight: 1.78,
  standingEyeHeight: 1.62,
  crouchedHeight: 1.08,
  crouchedEyeHeight: 0.96,
  capsuleRadius: 0.32,
  crouchTransitionSec: 0.22,

  walkSpeed: 3.1,
  sprintSpeed: 5.3,
  crouchSpeed: 1.55,
  backwardMod: 0.85,
  strafeMod: 0.95,
  accel: 18.0,
  decel: 22.0,
  airControl: 0.3,

  jumpHeight: 0.95,
  gravity: -20.0,
  coyoteTimeSec: 0.12,
  jumpBufferSec: 0.1,
  autoStepHeight: 0.32,
  maxWalkableSlopeDeg: 42,
  minSlideSlopeDeg: 44,

  staminaMax: 100,
  staminaSprintDrain: 16,
  staminaJumpCost: 10,
  staminaRegenDelaySec: 0.8,
  staminaRegenWalk: 18,
  staminaRegenCrouch: 24,
  staminaExhaustRecover: 20,
  staminaSprintStartThreshold: 15,
} as const;

export interface MotorInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  wantSprint: boolean;
  wantCrouch: boolean;
  jumpJustPressed: boolean;
  yaw: number;
  grounded: boolean;
  canUncrouch: boolean;
}

export interface MotorStepResult {
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  horizontalSpeed: number;
  crouched: boolean;
  sprinting: boolean;
  jumped: boolean;
  stamina: number;
  exhausted: boolean;
}

export class PlayerMotor {
  velX = 0;
  velY = 0;
  velZ = 0;
  stamina: number = PLAYER_TUNING.staminaMax;
  exhausted = false;
  crouched = false;
  sprinting = false;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private regenDelayTimer = 0;

  reset(): void {
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.stamina = PLAYER_TUNING.staminaMax;
    this.exhausted = false;
    this.crouched = false;
    this.sprinting = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.regenDelayTimer = 0;
  }

  step(dt: number, input: MotorInput): MotorStepResult {
    // Crouch state respects ceiling clearance when trying to stand back up.
    if (input.wantCrouch) {
      this.crouched = true;
    } else if (this.crouched && input.canUncrouch) {
      this.crouched = false;
    }

    // Coyote time & jump input buffering.
    if (input.grounded) {
      this.coyoteTimer = PLAYER_TUNING.coyoteTimeSec;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpJustPressed) {
      this.jumpBufferTimer = PLAYER_TUNING.jumpBufferSec;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Movement direction in world space (Three.js: -Z forward at yaw = 0).
    let fwd = input.forward;
    let str = input.strafe;
    const mag = Math.hypot(fwd, str);
    if (mag > 1) {
      fwd /= mag;
      str /= mag;
    }

    const moving = mag > 0.01;
    const movingForward = fwd > 0.05;

    // Sprint eligibility with exhaustion hysteresis.
    const canStartSprint =
      !this.exhausted &&
      this.stamina >= (this.sprinting ? 0.1 : PLAYER_TUNING.staminaSprintStartThreshold);
    const nextSprint =
      input.wantSprint &&
      moving &&
      movingForward &&
      !this.crouched &&
      input.grounded &&
      canStartSprint;
    this.sprinting = nextSprint;

    if (this.sprinting) {
      this.stamina = Math.max(
        0,
        this.stamina - PLAYER_TUNING.staminaSprintDrain * dt
      );
      this.regenDelayTimer = PLAYER_TUNING.staminaRegenDelaySec;
      if (this.stamina <= 0.01) {
        this.stamina = 0;
        this.exhausted = true;
        this.sprinting = false;
      }
    }

    // Compute desired horizontal speed.
    let baseSpeed: number = PLAYER_TUNING.walkSpeed;
    if (this.crouched) {
      baseSpeed = PLAYER_TUNING.crouchSpeed;
    } else if (this.sprinting) {
      baseSpeed = PLAYER_TUNING.sprintSpeed;
    }

    const directionalMod =
      fwd < -0.05
        ? PLAYER_TUNING.backwardMod
        : Math.abs(fwd) <= 0.05 && Math.abs(str) > 0.05
          ? PLAYER_TUNING.strafeMod
          : 1.0;

    const targetSpeed = baseSpeed * directionalMod;
    const sinY = Math.sin(input.yaw);
    const cosY = Math.cos(input.yaw);

    // Local forward = (-sinY, -cosY); local right = (cosY, -sinY).
    const targetVx = (-sinY * fwd + cosY * str) * targetSpeed;
    const targetVz = (-cosY * fwd - sinY * str) * targetSpeed;

    const control = input.grounded ? 1.0 : PLAYER_TUNING.airControl;
    const rate =
      (moving ? PLAYER_TUNING.accel : PLAYER_TUNING.decel) * control;
    const blend = Math.min(1, rate * dt);

    this.velX += (targetVx - this.velX) * blend;
    this.velZ += (targetVz - this.velZ) * blend;
    if (!moving && input.grounded && Math.hypot(this.velX, this.velZ) < 0.03) {
      this.velX = 0;
      this.velZ = 0;
    }

    // Jump execution.
    let jumped = false;
    if (
      this.jumpBufferTimer > 0 &&
      this.coyoteTimer > 0 &&
      (!this.crouched || input.canUncrouch)
    ) {
      this.velY = Math.sqrt(
        2 * Math.abs(PLAYER_TUNING.gravity) * PLAYER_TUNING.jumpHeight
      );
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.crouched = false;
      this.stamina = Math.max(0, this.stamina - PLAYER_TUNING.staminaJumpCost);
      this.regenDelayTimer = PLAYER_TUNING.staminaRegenDelaySec;
      if (this.stamina <= 0.01) {
        this.stamina = 0;
        this.exhausted = true;
      }
      jumped = true;
    }

    // Gravity.
    if (input.grounded && this.velY < 0) {
      this.velY = -1.5; // Light downward stick keeps slopes smooth.
    } else {
      this.velY += PLAYER_TUNING.gravity * dt;
      if (this.velY < -45) this.velY = -45;
    }

    // Stamina regeneration when not sprinting.
    if (!this.sprinting) {
      if (this.regenDelayTimer > 0) {
        this.regenDelayTimer = Math.max(0, this.regenDelayTimer - dt);
      } else if (this.stamina < PLAYER_TUNING.staminaMax) {
        const regen = this.crouched
          ? PLAYER_TUNING.staminaRegenCrouch
          : PLAYER_TUNING.staminaRegenWalk;
        this.stamina = Math.min(
          PLAYER_TUNING.staminaMax,
          this.stamina + regen * dt
        );
        if (
          this.exhausted &&
          this.stamina >= PLAYER_TUNING.staminaExhaustRecover
        ) {
          this.exhausted = false;
        }
      }
    }

    return {
      deltaX: this.velX * dt,
      deltaY: this.velY * dt,
      deltaZ: this.velZ * dt,
      horizontalSpeed: Math.hypot(this.velX, this.velZ),
      crouched: this.crouched,
      sprinting: this.sprinting,
      jumped,
      stamina: this.stamina,
      exhausted: this.exhausted,
    };
  }
}
