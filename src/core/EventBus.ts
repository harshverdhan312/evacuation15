import type {
  AppState,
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
  'debug:telemetry': TelemetrySnapshot;
  'debug:simulateContextLoss': Record<string, never>;
  'debug:toggleColliders': Record<string, never>;
  'debug:resetPlayer': Record<string, never>;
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
