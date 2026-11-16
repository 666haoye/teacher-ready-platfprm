/**
 * 追及相遇与 v–t 图像（必修一 2.4，物理内核为纯函数）
 *
 * 取 A 的初始位置为原点，运动方向为正：
 *   A 匀速：x_A = v_A·t
 *   B 匀变速：x_B = d₀ + v_B0·t + ½a_B·t²，v_B = v_B0 + a_B·t
 *   加速度为负时视为刹车：t停 = v_B0/|a_B|，停在
 *     x停 = d₀ + v_B0²/(2|a_B|)
 *   t > t停 时 B 保持静止（不能把匀减速公式继续外推）。
 *
 * 相遇条件 x_A(t) = x_B(t)。刹车问题要「先停再判」：
 * 先检查停车前是否有交点，没有则相遇发生在 A 追上静止的 B 之后。
 * 对匀变速段求二次方程的最早有效根，停车后按匀速追静止物体求解。
 *
 * v–t 图像里两线交点对应「共速」，是间距取极值的时刻，不是相遇时刻。
 */
/** B 的停车时刻；非刹车情形返回 -1 表示不停 */
export function stopTimeOf({ speedB, accelB }) {
  if (accelB >= 0) return -1;
  return speedB / -accelB;
}

/** B 在时刻 t 的位置与速度 */
export function motionB(t, parameters) {
  const { initialGap, speedB, accelB } = parameters;
  const tc = Math.max(0, t);
  const tStop = stopTimeOf(parameters);
  if (tStop >= 0 && tc >= tStop) {
    const stopPosition = initialGap + 0.5 * speedB * tStop;
    return { x: stopPosition, v: 0, stopped: true };
  }
  return {
    x: initialGap + speedB * tc + 0.5 * accelB * tc * tc,
    v: speedB + accelB * tc,
    stopped: false,
  };
}

export function motionA(t, parameters) {
  return { x: parameters.speedA * Math.max(0, t), v: parameters.speedA };
}

/** 求最小正相遇时刻与位置；追不上时返回 -1 哨兵值 */
export function findMeeting(parameters) {
  const { initialGap, speedA, speedB, accelB } = parameters;
  if (initialGap === 0) return { time: 0, position: 0 };
  const relativeSpeed = speedA - speedB;
  const stop = stopTimeOf(parameters);
  const end = stop < 0 ? Infinity : stop;
  let time = Infinity;
  if (accelB === 0) {
    if (relativeSpeed !== 0) time = initialGap / relativeSpeed;
  } else {
    const velocitySquared = relativeSpeed ** 2;
    const gapTerm = 2 * accelB * initialGap;
    const discriminant = velocitySquared - gapTerm;
    const roundoff = 8 * Number.EPSILON * (velocitySquared + Math.abs(gapTerm));
    if (discriminant >= -roundoff) {
      const root = Math.sqrt(Math.max(0, discriminant));
      // 两根用乘积关系计算，避免相近数相减时损失精度。
      const numerator = relativeSpeed + (relativeSpeed >= 0 ? root : -root);
      const roots = [numerator / accelB, (2 * initialGap) / numerator];
      time = Math.min(...roots.filter((value) => value >= 0 && value <= end));
    }
  }
  if (Number.isFinite(time) && time >= 0 && time <= end) {
    return { time, position: speedA * time };
  }
  if (stop >= 0 && speedA > 0) {
    const position = motionB(stop, parameters).x;
    time = position / speedA;
    if (Number.isFinite(time) && time >= stop) return { time, position };
  }
  return { time: -1, position: -1 };
}

/** 时刻 t 的完整状态 */
export function stateAt(t, parameters, meeting) {
  const a = motionA(t, parameters);
  const b = motionB(t, parameters);
  const meet = meeting ?? findMeeting(parameters);
  return {
    t: Math.max(0, t),
    xA: a.x,
    xB: b.x,
    vA: a.v,
    vB: b.v,
    gap: b.x - a.x,
    meetTime: meet.time,
    meetPosition: meet.position,
    stopTime: stopTimeOf(parameters),
    relativeSpeed: a.v - b.v,
    stopped: b.stopped ? 1 : 0,
    met: meet.time >= 0 && t >= meet.time ? 1 : 0,
  };
}
