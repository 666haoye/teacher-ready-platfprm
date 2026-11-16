/**
 * 等效重力场与示波器 / 交变电场 —— 纯函数物理内核
 *
 * 公式（全部 SI，取竖直向下为正）：
 *   偏转电场          E = U(t)/d（上板正、下板负，方向向下）
 *   等效重力加速度    g′ = g + (q/m)·E
 *   板内运动          y = ½·g′·t²，达到 |y|=d/2 或 x=L 时结束
 *   屏上偏移          束流通过偏转板后，Y = y + g′·t·(D/v₀)
 *   出射速率          v = √(v₀² + (g′·t_L)²)
 *   交变电压          U(t) = U_m·sin(2πf_vis·t) 或 U_m·(2·frac(f_vis·t) − 1)
 *   示波器扫描        屏上横坐标 X = frac(f_vis·t)，与电压同步即画出波形
 *
 * 两套 q/m 并行：
 *   ① 束流偏转用电子 / 质子的真实荷质比（|q|E/m ≫ g，故重力可忽略，这正是示波器
 *      分析里不写重力的原因）；
 *   ② 等效重力场观测量用一个「宏观带电微粒」参照 q/m = −0.01 C/kg，使 g′ 与 g
 *      同量级，可以真正调到 g′=0（等效失重），用于讲复合场的等效处理。
 * 为便于观察，交流频率按 f_vis = f/100 放慢；场景显示对偏移量做限幅，观测量为真实值。
 */
export const ELEMENTARY = 1.602e-19;
export const MASS_ELECTRON = 9.109e-31;
export const MASS_PROTON = 1.673e-27;
export const GRAVITY = 9.8;
export const SCREEN_DISTANCE = 0.15;      // m
export const REFERENCE_QM = -0.01;        // C/kg，宏观带电微粒参照
export const FREQUENCY_SCALE = 100;       // 50 Hz → 0.5 Hz 可观察

const EPS = 1e-9;
const LIMIT = 1e24;
const finite = (v, fb = 0) => (Number.isFinite(v) ? v : fb);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, finite(v, lo)));
const positive = (v, fb = EPS) => Math.max(fb, finite(v, fb));
const bound = (v) => clamp(v, -LIMIT, LIMIT);

export const WAVEFORMS = ['dc', 'sine', 'sawtooth'];

export function normalizedWaveform(waveform) {
  return WAVEFORMS.includes(waveform) ? waveform : 'dc';
}

export function chargeToMassOf(params) {
  return params.particle === 'proton'
    ? ELEMENTARY / MASS_PROTON
    : -ELEMENTARY / MASS_ELECTRON;
}

/** 放慢后的可视化频率 (Hz) */
export function visualFrequencyOf(params) {
  return positive(params.frequency, 5) / FREQUENCY_SCALE;
}

/** 瞬时偏转电压 (V)，恒定 / 正弦 / 锯齿 */
export function voltageAt(time, params) {
  const amplitude = clamp(params.voltage, 0, 1000);
  const waveform = normalizedWaveform(params.waveform);
  if (waveform === 'dc') return amplitude;
  const t = Math.max(0, finite(time, 0));
  const f = visualFrequencyOf(params);
  const phase = 2 * Math.PI * f * t;
  if (waveform === 'sine') return amplitude * Math.sin(phase);
  const frac = (f * t) % 1;
  return amplitude * (2 * frac - 1);
}

/** 电压相位 (rad) 与扫描横坐标 (0–1) */
export function scanAt(time, params) {
  const t = Math.max(0, finite(time, 0));
  const f = visualFrequencyOf(params);
  return { phase: 2 * Math.PI * f * t, screenX: (f * t) % 1 };
}

export function computeState(time, params) {
  const t = Math.max(0, finite(time, 0));
  const U = voltageAt(t, params);
  const d = positive(params.gap, 0.005);
  const E = U / d;
  const length = clamp(params.plateLength, 1e-4, 2);
  const v0 = positive(params.speed, 0.5) * 1e6;
  const tL = length / v0;

  // ① 真实粒子的等效加速度（电场力主导）
  const aBeam = GRAVITY + chargeToMassOf(params) * E;
  // ② 宏观带电微粒参照的等效重力场（可与 g 同量级、可过零）
  const effectiveG = GRAVITY + REFERENCE_QM * E;

  const plateHitTime = Math.sqrt(d / Math.abs(aBeam));
  const hitsPlate = plateHitTime <= tL;
  const transitTime = hitsPlate ? plateHitTime : tL;
  const deflectionY = hitsPlate ? Math.sign(aBeam) * d / 2 : 0.5 * aBeam * tL * tL;
  const vy = aBeam * transitTime;
  const screenY = hitsPlate ? 0 : deflectionY + vy * SCREEN_DISTANCE / v0;
  const scan = scanAt(t, params);

  return {
    voltageNow: bound(U),
    field: bound(E),
    effectiveG: bound(effectiveG),
    deflectionY: bound(deflectionY),
    screenY: bound(screenY),
    screenX: clamp(scan.screenX, 0, 1),
    transitTime: bound(transitTime),
    beamSpeed: bound(Math.sqrt(Math.max(0, v0 * v0 + vy * vy))),
    phase: bound(scan.phase),
    hitsPlate: Number(hitsPlate),
    screenReached: Number(!hitsPlate),
    beamEndX: hitsPlate ? bound(v0 * transitTime) : length + SCREEN_DISTANCE,
  };
}
