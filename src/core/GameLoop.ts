export type LoopCallback = (dt: number, elapsed: number) => void;

export class GameLoop {
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private elapsed = 0;
  private running = false;
  private paused = false;

  private fpsAccumulator = 0;
  private fpsFrames = 0;
  public currentFps = 60;

  private readonly maxDeltaTime = 0.05;
  private readonly onTick: LoopCallback;

  constructor(onTick: LoopCallback) {
    this.onTick = onTick;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTimeMs = performance.now();
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  private tick = (nowMs: number): void => {
    if (!this.running) return;

    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;

    const clampedDt = Math.min(Math.max(rawDt, 0.0001), this.maxDeltaTime);

    this.fpsAccumulator += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccumulator >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccumulator);
      this.fpsAccumulator = 0;
      this.fpsFrames = 0;
    }

    if (!this.paused) {
      this.elapsed += clampedDt;
      this.onTick(clampedDt, this.elapsed);
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
