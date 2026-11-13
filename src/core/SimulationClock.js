const FIXED_STEP = 1 / 120;
const MAX_FRAME_DELTA = 0.1;
/** run() 的步数上限：120 s，防止外部传入异常大的秒数把页面卡死 */
const MAX_MANUAL_STEPS = 120 * 120;

export class SimulationClock {
  constructor({ onStep, onRender, onState } = {}) {
    this.onStep = onStep;
    this.onRender = onRender;
    this.onState = onState;
    this.time = 0;
    this.speed = 1;
    this.running = false;
    this.accumulator = 0;
    this.lastFrame = 0;
    this.frameId = 0;
    this.hidden = document.hidden;
    this.tick = this.tick.bind(this);
    this.handleVisibility = this.handleVisibility.bind(this);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.frameId = requestAnimationFrame(this.tick);
  }

  play() {
    if (this.hidden || this.running) return;
    this.running = true;
    this.onState?.('playing');
  }

  pause() {
    if (!this.running) return;
    this.running = false;
    this.accumulator = 0;
    this.onState?.('paused');
  }

  toggle() {
    this.running ? this.pause() : this.play();
  }

  step() {
    this.pause();
    this.advance(FIXED_STEP);
  }

  /**
   * 手动推进指定「模拟秒数」，逐固定步长积分，不受帧率 / 倍速 / 页面可见性影响。
   * Agent 快进（window.PhysicsLab.advance）与自动化测试用它直接走到关键时刻。
   * onTick 每步回调一次（用于按 30 Hz 采样曲线），结束时渲染一帧。
   */
  run(seconds, onTick) {
    this.pause();
    const span = Number(seconds);
    if (!Number.isFinite(span) || span <= 0) return this.time;
    const target = this.time + span;
    let guard = 0;
    while (this.time + 1e-9 < target && guard++ < MAX_MANUAL_STEPS) {
      const keepRunning = this.onStep?.(FIXED_STEP);
      this.time += FIXED_STEP;
      onTick?.(this.time);
      if (keepRunning === false) break;
    }
    this.onRender?.(this.time);
    return this.time;
  }

  setSpeed(speed) {
    this.speed = Math.max(0.25, Math.min(2, Number(speed) || 1));
  }

  reset() {
    this.pause();
    this.time = 0;
    this.accumulator = 0;
    this.onRender?.(0);
  }

  advance(realDelta) {
    this.accumulator += Math.min(realDelta, MAX_FRAME_DELTA) * this.speed;
    while (this.accumulator >= FIXED_STEP) {
      const keepRunning = this.onStep?.(FIXED_STEP);
      this.time += FIXED_STEP;
      this.accumulator -= FIXED_STEP;
      if (keepRunning === false) {
        this.accumulator = 0;
        this.pause();
        break;
      }
    }
    this.onRender?.(this.time);
  }

  tick(now) {
    const delta = this.lastFrame ? (now - this.lastFrame) / 1000 : 0;
    this.lastFrame = now;
    if (this.running && !this.hidden) this.advance(delta);
    this.frameId = requestAnimationFrame(this.tick);
  }

  handleVisibility() {
    this.hidden = document.hidden;
    this.lastFrame = 0;
    this.accumulator = 0;
    if (this.hidden) this.pause();
  }

  dispose() {
    this.pause();
    cancelAnimationFrame(this.frameId);
    document.removeEventListener('visibilitychange', this.handleVisibility);
  }
}
