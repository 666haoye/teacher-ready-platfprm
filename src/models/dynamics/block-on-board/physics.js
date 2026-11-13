/**
 * 滑块—木板模型（板块模型）物理内核（纯函数，不依赖 Three.js 与 DOM，可直接单测）。
 *
 * 教材定位：人教版必修一 第四章「牛顿运动定律的应用」中的经典多物体问题。
 *
 * 场景：滑块以初速度 v₀ 从木板左端滑上静止的长木板，板放在水平地面上。
 *   · 相对滑动阶段：块受板给的反向滑动摩擦 f = μmg，板受大小相等、方向相反的摩擦
 *     a块 = −μg，  a板 = (f − f地)/M
 *   · 共速阶段：两者速度相等后靠静摩擦保持相对静止（需 |a| ≤ μg），
 *     整体只受地面摩擦减速 a = −min(μg地, μg)
 *   · 相对位移 Δs = s块 − s板，正是摩擦生热 Q = f·Δs 里的那段相对滑动路程
 *
 * 关键结论（课堂上要能看出）：
 *   1. 共速时刻由 |v块 − v板| 归零决定，与木板是否受地面摩擦无关；
 *   2. 地面光滑时共速速度 = m·v₀/(m+M)，动量守恒；
 *   3. 动能损失 ΔEk 恰好等于摩擦生热 f·Δs。
 *
 * 符号约定：x 轴水平向右为正，木板左端坐标记作 xBoard，长度为 BOARD_LENGTH。
 */

export const BOARD_LENGTH = 3.6;      // 木板长度（m）
export const BLOCK_START = 0.45;      // 滑块中心相对木板左端的初始位置
export const BLOCK_HALF_WIDTH = 0.18; // 滑块半宽，用于判定滑出木板
export const EXIT_X = 5.4;            // 木板左端越过此位置即视为移出演示区

const EPS = 1e-9;

/** 建立初始状态：滑块在木板左端以 initialSpeed 向右滑上静止木板 */
export function createBlockBoard(parameters) {
  const moving = Math.abs(parameters.initialSpeed) > EPS;
  const state = {
    t: 0,
    xBlock: BLOCK_START,
    xBoard: 0,
    vBlock: parameters.initialSpeed,
    vBoard: 0,
    aBlock: 0,
    aBoard: 0,
    friction: 0,        // 块板之间的摩擦力大小
    groundForce: 0,     // 地面对木板的摩擦力大小
    slip: 0,            // 累计相对滑动路程 Δs（= 划痕长度）
    heat: 0,            // 摩擦生热 Q = f·Δs
    phase: moving ? 'sliding' : 'stopped',  // sliding | common | stopped | fallen | exit
    commonSpeed: null,
    commonTime: null,
  };
  // t=0 就把受力补齐，渲染层首帧不需要等到第一次 step 才有箭头
  const forces = forcesOn(state, parameters);
  state.aBlock = forces.aBlock;
  state.aBoard = forces.aBoard;
  state.friction = forces.friction;
  state.groundForce = forces.groundForce;
  return state;
}

/**
 * 当前时刻两块物体的加速度与摩擦力。
 * 抽出独立函数，测试里可以直接检查「谁的加速度大」这类定性结论。
 */
export function forcesOn(state, parameters) {
  const m = parameters.massBlock;
  const M = parameters.massBoard;
  const mu = parameters.friction;
  const muGround = parameters.groundFriction ?? 0;
  const g = parameters.gravity;

  const groundMax = muGround * (m + M) * g;
  const vRel = state.vBlock - state.vBoard;

  if (Math.abs(vRel) > EPS) {
    const dir = Math.sign(vRel);
    const friction = mu * m * g;             // 滑动摩擦 f = μmg
    const aBlock = (-dir * friction) / m;
    const driven = dir * friction;           // 木板受到的反作用摩擦

    // 地面摩擦永远阻碍木板运动；木板静止时若静摩擦足够则干脆不动
    let ground;
    if (Math.abs(state.vBoard) > EPS) {
      ground = -Math.sign(state.vBoard) * groundMax;
    } else {
      ground = Math.abs(driven) <= groundMax ? -driven : -Math.sign(driven) * groundMax;
    }

    return {
      aBlock,
      aBoard: (driven + ground) / M,
      friction,
      groundForce: Math.abs(ground),
    };
  }

  // 共速：视为整体。滑块要靠静摩擦跟随木板，加速度上限为 μg
  const a = Math.abs(state.vBoard) > EPS
    ? -Math.sign(state.vBoard) * Math.min(muGround * g, mu * g)
    : 0;
  return { aBlock: a, aBoard: a, friction: 0, groundForce: Math.abs(a) * (m + M) };
}

/**
 * 推进 dt 秒（原地修改 state）。
 *
 * 相对速度在步长内归零时把这一步截断到精确的共速时刻，
 * 避免固定步长下「冲过」共速点导致滑块反向滑动的伪影。
 */
export function stepBlockBoard(state, parameters, dt) {
  if (state.phase === 'stopped' || state.phase === 'fallen' || state.phase === 'exit') return state;

  const { massBlock: m, massBoard: M } = parameters;
  let remaining = dt;

  for (let guard = 0; guard < 24 && remaining > 1e-12; guard++) {
    const forces = forcesOn(state, parameters);
    state.aBlock = forces.aBlock;
    state.aBoard = forces.aBoard;
    state.friction = forces.friction;
    state.groundForce = forces.groundForce;

    const vRel = state.vBlock - state.vBoard;
    let h = remaining;
    let reachingCommon = false;
    let reachingStop = false;

    if (Math.abs(vRel) > EPS) {
      const aRel = forces.aBlock - forces.aBoard;
      if (aRel !== 0) {
        const tCommon = -vRel / aRel;
        if (tCommon > 1e-12 && tCommon <= remaining) {
          h = tCommon;
          reachingCommon = true;
        }
      }
    } else if (Math.abs(state.vBoard) > EPS && Math.abs(forces.aBoard) > EPS) {
      const tStop = -state.vBoard / forces.aBoard;
      if (tStop > 1e-12 && tStop <= remaining) {
        h = tStop;
        reachingStop = true;
      }
    }

    const relBefore = Math.abs(vRel);
    state.xBlock += state.vBlock * h + 0.5 * forces.aBlock * h * h;
    state.xBoard += state.vBoard * h + 0.5 * forces.aBoard * h * h;

    const vBlockNext = state.vBlock + forces.aBlock * h;
    const vBoardNext = state.vBoard + forces.aBoard * h;
    const slipStep = 0.5 * (relBefore + Math.abs(vBlockNext - vBoardNext)) * h;  // 梯形法求相对路程
    state.slip += slipStep;
    state.heat += forces.friction * slipStep;

    state.vBlock = vBlockNext;
    state.vBoard = vBoardNext;
    state.t += h;
    remaining -= h;

    if (reachingCommon) {
      // 共速瞬间按动量加权取同一个速度，地面光滑时严格等于 m·v₀/(m+M)
      const v = (state.vBlock * m + state.vBoard * M) / (m + M);
      state.vBlock = v;
      state.vBoard = v;
      state.commonSpeed = v;
      state.commonTime = state.t;
      state.phase = Math.abs(v) < 1e-6 ? 'stopped' : 'common';
      if (state.phase === 'stopped') {
        state.vBlock = 0;
        state.vBoard = 0;
        break;
      }
    }

    if (reachingStop) {
      state.vBlock = 0;
      state.vBoard = 0;
      state.aBlock = 0;
      state.aBoard = 0;
      state.phase = 'stopped';
      break;
    }

    if (state.xBlock - state.xBoard + BLOCK_HALF_WIDTH > BOARD_LENGTH) {
      state.phase = 'fallen';   // 滑块从木板右端滑落
      break;
    }
    if (state.xBoard > EXIT_X) {
      state.phase = 'exit';     // 木板（含滑块）移出演示区
      break;
    }
  }

  return state;
}

/** 两物体的总动能 Ek = ½m·v块² + ½M·v板² */
export function kineticEnergy(state, parameters) {
  return 0.5 * parameters.massBlock * state.vBlock ** 2
    + 0.5 * parameters.massBoard * state.vBoard ** 2;
}

/** 地面光滑时的共速速度（动量守恒的结论，用作教学对照值） */
export function analyticCommonSpeed({ massBlock, massBoard, initialSpeed }) {
  return (massBlock * initialSpeed) / (massBlock + massBoard);
}

/** 地面光滑时的相对滑动路程 Δs = v₀² / [2μg(1 + m/M)]，用于和仿真值对拍 */
export function analyticSlip({ massBlock, massBoard, initialSpeed, friction, gravity }) {
  if (friction <= 0) return Infinity;
  const aRel = friction * gravity * (1 + massBlock / massBoard);
  return (initialSpeed * initialSpeed) / (2 * aRel);
}
