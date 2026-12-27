import type { EventBus } from '@/core/EventBus';
import type { Disposable, InventorySlotEntry } from '@/core/Types';
import type { InventorySystem } from '@/gameplay/InventorySystem';

/**
 * Diegetic first-person HUD + M3 overlays:
 * - Subtle center reticle (highlights on focusable interactables)
 * - Contextual [E] interaction prompt pill
 * - Dynamic stamina bar (visible below 99%)
 * - Top-left objective tracker + update toast
 * - Bottom-center subtitle bar
 * - Inventory overlay (8-slot backpack + keyring + item inspection)
 * - Readable document / memo card overlay
 */
export class PlayerHud implements Disposable {
  private readonly reticle: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly staminaWrap: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private readonly healthWrap: HTMLElement;
  private readonly healthFill: HTMLElement;
  private readonly detectWrap: HTMLElement;
  private readonly detectFill: HTMLElement;
  private readonly graftWrap: HTMLElement;
  private readonly graftFill: HTMLElement;
  private readonly graftLabel: HTMLElement;
  private readonly perceptionTint: HTMLElement;
  private readonly shieldRim: HTMLElement;
  private readonly objBox: HTMLElement;
  private readonly subtitleEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly lockOverlay: HTMLElement;
  private readonly inventoryOverlay: HTMLElement;
  private readonly noteOverlay: HTMLElement;
  private readonly laptopOverlay: HTMLElement;
  private readonly phoneOverlay: HTMLElement;
  private readonly endOverlay: HTMLElement;
  private readonly endingChoiceOverlay: HTMLElement;
  private readonly compassEl: HTMLElement;
  private readonly compassRing: HTMLElement;
  private readonly compassBlips: HTMLElement;
  private readonly compassHeading: HTMLElement;
  private readonly chapterCardEl: HTMLElement;
  private readonly fadeCurtain: HTMLElement;

  private readonly bus: EventBus;
  private readonly inventory: InventorySystem;
  private readonly translate: (key: string) => string;
  private readonly shouldShowSubtitles: () => boolean;
  private readonly onCloseModal: () => void;
  private readonly unsubs: Array<() => void> = [];

  private subtitleTimer: number | null = null;
  private toastTimer: number | null = null;
  private broadcastTimer: number | null = null;
  private chapterCardTimer: number | null = null;
  private selectedItemId: string | null = null;
  private inventoryOpen = false;
  private noteOpen = false;
  private laptopOpen = false;
  private phoneOpen = false;
  private endCardOpen = false;
  private endingChoiceOpen = false;
  private broadcastCompleted = false;

  constructor(
    container: HTMLElement,
    bus: EventBus,
    inventory: InventorySystem,
    translate: (key: string) => string,
    shouldShowSubtitles: () => boolean,
    onRequestLock: () => void,
    onCloseModal: () => void
  ) {
    this.bus = bus;
    this.inventory = inventory;
    this.translate = translate;
    this.shouldShowSubtitles = shouldShowSubtitles;
    this.onCloseModal = onCloseModal;

    this.reticle = document.createElement('div');
    this.reticle.className = 'hud-reticle';
    this.reticle.setAttribute('aria-hidden', 'true');

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'hud-prompt is-hidden';

    this.staminaWrap = document.createElement('div');
    this.staminaWrap.className = 'hud-stamina is-hidden';
    this.staminaFill = document.createElement('div');
    this.staminaFill.className = 'hud-stamina-fill';
    this.staminaWrap.appendChild(this.staminaFill);

    this.healthWrap = document.createElement('div');
    this.healthWrap.className = 'hud-health is-hidden';
    this.healthFill = document.createElement('div');
    this.healthFill.className = 'hud-health-fill';
    this.healthWrap.appendChild(this.healthFill);

    this.detectWrap = document.createElement('div');
    this.detectWrap.className = 'hud-detect is-hidden';
    this.detectFill = document.createElement('div');
    this.detectFill.className = 'hud-detect-fill';
    this.detectWrap.appendChild(this.detectFill);

    this.graftWrap = document.createElement('div');
    this.graftWrap.className = 'hud-graft is-hidden';
    this.graftFill = document.createElement('div');
    this.graftFill.className = 'hud-graft-fill';
    this.graftLabel = document.createElement('span');
    this.graftLabel.className = 'hud-graft-label';
    this.graftWrap.appendChild(this.graftFill);
    this.graftWrap.appendChild(this.graftLabel);

    this.perceptionTint = document.createElement('div');
    this.perceptionTint.className = 'perception-tint';
    this.shieldRim = document.createElement('div');
    this.shieldRim.className = 'shield-rim';

    this.objBox = document.createElement('aside');
    this.objBox.className = import.meta.env.DEV
      ? 'hud-objective is-hidden'
      : 'hud-objective is-prod is-hidden';

    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'hud-subtitle is-hidden';

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast is-hidden';

    this.lockOverlay = document.createElement('div');
    this.lockOverlay.className = 'lock-overlay is-hidden';
    this.lockOverlay.innerHTML = '';
    void onRequestLock;

    this.inventoryOverlay = document.createElement('div');
    this.inventoryOverlay.className = 'modal-overlay is-hidden';
    this.inventoryOverlay.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.getAttribute('data-action') === 'close-inv') {
        this.setInventoryOpen(false);
        this.onCloseModal();
        return;
      }
      const itemId = target.closest('[data-item-id]')?.getAttribute('data-item-id');
      if (itemId) {
        this.selectedItemId = itemId;
        this.renderInventory(
          this.inventory.getSlots(),
          this.inventory.getKeyring(),
          this.inventory.getCapacity()
        );
      }
    });

    this.noteOverlay = document.createElement('div');
    this.noteOverlay.className = 'modal-overlay is-hidden';
    this.noteOverlay.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.getAttribute('data-action') === 'close-note') {
        this.setNoteOpen(false);
        this.onCloseModal();
      }
    });

    this.laptopOverlay = document.createElement('div');
    this.laptopOverlay.className = 'modal-overlay is-hidden';
    this.laptopOverlay.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.getAttribute('data-action') === 'close-laptop') {
        this.closeLaptop();
      }
    });

    this.phoneOverlay = document.createElement('div');
    this.phoneOverlay.className = 'modal-overlay is-hidden';
    this.phoneOverlay.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.getAttribute('data-action') === 'close-phone') {
        this.setPhoneOpen(false);
        this.bus.emit('phone:close', {});
        this.onCloseModal();
      }
    });

    this.endOverlay = document.createElement('div');
    this.endOverlay.className = 'end-overlay is-hidden';
    this.endOverlay.innerHTML = `
      <div class="end-card" role="dialog" aria-label="End of Prologue">
        <p class="end-eyebrow">${escapeHtml(this.translate('end.eyebrow'))}</p>
        <h1 class="end-title">${escapeHtml(this.translate('end.title'))}</h1>
        <p class="end-sub">${escapeHtml(this.translate('end.subtitle'))}</p>
        <button type="button" class="btn-amber" data-action="replay-prologue">${escapeHtml(
          this.translate('end.replay')
        )}</button>
      </div>
    `;
    this.endOverlay.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const act = target?.getAttribute('data-action');
      if (act === 'replay-prologue') {
        this.endCardOpen = false;
        this.endOverlay.classList.add('is-hidden');
        this.bus.emit('prologue:replay', {});
      } else if (act === 'continue-ch2') {
        this.endCardOpen = false;
        this.endOverlay.classList.add('is-hidden');
        this.bus.emit('chapter:jump', { chapterId: 'ch2' });
      }
    });

    this.endingChoiceOverlay = document.createElement('div');
    this.endingChoiceOverlay.className = 'modal-overlay is-hidden';
    this.endingChoiceOverlay.innerHTML = `
      <div class="settings-card" role="dialog" aria-label="Vault 15 Decision">
        <p class="note-eyebrow">VAULT 15 CENTRAL CONSOLE</p>
        <h3>Choose Humanity's Future</h3>
        <div class="ending-choices">
          <button type="button" class="ending-btn" data-ending="seal">
            <strong>SEAL THE VAULT</strong>
            <span>Cut power permanently and trap the Directive scouts—risking leaving Earth blind.</span>
          </button>
          <button type="button" class="ending-btn" data-ending="broadcast">
            <strong>BROADCAST ARCHIVE</strong>
            <span>Transmit Vael's truth worldwide, exposing Directorate 9 and pinging Remnant allies.</span>
          </button>
          <button type="button" class="ending-btn" data-ending="override">
            <strong>OVERRIDE &amp; SIPHON</strong>
            <span>Channel Vault 15 to shatter the local invasion wave at an unknown personal cost.</span>
          </button>
        </div>
      </div>
    `;
    this.endingChoiceOverlay.addEventListener('click', (e) => {
      const choice = (e.target as HTMLElement | null)
        ?.closest('[data-ending]')
        ?.getAttribute('data-ending') as 'seal' | 'broadcast' | 'override' | null;
      if (choice) {
        this.endingChoiceOpen = false;
        this.endingChoiceOverlay.classList.add('is-hidden');
        this.bus.emit('episode:endingChosen', { choice });
      }
    });

    // Physical circular tactical compass / radar dial in top-right corner.
    this.compassEl = document.createElement('div');
    this.compassEl.className = 'hud-radar is-hidden';
    this.compassEl.setAttribute('aria-label', 'Compass & Nearby Targets');
    const ticksHtml = Array.from({ length: 12 }, (_, i) => {
      const deg = i * 30;
      const major = i % 3 === 0 ? ' is-major' : '';
      return `<i class="radar-tick${major}" style="transform: rotate(${deg}deg)"></i>`;
    }).join('');
    this.compassEl.innerHTML = `
      <div class="radar-bezel">
        <div class="radar-sweep"></div>
        <div class="radar-cross-h"></div>
        <div class="radar-cross-v"></div>
        <div class="radar-ring-mid"></div>
        <div class="radar-dial" data-role="ring">
          ${ticksHtml}
          <span class="radar-cardinal is-n">N</span>
          <span class="radar-cardinal is-e">E</span>
          <span class="radar-cardinal is-s">S</span>
          <span class="radar-cardinal is-w">W</span>
          <span class="radar-e15" title="Evacuation Zone E-15 (NE)">E-15</span>
        </div>
        <div class="radar-blips" data-role="blips"></div>
        <div class="radar-player-arrow"></div>
      </div>
      <div class="radar-readout">
        <span data-role="heading">000° N</span>
      </div>
      <div class="radar-legend">
        <span><i class="leg-dot is-item"></i>ITEM</span>
        <span><i class="leg-dot is-e15"></i>E-15</span>
      </div>
    `;
    this.compassRing = this.compassEl.querySelector<HTMLElement>('[data-role="ring"]') ?? this.compassEl;
    this.compassBlips = this.compassEl.querySelector<HTMLElement>('[data-role="blips"]') ?? this.compassEl;
    this.compassHeading = this.compassEl.querySelector<HTMLElement>('[data-role="heading"]') ?? this.compassEl;

    this.chapterCardEl = document.createElement('div');
    this.chapterCardEl.className = 'chapter-card is-hidden';

    this.fadeCurtain = document.createElement('div');
    this.fadeCurtain.className = 'fade-curtain';
    this.fadeCurtain.style.opacity = '0';

    container.appendChild(this.fadeCurtain);
    container.appendChild(this.chapterCardEl);
    container.appendChild(this.compassEl);
    container.appendChild(this.perceptionTint);
    container.appendChild(this.shieldRim);
    container.appendChild(this.reticle);
    container.appendChild(this.promptEl);
    container.appendChild(this.staminaWrap);
    container.appendChild(this.healthWrap);
    container.appendChild(this.detectWrap);
    container.appendChild(this.graftWrap);
    container.appendChild(this.objBox);
    container.appendChild(this.subtitleEl);
    container.appendChild(this.toastEl);
    container.appendChild(this.lockOverlay);
    container.appendChild(this.inventoryOverlay);
    container.appendChild(this.noteOverlay);
    container.appendChild(this.laptopOverlay);
    container.appendChild(this.phoneOverlay);
    container.appendChild(this.endingChoiceOverlay);
    container.appendChild(this.endOverlay);

    this.unsubs.push(
      bus.on('wakeup:fade', ({ opacity }) => {
        this.fadeCurtain.style.opacity = String(Math.max(0, Math.min(1, opacity)));
      }),
      bus.on('input:pointerLockChanged', ({ locked }) => {
        this.reticle.classList.toggle('is-visible', locked);
        if (!locked) {
          this.promptEl.classList.add('is-hidden');
        }
      }),
      bus.on('chapter:card', ({ eyebrow, title, subtitle, durationSec }) => {
        this.chapterCardEl.innerHTML = `
          <div class="chapter-card-inner">
            <p class="shell-eyebrow">${escapeHtml(eyebrow)}</p>
            <h2>${escapeHtml(title)}</h2>
            <p class="chapter-card-sub">${escapeHtml(subtitle)}</p>
          </div>
        `;
        this.chapterCardEl.classList.remove('is-hidden');
        if (this.chapterCardTimer !== null) window.clearTimeout(this.chapterCardTimer);
        this.chapterCardTimer = window.setTimeout(() => {
          this.chapterCardEl.classList.add('is-hidden');
          this.chapterCardTimer = null;
        }, (durationSec ?? 2.6) * 1000);
      }),
      bus.on('interaction:focusChanged', (state) => {
        if (!state || this.hasOpenModal) {
          this.promptEl.classList.add('is-hidden');
          this.reticle.classList.remove('is-focused');
          return;
        }
        this.reticle.classList.add('is-focused');
        this.promptEl.classList.remove('is-hidden');
        this.promptEl.classList.toggle('is-blocked', !state.canInteract);
        this.promptEl.innerHTML = `<kbd>E</kbd> <span>${escapeHtml(state.promptText)}</span>`;
      }),
      bus.on('player:staminaChanged', ({ stamina, exhausted }) => {
        const pct = Math.max(0, Math.min(100, stamina));
        this.staminaFill.style.width = `${pct.toFixed(1)}%`;
        this.staminaWrap.classList.toggle('is-hidden', pct >= 99.5);
        this.staminaFill.classList.toggle('is-exhausted', exhausted);
      }),
      bus.on('player:healthChanged', ({ health }) => {
        const pct = Math.max(0, Math.min(100, health));
        this.healthFill.style.width = `${pct.toFixed(0)}%`;
        this.healthWrap.classList.toggle('is-hidden', pct >= 99.5);
      }),
      bus.on('player:detectionChanged', ({ level01, spotted }) => {
        this.detectWrap.classList.toggle('is-hidden', level01 < 0.04);
        this.detectFill.style.width = `${Math.round(level01 * 100)}%`;
        this.detectFill.classList.toggle('is-spotted', spotted);
      }),
      bus.on('ability:stateChanged', (snap) => {
        this.graftWrap.classList.toggle('is-hidden', !snap.unlocked);
        this.perceptionTint.classList.toggle('is-active', snap.perceptionActive);
        this.shieldRim.classList.toggle('is-active', snap.shieldActive);
        this.graftFill.style.width = `${Math.round((snap.energy / snap.maxEnergy) * 100)}%`;
        const tags: string[] = ['[Q] Sense', '[RMB] TK', '[R] Pulse', '[V] Shield'];
        if (snap.perceptionActive) tags[0] = '● SENSE';
        if (snap.telekinesisHolding) tags[1] = '● HOLD [LMB]';
        if (snap.shieldActive) tags[3] = '● SHIELD';
        this.graftLabel.textContent = tags.join('  ·  ');
      }),
      bus.on('objective:updated', ({ active, toast }) => {
        if (active.length === 0) {
          this.objBox.classList.add('is-hidden');
        } else {
          this.objBox.classList.remove('is-hidden');
          const first = active[0];
          this.objBox.innerHTML = `
            <span class="hud-obj-label">CURRENT OBJECTIVE</span>
            <p class="hud-obj-text">${escapeHtml(first?.title ?? '')}</p>
          `;
        }
        if (toast) {
          this.showToast(`Objective: ${toast}`);
        }
      }),
      bus.on('narrative:subtitle', ({ speaker, text, durationSec }) => {
        if (!this.shouldShowSubtitles()) return;
        this.subtitleEl.innerHTML = speaker
          ? `<strong>${escapeHtml(speaker)}</strong> ${escapeHtml(text)}`
          : escapeHtml(text);
        this.subtitleEl.classList.remove('is-hidden');
        if (this.subtitleTimer !== null) {
          window.clearTimeout(this.subtitleTimer);
        }
        this.subtitleTimer = window.setTimeout(() => {
          this.subtitleEl.classList.add('is-hidden');
          this.subtitleTimer = null;
        }, durationSec * 1000);
      }),
      bus.on('save:toast', ({ text }) => {
        this.showToast(text);
      }),
      bus.on('inventory:changed', ({ slots, keyring, capacity }) => {
        this.renderInventory(slots, keyring, capacity);
      }),
      bus.on('inventory:toggle', () => {
        if (this.noteOpen) {
          this.setNoteOpen(false);
          this.onCloseModal();
          return;
        }
        this.setInventoryOpen(!this.inventoryOpen);
        if (!this.inventoryOpen) {
          this.onCloseModal();
        }
      }),
      bus.on('note:open', ({ title, body }) => {
        this.noteOverlay.innerHTML = `
          <div class="note-card" role="dialog" aria-label="${escapeHtml(title)}">
            <p class="note-eyebrow">DOCUMENT</p>
            <h3>${escapeHtml(title)}</h3>
            <pre class="note-body">${escapeHtml(body)}</pre>
            <button type="button" class="btn-amber" data-action="close-note">Close [E / Esc]</button>
          </div>
        `;
        this.setNoteOpen(true);
      }),
      bus.on('note:close', () => {
        if (this.laptopOpen) {
          this.closeLaptop();
          return;
        }
        if (this.phoneOpen) {
          this.setPhoneOpen(false);
          this.bus.emit('phone:close', {});
          this.onCloseModal();
          return;
        }
        if (this.noteOpen) {
          this.setNoteOpen(false);
          this.onCloseModal();
        }
      }),
      bus.on('laptop:open', () => {
        this.openLaptop();
      }),
      bus.on('phone:open', () => {
        this.openPhone();
      }),
      bus.on('prologue:complete', () => {
        this.endCardOpen = true;
        this.endOverlay.innerHTML = `
          <div class="end-card" role="dialog" aria-label="End of Chapter 1">
            <p class="end-eyebrow">END OF CHAPTER 1 · PROLOGUE</p>
            <h1 class="end-title">EVACUATION 15</h1>
            <p class="end-sub">Zone E-15 lies 15 kilometres northeast. The invasion has begun.</p>
            <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
              <button type="button" class="btn-amber" data-action="continue-ch2">Continue → Chapter 2</button>
              <button type="button" class="btn-ghost" data-action="replay-prologue">Replay Prologue</button>
            </div>
          </div>
        `;
        this.endOverlay.classList.remove('is-hidden');
        this.lockOverlay.classList.add('is-hidden');
        this.reticle.classList.remove('is-visible');
        this.promptEl.classList.add('is-hidden');
      }),
      bus.on('episode:complete', ({ choice }) => {
        const label =
          choice === 'seal'
            ? 'ENDING: VAULT SEALED'
            : choice === 'broadcast'
              ? 'ENDING: ARCHIVE BROADCAST'
              : 'ENDING: RELAY OVERRIDE';
        this.endCardOpen = true;
        this.endOverlay.innerHTML = `
          <div class="end-card" role="dialog" aria-label="End of Episode 1">
            <p class="end-eyebrow">${label}</p>
            <h1 class="end-title">EVACUATION 15</h1>
            <p class="end-sub">Above burning Port Halcyon, hundreds of golden-white points ignite across high orbit. The Relay answered back. — To Be Continued in Episode 2.</p>
            <button type="button" class="btn-amber" data-action="replay-prologue">Play Again</button>
          </div>
        `;
        this.endOverlay.classList.remove('is-hidden');
        this.lockOverlay.classList.add('is-hidden');
        this.reticle.classList.remove('is-visible');
        this.promptEl.classList.add('is-hidden');
      })
    );

    this.renderInventory(
      this.inventory.getSlots(),
      this.inventory.getKeyring(),
      this.inventory.getCapacity()
    );
  }

  openEndingChoice(): void {
    this.endingChoiceOpen = true;
    this.endingChoiceOverlay.classList.remove('is-hidden');
    this.lockOverlay.classList.add('is-hidden');
    this.reticle.classList.remove('is-visible');
    this.promptEl.classList.add('is-hidden');
  }

  updateCompass(
    yawRad: number,
    visible: boolean,
    playerPos?: [number, number, number],
    waypoints: Array<{ x: number; z: number; kind: 'item' | 'objective' | 'exit'; label: string }> = []
  ): void {
    this.compassEl.classList.toggle('is-hidden', !visible);
    if (!visible) return;

    // Three.js yaw: 0 = facing -Z (North), -PI/2 = facing +X (East).
    let headingDeg = ((-yawRad * 180) / Math.PI) % 360;
    if (headingDeg < 0) headingDeg += 360;

    // Rotate the physical dial opposite the player's heading so facing direction stays UP.
    this.compassRing.style.transform = `rotate(${-headingDeg}deg)`;

    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirLabel = dirs[Math.round(headingDeg / 45) % 8] ?? 'N';
    this.compassHeading.textContent = `${String(Math.round(headingDeg)).padStart(3, '0')}° ${dirLabel}`;

    // Plot live item / objective blips relative to Dan's position & facing angle!
    if (!playerPos || waypoints.length === 0) {
      if (this.compassBlips.childElementCount > 0) {
        this.compassBlips.innerHTML = '';
      }
      return;
    }

    const px = playerPos[0];
    const pz = playerPos[2];
    const maxWorldRange = 9.0;
    const maxRadiusPct = 40; // Keep dots cleanly inside bezel ring.
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);

    let html = '';
    for (const wp of waypoints) {
      const dx = wp.x - px;
      const dz = wp.z - pz;
      // Transform world offset into player-relative space (forward = +up on dial).
      const right = dx * cosY - dz * sinY;
      const forward = -dx * sinY - dz * cosY;
      const dist = Math.hypot(right, forward);
      const norm = Math.min(1, dist / maxWorldRange);
      const angle = Math.atan2(right, forward);
      const rx = 50 + Math.sin(angle) * norm * maxRadiusPct;
      const ry = 50 - Math.cos(angle) * norm * maxRadiusPct;
      const cls =
        wp.kind === 'exit'
          ? 'is-exit'
          : wp.kind === 'objective'
            ? 'is-obj'
            : 'is-item';
      html += `<span class="radar-blip ${cls}" style="left:${rx.toFixed(1)}%;top:${ry.toFixed(1)}%" title="${escapeHtml(wp.label)}"></span>`;
    }
    this.compassBlips.innerHTML = html;
  }

  get hasOpenModal(): boolean {
    return (
      this.inventoryOpen ||
      this.noteOpen ||
      this.laptopOpen ||
      this.phoneOpen ||
      this.endingChoiceOpen ||
      this.endCardOpen
    );
  }

  closeModals(): void {
    this.setInventoryOpen(false);
    this.setNoteOpen(false);
    if (this.laptopOpen) {
      this.closeLaptop();
    }
    this.setPhoneOpen(false);
  }

  private openLaptop(): void {
    this.laptopOpen = true;
    this.broadcastCompleted = true;
    this.laptopOverlay.classList.remove('is-hidden');
    this.lockOverlay.classList.add('is-hidden');
    this.reticle.classList.remove('is-visible');
    this.promptEl.classList.add('is-hidden');

    this.laptopOverlay.innerHTML = `
      <div class="laptop-card" role="dialog" aria-label="Emergency Government Broadcast">
        <div class="laptop-chrome">
          <span>● PORT HALCYON CIVIL DEFENSE — EMERGENCY STREAM</span>
          <span class="laptop-live">LIVE · 10:08 AM</span>
        </div>
        <div class="laptop-screen">
          <div class="broadcast-bars" aria-hidden="true">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
          <p class="broadcast-speaker">ELENA VANCE · CIVIL DEFENSE OPERATIONS</p>
          <p class="broadcast-line" data-role="bline">
            “This is an urgent Port Halcyon civil-defense directive. At 09:41 hours, regional telemetry detected unidentified extraterrestrial objects entering low atmosphere.”
          </p>
          <p class="broadcast-line broadcast-accent">
            “All residents of District 4 are ordered to evacuate immediately to <strong>Evacuation Zone E-15</strong>, located <strong>15 kilometres northeast</strong> along Ring Road.”
          </p>
          <p class="broadcast-line broadcast-glitch" data-role="bglitch">
            “Take keys, portable light, water, and identification. Do NOT use residential elevators. Remain calm—”
          </p>
        </div>
        <div class="laptop-footer">
          <span class="laptop-status" data-role="bstatus">Signal quality degrading…</span>
          <button type="button" class="btn-amber" data-action="close-laptop">Close &amp; Gather Supplies [E]</button>
        </div>
      </div>
    `;

    if (this.broadcastTimer !== null) window.clearTimeout(this.broadcastTimer);
    this.broadcastTimer = window.setTimeout(() => {
      const status = this.laptopOverlay.querySelector('[data-role="bstatus"]');
      const glitch = this.laptopOverlay.querySelector('[data-role="bglitch"]');
      if (status) status.textContent = '⚠ [SIGNAL INTERFERENCE DETECTED — 0.4s HARMONIC SPIKE]';
      if (glitch) glitch.classList.add('is-glitched');
    }, 2400);
  }

  private closeLaptop(): void {
    if (this.broadcastTimer !== null) {
      window.clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    this.laptopOpen = false;
    this.laptopOverlay.classList.add('is-hidden');
    this.bus.emit('laptop:close', { completedBroadcast: this.broadcastCompleted });
    this.onCloseModal();
  }

  private openPhone(): void {
    this.setPhoneOpen(true);
    this.phoneOverlay.innerHTML = `
      <div class="phone-card" role="dialog" aria-label="Smartphone Alerts">
        <div class="phone-top">
          <span>10:00 AM</span>
          <span>18% ▮</span>
        </div>
        <div class="phone-alert">
          <p class="phone-alert-tag">⚠ CIVIL DEFENSE FLASH ALERT</p>
          <p>Evacuate District 4 immediately. Proceed to <strong>ZONE E-15 (15 km NE)</strong>. Check television or internet broadcast.</p>
        </div>
        <div class="phone-msg">
          <strong>MAYA LIN (APT 4A) · 9:58 AM</strong>
          <p>Dan are you awake?? Sirens just went crazy. Don't take the elevator—check the laptop news right now.</p>
        </div>
        <div class="phone-msg">
          <strong>MOM · 9:59 AM</strong>
          <p>Call me the second you see this. They shut down the river bridge.</p>
        </div>
        <button type="button" class="btn-amber phone-close" data-action="close-phone">Pocket Phone [E]</button>
      </div>
    `;
  }

  private setPhoneOpen(open: boolean): void {
    this.phoneOpen = open;
    this.phoneOverlay.classList.toggle('is-hidden', !open);
    if (open) {
      this.lockOverlay.classList.add('is-hidden');
      this.reticle.classList.remove('is-visible');
      this.promptEl.classList.add('is-hidden');
    }
  }

  private setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    this.inventoryOverlay.classList.toggle('is-hidden', !open);
    if (open) {
      this.lockOverlay.classList.add('is-hidden');
      this.reticle.classList.remove('is-visible');
      this.promptEl.classList.add('is-hidden');
      this.renderInventory(
        this.inventory.getSlots(),
        this.inventory.getKeyring(),
        this.inventory.getCapacity()
      );
    }
  }

  private setNoteOpen(open: boolean): void {
    this.noteOpen = open;
    this.noteOverlay.classList.toggle('is-hidden', !open);
    if (open) {
      this.lockOverlay.classList.add('is-hidden');
      this.reticle.classList.remove('is-visible');
      this.promptEl.classList.add('is-hidden');
    }
  }

  private showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('is-hidden');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('is-hidden');
      this.toastTimer = null;
    }, 2800);
  }

  private renderInventory(
    slots: InventorySlotEntry[],
    keyring: string[],
    capacity: number
  ): void {
    const slotMap = new Map(slots.map((s) => [s.slot, s]));
    const slotHtml: string[] = [];
    for (let i = 0; i < capacity; i++) {
      const entry = slotMap.get(i);
      if (!entry) {
        slotHtml.push(`<div class="inv-slot is-empty"></div>`);
        continue;
      }
      const def = this.inventory.getDefinition(entry.itemId);
      const name = def ? this.translate(def.nameKey) : entry.itemId;
      const active = this.selectedItemId === entry.itemId ? ' is-selected' : '';
      slotHtml.push(`
        <button type="button" class="inv-slot${active}" data-item-id="${escapeHtml(entry.itemId)}">
          <span class="inv-item-name">${escapeHtml(name)}</span>
          ${entry.qty > 1 ? `<span class="inv-qty">×${entry.qty}</span>` : ''}
        </button>
      `);
    }

    const keyringHtml =
      keyring.length === 0
        ? `<p class="inv-empty-hint">No keys or notes yet.</p>`
        : keyring
            .map((id) => {
              const def = this.inventory.getDefinition(id);
              const name = def ? this.translate(def.nameKey) : id;
              const active = this.selectedItemId === id ? ' is-selected' : '';
              return `<button type="button" class="inv-chip${active}" data-item-id="${escapeHtml(id)}">${escapeHtml(name)}</button>`;
            })
            .join('');

    const selectedDef = this.selectedItemId
      ? this.inventory.getDefinition(this.selectedItemId)
      : undefined;
    const inspectHtml = selectedDef
      ? `
        <span class="inv-cat">${escapeHtml(selectedDef.category)}</span>
        <h4>${escapeHtml(this.translate(selectedDef.nameKey))}</h4>
        <p>${escapeHtml(this.translate(selectedDef.descKey))}</p>
      `
      : `<p class="inv-empty-hint">Select an item to inspect details.</p>`;

    this.inventoryOverlay.innerHTML = `
      <div class="inv-card" role="dialog" aria-label="Backpack">
        <div class="inv-header">
          <div>
            <p class="note-eyebrow">BACKPACK (${slots.length}/${capacity})</p>
            <h3>Supplies &amp; Gear</h3>
          </div>
          <button type="button" class="btn-ghost" data-action="close-inv">Close [Tab]</button>
        </div>
        <div class="inv-grid">${slotHtml.join('')}</div>
        <div class="inv-section">
          <p class="note-eyebrow">KEYRING &amp; DOCUMENTS</p>
          <div class="inv-keyring">${keyringHtml}</div>
        </div>
        <div class="inv-inspect">${inspectHtml}</div>
      </div>
    `;
  }

  dispose(): void {
    if (this.subtitleTimer !== null) window.clearTimeout(this.subtitleTimer);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.broadcastTimer !== null) window.clearTimeout(this.broadcastTimer);
    if (this.chapterCardTimer !== null) window.clearTimeout(this.chapterCardTimer);
    for (const unsub of this.unsubs) unsub();
    this.fadeCurtain.remove();
    this.chapterCardEl.remove();
    this.compassEl.remove();
    this.perceptionTint.remove();
    this.shieldRim.remove();
    this.reticle.remove();
    this.promptEl.remove();
    this.staminaWrap.remove();
    this.healthWrap.remove();
    this.detectWrap.remove();
    this.graftWrap.remove();
    this.objBox.remove();
    this.subtitleEl.remove();
    this.toastEl.remove();
    this.lockOverlay.remove();
    this.inventoryOverlay.remove();
    this.noteOverlay.remove();
    this.laptopOverlay.remove();
    this.phoneOverlay.remove();
    this.endingChoiceOverlay.remove();
    this.endOverlay.remove();
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
