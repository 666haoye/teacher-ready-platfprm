import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  computeCyclotronMetrics,
  evaluateParticleState,
  sampleIsotopeComparison,
  sampleTrajectory,
} from './physics.js';

test('教材典型值精确验算：质子 q/m=9.58e7 C/kg, v=2e6 m/s, B=0.2T -> R=0.1044m, T=3.279e-7 s', () => {
  const m = computeCyclotronMetrics(DEFAULT_PARAMS);

  // 精确公式值：R = 2e6 / (9.58e7 * 0.2) = 0.1043841336... m ≈ 0.1044 m
  assert.ok(Math.abs(m.radius - 0.10438413361169102) < 1e-12);
  assert.equal(m.radius.toFixed(4), '0.1044');

  // T = 2π / (9.58e7 * 0.2) = 3.27932427...e-7 s ≈ 3.279e-7 s
  const expectedT = (2 * Math.PI) / (9.58e7 * 0.2);
  assert.ok(Math.abs(m.period - expectedT) < 1e-18);
  assert.equal((m.period * 1e7).toFixed(3), '3.279');

  // 质谱仪照相底片落点距离 2R = 0.2088 m
  assert.ok(Math.abs(m.filmDistance - 2 * m.radius) < 1e-12);
});

test('临界/极限情形：速度 v 增大 2 倍时轨道半径 R 增大 2 倍，但周期 T 与 v 无关保持恒定', () => {
  const m1 = computeCyclotronMetrics({ ...DEFAULT_PARAMS, v_1e6: 2.0 });
  const m2 = computeCyclotronMetrics({ ...DEFAULT_PARAMS, v_1e6: 4.0 });

  assert.ok(Math.abs(m2.radius / m1.radius - 2.0) < 1e-12, `半径比应为 2，实际为 ${m2.radius / m1.radius}`);
  assert.equal(m2.period, m1.period, '周期 T 必须与速度 v 无关保持严格恒定');
  assert.equal(m2.omega, m1.omega, '角速度 ω 必须与速度 v 无关保持严格恒定');

  // 动力学运动验证：在 t = T/2 时两者都恰好转过 π 到达底片 (y = 0, x = 2R)
  const st1 = evaluateParticleState({ ...DEFAULT_PARAMS, fieldMode: 'full', v_1e6: 2.0 }, m1.tHalf);
  const st2 = evaluateParticleState({ ...DEFAULT_PARAMS, fieldMode: 'full', v_1e6: 4.0 }, m2.tHalf);
  assert.ok(Math.abs(st1.y) < 1e-12);
  assert.ok(Math.abs(st2.y) < 1e-12);
  assert.ok(Math.abs(st2.x / st1.x - 2.0) < 1e-12);
});

test('有界磁场偏转角与临界打回判定：R > d 时 sinθ = d/R，R <= d 时转过 180° 从入射边界射出', () => {
  // 默认质子 R ≈ 0.10438 m；取 d = 0.05219... m (略小于 R)，偏转角接近 30°
  const mBase = computeCyclotronMetrics(DEFAULT_PARAMS);
  const dHalfR = mBase.radius * 0.5;
  const mPass = computeCyclotronMetrics({ ...DEFAULT_PARAMS, fieldMode: 'bounded', d: dHalfR });
  assert.equal(mPass.exitsFarBoundary, true);
  assert.ok(Math.abs(mPass.deflectionAngleDeg - 30.0) < 1e-6);
  assert.ok(Math.abs(mPass.timeInBoundedField - mBase.period / 12) < 1e-15);

  // 当 d >= R（例如 d = 0.20 m > 0.1044 m）时，粒子无法穿出上边界，转过 180° 从下边界射出
  const mReflect = computeCyclotronMetrics({ ...DEFAULT_PARAMS, fieldMode: 'bounded', d: 0.20 });
  assert.equal(mReflect.exitsFarBoundary, false);
  assert.ok(Math.abs(mReflect.deflectionAngleRad - Math.PI) < 1e-12);
  assert.ok(Math.abs(mReflect.timeInBoundedField - mReflect.period * 0.5) < 1e-15);
  assert.ok(Math.abs(mReflect.exitY) < 1e-12);
});

test('质谱仪不同比荷同位素分离与异常输入安全兜底（零 NaN）', () => {
  const isotopes = sampleIsotopeComparison(DEFAULT_PARAMS);
  assert.equal(isotopes.length, 3);
  const [p, d, t] = isotopes;
  // 质子:氘核:氚核 质量比约 1:2:3，相同 v, B 下落点距离之比约为 1:2:3
  assert.ok(Math.abs(d.metrics.filmDistance / p.metrics.filmDistance - 2.0) < 1e-6);
  assert.ok(t.metrics.filmDistance > d.metrics.filmDistance);

  // 异常与极值输入（0、负数、NaN）不得产生任何 NaN
  const extreme = computeCyclotronMetrics({
    qOverM_1e7: NaN,
    v_1e6: -100,
    B: 0,
    d: 0,
    qSign: -1,
    bDir: 1,
    fieldMode: 'bounded',
  });
  for (const key of ['radius', 'period', 'omega', 'deflectionAngleRad', 'timeInBoundedField', 'filmDistance']) {
    assert.ok(Number.isFinite(extreme[key]), `指标 ${key} 出现非有限值：${extreme[key]}`);
  }
  const traj = sampleTrajectory({ ...DEFAULT_PARAMS, B: 0, v_1e6: NaN }, 16);
  assert.ok(traj.arcPoints.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)));
});
