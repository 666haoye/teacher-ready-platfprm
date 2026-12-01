import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  evaluateCircuit,
  fitUIPoints,
  maxOutputPower,
  samplePowerVsR,
  sampleTheoreticalUILine,
} from './physics.js';

test('教材典型值精确验算：E=1.50V, r=0.80Ω, R=2.20Ω -> I=0.50A, U=1.10V, P=0.55W', () => {
  const st = evaluateCircuit({
    ...DEFAULT_PARAMS,
    E: 1.5,
    r: 0.8,
    R: 2.2,
    switchClosed: true,
    meterMode: 'ideal',
  });

  assert.ok(Math.abs(st.I - 0.5) < 1e-12, `期望 I=0.50 A，实际 ${st.I}`);
  assert.ok(Math.abs(st.U - 1.1) < 1e-12, `期望 U=1.10 V，实际 ${st.U}`);
  assert.ok(Math.abs(st.P_out - 0.55) < 1e-12, `期望 P=0.55 W，实际 ${st.P_out}`);
  assert.ok(Math.abs(st.P_max - (1.5 * 1.5) / (4 * 0.8)) < 1e-12);
});

test('临界与极限情形验算：断路 R→∞ 时 I=0, U=E；外电阻 R=r 时输出功率达 Pmax=E²/(4r)', () => {
  // 1) 断路情形（开关断开 / R=Infinity）
  const openBySwitch = evaluateCircuit({ E: 1.5, r: 0.8, R: 2.2, switchClosed: false, meterMode: 'ideal' });
  assert.equal(openBySwitch.I, 0);
  assert.ok(Math.abs(openBySwitch.U - 1.5) < 1e-12);
  assert.equal(openBySwitch.P_out, 0);

  const openByInfR = evaluateCircuit({ E: 1.5, r: 0.8, R: Infinity, switchClosed: true, meterMode: 'ideal' });
  assert.equal(openByInfR.I, 0);
  assert.ok(Math.abs(openByInfR.U - 1.5) < 1e-12);
  assert.equal(openByInfR.P_out, 0);

  // 2) R = r 时输出功率达最大值 Pmax = E²/(4r)
  const expectedPmax = maxOutputPower(1.5, 0.8); // 0.703125 W
  const atMatchedLoad = evaluateCircuit({ E: 1.5, r: 0.8, R: 0.8, switchClosed: true, meterMode: 'ideal' });
  assert.ok(Math.abs(atMatchedLoad.P_out - expectedPmax) < 1e-12, `R=r 时应达 Pmax=${expectedPmax}`);

  for (const testR of [0.2, 0.5, 1.2, 2.2, 6.0]) {
    const other = evaluateCircuit({ E: 1.5, r: 0.8, R: testR, switchClosed: true, meterMode: 'ideal' });
    assert.ok(other.P_out < atMatchedLoad.P_out, `R=${testR} 时功率不应超过 R=r 最大功率`);
  }
});

test('最小二乘法拟合 U-I 散点可精确反推电动势 E 与内阻 r', () => {
  const rValues = [8.0, 5.0, 3.2, 2.2, 1.4, 0.8];
  const samples = rValues.map((R) => {
    const st = evaluateCircuit({ E: 1.5, r: 0.8, R, switchClosed: true, meterMode: 'ideal' });
    return { R, I: st.I, U: st.U };
  });

  const fit = fitUIPoints(samples);
  assert.equal(fit.valid, true);
  assert.equal(fit.n, 6);
  assert.ok(Math.abs(fit.E_est - 1.5) < 1e-10, `拟合 E 应为 1.50 V，实际 ${fit.E_est}`);
  assert.ok(Math.abs(fit.r_est - 0.8) < 1e-10, `拟合 r 应为 0.80 Ω，实际 ${fit.r_est}`);
  assert.ok(fit.r2 > 0.999999);
});

test('电压表分流系统误差模式与无 NaN 边界防护', () => {
  const rValues = [6.0, 3.0, 1.8, 1.0, 0.5];
  const samples = rValues.map((R) => {
    const st = evaluateCircuit({ E: 1.5, r: 0.8, R, Rv: 20.0, switchClosed: true, meterMode: 'voltmeter_shunt' });
    return { R, I: st.I, U: st.U };
  });
  const fit = fitUIPoints(samples);
  assert.equal(fit.valid, true);
  assert.ok(fit.E_est < 1.5, '计入电压表分流时测量电动势应系统性偏小');
  assert.ok(fit.r_est < 0.8, '计入电压表分流时测量内阻应系统性偏小');

  // 退化/空数据不产生 NaN
  const emptyFit = fitUIPoints([]);
  assert.equal(emptyFit.valid, false);
  assert.ok(Number.isFinite(emptyFit.E_est) && Number.isFinite(emptyFit.r_est));

  const singleFit = fitUIPoints([{ I: 0.5, U: 1.1 }]);
  assert.equal(singleFit.valid, false);
  assert.ok(Number.isFinite(singleFit.slope) && Number.isFinite(singleFit.intercept));

  const line = sampleTheoreticalUILine(DEFAULT_PARAMS, false);
  const powerCurve = samplePowerVsR(DEFAULT_PARAMS, 10, 40);
  assert.equal(line.length, 2);
  assert.ok(powerCurve.every((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y)));
});
