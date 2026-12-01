import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  MU_EARTH_KM3_S2,
  MU_EARTH_M3_S2,
  computeHohmannTransfer,
  evaluateOrbitState,
  preBurnDurationSec,
  sampleEnergyCurve,
  sampleVelocityCurve,
  solveKeplerEquation,
  visVivaSpeedKms,
} from './physics.js';

test('典型值验算：r1=6800km -> r2=20400km，半长轴 a=13600km，开普勒第三定律与活力公式', () => {
  const h = computeHohmannTransfer({ r1Km: 6800, r2Km: 20400 });

  assert.equal(h.aKm, 13600);
  assert.ok(Math.abs(h.e - 0.5) < 1e-12, `期望偏心率 e=0.5，实际 ${h.e}`);

  // 验证 T²/a³ = 4π²/(GM)
  const expectedK = (4 * Math.PI * Math.PI) / MU_EARTH_M3_S2;
  assert.ok(Math.abs(h.keplerTheorySi - expectedK) < 1e-24);
  assert.ok(h.keplerRelErr < 1e-12, `T²/a³ 相对误差过大：${h.keplerRelErr}`);

  const t1Ratio = (h.t1Sec ** 2) / ((h.r1Km * 1000) ** 3);
  const t2Ratio = (h.t2Sec ** 2) / ((h.r2Km * 1000) ** 3);
  assert.ok(Math.abs(t1Ratio - expectedK) / expectedK < 1e-12);
  assert.ok(Math.abs(t2Ratio - expectedK) / expectedK < 1e-12);

  // 验证活力公式 v = sqrt(GM*(2/r - 1/a)) 与角动量守恒 r1*vt1 = r2*vt2
  const expectedVt1 = Math.sqrt(MU_EARTH_KM3_S2 * (2 / 6800 - 1 / 13600));
  const expectedVt2 = Math.sqrt(MU_EARTH_KM3_S2 * (2 / 20400 - 1 / 13600));
  assert.ok(Math.abs(h.vt1Kms - expectedVt1) < 1e-12);
  assert.ok(Math.abs(h.vt2Kms - expectedVt2) < 1e-12);
  assert.ok(Math.abs(h.r1Km * h.vt1Kms - h.r2Km * h.vt2Kms) < 1e-9, '近远地点角动量应守恒');
  assert.ok(h.dv1Kms > 0 && h.dv2Kms > 0, '升轨两次点火均为顺向加速');
  assert.ok(h.eps1MjKg < h.epsTransMjKg && h.epsTransMjKg < h.eps2MjKg, '高轨比机械能高于低轨');
});

test('临界情形验算：r2=r1 时偏心率 e=0，转移轨道退化为圆轨道且 Δv1=Δv2=0', () => {
  const h = computeHohmannTransfer({ r1Km: 6800, r2Km: 6800 });

  assert.equal(h.e, 0);
  assert.equal(h.aKm, 6800);
  assert.equal(h.bKm, 6800);
  assert.equal(h.cKm, 0);
  assert.equal(h.dv1Kms, 0);
  assert.equal(h.dv2Kms, 0);
  assert.equal(h.dvTotalKms, 0);
  assert.ok(Math.abs(h.vt1Kms - h.vc1Kms) < 1e-12);
  assert.ok(Math.abs(h.vt2Kms - h.vc2Kms) < 1e-12);
  assert.ok(Math.abs(h.epsTransMjKg - h.eps1MjKg) < 1e-12);
  assert.ok(Math.abs(h.tTransSec - h.t1Sec) < 1e-9);
});

test('开普勒方程求解精度、椭圆机械能守恒与全模式无 NaN 边界校验', () => {
  for (const e of [0, 0.25, 0.5, 0.82]) {
    for (const M of [0, 0.7, Math.PI / 2, Math.PI, 4.9]) {
      const E = solveKeplerEquation(M, e);
      const residual = Math.abs(E - e * Math.sin(E) - M);
      assert.ok(residual < 1e-11, `开普勒方程残差过大: e=${e}, M=${M}, res=${residual}`);
    }
  }

  // 验证霍曼变轨全时序（含点火1前、转移中段、入轨2后）能量守恒与数值有限性
  const h = computeHohmannTransfer(DEFAULT_PARAMS);
  const tPre = preBurnDurationSec(h);
  const sampleTimes = [0, tPre * 0.5, tPre + 10, tPre + h.tHalfTransSec * 0.5, tPre + h.tHalfTransSec + 100];
  for (const t of sampleTimes) {
    const st = evaluateOrbitState(DEFAULT_PARAMS, 'hohmann', t);
    assert.ok(Number.isFinite(st.rKm) && Number.isFinite(st.vKms) && Number.isFinite(st.epsMjKg));
    assert.ok(Number.isFinite(st.xKm) && Number.isFinite(st.yKm) && Number.isFinite(st.gAccMs2));
  }

  // 椭圆阶段机械能恒等于 -GM/(2a)
  const midTransfer = evaluateOrbitState(DEFAULT_PARAMS, 'hohmann', tPre + h.tHalfTransSec * 0.42);
  assert.ok(Math.abs(midTransfer.epsMjKg - h.epsTransMjKg) < 1e-9);

  // 降轨与异常输入边界不产生 NaN
  const deorbit = computeHohmannTransfer({ r1Km: 24000, r2Km: 8000 });
  assert.ok(deorbit.dv1Kms < 0 && deorbit.dv2Kms < 0);
  const clamped = evaluateOrbitState({ r1Km: -100, r2Km: 1e9 }, 'ellipse', -50);
  assert.ok(Number.isFinite(clamped.vKms) && clamped.vKms > 0);
  assert.ok(Number.isFinite(visVivaSpeedKms(6800, 13600)));

  const vel = sampleVelocityCurve(DEFAULT_PARAMS, 36);
  const eng = sampleEnergyCurve(DEFAULT_PARAMS, 36);
  assert.equal(vel.transfer.length, 37);
  assert.equal(eng.epsTransfer.length, 37);
});
