/**
 * 双杆导轨与含容电路（电磁感应 · 选择性必修二）——纯解析解内核
 *
 * 场景与单位（SI）：Y 轴竖直向上，匀强磁场 B 沿 +Y 垂直穿过导轨平面（XZ 平面）。
 * 两根等质量 m 的导体杆沿间距 L 的平行导轨在 X 方向运动，回路串接电阻 R
 * 或电容 C，A 杆受沿 +X 的恒外力 F。B(T)、L(m)、R(Ω)、C(F)、m(kg)、
 * speedA/speedB(m/s)、force(N)、t(s) 均为 SI 单位。
 *
 * 记 Δv = vA − vB，Δv₀ = speedA − speedB，k = B²L²（T²·m²，磁-机耦合系数）。
 * 动生电动势 ε = B·L·Δv；安培力总是阻碍两杆的相对运动：
 * 作用于 A 为 −F_A、作用于 B 为 +F_A，其中 F_A = B·I·L。
 *
 * ── 电阻回路（有耗散）────────────────────────────────────
 *   I = B·L·Δv/R，F_A = B·I·L = k·Δv/R
 *   m·dvA/dt = F − F_A，m·dvB/dt = +F_A
 *   ⇒ dΔv/dt = F/m − 2k·Δv/(m·R)
 *   Δv(t) = Δv∞ + (Δv₀ − Δv∞)·e^(−t/τ)
 *     Δv∞ = F·R/(2k)      稳态速度差（无外力时为 0）
 *     τ    = m·R/(2k)      时间常数
 *   质心速度 v_cm(t) = (speedA + speedB)/2 + F·t/(2m)
 *   vA = v_cm + Δv/2，vB = v_cm − Δv/2
 *   焦耳热 Q = ∫ I²R dt（渲染层每步以纯数字累加，不用积分求速度）
 *
 * ── 电容回路（无电阻、无耗散）────────────────────────────
 *   电容电压 U_C = B·L·Δv，电荷 q = C·B·L·Δv
 *   I = dq/dt = C·B·L·dΔv/dt，F_A = B·I·L = C·k·dΔv/dt
 *   联立两杆方程：(m + 2C·k)·dΔv/dt = F
 *   ⇒ Δv(t) = Δv₀ + F·t/(m + 2C·k)   （线性，无指数衰减）
 *     I = C·B·L·F/(m + 2C·k)         （恒定，与 Δv 无关）
 *     q = C·B·L·Δv，焦耳热 Q ≡ 0（不耗散能量）
 *
 * ★ 核心教学结论（电阻 vs 电容）★
 *   · 电阻回路把两杆相对运动的动能转化为焦耳热：无外力时 Δv 指数衰减到 0，
 *     两杆最终共速（vA = vB = v_cm），电流 I、安培力 F_A 都趋于 0，
 *     焦耳热 Q 持续累加并趋于饱和值。
 *   · 电容回路不耗散能量：无外力时 I ≡ 0、F_A ≡ 0、Q ≡ 0，Δv 恒等于 Δv₀
 *     永不衰减，两杆永不共速；电荷 q 保持恒定，电容持续充电/放电平衡。
 *     有外力 F 时，电容模式电流恒定非零、Δv 线性增长；电阻模式则 Δv
 *     趋于恒定 Δv∞ 并持续产热。
 *   对照说明：让两杆「趋于共速」的是电阻的能量耗散，而不是磁场本身；
 *   磁场只提供把相对运动与电流耦合起来的安培力。
 *
 * 本模块全部用解析解，禁止逐步积分求速度；只导出纯函数，
 * 不依赖 Three.js / DOM，可在 Node 中直接单测。
 * 位移与焦耳热也对解析速度积分，时间常数小于仿真步长时仍能捕捉完整瞬态。
 */

const K_FLOOR = 1e-6;    // k = B²L² 兜底
const R_FLOOR = 1e-6;    // 电阻兜底
const M_FLOOR = 1e-6;    // 质量兜底
const TAU_FLOOR = 1e-3;  // 时间常数下界

/** 磁-机耦合系数 k = B²L²（≥ 1e-6），单位 T²·m² */
export function coupling(p) {
  const { field, length } = p;
  return Math.max(field * field * length * length, K_FLOOR);
}

/** 电阻回路时间常数 τ = mR/(2k)（s），带正下界 */
export function timeConstant(p) {
  const { resistance, mass } = p;
  const k = coupling(p);
  return Math.max((Math.max(mass, M_FLOOR) * Math.max(resistance, R_FLOOR)) / (2 * k), TAU_FLOOR);
}

/** 速度差解析解 Δv(t)（m/s）：电阻指数收敛 / 电容线性变化 */
export function deltaVAt(t, p) {
  const { resistance, capacitance, mass, speedA, speedB, circuit, force } = p;
  const dv0 = speedA - speedB;
  const k = coupling(p);
  const m = Math.max(mass, M_FLOOR);
  if (circuit === 'capacitor') {
    // (m + 2Ck)·dΔv/dt = F → 线性；无外力 F = 0 时 Δv ≡ Δv₀ 永不衰减
    const effectiveMass = m + 2 * Math.max(capacitance, 0) * k; // 恒 > 0
    return dv0 + (force * t) / effectiveMass;
  }
  const tau = timeConstant(p);
  const dvInf = (force * Math.max(resistance, R_FLOOR)) / (2 * k);
  const exponent = -Math.max(t / tau, 0);
  return dv0 * Math.exp(exponent) - dvInf * Math.expm1(exponent);
}

/** 质心速度 v_cm(t) = (speedA + speedB)/2 + F·t/(2m)（m/s） */
export function centerSpeedAt(t, p) {
  const { mass, speedA, speedB, force } = p;
  const m = Math.max(mass, M_FLOOR);
  return (speedA + speedB) / 2 + (force * t) / (2 * m);
}

/** 两杆速度与速度差（m/s）：{ vA, vB, dv, center } */
export function velocitiesAt(t, p) {
  const dv = deltaVAt(t, p);
  const center = centerSpeedAt(t, p);
  return { vA: center + dv / 2, vB: center - dv / 2, dv, center };
}

/** 感应电流 I（A）：电阻 B·L·Δv/R；电容 C·B·L·F/(m+2Ck) 恒定 */
export function currentAt(p, dv) {
  const { field, length, resistance, capacitance, mass, circuit, force } = p;
  const k = coupling(p);
  const m = Math.max(mass, M_FLOOR);
  if (circuit === 'capacitor') {
    const effectiveMass = m + 2 * Math.max(capacitance, 0) * k; // 恒 > 0
    return (Math.max(capacitance, 0) * field * length * force) / effectiveMass;
  }
  return (field * length * dv) / Math.max(resistance, R_FLOOR);
}

/** 安培力大小 |F_A| = |B·L·I|（N） */
export function ampereForceAt(p, current) {
  const { field, length } = p;
  return Math.abs(field * length * current);
}

/**
 * 电荷 q（C）：电容 C·B·L·Δv；电阻回路用磁通变化 B·L·Δs/R
 * （Δs = 两杆间距相对初值的变化量，避免对电流做数值积分）。
 */
export function chargeAt(p, dv, dSeparation) {
  const { field, length, resistance, capacitance, circuit } = p;
  if (circuit === 'capacitor') return Math.max(capacitance, 0) * field * length * dv;
  return (field * length * dSeparation) / Math.max(resistance, R_FLOOR);
}

/** 从 t=0 到当前时刻的相对位移 ∫Δv dt 与焦耳热 ∫I²R dt。 */
export function integratedMotionAt(t, p) {
  const dv0 = p.speedA - p.speedB;
  const k = coupling(p);
  if (p.circuit === 'capacitor') {
    const effectiveMass = Math.max(p.mass, M_FLOOR) + 2 * Math.max(p.capacitance, 0) * k;
    return { relativeDisplacement: dv0 * t + (p.force * t * t) / (2 * effectiveMass), heat: 0 };
  }

  const R = Math.max(p.resistance, R_FLOOR);
  const tau = timeConstant(p);
  const dvInf = p.force * R / (2 * k);
  const exponent = -t / tau;
  const rise = -Math.expm1(exponent);
  // 分别积分 e^(−t/τ) 和 1−e^(−t/τ)，避免把两个很大的稳态项相减。
  const decayIntegral = tau * rise;
  const riseIntegral = Math.max(0, t - decayIntegral);
  const decaySquaredIntegral = -0.5 * tau * Math.expm1(2 * exponent);
  const productIntegral = 0.5 * tau * rise * rise;
  const riseSquaredIntegral = Math.max(0, riseIntegral - productIntegral);
  const relativeDisplacement = dv0 * decayIntegral + dvInf * riseIntegral;
  const speedSquaredIntegral = dv0 * dv0 * decaySquaredIntegral
    + 2 * dv0 * dvInf * productIntegral + dvInf * dvInf * riseSquaredIntegral;
  return { relativeDisplacement, heat: Math.max(0, speedSquaredIntegral) * k / R };
}
