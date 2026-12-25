import type {
  AbilitySnapshot,
  AppState,
  InteractableState,
  InventorySlotEntry,
  QualityPreset,
  SurfaceType,
  TelemetrySnapshot,
} from './Types';

export interface GameEventMap {
  'app:stateChanged': { prev: AppState; next: AppState };
  'settings:qualityChanged': { preset: QualityPreset; resolutionScale: number };
  'settings:updated': Record<string, never>;
  'renderer:contextLost': { timestamp: number };
  'renderer:contextRestored': { timestamp: number };
  'renderer:resized': { width: number; height: number; dpr: number };
  'input:pointerLockChanged': { locked: boolean };
  'player:footstep': {
    surface: SurfaceType;
    intensity: number;
    isCrouched: boolean;
    position: [number, number, number];
  };
  'player:landed': { impactSpeed: number; surface: SurfaceType };
  'player:staminaChanged': { stamina: number; exhausted: boolean };
  'player:healthChanged': { health: number; damaged: boolean };
  'player:detectionChanged': { level01: number; spotted: boolean };
  'ability:stateChanged': AbilitySnapshot;
  'ability:pulseFired': { origin: [number, number, number]; direction: [number, number, number] };
  'episode:endingChosen': { choice: 'seal' | 'broadcast' | 'override' };
  'episode:complete': { choice: 'seal' | 'broadcast' | 'override' };
  'chapter:jump': { chapterId: string };
  'player:flashlightChanged': { on: boolean; available: boolean };
  'interaction:focusChanged': InteractableState | null;
  'inventory:changed': {
    slots: InventorySlotEntry[];
    keyring: string[];
    capacity: number;
  };
  'inventory:toggle': Record<string, never>;
  'note:open': { title: string; body: string };
  'note:close': Record<string, never>;
  'laptop:open': Record<string, never>;
  'laptop:close': { completedBroadcast: boolean };
  'phone:open': Record<string, never>;
  'phone:close': Record<string, never>;
  'wakeup:fade': { opacity: number };
  'cell:transitionToBuilding': Record<string, never>;
  'audio:toggleMute': Record<string, never>;
  'prologue:complete': Record<string, never>;
  'prologue:replay': Record<string, never>;
  'camera:shake': { intensity: number; durationSec: number };
  'chapter:card': { eyebrow: string; title: string; subtitle: string; durationSec?: number };
  'save:slotAction': { action: 'save' | 'load' | 'delete' | 'export' | 'import'; slotId: string; json?: string };
  'menu:action': { action: 'play' | 'continue' | 'new_game' | 'resume' | 'restart' | 'main_menu' | 'clear_all_data' };
  'narrative:flagSet': { key: string; value: boolean | number | string };
  'narrative:subtitle': { speaker?: string; text: string; durationSec: number };
  'objective:updated': {
    active: { id: string; title: string }[];
    completed: string[];
    toast?: string;
  };
  'save:toast': { text: string };
  'debug:telemetry': TelemetrySnapshot;
  'debug:simulateContextLoss': Record<string, never>;
  'debug:toggleColliders': Record<string, never>;
  'debug:resetPlayer': Record<string, never>;
  'debug:quickSave': Record<string, never>;
  'debug:quickLoad': Record<string, never>;
  'debug:clearSave': Record<string, never>;
  'debug:jumpBuilding': Record<string, never>;
  'debug:jumpStreet': Record<string, never>;
  'error:fatal': { title: string; message: string; recoverable: boolean };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private readonly listeners = new Map<
    keyof GameEventMap,
    Set<Listener<unknown>>
  >();

  on<K extends keyof GameEventMap>(
    event: K,
    listener: Listener<GameEventMap[K]>
  ): () => void {
    let bucket = this.listeners.get(event);
    if (!bucket) {
      bucket = new Set();
      this.listeners.set(event, bucket);
    }
    bucket.add(listener as Listener<unknown>);
    return () => this.off(event, listener);
  }

  once<K extends keyof GameEventMap>(
    event: K,
    listener: Listener<GameEventMap[K]>
  ): () => void {
    const wrapped: Listener<GameEventMap[K]> = (payload) => {
      this.off(event, wrapped);
      listener(payload);
    };
    return this.on(event, wrapped);
  }

  off<K extends keyof GameEventMap>(
    event: K,
    listener: Listener<GameEventMap[K]>
  ): void {
    const bucket = this.listeners.get(event);
    if (!bucket) return;
    bucket.delete(listener as Listener<unknown>);
    if (bucket.size === 0) {
      this.listeners.delete(event);
    }
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.size === 0) return;
    for (const listener of Array.from(bucket)) {
      (listener as Listener<GameEventMap[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
