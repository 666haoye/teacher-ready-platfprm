import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PARAMS,
  GAMMA,
  R_GAS,
  evaluateProcess,
  sampleProcessTrajectory,
} from './physics.js';

test('教材典型值验算：1mol 单原子理想气体从 300K 等压膨胀至体积加倍（600K）', () => {
  const params = { ...DEFAULT_PARAMS, n: 1.0, T0: 300, V0: 12.0, volRatio: 2.0 };
  const fin = evaluateProcess('isobaric', params, 1.0);

  assert.ok(Math.abs(fin.T - 600) < 1e-9, `末态温度应为 600K，实际 ${fin.T}`);
  assert.ok(Math.abs(fin.V - 24.0) < 1e-9, `末态体积应加倍至 24L，实际 ${fin.V}`);

  // 严格核对教材典型值：W=-2494.3J, ΔU=+3741.5J, Q=+6235.8J
  assert.ok(Math.abs(fin.W - (-2494.3)) < 0.1, `做功应约为 -2494.3 J，实际 ${fin.W.toFixed(3)}`);
  assert.ok(Math.abs(fin.dU - 3741.5) < 0.1, `内能变化应约为 +3741.5 J，实际 ${fin.dU.toFixed(3)}`);
  assert.ok(Math.abs(fin.Q - 6235.8) < 0.1, `吸热量应约为 +6235.8 J，实际 ${fin.Q.toFixed(3)}`);
  assert.ok(fin.balanceError < 1e-9, `热力学第一定律能量账本误差过大：${fin.balanceError}`);

  // 数值积分 -∫PdV 算功应与解析功一致
  const traj = sampleProcessTrajectory('isobaric', params, 1.0, 200);
  assert.ok(Math.abs(traj.integralWorkJ - fin.W) < 0.5, `P-V 积分算功误差过大`);
});

test('临界与边界情形：等容过程 ΔV=0 时 W=0, ΔU=Q；绝热过程 Q=0 时 ΔU=W', () => {
  // 1) 等容升温：ΔV=0 => W=0，ΔU=Q
  const isochoric = evaluateProcess('isochoric', { ...DEFAULT_PARAMS, tempRatio: 1.6 }, 1.0);
  assert.equal(isochoric.V, DEFAULT_PARAMS.V0);
  assert.equal(isochoric.W, 0);
  assert.ok(Math.abs(isochoric.dU - isochoric.Q) < 1e-9);
  assert.equal(isochoric.locked, true);

  // 2) 绝热膨胀：Q=0 => ΔU=W < 0，且 P V^γ 守恒
  const initAdia = evaluateProcess('adiabatic', DEFAULT_PARAMS, 0);
  const finAdia = evaluateProcess('adiabatic', DEFAULT_PARAMS, 1.0);
  assert.equal(finAdia.Q, 0);
  assert.equal(finAdia.wall, 'adiabatic');
  assert.ok(finAdia.W < 0 && Math.abs(finAdia.dU - finAdia.W) < 1e-9);
  const pvGamma0 = initAdia.P * (initAdia.V ** GAMMA);
  const pvGamma1 = finAdia.P * (finAdia.V ** GAMMA);
  assert.ok(Math.abs(pvGamma0 - pvGamma1) < 1e-6, '绝热过程 P V^γ 必须守恒');

  // 3) 极限零变化（volRatio = 1）：W = 0, ΔU = 0, Q = 0
  const noChange = evaluateProcess('isothermal', { ...DEFAULT_PARAMS, volRatio: 1.0 }, 1.0);
  assert.ok(Math.abs(noChange.W) < 1e-12 && Math.abs(noChange.Q) < 1e-12 && Math.abs(noChange.dU) < 1e-12);
});

test('闭合循环验算：完整卡诺循环与矩形循环结束后 ΔU=0 且 Q_net = -W_net', () => {
  for (const cycleMode of ['cycle_carnot', 'cycle_rect']) {
    const start = evaluateProcess(cycleMode, DEFAULT_PARAMS, 0);
    const end = evaluateProcess(cycleMode, DEFAULT_PARAMS, 1.0);

    // 回到初态 (P, V, T)
    assert.ok(Math.abs(end.P - start.P) < 1e-6, `${cycleMode} 末态压强应回到初态`);
    assert.ok(Math.abs(end.V - start.V) < 1e-6, `${cycleMode} 末态体积应回到初态`);
    assert.ok(Math.abs(end.T - start.T) < 1e-6, `${cycleMode} 末态温度应回到初态`);

    // 完整循环 ΔU = 0，总吸热等于对外净功
    assert.ok(Math.abs(end.dU) < 1e-6, `${cycleMode} 闭合循环 ΔU 必须为 0，实际 ${end.dU}`);
    assert.ok(Math.abs(end.Q + end.W) < 1e-6, `${cycleMode} 闭合循环必须满足 Q + W = 0`);
    assert.ok(end.W < 0, `${cycleMode} 顺时针循环净功应为对外做功 (W < 0)`);

    // 数值积分闭合 P-V 面积核对净功
    const traj = sampleProcessTrajectory(cycleMode, DEFAULT_PARAMS, 1.0, 400);
    const relErr = Math.abs(traj.integralWorkJ - end.W) / Math.abs(end.W);
    assert.ok(relErr < 0.01, `${cycleMode} 闭合 P-V 积分算功相对误差过大：${(relErr * 100).toFixed(2)}%`);
  }

  // 卡诺效率公式验证 η = 1 - TL/TH = |W_net| / Q_in
  const carnotEnd = evaluateProcess('cycle_carnot', DEFAULT_PARAMS, 1.0);
  const actualEff = Math.abs(carnotEnd.W) / carnotEnd.qIn;
  assert.ok(Math.abs(actualEff - carnotEnd.efficiency) < 1e-6, `卡诺效率不匹配`);
  assert.ok(R_GAS > 8.314 && R_GAS < 8.315);
});
