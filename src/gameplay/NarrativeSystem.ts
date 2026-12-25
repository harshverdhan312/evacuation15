import type { EventBus } from '@/core/EventBus';
import type { ObjectiveSystem } from './ObjectiveSystem';

export type FlagValue = boolean | number | string;

export interface SequenceStep {
  waitSec?: number;
  run?: () => void;
}

interface ActiveSequence {
  steps: SequenceStep[];
  index: number;
  timer: number;
  cancelled: boolean;
}

/**
 * Flat typed story-flag store paired with a cancellable scripted sequence runner.
 * Evaluates ObjectiveSystem automatically whenever a flag flips.
 */
export class NarrativeSystem {
  private readonly bus: EventBus;
  private readonly objectives: ObjectiveSystem;
  private readonly flags = new Map<string, FlagValue>();
  private activeSequences: ActiveSequence[] = [];

  constructor(bus: EventBus, objectives: ObjectiveSystem) {
    this.bus = bus;
    this.objectives = objectives;
  }

  setFlag(key: string, value: FlagValue): void {
    if (this.flags.get(key) === value) return;
    this.flags.set(key, value);
    this.bus.emit('narrative:flagSet', { key, value });
    this.objectives.evaluateFlags(this.getAllFlags());
  }

  getFlag<T extends FlagValue = FlagValue>(key: string): T | undefined {
    return this.flags.get(key) as T | undefined;
  }

  hasFlag(key: string): boolean {
    return Boolean(this.flags.get(key));
  }

  getAllFlags(): Record<string, FlagValue> {
    return Object.fromEntries(this.flags.entries());
  }

  showSubtitle(text: string, durationSec = 3.2, speaker?: string): void {
    this.bus.emit('narrative:subtitle', { speaker, text, durationSec });
  }

  playSequence(steps: SequenceStep[]): () => void {
    const seq: ActiveSequence = {
      steps,
      index: 0,
      timer: 0,
      cancelled: false,
    };
    this.activeSequences.push(seq);
    this.advanceSequence(seq);
    return () => {
      seq.cancelled = true;
    };
  }

  update(dt: number): void {
    if (this.activeSequences.length === 0) return;
    for (let i = this.activeSequences.length - 1; i >= 0; i--) {
      const seq = this.activeSequences[i];
      if (!seq || seq.cancelled) {
        this.activeSequences.splice(i, 1);
        continue;
      }
      seq.timer -= dt;
      if (seq.timer <= 0) {
        this.advanceSequence(seq);
        if (seq.cancelled || seq.index >= seq.steps.length) {
          this.activeSequences.splice(i, 1);
        }
      }
    }
  }

  cancelAllSequences(): void {
    for (const seq of this.activeSequences) {
      seq.cancelled = true;
    }
    this.activeSequences = [];
  }

  restoreFlags(flags: Record<string, FlagValue>): void {
    this.flags.clear();
    for (const [k, v] of Object.entries(flags)) {
      this.flags.set(k, v);
    }
    this.objectives.evaluateFlags(this.getAllFlags());
  }

  reset(): void {
    this.cancelAllSequences();
    this.flags.clear();
    this.objectives.reset(this.getAllFlags());
  }

  private advanceSequence(seq: ActiveSequence): void {
    while (!seq.cancelled && seq.index < seq.steps.length) {
      const step = seq.steps[seq.index];
      seq.index++;
      if (!step) continue;
      if (step.run) {
        step.run();
      }
      if (step.waitSec && step.waitSec > 0) {
        seq.timer = step.waitSec;
        return;
      }
    }
    seq.cancelled = true;
  }
}
