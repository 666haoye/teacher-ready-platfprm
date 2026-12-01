import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  LDR_SPEC,
  NTC_SPEC,
  evaluateControlSystem,
  ldrResistanceK,
  ntcResistanceK,
  sampleCharacteristicCurves,
  solveThresholdEnv,
  stepRelayState,
} from './physics.js';

test('教材典型值验算：光控模式 Rref=10kΩ，光照降至 10lx 时控制电压越过阈值，路灯自动点亮', () => {
  const res = evaluateControlSystem({
    ...DEFAULT_PARAMS,
    mode: 'light',
    rRefK: 10.0,
    illuminance: 10.0,
    uCc: 6.0,
    uPull: 3.6,
    uHyst: 0.5,
  }, false);

  // E = E0 = 10 lx => R_LDR = R0 = 20 kΩ，U_ctrl = 6 * 20 / (10 + 20) = 4.0 V
  assert.ok(Math.abs(res.rSensorK - LDR_SPEC.r0K) < 1e-12, `期望光敏阻值 20kΩ，实际 ${res.rSensorK}`);
  assert.ok(Math.abs(res.uCtrl - 4.0) < 1e-12, `期望控制电压 4.0V，实际 ${res.uCtrl}`);
  assert.ok(res.uCtrl > res.params.uPull, '10lx 时控制电压应高于吸合阈值 3.6V');
  assert.equal(res.engaged, true, '10lx 时继电器应吸合使路灯点亮');
  assert.equal(res.zone, 'engaged');
});

test('临界与极限情形验算：强光 1000lx 可靠熄灭，暗环境 1lx 可靠点亮', () => {
  const bright = evaluateControlSystem({
    ...DEFAULT_PARAMS,
    mode: 'light',
    illuminance: 1000,
  }, true); // 即便从吸合态切入强光，也必须释放熄灭
  const expectedBrightR = LDR_SPEC.r0K * (1000 / LDR_SPEC.e0) ** (-LDR_SPEC.gamma);
  assert.ok(Math.abs(bright.rSensorK - expectedBrightR) < 1e-9);
  assert.ok(bright.rSensorK < 0.5, '1000lx 强光下光敏阻值应极小（<0.5kΩ）');
  assert.ok(bright.uCtrl < bright.params.uRelease, '强光下控制端应低于释放阈值');
  assert.equal(bright.engaged, false, '强光 1000lx 下路灯必须熄灭');
  assert.equal(bright.zone, 'released');

  const dark = evaluateControlSystem({
    ...DEFAULT_PARAMS,
    mode: 'light',
    illuminance: 1,
  }, false);
  const expectedDarkR = LDR_SPEC.r0K * (1 / LDR_SPEC.e0) ** (-LDR_SPEC.gamma);
  assert.ok(Math.abs(dark.rSensorK - expectedDarkR) < 1e-9);
  assert.ok(dark.uCtrl > 5.5 && dark.uCtrl < 6.0, '1lx 暗环境下控制电压应接近电源电压');
  assert.equal(dark.engaged, true, '暗环境 1lx 下继电器应可靠吸合点亮');
});

test('温控 NTC Steinhart-Hart B 模型：25°C 停转，高温 60°C 吸合启动散热风扇', () => {
  const room = evaluateControlSystem({
    ...DEFAULT_PARAMS,
    mode: 'temp',
    temperature: 25,
    rRefK: 10,
    uCc: 6.0,
    uPull: 3.6,
    uHyst: 0.5,
  }, false);

  assert.ok(Math.abs(room.rSensorK - NTC_SPEC.r25K) < 1e-12, '25°C 时 NTC 阻值应等于 R25=10kΩ');
  assert.ok(Math.abs(room.uCtrl - 3.0) < 1e-12, '25°C 分压输出应为 3.0V');
  assert.equal(room.engaged, false, '室温 25°C（3.0V < 3.1V 释放阈值）风扇应停转');

  const hot = evaluateControlSystem({
    ...DEFAULT_PARAMS,
    mode: 'temp',
    temperature: 60,
    rRefK: 10,
  }, false);
  assert.ok(hot.rSensorK < 3.0, '60°C 时 NTC 阻值应显著下降');
  assert.ok(hot.uCtrl > 4.5, '60°C 时控制电压应显著高于吸合阈值');
  assert.equal(hot.engaged, true, '高温 60°C 下风扇应可靠开启');
});

test('滞回防抖特性与反算临界阈值自洽校验', () => {
  // 滞回区 [3.1V, 3.6V] 内，例如 U_ctrl = 3.35V
  const stayOn = stepRelayState(3.35, true, 3.6, 3.1);
  const stayOff = stepRelayState(3.35, false, 3.6, 3.1);
  assert.equal(stayOn.engaged, true);
  assert.equal(stayOn.zone, 'hysteresis');
  assert.equal(stayOff.engaged, false);
  assert.equal(stayOff.zone, 'hysteresis');

  // 反算光控吸合临界照度并代回验算
  const ePull = solveThresholdEnv({ ...DEFAULT_PARAMS, mode: 'light' }, DEFAULT_PARAMS.uPull);
  assert.ok(Number.isFinite(ePull) && ePull > 10 && ePull < 20);
  const checkLight = evaluateControlSystem({ ...DEFAULT_PARAMS, mode: 'light', illuminance: ePull }, false);
  assert.ok(Math.abs(checkLight.uCtrl - DEFAULT_PARAMS.uPull) < 1e-6);

  // 反算温控吸合临界温度并代回验算
  const tPull = solveThresholdEnv({ ...DEFAULT_PARAMS, mode: 'temp' }, DEFAULT_PARAMS.uPull);
  assert.ok(Number.isFinite(tPull) && tPull > 30 && tPull < 40);
  const checkTemp = evaluateControlSystem({ ...DEFAULT_PARAMS, mode: 'temp', temperature: tPull }, false);
  assert.ok(Math.abs(checkTemp.uCtrl - DEFAULT_PARAMS.uPull) < 1e-6);
});

test('异常边界与 2D 曲线采样：绝不产生 NaN 或非有限数', () => {
  const weird = evaluateControlSystem({
    mode: 'unknown',
    illuminance: -50,
    temperature: NaN,
    rRefK: 0,
    uCc: Infinity,
  }, false);
  for (const val of [weird.rSensorK, weird.uCtrl, weird.iDivMa, weird.pDivMw, weird.iCoilMa]) {
    assert.ok(Number.isFinite(val), `物理量出现非有限值：${val}`);
  }
  assert.ok(Number.isFinite(ldrResistanceK(0)));
  assert.ok(Number.isFinite(ntcResistanceK(-999)));

  const curvesLight = sampleCharacteristicCurves({ ...DEFAULT_PARAMS, mode: 'light' }, 60);
  const curvesTemp = sampleCharacteristicCurves({ ...DEFAULT_PARAMS, mode: 'temp' }, 60);
  assert.equal(curvesLight.resistancePoints.length, 61);
  assert.equal(curvesTemp.voltagePoints.length, 61);
  for (const pt of [...curvesLight.voltagePoints, ...curvesTemp.resistancePoints]) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }
});
