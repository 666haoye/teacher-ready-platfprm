import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  estimateFromArea,
  evaluateRC,
  peakCurrentMa,
  sampleTheoreticalCurve,
  timeConstant,
} from './physics.js';

test('典型值验算：U0=6V, R=2kΩ, C=1000μF -> τ=2s, I0=3mA, t=τ 处精度校验', () => {
  const tau = timeConstant(DEFAULT_PARAMS);
  assert.ok(Math.abs(tau - 2.0) < 1e-12, `期望 τ=2.0s，实际 ${tau}`);
  assert.ok(Math.abs(peakCurrentMa(DEFAULT_PARAMS) - 3.0) < 1e-12);

  const atTau = evaluateRC(DEFAULT_PARAMS, 'charge', 0, tau);
  const expectedI = 3.0 * Math.exp(-1);
  const expectedU = 6.0 * (1 - Math.exp(-1));
  const expectedQ = 1000e-6 * expectedU * 1000; // mC

  assert.ok(Math.abs(atTau.iMa - expectedI) < 1e-9);
  assert.ok(Math.abs(atTau.uC - expectedU) < 1e-9);
  assert.ok(Math.abs(atTau.qMc - expectedQ) < 1e-9);
});

test('放电阶段电流方向与充电相反，且能量逐步释放', () => {
  const start = evaluateRC(DEFAULT_PARAMS, 'discharge', 6.0, 0);
  assert.ok(Math.abs(start.iMa - (-3.0)) < 1e-12, '放电初电流应为 -3mA');
  assert.ok(Math.abs(start.uC - 6.0) < 1e-12);

  const atTau = evaluateRC(DEFAULT_PARAMS, 'discharge', 6.0, 2.0);
  assert.ok(atTau.iMa < 0 && Math.abs(atTau.iMa - (-3.0 * Math.exp(-1))) < 1e-9);
  assert.ok(Math.abs(atTau.uC - 6.0 * Math.exp(-1)) < 1e-9);
});

test('极限情形：t=0 与 t=10τ 收敛性及 i-t 面积反推电容 C', () => {
  const t0 = evaluateRC(DEFAULT_PARAMS, 'charge', 0, 0);
  assert.equal(t0.uC, 0);
  assert.ok(Math.abs(t0.iMa - 3.0) < 1e-12);

  const tInf = evaluateRC(DEFAULT_PARAMS, 'charge', 0, 20); // 10τ
  assert.ok(Math.abs(tInf.uC - 6.0) < 5e-4);
  assert.ok(Math.abs(tInf.iMa) < 2e-4);

  const { iPoints } = sampleTheoreticalCurve(DEFAULT_PARAMS, 'charge', 0, 20, 400);
  const est = estimateFromArea(iPoints, tInf.uC);
  assert.ok(Number.isFinite(est.estimatedCu));
  const relErr = Math.abs(est.estimatedCu - DEFAULT_PARAMS.Cu) / DEFAULT_PARAMS.Cu;
  assert.ok(relErr < 0.005, `积分估算电容相对误差过大：${(relErr * 100).toFixed(3)}%`);
});
