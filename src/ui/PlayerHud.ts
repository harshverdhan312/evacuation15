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
  private readonly objBox: HTMLElement;
  private readonly subtitleEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly lockOverlay: HTMLElement;
  private readonly inventoryOverlay: HTMLElement;
  private readonly noteOverlay: HTMLElement;

  private readonly inventory: InventorySystem;
  private readonly translate: (key: string) => string;
  private readonly onCloseModal: () => void;
  private readonly unsubs: Array<() => void> = [];

  private subtitleTimer: number | null = null;
  private toastTimer: number | null = null;
  private selectedItemId: string | null = null;
  private inventoryOpen = false;
  private noteOpen = false;

  constructor(
    container: HTMLElement,
    bus: EventBus,
    inventory: InventorySystem,
    translate: (key: string) => string,
    onRequestLock: () => void,
    onCloseModal: () => void
  ) {
    this.inventory = inventory;
    this.translate = translate;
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

    this.objBox = document.createElement('aside');
    this.objBox.className = 'hud-objective is-hidden';

    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'hud-subtitle is-hidden';

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast is-hidden';

    this.lockOverlay = document.createElement('div');
    this.lockOverlay.className = 'lock-overlay';
    this.lockOverlay.innerHTML = `
      <div class="lock-card">
        <p class="lock-eyebrow">EVACUATION 15 · M3 INTERACTION LAB</p>
        <h2>Click to Play</h2>
        <p class="lock-controls">
          <kbd>WASD</kbd> Move &nbsp;·&nbsp; <kbd>E</kbd> Interact &nbsp;·&nbsp;
          <kbd>F</kbd> Flashlight &nbsp;·&nbsp; <kbd>Tab</kbd> Backpack &nbsp;·&nbsp;
          <kbd>F5</kbd>/<kbd>F9</kbd> Save/Load
        </p>
      </div>
    `;
    this.lockOverlay.addEventListener('click', () => {
      if (!this.inventoryOpen && !this.noteOpen) {
        onRequestLock();
      }
    });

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

    container.appendChild(this.reticle);
    container.appendChild(this.promptEl);
    container.appendChild(this.staminaWrap);
    container.appendChild(this.objBox);
    container.appendChild(this.subtitleEl);
    container.appendChild(this.toastEl);
    container.appendChild(this.lockOverlay);
    container.appendChild(this.inventoryOverlay);
    container.appendChild(this.noteOverlay);

    this.unsubs.push(
      bus.on('input:pointerLockChanged', ({ locked }) => {
        const hideLock = locked || this.inventoryOpen || this.noteOpen;
        this.lockOverlay.classList.toggle('is-hidden', hideLock);
        this.reticle.classList.toggle('is-visible', locked);
        if (!locked) {
          this.promptEl.classList.add('is-hidden');
        }
      }),
      bus.on('interaction:focusChanged', (state) => {
        if (!state || this.inventoryOpen || this.noteOpen) {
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
        if (this.noteOpen) {
          this.setNoteOpen(false);
          this.onCloseModal();
        }
      })
    );

    this.renderInventory(
      this.inventory.getSlots(),
      this.inventory.getKeyring(),
      this.inventory.getCapacity()
    );
  }

  get hasOpenModal(): boolean {
    return this.inventoryOpen || this.noteOpen;
  }

  closeModals(): void {
    this.setInventoryOpen(false);
    this.setNoteOpen(false);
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
    for (const unsub of this.unsubs) unsub();
    this.reticle.remove();
    this.promptEl.remove();
    this.staminaWrap.remove();
    this.objBox.remove();
    this.subtitleEl.remove();
    this.toastEl.remove();
    this.lockOverlay.remove();
    this.inventoryOverlay.remove();
    this.noteOverlay.remove();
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
