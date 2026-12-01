import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  buildControlVariableAnalysis,
  evaluateAmpereEquilibrium,
  sampleEquilibriumCurve,
  stepPendulumState,
} from './physics.js';

test('典型值验算：B=0.4T, I=2.5A, L=0.1m, θ=90°, m=0.02kg -> F=0.10N, tanα=0.5102', () => {
  const res = evaluateAmpereEquilibrium({
    B: 0.4,
    I: 2.5,
    L: 0.1,
    thetaDeg: 90,
    mass: 0.02,
    currentDir: 1,
    magnetPolarity: 1,
    powerOn: true,
  });

  assert.ok(Math.abs(res.forceMag - 0.10) < 1e-12, `期望 F=0.10N，实际 ${res.forceMag}`);
  const expectedTan = 0.10 / (0.02 * 9.8);
  assert.ok(Math.abs(res.tanAlpha - expectedTan) < 1e-12, `期望 tanα=${expectedTan}，实际 ${res.tanAlpha}`);
  assert.ok(Math.abs(res.tanAlpha - 0.5102) < 1e-4, `期望 tanα≈0.5102，实际 ${res.tanAlpha}`);
  const expectedAlphaDeg = (Math.atan(expectedTan) * 180) / Math.PI;
  assert.ok(Math.abs(res.alphaDeg - expectedAlphaDeg) < 1e-9);
  assert.equal(res.directionSign, 1);
});

test('临界/极限情形：θ=0°（平行磁场）或 I=0 时 F=0 且导体棒竖直静止 α=0°', () => {
  const parallel = evaluateAmpereEquilibrium({ ...DEFAULT_PARAMS, thetaDeg: 0 });
  assert.ok(Math.abs(parallel.forceMag) < 1e-12);
  assert.equal(parallel.alphaDeg, 0);
  assert.equal(parallel.tanAlpha, 0);

  const zeroCurrent = evaluateAmpereEquilibrium({ ...DEFAULT_PARAMS, I: 0 });
  assert.equal(zeroCurrent.forceMag, 0);
  assert.equal(zeroCurrent.alphaDeg, 0);

  const switchOff = evaluateAmpereEquilibrium({ ...DEFAULT_PARAMS, powerOn: false });
  assert.equal(switchOff.forceMag, 0);
  assert.equal(switchOff.alphaDeg, 0);
});

test('左手定则方向反转及控制变量拟合精度（绝不产生 NaN）', () => {
  const revCurrent = evaluateAmpereEquilibrium({ ...DEFAULT_PARAMS, currentDir: -1, magnetPolarity: 1 });
  assert.equal(revCurrent.directionSign, -1);
  assert.ok(revCurrent.signedAlphaDeg < 0);

  const bothFlipped = evaluateAmpereEquilibrium({ ...DEFAULT_PARAMS, currentDir: -1, magnetPolarity: -1 });
  assert.equal(bothFlipped.directionSign, 1);
  assert.ok(bothFlipped.signedAlphaDeg > 0);

  // 控制变量法 F-I 拟合斜率应精确等于 B * L * sinθ
  const analysisI = buildControlVariableAnalysis(DEFAULT_PARAMS, 'I');
  assert.equal(analysisI.regression.valid, true);
  assert.ok(Math.abs(analysisI.regression.slope - 0.4 * 0.1) < 1e-9);
  assert.ok(Math.abs(analysisI.regression.r2 - 1) < 1e-9);

  // 单摆演化与平衡曲线无 NaN
  let pend = { angle: 0, omega: 0 };
  for (let i = 0; i < 120; i += 1) {
    pend = stepPendulumState(pend, revCurrent.signedAlphaRad, 0.02);
    assert.ok(Number.isFinite(pend.angle) && Number.isFinite(pend.omega));
  }
  assert.ok(Math.abs(pend.angle - revCurrent.signedAlphaRad) < 0.02);

  const curve = sampleEquilibriumCurve(0.02, 0.2, 20);
  assert.equal(curve.length, 21);
  assert.ok(curve.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)));
});
