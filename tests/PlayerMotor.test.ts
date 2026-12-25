import { describe, expect, it } from 'vitest';
import { PLAYER_TUNING, PlayerMotor } from '@/gameplay/PlayerMotor';
import {
  CollisionLayer,
  PLAYER_MOVEMENT_FILTER,
  STATIC_WORLD_GROUPS,
  makeCollisionGroups,
} from '@/engine/PhysicsWorld';

const DT = 1 / 60;

describe('PlayerMotor', () => {
  it('reaches grounded walk, sprint, and crouch speeds accurately', () => {
    const motor = new PlayerMotor();
    for (let i = 0; i < 60; i++) {
      motor.step(DT, {
        forward: 1,
        strafe: 0,
        wantSprint: false,
        wantCrouch: false,
        jumpJustPressed: false,
        yaw: 0,
        grounded: true,
        canUncrouch: true,
      });
    }
    expect(Math.hypot(motor.velX, motor.velZ)).toBeCloseTo(
      PLAYER_TUNING.walkSpeed,
      1
    );

    for (let i = 0; i < 60; i++) {
      motor.step(DT, {
        forward: 1,
        strafe: 0,
        wantSprint: true,
        wantCrouch: false,
        jumpJustPressed: false,
        yaw: 0,
        grounded: true,
        canUncrouch: true,
      });
    }
    expect(Math.hypot(motor.velX, motor.velZ)).toBeCloseTo(
      PLAYER_TUNING.sprintSpeed,
      1
    );
    expect(motor.stamina).toBeLessThan(PLAYER_TUNING.staminaMax);

    for (let i = 0; i < 60; i++) {
      motor.step(DT, {
        forward: 1,
        strafe: 0,
        wantSprint: false,
        wantCrouch: true,
        jumpJustPressed: false,
        yaw: 0,
        grounded: true,
        canUncrouch: true,
      });
    }
    expect(motor.crouched).toBe(true);
    expect(Math.hypot(motor.velX, motor.velZ)).toBeCloseTo(
      PLAYER_TUNING.crouchSpeed,
      1
    );
  });

  it('prevents uncrouching when overhead clearance is blocked', () => {
    const motor = new PlayerMotor();
    motor.step(DT, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: true,
      jumpJustPressed: false,
      yaw: 0,
      grounded: true,
      canUncrouch: true,
    });
    expect(motor.crouched).toBe(true);

    const blocked = motor.step(DT, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: false,
      yaw: 0,
      grounded: true,
      canUncrouch: false,
    });
    expect(blocked.crouched).toBe(true);

    const clear = motor.step(DT, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: false,
      yaw: 0,
      grounded: true,
      canUncrouch: true,
    });
    expect(clear.crouched).toBe(false);
  });

  it('enforces stamina exhaustion hysteresis before allowing sprint again', () => {
    const motor = new PlayerMotor();
    // Drain stamina completely by sprinting.
    for (let i = 0; i < 500; i++) {
      motor.step(DT, {
        forward: 1,
        strafe: 0,
        wantSprint: true,
        wantCrouch: false,
        jumpJustPressed: false,
        yaw: 0,
        grounded: true,
        canUncrouch: true,
      });
      if (motor.exhausted) break;
    }
    expect(motor.exhausted).toBe(true);
    expect(motor.stamina).toBe(0);

    // Wait less than regen delay — must stay exhausted and unable to sprint.
    const duringDelay = motor.step(0.4, {
      forward: 1,
      strafe: 0,
      wantSprint: true,
      wantCrouch: false,
      jumpJustPressed: false,
      yaw: 0,
      grounded: true,
      canUncrouch: true,
    });
    expect(duringDelay.exhausted).toBe(true);
    expect(duringDelay.sprinting).toBe(false);

    // Recover past 20% threshold while walking.
    for (let i = 0; i < 180; i++) {
      motor.step(DT, {
        forward: 0,
        strafe: 0,
        wantSprint: false,
        wantCrouch: false,
        jumpJustPressed: false,
        yaw: 0,
        grounded: true,
        canUncrouch: true,
      });
    }
    expect(motor.exhausted).toBe(false);
    expect(motor.stamina).toBeGreaterThanOrEqual(
      PLAYER_TUNING.staminaExhaustRecover
    );
  });

  it('supports coyote time and jump buffering', () => {
    const motor = new PlayerMotor();
    // Establish grounded state first.
    motor.step(DT, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: false,
      yaw: 0,
      grounded: true,
      canUncrouch: true,
    });
    // Step slightly off ledge (still within 0.12s coyote window).
    motor.step(0.05, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: false,
      yaw: 0,
      grounded: false,
      canUncrouch: true,
    });
    const coyoteJump = motor.step(DT, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: true,
      yaw: 0,
      grounded: false,
      canUncrouch: true,
    });
    expect(coyoteJump.jumped).toBe(true);
    expect(motor.velY).toBeGreaterThan(5);

    // Test jump buffer right before touching ground.
    motor.reset();
    motor.step(0.01, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: true,
      yaw: 0,
      grounded: false,
      canUncrouch: true,
    });
    const buffered = motor.step(0.05, {
      forward: 0,
      strafe: 0,
      wantSprint: false,
      wantCrouch: false,
      jumpJustPressed: false,
      yaw: 0,
      grounded: true,
      canUncrouch: true,
    });
    expect(buffered.jumped).toBe(true);
  });

  it('encodes Rapier collision layers symmetrically', () => {
    const playerWorldCheck = makeCollisionGroups(
      CollisionLayer.PLAYER,
      CollisionLayer.WORLD_STATIC
    );
    expect(playerWorldCheck >>> 16).toBe(CollisionLayer.PLAYER);
    expect(STATIC_WORLD_GROUPS & CollisionLayer.PLAYER).not.toBe(0);
    expect(PLAYER_MOVEMENT_FILTER & CollisionLayer.TRIGGER).toBe(0);
  });
});
