/**
 * 利用传感器制作自动控制装置 — 纯物理计算内核（无 DOM 依赖）
 *
 * 涵盖双模式分压传感与电磁继电器滞回控制：
 * 1. 光控路灯模式（light）：
 *    - 光敏电阻（CdS LDR）遵循幂律：R_s = R0 * (E / E0)^(-γ)
 *    - 串联分压接法：U_cc 经上臂固定电阻 R_ref 接控制端，控制端经下臂 R_s 接地
 *    - 输出控制电压：U_ctrl = U_cc * R_s / (R_ref + R_s)
 *    - 光照减弱 -> R_s 增大 -> U_ctrl 升高越过吸合阈值 -> 继电器吸合，路灯点亮
 *
 * 2. 温控散热风扇模式（temp）：
 *    - NTC 热敏电阻遵循 Steinhart-Hart B 参数简化模型：R_s = R25 * exp(B * (1/T - 1/T25))
 *    - 串联分压接法：U_cc 经上臂 NTC 热敏电阻 R_s 接控制端，控制端经下臂 R_ref 接地
 *    - 输出控制电压：U_ctrl = U_cc * R_ref / (R_s + R_ref)
 *    - 温度升高 -> R_s 减小 -> U_ctrl 升高越过吸合阈值 -> 继电器吸合，散热风扇启动
 *
 * 3. 电磁继电器滞回控制（忽略机械延迟）：
 *    - 当 U_ctrl >= U_pull 时可靠吸合
 *    - 当 U_ctrl <= U_release 时可靠释放
 *    - 当 U_release < U_ctrl < U_pull 时位于滞回保持区，维持上一时刻通断状态
 */
import { clamp } from '../../shared/math.js';

export const LDR_SPEC = {
  r0K: 20.0,   // E0 = 10 lx 时的标称阻值 (kΩ)
  e0: 10.0,    // 参考照度 (lx)
  gamma: 0.85, // 幂律指数
};

export const NTC_SPEC = {
  r25K: 10.0,    // 25 °C 时的标称阻值 (kΩ)
  t25K: 298.15,  // 25 °C 对应的绝对温度 (K)
  beta: 3950,    // 材料热敏常数 B (K)
};

export const RELAY_SPEC = {
  coilResistanceOhm: 120, // 继电器线圈直流电阻 (Ω)
};

export const LIMITS = {
  illuminance: [1, 1000],
  temperature: [0, 80],
  rRefK: [1, 50],
  uCc: [3, 12],
  uPull: [1.5, 10],
  uHyst: [0.1, 2.0],
};

export const DEFAULT_PARAMS = {
  mode: 'light',       // 'light' | 'temp'
  illuminance: 10.0,   // lx
  temperature: 25.0,   // °C
  rRefK: 10.0,         // kΩ
  uCc: 6.0,            // V
  uPull: 3.6,          // V（默认 0.6 * 6V）
  uHyst: 0.5,          // V（释放阈值 = U_pull - U_hyst = 3.1V）
};

function sanitizeNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/** 规范化输入参数，确保绝不出现 NaN / Infinity */
export function normalizeParams(raw = {}) {
  const mode = raw.mode === 'temp' ? 'temp' : 'light';
  const uCc = clamp(sanitizeNumber(raw.uCc, DEFAULT_PARAMS.uCc), LIMITS.uCc[0], LIMITS.uCc[1]);
  const rRefK = clamp(sanitizeNumber(raw.rRefK, DEFAULT_PARAMS.rRefK), LIMITS.rRefK[0], LIMITS.rRefK[1]);
  const illuminance = clamp(
    sanitizeNumber(raw.illuminance, DEFAULT_PARAMS.illuminance),
    LIMITS.illuminance[0],
    LIMITS.illuminance[1],
  );
  const temperature = clamp(
    sanitizeNumber(raw.temperature, DEFAULT_PARAMS.temperature),
    LIMITS.temperature[0],
    LIMITS.temperature[1],
  );
  const uPull = clamp(
    sanitizeNumber(raw.uPull, DEFAULT_PARAMS.uPull),
    0.5,
    Math.max(0.8, uCc - 0.3),
  );
  const uHyst = clamp(
    sanitizeNumber(raw.uHyst, DEFAULT_PARAMS.uHyst),
    LIMITS.uHyst[0],
    Math.min(LIMITS.uHyst[1], Math.max(0.1, uPull - 0.2)),
  );
  const uRelease = Math.max(0.1, uPull - uHyst);

  return { mode, illuminance, temperature, rRefK, uCc, uPull, uHyst, uRelease };
}

/** 光敏电阻阻值计算（kΩ）：R = R0 * (E / E0)^(-γ) */
export function ldrResistanceK(illuminance) {
  const E = clamp(sanitizeNumber(illuminance, LDR_SPEC.e0), 0.1, 10000);
  return LDR_SPEC.r0K * (E / LDR_SPEC.e0) ** (-LDR_SPEC.gamma);
}

/** NTC 热敏电阻阻值计算（kΩ）：Steinhart-Hart B 参数简化模型 */
export function ntcResistanceK(tempC) {
  const tc = clamp(sanitizeNumber(tempC, 25), -40, 150);
  const tk = tc + 273.15;
  return NTC_SPEC.r25K * Math.exp(NTC_SPEC.beta * (1 / tk - 1 / NTC_SPEC.t25K));
}

/** 根据模式计算传感器当前阻值（kΩ） */
export function sensorResistanceK(mode, envValue) {
  return mode === 'temp' ? ntcResistanceK(envValue) : ldrResistanceK(envValue);
}

/**
 * 计算串联分压控制端电压 U_ctrl (V) 与分压支路电流 I_div (mA)
 */
export function computeDividerOutput({ mode, rSensorK, rRefK, uCc }) {
  const rs = Math.max(1e-6, sanitizeNumber(rSensorK, 10));
  const rr = Math.max(1e-6, sanitizeNumber(rRefK, 10));
  const ucc = Math.max(0, sanitizeNumber(uCc, 6));
  const totalK = rs + rr;
  const iDivMa = ucc / totalK; // V / kΩ = mA
  // 光控：传感器在下臂（暗时阻值大 -> 控制电压高）
  // 温控：NTC 在上臂（高温时阻值小 -> 下臂分压升高）
  const uCtrl = mode === 'temp' ? ucc * (rr / totalK) : ucc * (rs / totalK);
  const pDivMw = ucc * iDivMa;
  return { uCtrl, iDivMa, pDivMw };
}

/**
 * 继电器滞回比较状态机（忽略机械延迟）
 * @returns {{ engaged: boolean, zone: 'engaged'|'hysteresis'|'released' }}
 */
export function stepRelayState(uCtrl, prevEngaged, uPull, uRelease) {
  const u = sanitizeNumber(uCtrl, 0);
  const pull = sanitizeNumber(uPull, DEFAULT_PARAMS.uPull);
  const release = Math.min(pull, sanitizeNumber(uRelease, DEFAULT_PARAMS.uPull - DEFAULT_PARAMS.uHyst));

  if (u >= pull) {
    return { engaged: true, zone: 'engaged' };
  }
  if (u <= release) {
    return { engaged: false, zone: 'released' };
  }
  return { engaged: Boolean(prevEngaged), zone: 'hysteresis' };
}

/**
 * 综合评估当前自动控制装置瞬时物理量
 */
export function evaluateControlSystem(rawParams, prevEngaged = false) {
  const p = normalizeParams(rawParams);
  const envValue = p.mode === 'temp' ? p.temperature : p.illuminance;
  const rSensorK = sensorResistanceK(p.mode, envValue);
  const { uCtrl, iDivMa, pDivMw } = computeDividerOutput({
    mode: p.mode,
    rSensorK,
    rRefK: p.rRefK,
    uCc: p.uCc,
  });

  const relay = stepRelayState(uCtrl, prevEngaged, p.uPull, p.uRelease);
  const iCoilMa = relay.engaged ? (p.uCc / RELAY_SPEC.coilResistanceOhm) * 1000 : 0;

  return {
    params: p,
    envValue,
    rSensorK,
    uCtrl,
    iDivMa,
    pDivMw,
    engaged: relay.engaged,
    zone: relay.zone,
    iCoilMa,
  };
}

/**
 * 反算给定目标控制电压 U_th 对应的临界环境阈值（照度 lx 或温度 °C）
 * 若目标阈值超出分压理论可达范围 (0, U_cc)，返回 null
 */
export function solveThresholdEnv(rawParams, targetVoltage) {
  const p = normalizeParams(rawParams);
  const uTh = sanitizeNumber(targetVoltage, p.uPull);
  if (uTh <= 1e-4 || uTh >= p.uCc - 1e-4) return null;

  if (p.mode === 'light') {
    const rTargetK = p.rRefK * (uTh / (p.uCc - uTh));
    if (rTargetK <= 0) return null;
    const eTh = LDR_SPEC.e0 * (rTargetK / LDR_SPEC.r0K) ** (-1 / LDR_SPEC.gamma);
    return Number.isFinite(eTh) ? eTh : null;
  }

  // temp 模式：uTh = uCc * rRef / (rNtc + rRef) => rNtc = rRef * (uCc - uTh) / uTh
  const rTargetK = p.rRefK * ((p.uCc - uTh) / uTh);
  if (rTargetK <= 0) return null;
  const invT = 1 / NTC_SPEC.t25K + (1 / NTC_SPEC.beta) * Math.log(rTargetK / NTC_SPEC.r25K);
  if (invT <= 0) return null;
  const tempC = 1 / invT - 273.15;
  return Number.isFinite(tempC) ? tempC : null;
}

/**
 * 采样 2D 定量曲线数据
 * - 光控模式以 x = log10(E / 1 lx) ∈ [0, 3] 采样（覆盖 1 ~ 1000 lx 全量程）
 * - 温控模式以 x = T (°C) ∈ [0, 80] 采样
 */
export function sampleCharacteristicCurves(rawParams, steps = 120) {
  const p = normalizeParams(rawParams);
  const count = Math.max(10, Math.floor(steps));
  const resistancePoints = [];
  const voltagePoints = [];

  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    if (p.mode === 'light') {
      const logE = t * 3; // [0, 3] -> [1, 1000] lx
      const E = 10 ** logE;
      const rK = ldrResistanceK(E);
      const { uCtrl } = computeDividerOutput({
        mode: 'light',
        rSensorK: rK,
        rRefK: p.rRefK,
        uCc: p.uCc,
      });
      resistancePoints.push({ x: logE, y: rK });
      voltagePoints.push({ x: logE, y: uCtrl });
    } else {
      const tempC = LIMITS.temperature[0] + t * (LIMITS.temperature[1] - LIMITS.temperature[0]);
      const rK = ntcResistanceK(tempC);
      const { uCtrl } = computeDividerOutput({
        mode: 'temp',
        rSensorK: rK,
        rRefK: p.rRefK,
        uCc: p.uCc,
      });
      resistancePoints.push({ x: tempC, y: rK });
      voltagePoints.push({ x: tempC, y: uCtrl });
    }
  }

  return { resistancePoints, voltagePoints };
}
