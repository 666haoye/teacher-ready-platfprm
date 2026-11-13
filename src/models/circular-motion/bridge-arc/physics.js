/**
 * 汽车过拱形桥 / 凹形桥物理内核（纯函数，不依赖 Three.js 与 DOM）。
 *
 * 教材定位：人教版必修二第六章第 6 节「生活中的圆周运动」。
 *
 * 一、桥顶（凸形桥）
 *   汽车在竖直平面内做圆周运动，重力与支持力的合力提供向心力：
 *       mg·cosφ − N = m·v²/R        ⇒  N = m(g·cosφ − v²/R)
 *   在桥顶 φ = 0：
 *       N = m(g − v²/R)
 *   v 越大 N 越小；当 v ≥ √(gR) 时 N ≤ 0 —— 桥面无法「拉住」汽车，
 *   汽车脱离桥面做斜抛（桥顶切线水平的特例就是平抛）。
 *
 * 二、桥底（凹形桥）
 *       N − mg·cosφ = m·v²/R        ⇒  N = m(g·cosφ + v²/R)
 *   N 恒大于 mg，永远不会腾空 —— 这正是「凹形路面容易压坏轮胎」的原因。
 *
 * 三、为什么不用严格的圆弧
 *   真圆弧的曲率处处等于 1/R，汽车一驶入圆孤就会按「入口处」判据腾空，
 *   与教材「到桥顶才飞出去」的结论不符（现实中桥面曲率是从两端平滑过渡的）。
 *   这里用高斯剖面 y = H·e^(−x²/2σ²)，取 σ² = H·R，使**桥顶曲率半径恰为 R**，
 *   而曲率向两端逐渐衰减到 0，于是：
 *     · 桥顶判据仍是 v = √(gR)，与教材逐字对应；
 *     · 腾空点自然落在桥顶附近，速度越大越提前，物理上完全自洽。
 *   剖面在 |x| = 2.5σ 处截断并整体下移，使路面与两端平路严格等高（无台阶）。
 *
 * 四、通用接触条件（同一行代码同时cover凸/凹）
 *   设路面 y(x) 的曲率半径中心在法线方向 sign(y'')，则
 *       N = m·(g·cosφ + sign(y'')·v²·κ)
 *   凸形 y'' < 0、凹形 y'' > 0，两式自动统一。
 *
 * 坐标约定：x 沿路面水平向前，y 竖直向上，路面在 z 方向展开。
 */

/** 桥高 H 与桥顶曲率半径 R 的比值：0.28 时视觉上像一座缓拱桥 */
export const HEIGHT_RATIO = 0.28;
/** 剖面截断位置（以 σ 为单位），2.5σ 处已衰减到桥高的 4.4% */
export const EDGE_SIGMA = 2.5;
/** 桥外平路的长度（倍 R）：汽车先直线行驶一段再上桥，便于对照「平路 N = mg」 */
export const APPROACH_RATIO = 0.25;

const EPS = 1e-9;

/**
 * 由曲率半径换算出整套几何量。
 * 桥顶曲率 κ₀ = H/σ²，令其等于 1/R 即得 σ = √(H·R)。
 */
export function bridgeGeometry({ radius }) {
  const height = radius * HEIGHT_RATIO;
  const sigma = Math.sqrt(height * radius);
  const halfLength = sigma * EDGE_SIGMA;
  const edgeDrop = Math.exp(-(EDGE_SIGMA ** 2) / 2);
  return {
    radius,
    height,                                  // 剖面峰值（未截断前）
    sigma,
    halfLength,                              // 桥面半长（路面从 −halfLength 到 +halfLength）
    edgeDrop,                                // 端点残余高度比例
    crestHeight: height * (1 - edgeDrop),    // 桥顶实际高出平路的高度
    approach: radius * APPROACH_RATIO,       // 上桥前的平路长度
  };
}

/**
 * 路面几何：高度 y、斜率 dy/dx、有符号曲率 d²y/dx²。
 * concave=true 时整体取负（下凹成谷），曲率符号自动翻转。
 */
export function surfaceAt(geometry, x, concave = false) {
  const dir = concave ? -1 : 1;
  const { height, sigma, halfLength, edgeDrop } = geometry;
  if (Math.abs(x) >= halfLength) return { x, y: 0, slope: 0, curvature: 0 };

  const u = x / sigma;
  const gauss = Math.exp(-0.5 * u * u);
  return {
    x,
    y: dir * height * (gauss - edgeDrop),
    slope: dir * (-height * gauss * u) / sigma,
    // y'' = H·e^(−u²/2)·(u²−1)/σ²；桥顶 u=0 时为 −H/σ² = −1/R
    curvature: (dir * height * gauss * (u * u - 1)) / (sigma * sigma),
  };
}

/** 桥顶曲率半径对应的临界速度 v = √(gR) */
export function criticalSpeed({ radius, gravity }) {
  return Math.sqrt(gravity * radius);
}

/**
 * 给定路面点与速度，算支持力（可正可负；为负说明桥面「拉不住」汽车）。
 * 返回的量全部是标量，normal > 0 表示桥面向上托住汽车。
 *
 * 只有「拱起段」（y'' < 0）才提供向心加速度：剖面两端为与平路平滑相接的
 * 过渡段，那里的微小反向曲率是数学形状的产物（真实桥面在这里由竖向曲线
 * 单独设计、曲率可忽略），若参与计算会得出 N > mg 的假象。
 * 凹形桥则相反，一律按「曲率中心在上方」处理：N = m(g·cosφ + v²κ) 恒大于 mg。
 */
export function contactForce(surface, { mass, gravity, concave = false }, speed) {
  const root = Math.hypot(1, surface.slope);   // √(1 + y'²)
  const cosSlope = 1 / root;                   // 法线与竖直方向夹角的余弦
  const raw = surface.curvature;
  const effective = concave ? Math.abs(raw) : Math.max(0, -raw);
  const kappa = effective / (root ** 3);       // 曲线曲率 κ = |y''|/(1+y'²)^{3/2}
  return {
    normal: mass * (gravity * cosSlope + (concave ? 1 : -1) * speed * speed * kappa),
    cosSlope,
    kappa,
  };
}

/** 建立初始状态：汽车在桥前平路上，以恒定速率沿路面行驶 */
export function createBridgeState(params) {
  const geometry = bridgeGeometry(params);
  const startX = -(geometry.halfLength + geometry.approach);
  return {
    t: 0,
    x: startX,
    y: 0,
    vx: params.speed,
    vy: 0,
    speed: params.speed,
    phase: 'approach',     // approach | onBridge | airborne | landed | runout
    normal: params.mass * params.gravity,
    ratio: 1,
    kappa: 0,
    launchX: null,
    launchSpeed: null,
    flightTime: 0,
    geometry,
  };
}

/**
 * 推进一步。dt 建议 1/120。
 * 在桥面上速率保持恒定（发动机维持车速），腾空后只受重力，转为抛体运动。
 */
export function stepBridge(state, params, dt) {
  const { gravity } = params;
  const dir = params.concave ? -1 : 1;
  const geometry = state.geometry;

  if (state.phase === 'airborne') {
    state.vy -= gravity * dt;
    state.x += state.vx * dt;
    state.y += state.vy * dt;
    state.flightTime += dt;
    state.t += dt;
    state.speed = Math.hypot(state.vx, state.vy);
    state.normal = 0;
    state.ratio = 0;
    state.kappa = 0;
    if (state.y <= 0) {
      // 落回地面：竖直速度归零，水平速度保留一小部分（接地摩擦）
      state.y = 0;
      state.vy = 0;
      state.vx *= 0.35;
      state.speed = Math.abs(state.vx);
      state.phase = 'landed';
    }
    return state;
  }

  // 沿路面推进：ds = v·dt，水平增量要除以 √(1+y'²)
  const current = surfaceAt(geometry, state.x, params.concave);
  const step = state.speed * dt;
  state.x += step / Math.hypot(1, current.slope);
  state.t += dt;

  const next = surfaceAt(geometry, state.x, params.concave);
  state.y = next.y;

  const contact = contactForce(next, params, state.speed);
  state.normal = contact.normal;
  state.kappa = contact.kappa;
  state.ratio = contact.normal / (params.mass * gravity);

  const onBridge = Math.abs(state.x) < geometry.halfLength;
  if (onBridge && dir > 0 && contact.normal < 0) {
    // 桥面托不住：沿切线方向飞出，此后是纯抛体运动
    const tangent = 1 / Math.hypot(1, next.slope);
    state.vx = state.speed * tangent;
    state.vy = state.speed * next.slope * tangent;
    state.phase = 'airborne';
    state.launchX = state.x;
    state.launchSpeed = state.speed;
    state.normal = 0;
    state.ratio = 0;
    return state;
  }

  if (onBridge) {
    state.phase = 'onBridge';
  } else if (state.x > geometry.halfLength) {
    state.phase = 'runout';
    state.normal = params.mass * gravity;
    state.ratio = 1;
    state.kappa = 0;
  } else {
    state.phase = 'approach';
    state.normal = params.mass * gravity;
    state.ratio = 1;
    state.kappa = 0;
  }

  state.speed = Math.abs(state.speed) < EPS ? 0 : state.speed;
  return state;
}

/** 抛出后落地所需时间（用于断言与讲解：h 已知时的平抛时长） */
export function flightTimeFrom(x, y, vx, vy, gravity) {
  // y + vy·t − ½g t² = 0
  const a = 0.5 * gravity;
  const b = -vy;
  const c = -y;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  return (-b + Math.sqrt(discriminant)) / (2 * a);
}
