import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  countRemainingInSample,
  createSeededRng,
  decayConstant,
  evaluateDecayAt,
  evaluateRayDeflection,
  evaluateShieldTransmission,
  fitExponentialDecay,
  generateDecaySample,
  sampleRayTrajectory,
  theoreticalRemaining,
} from './physics.js';

test('教材典型值精确验算：N0=1000, T=4s -> t=8s 时 N=250, t=12s 时 N=125', () => {
  const n8 = theoreticalRemaining(1000, 4, 8);
  const n12 = theoreticalRemaining(1000, 4, 12);
  assert.equal(n8, 250);
  assert.equal(n12, 125);

  const st8 = evaluateDecayAt(1000, 4, 8);
  assert.ok(Math.abs(st8.lambda - Math.LN2 / 4) < 1e-12);
  assert.equal(st8.halfLifeElapsed, 2);
  assert.equal(st8.decayedN, 750);
  assert.equal(st8.remainingRatio, 0.25);
});

test('临界与极限情形：t=0 剩余 100%，t=T 剩余 50%，γ 射线偏转角严格为 0', () => {
  const atZero = evaluateDecayAt(DEFAULT_PARAMS.N0, DEFAULT_PARAMS.halfLife, 0);
  assert.equal(atZero.theoreticalN, 1000);
  assert.equal(atZero.remainingRatio, 1);

  const atOneHalfLife = evaluateDecayAt(DEFAULT_PARAMS.N0, DEFAULT_PARAMS.halfLife, DEFAULT_PARAMS.halfLife);
  assert.equal(atOneHalfLife.theoreticalN, 500);
  assert.equal(atOneHalfLife.remainingRatio, 0.5);

  for (const B of [0, 0.3, 0.6, 1.2, 2.0]) {
    const gamma = evaluateRayDeflection('gamma', B, 4.2);
    assert.equal(gamma.deflectionDeg, 0, `B=${B}T 时 γ 射线偏转角应严格为 0`);
    assert.equal(gamma.curvature, 0);
    const traj = sampleRayTrajectory('gamma', B, 1.0);
    assert.equal(traj.endPoint.z, 0);
  }
});

test('磁偏转与屏蔽规律：α 与 β 偏转反向且 |θ_β| > |θ_α|，薄纸挡 α、铝板挡 β、铅板削弱 γ', () => {
  const alpha = evaluateRayDeflection('alpha', 0.6, 3.9);
  const beta = evaluateRayDeflection('beta', 0.6, 3.9);
  assert.ok(alpha.deflectionDeg > 0, 'α 粒子带正电向 +z 偏转');
  assert.ok(beta.deflectionDeg < 0, 'β 粒子带负电向 -z 偏转');
  assert.ok(Math.abs(beta.deflectionDeg) > Math.abs(alpha.deflectionDeg) * 3, 'β 偏转幅度远大于 α');

  const bZeroAlpha = evaluateRayDeflection('alpha', 0, 3.9);
  assert.equal(bZeroAlpha.deflectionDeg, 0);

  const paper = evaluateShieldTransmission('paper', 0.1);
  assert.equal(paper.alpha, 0, '薄纸应完全阻挡 α 射线');
  assert.ok(paper.beta > 0.85 && paper.gamma > 0.99);

  const alu5 = evaluateShieldTransmission('aluminum', 5.5);
  assert.equal(alu5.alpha, 0);
  assert.equal(alu5.beta, 0, '5.5mm 铝板应挡住 β 射线');
  assert.ok(alu5.gamma > 0.85, '铝板对 γ 射线穿透影响较小');

  const lead20 = evaluateShieldTransmission('lead', 20);
  assert.equal(lead20.alpha, 0);
  assert.equal(lead20.beta, 0);
  assert.ok(lead20.gamma < 0.25 && lead20.gamma > 0.05, '20mm 铅板应显著削弱 γ 射线');
});

test('大样本统计规律收敛性：N0=2000 模拟采样与指数拟合半衰期逼近设定 T=4s，且绝无 NaN', () => {
  const rng = createSeededRng(202605);
  const sample = generateDecaySample(2000, 4.0, rng);
  const pts = [];
  for (let t = 0; t <= 16; t += 0.5) {
    const res = countRemainingInSample(sample, t);
    pts.push({ x: t, y: res.remaining });
    assert.ok(Number.isFinite(res.remaining));
  }

  const at8 = countRemainingInSample(sample, 8);
  assert.ok(Math.abs(at8.ratio - 0.25) < 0.04, `2T 时刻大样本比例应接近 0.25，实际 ${at8.ratio}`);

  const fit = fitExponentialDecay(pts);
  assert.equal(fit.valid, true);
  assert.ok(Math.abs(fit.fittedHalfLife - 4.0) < 0.25, `拟合半衰期应接近 4.0s，实际 ${fit.fittedHalfLife}`);
  assert.ok(fit.r2 > 0.98, `指数拟合决定系数 R² 应接近 1，实际 ${fit.r2}`);
  assert.ok(Number.isFinite(decayConstant(0)));
});
