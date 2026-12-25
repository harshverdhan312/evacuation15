export interface GameLoopCallbacks {
  onFixedUpdate: (fixedDt: number) => void;
  onUpdate: (dt: number) => void;
  onRender: () => void;
  onFrameStats?: (stats: FrameStats) => void;
}

export interface FrameStats {
  fps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  updateMs: number;
}

export const FIXED_DT = 1 / 60;
export const MAX_DELTA_SEC = 0.05;
export const MAX_SUBSTEPS = 3;
const SAMPLE_CAPACITY = 90;
const STATS_EMIT_INTERVAL_MS = 250;

/**
 * Deterministic accumulator loop with strict delta clamping and visibility
 * reset so tab switches or frame hitches never produce NaN or spiral-of-death.
 */
export class GameLoop {
  private readonly callbacks: GameLoopCallbacks;
  private rafId: number | null = null;
  private running = false;
  private paused = false;
  private lastTimeMs = 0;
  private accumulator = 0;
  private lastStatsEmitMs = 0;

  private readonly frameSamples = new Float32Array(SAMPLE_CAPACITY);
  private readonly sortedScratch = new Float32Array(SAMPLE_CAPACITY);
  private sampleCount = 0;
  private sampleIndex = 0;

  private readonly boundTick = (nowMs: number): void => this.tick(nowMs);
  private readonly boundVisibility = (): void => this.handleVisibilityChange();

  constructor(callbacks: GameLoopCallbacks) {
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimeMs = performance.now();
    this.lastStatsEmitMs = this.lastTimeMs;
    this.accumulator = 0;
    document.addEventListener('visibilitychange', this.boundVisibility);
    this.rafId = requestAnimationFrame(this.boundTick);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    document.removeEventListener('visibilitychange', this.boundVisibility);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.accumulator = 0;
    this.lastTimeMs = performance.now();
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /**
   * Exposed for deterministic unit testing of fixed-step & clamp semantics.
   */
  stepManual(rawDtSec: number): number {
    const dt = clampDelta(rawDtSec);
    if (this.paused) return 0;
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.callbacks.onFixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
      this.accumulator = 0;
    }
    this.callbacks.onUpdate(dt);
    return steps;
  }

  private tick(nowMs: number): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.boundTick);

    if (document.hidden) {
      this.lastTimeMs = nowMs;
      return;
    }

    const rawFrameMs = Math.max(0, nowMs - this.lastTimeMs);
    this.lastTimeMs = nowMs;
    const rawDtSec = rawFrameMs / 1000;

    const updateStart = performance.now();
    this.stepManual(rawDtSec);
    this.callbacks.onRender();
    const updateMs = performance.now() - updateStart;

    if (rawFrameMs > 0 && rawFrameMs < 500) {
      this.recordSample(rawFrameMs);
    }

    if (
      this.callbacks.onFrameStats &&
      nowMs - this.lastStatsEmitMs >= STATS_EMIT_INTERVAL_MS
    ) {
      this.lastStatsEmitMs = nowMs;
      this.callbacks.onFrameStats(this.computeStats(updateMs));
    }
  }

  private handleVisibilityChange(): void {
    // Reset timer and discard accumulated backlog on return from hidden tab.
    this.lastTimeMs = performance.now();
    this.accumulator = 0;
  }

  private recordSample(frameMs: number): void {
    this.frameSamples[this.sampleIndex] = frameMs;
    this.sampleIndex = (this.sampleIndex + 1) % SAMPLE_CAPACITY;
    if (this.sampleCount < SAMPLE_CAPACITY) {
      this.sampleCount++;
    }
  }

  private computeStats(updateMs: number): FrameStats {
    if (this.sampleCount === 0) {
      return { fps: 0, avgFrameMs: 0, p95FrameMs: 0, updateMs };
    }
    let sum = 0;
    for (let i = 0; i < this.sampleCount; i++) {
      const value = this.frameSamples[i] ?? 0;
      sum += value;
      this.sortedScratch[i] = value;
    }
    const slice = this.sortedScratch.subarray(0, this.sampleCount);
    slice.sort();
    const avgFrameMs = sum / this.sampleCount;
    const p95Index = Math.min(
      this.sampleCount - 1,
      Math.floor(this.sampleCount * 0.95)
    );
    const p95FrameMs = slice[p95Index] ?? avgFrameMs;
    const fps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;
    return { fps, avgFrameMs, p95FrameMs, updateMs };
  }
}

export function clampDelta(rawDtSec: number): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) return 0;
  return rawDtSec > MAX_DELTA_SEC ? MAX_DELTA_SEC : rawDtSec;
}
