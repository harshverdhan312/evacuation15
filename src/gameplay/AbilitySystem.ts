import type { EventBus } from '@/core/EventBus';
import type { AbilitySnapshot } from '@/core/Types';

/**
 * Modular Symbiotic Graft ability controller unlocked in Chapter 4 and
 * mastered across Chapters 5–6:
 *  - [Q] Alien Perception (toggle)
 *  - [RMB] Telekinesis hold / [LMB] Launch
 *  - [R] Energy Pulse shockwave (stuns Directive units, breaks seals)
 *  - [V] Energy Shield (blocks frontal bursts)
 */
export class AbilitySystem {
  private readonly bus: EventBus;
  private unlocked = false;
  private energy = 100;
  private readonly maxEnergy = 100;
  private perceptionActive = false;
  private shieldActive = false;
  private telekinesisHolding = false;
  private pulseCooldown = 0;
  private regenDelay = 0;
  private exposure = 0;
  private lastEmitEnergy = 100;
  private efficiencyMult = 1.0;

  constructor(bus: EventBus) {
    this.bus = bus;
  }

  get isUnlocked(): boolean { return this.unlocked; }
  get isPerceptionActive(): boolean { return this.perceptionActive; }
  get isShieldActive(): boolean { return this.shieldActive; }
  get isHolding(): boolean { return this.telekinesisHolding; }
  get currentExposure(): number { return this.exposure; }

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.energy = this.maxEnergy;
    this.emit();
  }

  setShardBonus(shardCount: number): void {
    this.efficiencyMult = Math.max(0.55, 1.0 - shardCount * 0.15);
  }

  setHolding(holding: boolean): void {
    if (this.telekinesisHolding === holding) return;
    this.telekinesisHolding = holding;
    this.emit();
  }

  togglePerception(): boolean {
    if (!this.unlocked) return false;
    if (!this.perceptionActive && this.energy < 8) return false;
    this.perceptionActive = !this.perceptionActive;
    if (this.perceptionActive) {
      this.exposure = Math.min(1, this.exposure + 0.12);
    }
    this.emit();
    return this.perceptionActive;
  }

  setShield(active: boolean): void {
    if (!this.unlocked) return;
    const next = active && this.energy >= 6;
    if (this.shieldActive === next) return;
    this.shieldActive = next;
    this.emit();
  }

  trySpend(cost: number): boolean {
    if (!this.unlocked) return false;
    const actual = cost * this.efficiencyMult;
    if (this.energy < actual) return false;
    this.energy -= actual;
    this.regenDelay = 2.0;
    this.exposure = Math.min(1, this.exposure + 0.2);
    this.emit();
    return true;
  }

  tryFirePulse(
    origin: [number, number, number],
    direction: [number, number, number]
  ): boolean {
    if (!this.unlocked || this.pulseCooldown > 0) return false;
    if (!this.trySpend(26)) return false;
    this.pulseCooldown = 2.0;
    this.exposure = Math.min(1, this.exposure + 0.35);
    this.bus.emit('ability:pulseFired', { origin, direction });
    this.emit();
    return true;
  }

  update(dt: number): void {
    if (!this.unlocked) return;
    this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    this.exposure = Math.max(0, this.exposure - 0.08 * dt);

    let draining = false;
    if (this.perceptionActive) {
      this.energy = Math.max(0, this.energy - 5 * this.efficiencyMult * dt);
      draining = true;
      if (this.energy <= 0.1) this.perceptionActive = false;
    }
    if (this.shieldActive) {
      this.energy = Math.max(0, this.energy - 14 * this.efficiencyMult * dt);
      draining = true;
      if (this.energy <= 0.1) this.shieldActive = false;
    }
    if (this.telekinesisHolding) {
      this.energy = Math.max(0, this.energy - 4 * this.efficiencyMult * dt);
      draining = true;
      if (this.energy <= 0.1) this.telekinesisHolding = false;
    }

    if (draining) {
      this.regenDelay = 1.6;
    } else if (this.regenDelay > 0) {
      this.regenDelay = Math.max(0, this.regenDelay - dt);
    } else if (this.energy < this.maxEnergy) {
      this.energy = Math.min(this.maxEnergy, this.energy + 10 * dt);
    }

    if (Math.abs(this.energy - this.lastEmitEnergy) >= 0.8 || draining) {
      this.emit();
    }
  }

  snapshot(): AbilitySnapshot {
    return {
      unlocked: this.unlocked,
      energy: this.energy,
      maxEnergy: this.maxEnergy,
      perceptionActive: this.perceptionActive,
      shieldActive: this.shieldActive,
      telekinesisHolding: this.telekinesisHolding,
      pulseCooldown: this.pulseCooldown,
      exposure: this.exposure,
    };
  }

  reset(): void {
    this.unlocked = false;
    this.energy = this.maxEnergy;
    this.perceptionActive = false;
    this.shieldActive = false;
    this.telekinesisHolding = false;
    this.pulseCooldown = 0;
    this.exposure = 0;
    this.emit();
  }

  private emit(): void {
    this.lastEmitEnergy = this.energy;
    this.bus.emit('ability:stateChanged', this.snapshot());
  }
}
