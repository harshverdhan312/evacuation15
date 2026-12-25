import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '@/core/EventBus';
import type { ItemDefinition, SaveSnapshot } from '@/core/Types';
import { InventorySystem } from '@/gameplay/InventorySystem';
import { NarrativeSystem } from '@/gameplay/NarrativeSystem';
import { ObjectiveSystem } from '@/gameplay/ObjectiveSystem';
import {
  SAVE_SCHEMA_VERSION,
  migrateSnapshot,
  parseImportedSaveJson,
} from '@/persistence/SaveManager';

const CATALOG: Record<string, ItemDefinition> = {
  battery: {
    id: 'battery',
    nameKey: 'item.battery.name',
    descKey: 'item.battery.desc',
    category: 'consumable',
    maxStack: 4,
    useKeyring: false,
  },
  water: {
    id: 'water',
    nameKey: 'item.water.name',
    descKey: 'item.water.desc',
    category: 'consumable',
    maxStack: 2,
    useKeyring: false,
  },
  lab_keycard: {
    id: 'lab_keycard',
    nameKey: 'item.lab_keycard.name',
    descKey: 'item.lab_keycard.desc',
    category: 'quest',
    maxStack: 1,
    useKeyring: true,
  },
};

describe('InventorySystem', () => {
  it('stacks items, respects backpack capacity, and separates keyring pocket', () => {
    const bus = new EventBus();
    const inv = new InventorySystem(bus, CATALOG, 2);

    expect(inv.addItem('battery', 3)).toEqual({ added: 3, remainder: 0 });
    expect(inv.addItem('battery', 3)).toEqual({ added: 3, remainder: 0 });
    // Slot 0 = 4 batteries, Slot 1 = 2 batteries (backpack now full).
    expect(inv.getSlots()).toHaveLength(2);
    expect(inv.getItemCount('battery')).toBe(6);

    // Extra water cannot fit into full backpack.
    expect(inv.addItem('water', 1)).toEqual({ added: 0, remainder: 1 });

    // Keycard goes straight into keyring without consuming a backpack slot!
    expect(inv.addItem('lab_keycard', 1)).toEqual({ added: 1, remainder: 0 });
    expect(inv.hasItem('lab_keycard')).toBe(true);
    expect(inv.getKeyring()).toEqual(['lab_keycard']);
    expect(inv.getSlots()).toHaveLength(2);

    // Remove and verify snapshot round-trip.
    expect(inv.removeItem('battery', 5)).toBe(true);
    expect(inv.getItemCount('battery')).toBe(1);

    const snap = inv.toSnapshot();
    const inv2 = new InventorySystem(bus, CATALOG, 2);
    inv2.restoreSnapshot(snap.inventory, snap.keyring);
    expect(inv2.getItemCount('battery')).toBe(1);
    expect(inv2.hasItem('lab_keycard')).toBe(true);
  });
});

describe('ObjectiveSystem & NarrativeSystem', () => {
  it('advances objectives through flag DAG and supports cancellable sequences', () => {
    const bus = new EventBus();
    const updates: Array<{ activeIds: string[]; completed: string[] }> = [];
    bus.on('objective:updated', (e) =>
      updates.push({
        activeIds: e.active.map((a) => a.id),
        completed: e.completed,
      })
    );

    const objectives = new ObjectiveSystem(bus, (k) => k);
    objectives.loadDefinitions([
      {
        id: 'o1',
        titleKey: 'One',
        completionFlag: 'f1',
      },
      {
        id: 'o2',
        titleKey: 'Two',
        prerequisiteFlag: 'f1',
        completionFlag: 'f2',
      },
    ]);

    const narrative = new NarrativeSystem(bus, objectives);
    objectives.evaluateFlags(narrative.getAllFlags());
    expect(objectives.toSnapshot().active).toEqual(['o1']);

    narrative.setFlag('f1', true);
    expect(objectives.toSnapshot().completed).toEqual(['o1']);
    expect(objectives.toSnapshot().active).toEqual(['o2']);

    narrative.setFlag('f2', true);
    expect(objectives.toSnapshot().completed).toEqual(['o1', 'o2']);
    expect(objectives.toSnapshot().active).toEqual([]);
    expect(updates.length).toBeGreaterThanOrEqual(3);

    // Sequence execution + cancellation check.
    const step1 = vi.fn();
    const step2 = vi.fn();
    const cancel = narrative.playSequence([
      { run: step1, waitSec: 1.0 },
      { run: step2 },
    ]);
    expect(step1).toHaveBeenCalledTimes(1);
    expect(step2).not.toHaveBeenCalled();

    cancel();
    narrative.update(2.0);
    expect(step2).not.toHaveBeenCalled();
  });
});

describe('SaveManager migrateSnapshot', () => {
  it('deep-clones snapshot safely and preserves entity states', () => {
    const raw: SaveSnapshot = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      slotId: 'autosave_m3',
      savedAtIso: '2026-12-25T00:00:00.000Z',
      chapterId: 'm3_gym',
      cellId: 'gym_main',
      checkpointId: 'keycard_taken',
      playtimeSeconds: 42,
      player: {
        position: [1, 0, 2],
        yaw: 0.5,
        pitch: -0.1,
        crouched: false,
        health: 100,
        stamina: 88,
        flashlightOn: true,
        flashlightBattery: 100,
      },
      inventory: [{ itemId: 'flashlight', qty: 1, slot: 0 }],
      keyring: ['lab_keycard'],
      flags: { 'm3.keycard_taken': true },
      objectives: { active: ['m3_unlock_door'], completed: ['m3_equip_flash', 'm3_find_keycard'] },
      entityStates: {
        m3_drawer_right: { open: true },
        m3_keycard: { collected: true },
      },
    };

    const migrated = migrateSnapshot(raw);
    expect(migrated).toEqual(raw);
    migrated.flags['m3.keycard_taken'] = false;
    expect(raw.flags['m3.keycard_taken']).toBe(true);
  });

  it('validates imported JSON saves safely and rejects malformed payloads', () => {
    expect(parseImportedSaveJson('not json')).toBeNull();
    expect(parseImportedSaveJson('{"cellId":"x"}')).toBeNull();

    const valid = parseImportedSaveJson(
      JSON.stringify({
        schemaVersion: 1,
        cellId: 'cell_ch5_transformation',
        player: {
          position: [0, 0, 10],
          yaw: 0,
          pitch: 0,
          crouched: false,
          health: 100,
          stamina: 100,
          flashlightOn: false,
          flashlightBattery: 100,
        },
        inventory: [],
        keyring: ['apt_keys'],
        flags: { 'ch4.graft_integrated': true },
      })
    );
    expect(valid).not.toBeNull();
    expect(valid?.cellId).toBe('cell_ch5_transformation');
    expect(valid?.keyring).toEqual(['apt_keys']);
  });
});
