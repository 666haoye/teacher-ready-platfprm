import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  evaluateDeflection,
  evaluateParticleAtTime,
  sampleRelationCurve,
  sampleTrajectory,
} from './physics.js';

test('教材典型值验算：U1=1000V, L=0.1m, d=0.02m, U2=60V 正常射出与 U2=200V 打板判定', () => {
  // 情形 A：U2 = 60V -> y = 60 * 0.1^2 / (4 * 1000 * 0.02) = 0.0075 m (< d/2 = 0.01 m)
  const normal = evaluateDeflection({
    U1: 1000,
    U2: 60,
    L: 0.1,
    d: 0.02,
    Lscreen: 0.15,
    species: 'electron',
  });
  assert.equal(normal.hitPlate, false, 'U2=60V 时不应击中极板');
  assert.ok(Math.abs(normal.yIdeal - 0.0075) < 1e-12, `期望 y=0.0075m，实际 ${normal.yIdeal}`);
  assert.ok(Math.abs(normal.yExit - 0.0075) < 1e-12);

  // tanθ = U2 * L / (2 * U1 * d) = 6 / 40 = 0.15
  assert.ok(Math.abs(normal.tanTheta - 0.15) < 1e-12, `期望 tanθ=0.15，实际 ${normal.tanTheta}`);

  // 速度反向延长线必过极板中点 L/2 = 0.05 m
  assert.equal(normal.hasTangentIntercept, true);
  assert.ok(Math.abs(normal.tangentXIntercept - 0.05) < 1e-12, `反向延长线交点应为 0.05m，实际 ${normal.tangentXIntercept}`);

  // 荧光屏落点 Y = y + Lscreen * tanθ = 0.0075 + 0.15 * 0.15 = 0.030 m
  assert.ok(Math.abs(normal.yScreen - 0.03) < 1e-12, `期望屏落点 0.03m，实际 ${normal.yScreen}`);

  // 情形 B：U2 = 200V -> y_ideal = 200 * 0.1^2 / (4 * 1000 * 0.02) = 0.025 m (>= d/2 = 0.01 m) 碰板
  const hit = evaluateDeflection({
    U1: 1000,
    U2: 200,
    L: 0.1,
    d: 0.02,
    Lscreen: 0.15,
    species: 'electron',
  });
  assert.ok(Math.abs(hit.yIdeal - 0.025) < 1e-12, `期望理想偏移 0.025m，实际 ${hit.yIdeal}`);
  assert.equal(hit.hitPlate, true, 'U2=200V 时 |y| >= d/2，应判定击中极板');
  assert.equal(hit.hitDirection, 'upper');
  assert.ok(Math.abs(hit.yExit - 0.01) < 1e-12, '击中极板处竖直位置应等于 d/2 = 0.01m');
  assert.ok(hit.xExit > 0 && hit.xExit < 0.1, `击中极板水平位置应在 (0, L) 内，实际 ${hit.xExit}`);
  assert.equal(hit.yScreen, null, '击中极板后不应到达荧光屏');
});

test('临界与极限情形验算：U2=0 匀速直线穿出，以及 y = d/2 擦边击中判定', () => {
  // 极限 1：偏转电压 U2 = 0 时粒子匀速直线穿出，y=0, θ=0
  const zeroDeflect = evaluateDeflection({
    ...DEFAULT_PARAMS,
    U1: 1000,
    U2: 0,
    L: 0.1,
    d: 0.02,
    Lscreen: 0.15,
  });
  assert.equal(zeroDeflect.hitPlate, false);
  assert.equal(zeroDeflect.yIdeal, 0);
  assert.equal(zeroDeflect.yExit, 0);
  assert.equal(zeroDeflect.tanTheta, 0);
  assert.equal(zeroDeflect.thetaDeg, 0);
  assert.equal(zeroDeflect.yScreen, 0);
  assert.equal(zeroDeflect.hasTangentIntercept, false);

  // 极限 2：刚好 y = d/2 的临界电压 U2 = 80V (80*0.01 / 80 = 0.01 = d/2) -> 判定击中极板
  const grazing = evaluateDeflection({
    U1: 1000,
    U2: 80,
    L: 0.1,
    d: 0.02,
  });
  assert.ok(Math.abs(grazing.yIdeal - 0.01) < 1e-12);
  assert.equal(grazing.hitPlate, true, 'y >= d/2 临界点必须判定击中极板');
});

test('规律与数值鲁棒性验证：不同比荷粒子的偏转位移大小相等且轨迹采样无 NaN', () => {
  const eRes = evaluateDeflection({ U1: 1000, U2: 60, L: 0.1, d: 0.02, species: 'electron' });
  const ionRes = evaluateDeflection({ U1: 1000, U2: 60, L: 0.1, d: 0.02, species: 'heavy_anion' });
  const pRes = evaluateDeflection({ U1: 1000, U2: 60, L: 0.1, d: 0.02, species: 'proton' });

  // 电子与重负离子质量相差 25 倍，但经同一 U1 加速后进入同一偏转场，偏转位移和角度完全相同，仅飞行时间不同
  assert.ok(Math.abs(eRes.yExit - ionRes.yExit) < 1e-12);
  assert.ok(Math.abs(eRes.tanTheta - ionRes.tanTheta) < 1e-12);
  assert.ok(ionRes.tInPlate > eRes.tInPlate * 4.9, '重离子飞行时间应显著更长');

  // 质子带正电，偏转方向相反，绝对偏转距离完全一致
  assert.ok(Math.abs(Math.abs(pRes.yExit) - Math.abs(eRes.yExit)) < 1e-12);
  assert.ok(pRes.yExit < 0 && eRes.yExit > 0);

  // 轨迹采样与时间插值不能产生 NaN
  const traj = sampleTrajectory(eRes, 24);
  for (const pt of [...traj.accPoints, ...traj.platePoints, ...traj.driftPoints, ...traj.extensionPoints]) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y));
  }
  const midState = evaluateParticleAtTime(eRes, eRes.tTotal * 0.5);
  assert.ok(Number.isFinite(midState.x) && Number.isFinite(midState.y));

  const rel = sampleRelationCurve(DEFAULT_PARAMS, 'u1', 20);
  assert.ok(rel.points.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)));
});
