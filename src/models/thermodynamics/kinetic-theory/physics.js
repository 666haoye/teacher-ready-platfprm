/**
 * 分子热运动与气体压强（选择性必修第三册 1.1 / 1.3）
 *
 * 容器内的分子做无规则运动，与器壁弹性碰撞时把动量传给器壁——
 * 大量碰撞的统计平均就是宏观压强。本模块真的做这件事：
 * 逐分子推进位置、在与器壁碰撞时累加冲量 2m|v⊥|，
 * 再用 p = Σ冲量 /(总壁面积 × 时间) 得到「实测压强」，可与
 * 理想气体 p = NkT/V 对照，看到宏观量的统计涨落。
 *
 * 速率按麦克斯韦分布采样：
 *   v_rms = √(3RT/M)，v̄ = √(8RT/πM)，v_p = √(2RT/M)
 *
 * 为便于观察，内部用「慢放时间」推进：位置每单位 τ 仍按真实速率移动，
 * 冲量与 τ 同步累计，因此算出的压强与真实值一致，只是动画变慢。
 */

export const BOLTZMANN = 1.380649e-23;
export const GAS_CONSTANT = 8.314;
export const AVOGADRO = 6.02214076e23;

/** 动画慢放系数：一帧墙钟时间对应的物理时间 */
export const SLOW_FACTOR = 3.6e-4;
/** 压强统计窗口（物理时间，秒） */
export const PRESSURE_WINDOW = 1.5e-4;

/** 方均根速率 v_rms = √(3RT/M)（m/s），M 为摩尔质量（kg/mol） */
export function rmsSpeed(temperature, molarMass = 0.028) {
  return Math.sqrt((3 * GAS_CONSTANT * temperature) / molarMass);
}

/** 平均速率 v̄ = √(8RT/πM)（m/s） */
export function meanSpeed(temperature, molarMass = 0.028) {
  return Math.sqrt((8 * GAS_CONSTANT * temperature) / (Math.PI * molarMass));
}

/** 最概然速率 v_p = √(2RT/M)（m/s） */
export function mostProbableSpeed(temperature, molarMass = 0.028) {
  return Math.sqrt((2 * GAS_CONSTANT * temperature) / molarMass);
}

/** 分子平均动能 Ēk = (3/2)kT（J） */
export function meanKineticEnergy(temperature) {
  return 1.5 * BOLTZMANN * temperature;
}

/** 麦克斯韦速率分布 f(v)（概率密度，单位 s/m） */
export function maxwellPDF(v, temperature, molarMass = 0.028) {
  const m = molarMass / AVOGADRO;
  const a = m / (2 * Math.PI * BOLTZMANN * temperature);
  return 4 * Math.PI * Math.pow(a, 1.5) * v * v * Math.exp((-m * v * v) / (2 * BOLTZMANN * temperature));
}

/** 立方容器边长（m），体积单位 L */
export function boxSide(volumeLiters) {
  return Math.cbrt(volumeLiters / 1000);
}

/** 理论压强 p = NkT/V（Pa） */
export function idealPressure(parameters) {
  const volume = parameters.volume / 1000;
  return (parameters.particleCount * BOLTZMANN * parameters.temperature) / volume;
}

/** 数密度 N/V（m⁻³） */
export function numberDensity(parameters) {
  return parameters.particleCount / (parameters.volume / 1000);
}

/** 标准正态随机数（Box–Muller），带确定性种子以便测试可复现 */
function makeRandom(seed = 20261104) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** 一个速度分量：正态分布 N(0, σ)，σ = √(kT/m) */
function gaussian(random, sigma) {
  const u1 = Math.max(random(), 1e-9);
  const u2 = random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * sigma;
}

export function createKineticState(parameters) {
  const { particleCount, temperature, volume } = parameters;
  const molarMass = parameters.molarMass / 1000;
  const side = boxSide(volume);
  const random = makeRandom();
  const sigma = Math.sqrt((BOLTZMANN * temperature) / (molarMass / AVOGADRO));
  const positions = new Float64Array(particleCount * 3);
  const velocities = new Float64Array(particleCount * 3);

  for (let i = 0; i < particleCount * 3; i++) {
    positions[i] = (random() - 0.5) * side * 0.94;
    velocities[i] = gaussian(random, sigma);
  }

  return {
    t: 0,
    tau: 0,
    side,
    positions,
    velocities,
    impulse: 0,
    windowTime: 0,
    pressure: idealPressure(parameters),
    hits: 0,
    totalHits: 0,
  };
}

/** 单步推进（物理时间 dt，调用方传入已乘慢放系数的 dt） */
export function stepKinetic(state, parameters, dt) {
  const { side, positions, velocities } = state;
  const half = side / 2;
  const mass = parameters.molarMass / 1000 / AVOGADRO;
  const count = positions.length / 3;
  let impulse = 0;
  let hits = 0;

  for (let i = 0; i < count; i++) {
    const base = i * 3;
    for (let axis = 0; axis < 3; axis++) {
      const index = base + axis;
      positions[index] += velocities[index] * dt;
      if (positions[index] > half) {
        positions[index] = half;
        impulse += 2 * mass * Math.abs(velocities[index]);
        velocities[index] = -Math.abs(velocities[index]);
        hits++;
      } else if (positions[index] < -half) {
        positions[index] = -half;
        impulse += 2 * mass * Math.abs(velocities[index]);
        velocities[index] = Math.abs(velocities[index]);
        hits++;
      }
    }
  }

  state.tau += dt;
  state.t += dt / SLOW_FACTOR; // 展示用时钟：与实际观看时长一致
  state.impulse += impulse;
  state.windowTime += dt;
  state.totalHits += hits;

  if (state.windowTime >= PRESSURE_WINDOW) {
    // 6 个面，每个面积 side²
    state.pressure = state.impulse / (6 * side * side * state.windowTime);
    state.hits = state.totalHits;
    state.totalHits = 0;
    state.impulse = 0;
    state.windowTime = 0;
  }
  return state;
}

/** 实测压强与理论压强之比（理想值 1） */
export function pressureRatio(state, parameters) {
  const ideal = idealPressure(parameters);
  return ideal > 0 ? state.pressure / ideal : 1;
}

/** 速率分布曲线采样（归一化横轴 v/v_p 与纵轴 f/f_max，供场景面板绘制） */
export function distributionCurve(temperature, molarMass = 0.028, samples = 72) {
  const vp = mostProbableSpeed(temperature, molarMass);
  const points = [];
  let peak = 0;
  for (let i = 0; i <= samples; i++) {
    const v = (2.6 * vp * i) / samples;
    peak = Math.max(peak, maxwellPDF(v, temperature, molarMass));
  }
  for (let i = 0; i <= samples; i++) {
    const v = (2.6 * vp * i) / samples;
    points.push({ u: i / samples, height: maxwellPDF(v, temperature, molarMass) / peak, speed: v });
  }
  return points;
}
