import type { EventBus } from '@/core/EventBus';
import type { ObjectiveDefinition } from '@/core/Types';

/**
 * Data-driven objective tracker unlocked and completed strictly via story flags.
 */
export class ObjectiveSystem {
  private readonly bus: EventBus;
  private definitions: ObjectiveDefinition[] = [];
  private activeIds = new Set<string>();
  private completedIds = new Set<string>();
  private translate: (key: string) => string;

  constructor(
    bus: EventBus,
    translate: (key: string) => string = (k) => k
  ) {
    this.bus = bus;
    this.translate = translate;
  }

  setTranslator(translate: (key: string) => string): void {
    this.translate = translate;
  }

  loadDefinitions(defs: ObjectiveDefinition[]): void {
    this.definitions = [...defs];
    this.activeIds.clear();
    this.completedIds.clear();
  }

  evaluateFlags(flags: Readonly<Record<string, boolean | number | string>>): void {
    let changed = false;
    let latestToast: string | undefined;

    for (const def of this.definitions) {
      if (this.completedIds.has(def.id)) continue;

      const prereqMet =
        !def.prerequisiteFlag || Boolean(flags[def.prerequisiteFlag]);
      const isDone = Boolean(flags[def.completionFlag]);

      if (isDone) {
        this.activeIds.delete(def.id);
        this.completedIds.add(def.id);
        changed = true;
      } else if (prereqMet && !this.activeIds.has(def.id)) {
        this.activeIds.add(def.id);
        latestToast = this.translate(def.titleKey);
        changed = true;
      }
    }

    if (changed) {
      this.emit(latestToast);
    }
  }

  toSnapshot(): { active: string[]; completed: string[] } {
    return {
      active: Array.from(this.activeIds),
      completed: Array.from(this.completedIds),
    };
  }

  restoreSnapshot(active: string[], completed: string[]): void {
    this.activeIds = new Set(active);
    this.completedIds = new Set(completed);
    this.emit(undefined);
  }

  reset(flags: Readonly<Record<string, boolean | number | string>>): void {
    this.activeIds.clear();
    this.completedIds.clear();
    this.evaluateFlags(flags);
  }

  private emit(toast: string | undefined): void {
    const activeList = this.definitions
      .filter((d) => this.activeIds.has(d.id))
      .map((d) => ({ id: d.id, title: this.translate(d.titleKey) }));
    this.bus.emit('objective:updated', {
      active: activeList,
      completed: Array.from(this.completedIds),
      toast,
    });
  }
}
