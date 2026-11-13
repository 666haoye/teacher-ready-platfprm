/**
 * 弹性碰撞与非弹性碰撞（人教版选择性必修第一册 · 1.3）
 * 纯函数：不依赖 Three.js 与 DOM。
 *
 * 一维两体碰撞，恢复系数 e ∈ [0,1]：
 *   分离速度 = −e × 接近速度   ⇒   v2' − v1' = −e·(v2 − v1)
 * 联立动量守恒 m1v1 + m2v2 = m1v1' + m2v2' 得解析解：
 *   v1' = (m1v1 + m2v2 + m2·e·(v2−v1)) / (m1+m2)
 *   v2' = (m1v1 + m2v2 + m1·e·(v1−v2)) / (m1+m2)
 *   e = 1 弹性碰撞（动能守恒）；e = 0 完全非弹性（共速，动能损失最大）
 */

/** 碰撞后的两球速度 */
export function collisionOutcome({ m1, m2, v1, v2, e }) {
  const total = m1 + m2;
  const base = m1 * v1 + m2 * v2;
  return {
    v1: (base + m2 * e * (v2 - v1)) / total,
    v2: (base + m1 * e * (v1 - v2)) / total,
  };
}

/** 动能 Ek = ½mv² */
export function kineticEnergy(mass, velocity) {
  return 0.5 * mass * velocity * velocity;
}

/** 系统总动量 */
export function totalMomentum({ m1, m2, v1, v2 }) {
  return m1 * v1 + m2 * v2;
}

/** 动能损失比例（0 = 弹性，最大 = 完全非弹性） */
export function energyLossFraction({ m1, m2, v1, v2, e }) {
  const before = kineticEnergy(m1, v1) + kineticEnergy(m2, v2);
  if (before <= 0) return 0;
  const after = collisionOutcome({ m1, m2, v1, v2, e });
  const afterEnergy = kineticEnergy(m1, after.v1) + kineticEnergy(m2, after.v2);
  return (before - afterEnergy) / before;
}

export function createCollisionState({ m1, m2, v1, v2, x1 = -2.5, x2 = 1.5 }) {
  return {
    t: 0,
    x1,
    x2,
    v1,
    v2,
    m1,
    m2,
    collided: false,
    collisionTime: 0,
    collisionX: 0,
    beforeV1: v1,
    beforeV2: v2,
    finished: false,
  };
}

/** 推进 dt 秒：匀速接近 → 接触瞬间施加解析冲量 → 匀速分离 */
export function stepCollision(state, { restitution, radiusA, radiusB, trackLength }, dt) {
  if (state.finished) return state;
  state.t += dt;

  if (!state.collided) {
    state.x1 += state.v1 * dt;
    state.x2 += state.v2 * dt;
    const gap = state.x2 - state.x1 - (radiusA + radiusB);
    const closing = state.v1 - state.v2;
    if (gap <= 0 && closing > 0) {
      const outcome = collisionOutcome({ m1: state.m1, m2: state.m2, v1: state.v1, v2: state.v2, e: restitution });
      state.beforeV1 = state.v1;
      state.beforeV2 = state.v2;
      state.v1 = outcome.v1;
      state.v2 = outcome.v2;
      state.collided = true;
      state.collisionTime = state.t;
      state.collisionX = (state.x1 + radiusA + state.x2 - radiusB) / 2;
    }
  } else {
    state.x1 += state.v1 * dt;
    state.x2 += state.v2 * dt;
  }

  const limit = trackLength / 2;
  if (state.x1 < -limit || state.x1 > limit || state.x2 < -limit || state.x2 > limit) {
    state.finished = true;
  }
  return state;
}
