/**
 * 多普勒效应（人教版选择性必修第一册 · 3.5 多普勒效应）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 波源以 v_s 匀速运动、波速为 v 时：
 *   前方（接近方向）波长 λ' = (v − v_s)/f   —— 波前被挤压
 *   后方（远离方向）波长 λ' = (v + v_s)/f   —— 波前被拉伸
 *   观察者接收频率 f' = f·v/(v ∓ v_s)（接近取负号，远离取正号）
 * 频率变化只取决于相对运动，与波源频率本身无关。
 */

/** 观察者接收到的频率（Hz） */
export function observedFrequency({ emitFrequency, waveSpeed, sourceSpeed, approaching }) {
  const relative = approaching ? waveSpeed - sourceSpeed : waveSpeed + sourceSpeed;
  return (emitFrequency * waveSpeed) / Math.max(relative, 1e-6);
}

/** 观察者测得的波长（m） */
export function observedWavelength({ emitFrequency, waveSpeed, sourceSpeed, approaching }) {
  return (approaching ? waveSpeed - sourceSpeed : waveSpeed + sourceSpeed) / emitFrequency;
}

/** 马赫数 v_s/v（>1 时波源超过自身波前） */
export function machNumber({ sourceSpeed, waveSpeed }) {
  return sourceSpeed / waveSpeed;
}

export const OBSERVER_A = 4;    // 前方观察者（x = +4 m）
export const OBSERVER_B = -4;   // 后方观察者（x = −4 m）
export const SOURCE_START = -8;
export const HALF_SPAN = 8;

export function createDopplerState() {
  return { t: 0, sourceX: SOURCE_START, emitted: [], emitCount: 0, lastEmit: null, finished: false };
}

/** 推进 dt 秒：波源匀速前进，每 1/f 秒发出一个波前 */
export function stepDoppler(state, params, dt) {
  if (state.finished) return state;
  const { sourceSpeed, waveSpeed, emitFrequency } = params;
  const period = 1 / emitFrequency;
  state.t += dt;
  state.sourceX = SOURCE_START + sourceSpeed * state.t;

  // 每 1/f 秒发射一个波前（留 1e-9 容差避免整周期边界重复发射）
  while (state.t - state.emitCount * period > 1e-9) {
    const tEmit = state.emitCount * period;
    const wavefront = { x: SOURCE_START + sourceSpeed * tEmit, t: tEmit };
    state.emitted.push(wavefront);
    state.lastEmit = wavefront;
    state.emitCount += 1;
  }

  // 清理跑出场景的波前
  const maxRadius = 2 * HALF_SPAN + 4;
  while (state.emitted.length && (state.t - state.emitted[0].t) * waveSpeed > maxRadius) {
    state.emitted.shift();
  }

  if (state.sourceX > HALF_SPAN + 2) state.finished = true;
  return state;
}

/** 两个观察者当前接收到的频率（Hz） */
export function observerFrequencies(state, params) {
  const { emitFrequency, waveSpeed, sourceSpeed } = params;
  return {
    ahead: observedFrequency({ emitFrequency, waveSpeed, sourceSpeed, approaching: state.sourceX < OBSERVER_A }),
    behind: observedFrequency({ emitFrequency, waveSpeed, sourceSpeed, approaching: state.sourceX < OBSERVER_B }),
  };
}
