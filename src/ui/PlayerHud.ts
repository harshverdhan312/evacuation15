import type { EventBus } from '@/core/EventBus';
import type { Disposable } from '@/core/Types';

/**
 * Minimal diegetic first-person HUD for Milestone 2:
 * - Subtle center reticle dot
 * - Dynamic stamina bar (visible only below 99%)
 * - Pointer-lock prompt overlay ("Click to Enter / Resume")
 * - Transient bottom surface hint when stepping onto new surfaces
 */
export class PlayerHud implements Disposable {
  private readonly reticle: HTMLElement;
  private readonly staminaWrap: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private readonly lockOverlay: HTMLElement;
  private readonly unsubs: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    bus: EventBus,
    onRequestLock: () => void
  ) {
    this.reticle = document.createElement('div');
    this.reticle.className = 'hud-reticle';
    this.reticle.setAttribute('aria-hidden', 'true');

    this.staminaWrap = document.createElement('div');
    this.staminaWrap.className = 'hud-stamina is-hidden';
    this.staminaFill = document.createElement('div');
    this.staminaFill.className = 'hud-stamina-fill';
    this.staminaWrap.appendChild(this.staminaFill);

    this.lockOverlay = document.createElement('div');
    this.lockOverlay.className = 'lock-overlay';
    this.lockOverlay.innerHTML = `
      <div class="lock-card">
        <p class="lock-eyebrow">EVACUATION 15 · M2 GREYBOX GYM</p>
        <h2>Click to Play</h2>
        <p class="lock-controls">
          <kbd>WASD</kbd> Move &nbsp;·&nbsp; <kbd>Shift</kbd> Sprint &nbsp;·&nbsp;
          <kbd>C</kbd> Crouch &nbsp;·&nbsp; <kbd>Space</kbd> Jump &nbsp;·&nbsp;
          <kbd>Esc</kbd> Release Mouse
        </p>
      </div>
    `;
    this.lockOverlay.addEventListener('click', () => onRequestLock());

    container.appendChild(this.reticle);
    container.appendChild(this.staminaWrap);
    container.appendChild(this.lockOverlay);

    this.unsubs.push(
      bus.on('input:pointerLockChanged', ({ locked }) => {
        this.lockOverlay.classList.toggle('is-hidden', locked);
        this.reticle.classList.toggle('is-visible', locked);
      }),
      bus.on('player:staminaChanged', ({ stamina, exhausted }) => {
        const pct = Math.max(0, Math.min(100, stamina));
        this.staminaFill.style.width = `${pct.toFixed(1)}%`;
        this.staminaWrap.classList.toggle('is-hidden', pct >= 99.5);
        this.staminaFill.classList.toggle('is-exhausted', exhausted);
      })
    );
  }

  dispose(): void {
    for (const unsub of this.unsubs) unsub();
    this.reticle.remove();
    this.staminaWrap.remove();
    this.lockOverlay.remove();
  }
}
