import type { EventBus } from '@/core/EventBus';
import type { InventorySlotEntry, ItemDefinition } from '@/core/Types';

export const DEFAULT_BACKPACK_CAPACITY = 8;

export interface AddItemResult {
  added: number;
  remainder: number;
}

/**
 * Slot-based civilian backpack with dedicated keyring/quest pocket so
 * critical progression items never block survival supplies.
 */
export class InventorySystem {
  private readonly bus: EventBus;
  private readonly catalog = new Map<string, ItemDefinition>();
  private slots: InventorySlotEntry[] = [];
  private keyring: string[] = [];
  private capacity: number;

  constructor(
    bus: EventBus,
    definitions: Record<string, ItemDefinition> = {},
    capacity = DEFAULT_BACKPACK_CAPACITY
  ) {
    this.bus = bus;
    this.capacity = capacity;
    this.loadCatalog(definitions);
  }

  loadCatalog(definitions: Record<string, ItemDefinition>): void {
    this.catalog.clear();
    for (const def of Object.values(definitions)) {
      this.catalog.set(def.id, def);
    }
  }

  getDefinition(itemId: string): ItemDefinition | undefined {
    return this.catalog.get(itemId);
  }

  getCapacity(): number {
    return this.capacity;
  }

  getSlots(): InventorySlotEntry[] {
    return this.slots.map((s) => ({ ...s }));
  }

  getKeyring(): string[] {
    return [...this.keyring];
  }

  hasItem(itemId: string, minQty = 1): boolean {
    if (this.keyring.includes(itemId)) return minQty <= 1;
    let total = 0;
    for (const slot of this.slots) {
      if (slot.itemId === itemId) total += slot.qty;
    }
    return total >= minQty;
  }

  getItemCount(itemId: string): number {
    if (this.keyring.includes(itemId)) return 1;
    let total = 0;
    for (const slot of this.slots) {
      if (slot.itemId === itemId) total += slot.qty;
    }
    return total;
  }

  addItem(itemId: string, quantity = 1): AddItemResult {
    if (quantity <= 0) return { added: 0, remainder: 0 };
    const def = this.catalog.get(itemId);
    if (!def) return { added: 0, remainder: quantity };

    // Keyring / quest pocket items do not consume backpack slots.
    if (def.useKeyring) {
      if (this.keyring.includes(itemId)) {
        return { added: 0, remainder: quantity };
      }
      this.keyring.push(itemId);
      this.emitChanged();
      return { added: 1, remainder: Math.max(0, quantity - 1) };
    }

    let remaining = quantity;

    // 1. Top up existing partial stacks.
    for (const entry of this.slots) {
      if (remaining <= 0) break;
      if (entry.itemId !== itemId || entry.qty >= def.maxStack) continue;
      const room = def.maxStack - entry.qty;
      const move = Math.min(room, remaining);
      entry.qty += move;
      remaining -= move;
    }

    // 2. Allocate free slots.
    while (remaining > 0) {
      const freeSlot = this.findFreeSlot();
      if (freeSlot === -1) break;
      const move = Math.min(def.maxStack, remaining);
      this.slots.push({ itemId, qty: move, slot: freeSlot });
      remaining -= move;
    }

    const added = quantity - remaining;
    if (added > 0) {
      this.slots.sort((a, b) => a.slot - b.slot);
      this.emitChanged();
    }
    return { added, remainder: remaining };
  }

  removeItem(itemId: string, quantity = 1): boolean {
    if (quantity <= 0 || !this.hasItem(itemId, quantity)) return false;

    const ringIdx = this.keyring.indexOf(itemId);
    if (ringIdx !== -1) {
      this.keyring.splice(ringIdx, 1);
      this.emitChanged();
      return true;
    }

    let remaining = quantity;
    for (let i = this.slots.length - 1; i >= 0 && remaining > 0; i--) {
      const entry = this.slots[i];
      if (!entry || entry.itemId !== itemId) continue;
      if (entry.qty <= remaining) {
        remaining -= entry.qty;
        this.slots.splice(i, 1);
      } else {
        entry.qty -= remaining;
        remaining = 0;
      }
    }
    this.emitChanged();
    return true;
  }

  toSnapshot(): { inventory: InventorySlotEntry[]; keyring: string[] } {
    return {
      inventory: this.getSlots(),
      keyring: this.getKeyring(),
    };
  }

  restoreSnapshot(slots: InventorySlotEntry[], keyring: string[]): void {
    this.slots = slots
      .filter((s) => this.catalog.has(s.itemId) && s.qty > 0)
      .map((s) => ({ ...s }))
      .sort((a, b) => a.slot - b.slot);
    this.keyring = keyring.filter((id) => this.catalog.has(id));
    this.emitChanged();
  }

  reset(): void {
    this.slots = [];
    this.keyring = [];
    this.emitChanged();
  }

  private findFreeSlot(): number {
    const used = new Set(this.slots.map((s) => s.slot));
    for (let i = 0; i < this.capacity; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  private emitChanged(): void {
    this.bus.emit('inventory:changed', {
      slots: this.getSlots(),
      keyring: this.getKeyring(),
      capacity: this.capacity,
    });
  }
}
