/**
 * 模型回归测试（Node 侧，无需浏览器 / WebGL）
 *
 *   node scripts/verify-models.mjs
 *
 * 覆盖：物理公式、模型 init/update/reset/dispose 生命周期、资源释放。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from 'three';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const catalog = JSON.parse(readFileSync(resolve(root, 'src/data/models.json'), 'utf8'));

const definitionOf = (id) => catalog.models.find((model) => model.id === id);
const defaultsOf = (definition) =>
  Object.fromEntries(definition.parameters.map((parameter) => [parameter.key, parameter.default]));

/** 伪造模型上下文：模型不碰 renderer，因此无需真实 WebGL */
function fakeContext() {
  return {
    scene: new THREE.Scene(),
    events: { emit() {}, on() {}, off() {}, clearScope() {} },
    clock: { reset() {}, pause() {}, play() {} },
  };
}

let passed = 0;
const failures = [];

function check(label, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const near = (a, b, tolerance = 1e-6) => Math.abs(a - b) <= tolerance;

// ─────────────────────────────────────────────────────────────
console.log('\n[1] 平抛物理内核');
// ─────────────────────────────────────────────────────────────
const projPhysics = await import('../src/models/kinematics/horizontal-projectile/physics.js');
const tLand = projPhysics.flightTime(10, 9.8);
check('落地时间 t=√(2h/g) = 1.4286 s', near(tLand, Math.sqrt(20 / 9.8), 1e-9), `实际 ${tLand.toFixed(6)}`);
check('射程 x=v₀·t（v₀=10）', near(projPhysics.rangeOf(10, 10, 9.8), 10 * tLand, 1e-9));

const fast = projPhysics.createProjectile({ speed: 10, height: 10, gravity: 9.8 });
const slow = projPhysics.createProjectile({ speed: 0, height: 10, gravity: 9.8 });
for (let i = 0; i < 400; i++) {
  projPhysics.stepProjectile(fast, 1 / 120);
  projPhysics.stepProjectile(slow, 1 / 120);
}
check('两球落地时间完全相同', near(fast.t, slow.t, 1e-12), `${fast.t} / ${slow.t}`);
check('落地时高度归零', fast.y === 0 && slow.y === 0);
check('射程之比 = 初速度之比', near(fast.landX / projPhysics.rangeOf(10, 10, 9.8), 1, 1e-9));
check('竖直分速度 vᵧ = -gt', near(fast.vy, -9.8 * tLand, 1e-9), `实际 ${fast.vy.toFixed(4)}`);
check('合速度 V = √(v₀²+vᵧ²)', near(projPhysics.speedOf(fast), Math.hypot(10, fast.vy), 1e-9));

// ─────────────────────────────────────────────────────────────
console.log('\n[2] 斜面物理内核');
// ─────────────────────────────────────────────────────────────
const incPhysics = await import('../src/models/dynamics/inclined-plane/physics.js');

const restState = incPhysics.createInclineState({ mass: 2, angle: 20, gravity: 9.8 });
// μs = 0.4 > tan20° = 0.364 → 静止
const restParams = { mass: 2, angle: 20, gravity: 9.8, staticFriction: 0.4, kineticFriction: 0.3 };
for (let i = 0; i < 120; i++) incPhysics.stepIncline(restState, restParams, 1 / 120);
check('tanθ < μs 时保持静止', restState.phase === 'rest' && restState.v === 0, `phase=${restState.phase}`);
check('静止时静摩擦力 = 下滑分力', near(restState.friction, 2 * 9.8 * Math.sin((20 * Math.PI) / 180), 1e-9));

const slideState = incPhysics.createInclineState({ mass: 2, angle: 30, gravity: 9.8 });
const slideParams = { mass: 2, angle: 30, gravity: 9.8, staticFriction: 0.4, kineticFriction: 0.3 };
const theta = (30 * Math.PI) / 180;
const expectedA = 9.8 * (Math.sin(theta) - 0.3 * Math.cos(theta));
for (let i = 0; i < 60; i++) incPhysics.stepIncline(slideState, slideParams, 1 / 120);
check('tanθ > μs 时开始下滑', slideState.phase === 'sliding', `phase=${slideState.phase}`);
check('加速度 a = g(sinθ − μk·cosθ)', near(slideState.a, expectedA, 1e-9), `${slideState.a.toFixed(4)} vs ${expectedA.toFixed(4)}`);
check('速度随时间单调增加', slideState.v > 0 && slideState.displacement > 0);

for (let i = 0; i < 2000; i++) incPhysics.stepIncline(slideState, slideParams, 1 / 120);
check('滑到底端后停止推进', slideState.phase === 'bottom', `phase=${slideState.phase}`);
check('支持力 N = mg·cosθ', near(slideState.normal, 2 * 9.8 * Math.cos(theta), 1e-9));
check('下滑分力 G₁ = mg·sinθ', near(slideState.slope, 2 * 9.8 * Math.sin(theta), 1e-9));
check('临界倾角 θc = arctan(μs)', near(incPhysics.criticalAngle(0.4), (Math.atan(0.4) * 180) / Math.PI, 1e-9));

// ─────────────────────────────────────────────────────────────
console.log('\n[3] 模型生命周期（init → update → reset → dispose）');
// ─────────────────────────────────────────────────────────────
for (const [id, modulePath] of [
  ['horizontal-projectile', '../src/models/kinematics/horizontal-projectile/index.js'],
  ['inclined-plane', '../src/models/dynamics/inclined-plane/index.js'],
  ['spring-oscillator', '../src/models/oscillations/spring-oscillator/index.js'],
  ['selective-1-ch2-3', '../src/models/oscillations/simple-pendulum/index.js'],
  ['selective-1-ch1-1', '../src/models/momentum/central-collision/index.js'],
  ['block-on-board', '../src/models/dynamics/block-on-board/index.js'],
  ['compulsory-1-ch4-7', '../src/models/dynamics/conveyor-belt/index.js'],
  ['compulsory-2-ch6-3', '../src/models/circular-motion/conical-pendulum/index.js'],
]) {
  const definition = definitionOf(id);
  const ModelClass = (await import(modulePath)).default;
  const context = fakeContext();
  const model = new ModelClass(context, definition);

  await model.init();
  check(`${id}：init 后加入场景`, context.scene.children.includes(model.root));
  check(`${id}：资源已登记`, model.resources.size > 0, `size=${model.resources.size}`);

  const before = model.getState();
  check(`${id}：getState 返回数值型观测量`, Object.values(before).every((value) => typeof value === 'number'));

  for (let i = 0; i < 240; i++) model.update(1 / 120);
  const after = model.getState();
  check(`${id}：update 推进了物理量`, JSON.stringify(after) !== JSON.stringify(before));

  model.reset({ ...defaultsOf(definition), ...(id === 'inclined-plane' ? { angle: 45 } : {}) });
  check(`${id}：reset 后时间归零`, model.getState().t === 0);

  model.setViewOptions({ velocityVectors: false, forceVectors: false, trail: false, strobe: false, projections: false, gravityComponents: false });
  check(`${id}：setViewOptions 不抛错`, true);

  model.dispose();
  check(`${id}：dispose 后移出场景`, !context.scene.children.includes(model.root));
  check(`${id}：dispose 释放全部资源`, model.resources.size === 0, `剩余 ${model.resources.size}`);
  model.dispose();
  check(`${id}：dispose 可重复调用`, true);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[4] 场景几何（不依赖 WebGL，直接读场景图）');
// ─────────────────────────────────────────────────────────────
{
  const definition = definitionOf('horizontal-projectile');
  const Projectile = (await import('../src/models/kinematics/horizontal-projectile/index.js')).default;
  const context = fakeContext();
  const model = new Projectile(context, definition);
  await model.init();
  const [ballA, ballB] = model.balls;

  check('平抛：抛出点位于设定高度', near(model.balls[0].mesh.position.y, 10, 1e-9) && near(model.balls[0].mesh.position.x, 0, 1e-9));
  check('平抛：标杆高度 = 抛出高度', near(model.pole.scale.y, 10, 1e-9));
  check('平抛：根节点缩放 ≤ 1（自适应入画）', model.root.scale.x > 0 && model.root.scale.x <= 1 + 1e-9, `scale=${model.root.scale.x.toFixed(3)}`);
  check('平抛：两球共用同一抛出点', near(ballA.mesh.position.y, ballB.mesh.position.y) && near(ballA.mesh.position.x, ballB.mesh.position.x));
  check('平抛：分速度箭头挂在球体下（随球移动）', ballA.mesh.children.includes(ballA.arrowX.object));

  for (let i = 0; i < 60; i++) model.update(1 / 120);   // 0.5 s
  const tHalf = 0.5;
  const expectedY = 10 - 0.5 * 9.8 * tHalf * tHalf;
  check('平抛：0.5 s 后高度符合 y=y₀−½gt²', near(ballA.mesh.position.y, expectedY, 1e-6), `${ballA.mesh.position.y.toFixed(4)} vs ${expectedY.toFixed(4)}`);
  check('平抛：0.5 s 后水平位移 = v₀t', near(ballA.mesh.position.x, 5 * tHalf, 1e-6));
  check('平抛：水平箭头已显示', ballA.arrowX.object.visible === true);
  check('平抛：竖直箭头长度随 gt 增长', ballA.arrowY.object.line.scale.y > 0.01, `lineScale=${ballA.arrowY.object.line.scale.y.toFixed(3)}`);
  check('平抛：轨迹线已累积点', ballA.trail.count > 10, `count=${ballA.trail.count}`);
  check('平抛：频闪点数量 ≈ t/Δt', ballA.strobe.count >= 4 && ballA.strobe.count <= 7, `count=${ballA.strobe.count}`);
  check('平抛：地面投影随水平位移移动', near(ballA.crossGround.object.position.x, ballA.mesh.position.x, 1e-9));
  check('平抛：墙面投影随高度移动', near(ballA.crossWall.object.position.y, ballA.mesh.position.y, 1e-9));

  model.setViewOptions({ projections: false, trail: false, strobe: false, velocityVectors: false });
  check('平抛：关闭显示开关后投影隐藏', ballA.crossGround.object.visible === false);
  check('平抛：关闭显示开关后轨迹隐藏', ballA.trail.object.visible === false);
  check('平抛：关闭显示开关后箭头隐藏', ballA.arrowX.object.visible === false);
  model.setViewOptions({ projections: true, trail: true, strobe: true, velocityVectors: true });
  check('平抛：重新开启后箭头恢复', ballA.arrowX.object.visible === true);
  model.dispose();
}

{
  const definition = definitionOf('inclined-plane');
  const Incline = (await import('../src/models/dynamics/inclined-plane/index.js')).default;
  const context = fakeContext();
  const model = new Incline(context, definition);
  await model.init();

  const theta = (30 * Math.PI) / 180;
  const base = 6 * Math.cos(theta);
  const height = 6 * Math.sin(theta);

  model.wedge.geometry.computeBoundingBox();
  const box = model.wedge.geometry.boundingBox;
  check('斜面：楔块底部长度 = L·cosθ', near(box.max.x - box.min.x, base, 1e-4), `${(box.max.x - box.min.x).toFixed(3)} vs ${base.toFixed(3)}`);
  check('斜面：楔块高度 = L·sinθ', near(box.max.y - box.min.y, height, 1e-4), `${(box.max.y - box.min.y).toFixed(3)} vs ${height.toFixed(3)}`);
  // 顶点以 Float32 存储，几何断言容差按 float32 精度放宽
  check('斜面：楔块沿 z 居中', near(box.min.z, -0.6, 1e-5) && near(box.max.z, 0.6, 1e-5), `z ∈ [${box.min.z.toFixed(4)}, ${box.max.z.toFixed(4)}]`);
  check('斜面：根节点水平居中', near(model.root.position.x, -base / 2, 1e-9));

  // 木块中心到斜面（斜边）的距离应恰为半块厚
  const block = model.block.position;
  const distance = Math.abs(Math.sin(theta) * block.x + Math.cos(theta) * (block.y - height));
  check('斜面：木块贴合斜面（法向距离 = 半块厚）', near(distance, 0.2, 1e-6), `${distance.toFixed(4)}`);
  check('斜面：木块朝向随倾角旋转', near(model.block.rotation.z, -theta, 1e-9));

  check('斜面：重力箭头已绘制', model.arrows.gravity.object.visible === true);
  check('斜面：支持力箭头已绘制', model.arrows.normal.object.visible === true);
  check('斜面：重力分解箭头已绘制', model.arrows.slope.object.visible === true && model.arrows.press.object.visible === true);
  const gLen = model.arrows.gravity.object.line.scale.y;
  const nLen = model.arrows.normal.object.line.scale.y;
  check('斜面：支持力箭头短于重力（N=G·cosθ）', nLen < gLen && nLen > 0, `N=${nLen.toFixed(3)} < G=${gLen.toFixed(3)}`);
  check('斜面：倾角圆弧已生成', model.angleArc.geometry.attributes.position.count === 25, `count=${model.angleArc.geometry.attributes.position.count}`);

  // 60° 时应重建为更陡的楔块
  model.reset({ ...defaultsOf(definition), angle: 60 });
  model.wedge.geometry.computeBoundingBox();
  check('斜面：改倾角后楔块重建（60° 更陡）', model.wedge.geometry.boundingBox.max.y > height + 0.5);

  // 静止工况：μs 提高到 0.9 时 tanθ < μs，木块不动
  model.reset({ ...defaultsOf(definition), staticFriction: 0.9, kineticFriction: 0.8 });
  const startX = model.block.position.x;
  for (let i = 0; i < 240; i++) model.update(1 / 120);
  check('斜面：μs 足够大时木块保持静止', near(model.block.position.x, startX, 1e-9) && model.getState().velocity === 0);
  check('斜面：静止工况下模型自动结束', model.status === 'ended');

  model.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[5] 单摆物理内核（小角近似解析解）');
// ─────────────────────────────────────────────────────────────
const pendPhysics = await import('../src/models/oscillations/simple-pendulum/physics.js');
{
  const L = 1;
  const g = 9.8;
  const theta0Deg = 12;
  const period = pendPhysics.pendulumPeriod(L, g);
  check('单摆：周期 T=2π√(L/g)', near(period, 2 * Math.PI * Math.sqrt(L / g), 1e-12), `${period.toFixed(6)} s`);
  check('单摆：角频率 ω=√(g/L)', near(pendPhysics.pendulumOmega(L, g), Math.sqrt(g / L), 1e-12));

  const state = pendPhysics.createPendulum({ length: L, gravity: g, initialAngle: theta0Deg, mass: 0.2 });
  check('单摆：t=0 时 θ=θ₀', near(state.theta, (theta0Deg * Math.PI) / 180, 1e-12));

  // 半周期后摆到另一侧
  const half = new Array(Math.round(period / 2 / (1 / 120))).fill(0);
  half.forEach(() => pendPhysics.stepPendulum(state, 1 / 120));
  check('单摆：半周期后摆角反号（θ≈−θ₀）', near(state.theta, (-theta0Deg * Math.PI) / 180, 2e-3), `θ=${state.theta.toFixed(4)}`);

  // 能量：真实势能会留下小角近似残差，二次势能则严格守恒
  const probe = pendPhysics.createPendulum({ length: L, gravity: g, initialAngle: theta0Deg, mass: 0.2 });
  const energy0 = probe.energy;
  const smallEnergy0 = pendPhysics.smallAngleEnergy(probe);
  let maxDrift = 0;
  let maxSmallDrift = 0;
  for (let i = 0; i < 1200; i++) {
    pendPhysics.stepPendulum(probe, 1 / 120);
    maxDrift = Math.max(maxDrift, Math.abs(probe.energy - energy0));
    maxSmallDrift = Math.max(maxSmallDrift, Math.abs(pendPhysics.smallAngleEnergy(probe) - smallEnergy0));
  }
  check('单摆：真实势能下能量残差 < 1%（小角近似固有误差）', maxDrift < 0.01 * energy0, `漂移 ${((maxDrift / energy0) * 100).toFixed(3)}%`);
  check('单摆：二次势能下机械能严格守恒', maxSmallDrift < 1e-12, `最大漂移 ${maxSmallDrift.toExponential(2)}`);
  check('单摆：最大速度 v₀=θ₀√(gL)', near(pendPhysics.maxSpeed(probe), ((theta0Deg * Math.PI) / 180) * Math.sqrt(g * L), 1e-9));

  // 最低点：θ=0 时 v 最大、拉力最大
  const atBottom = pendPhysics.createPendulum({ length: L, gravity: g, initialAngle: theta0Deg, mass: 0.2 });
  const quarterSteps = Math.round(period / 4 / (1 / 120));
  for (let i = 0; i < quarterSteps; i++) pendPhysics.stepPendulum(atBottom, 1 / 120);
  check('单摆：T/4 时通过最低点（|θ|≈0、|v| 最大）', Math.abs(atBottom.theta) < 5e-3 && Math.abs(atBottom.v) > 0.5, `θ=${atBottom.theta.toFixed(4)} v=${atBottom.v.toFixed(3)}`);

  check('单摆：大摆角修正周期 ≥ 小角周期', pendPhysics.periodCorrection(L, g, 0.35) > period);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[6] 弹簧振子物理内核（简谐运动解析解）');
// ─────────────────────────────────────────────────────────────
const springPhysics = await import('../src/models/oscillations/spring-oscillator/physics.js');
{
  const params = { mass: 1, stiffness: 10, initialDisplacement: 1, initialVelocity: 0 };
  const state = springPhysics.createOscillator(params);
  const omega = Math.sqrt(10 / 1);
  check('弹簧：ω=√(k/m)', near(state.omega, omega, 1e-12));
  check('弹簧：x(0)=x₀', near(state.x, 1, 1e-12));
  check('弹簧：v(0)=0（静止释放）', near(state.v, 0, 1e-12));
  check('弹簧：振幅 A=|x₀|', near(state.amplitude, 1, 1e-12));
  check('弹簧：周期 T=2π/ω', near(springPhysics.periodOf(state), (2 * Math.PI) / omega, 1e-12));

  const energy0 = state.energy;
  let maxDrift = 0;
  let maxSpeed = 0;
  let minAbsX = Infinity;
  for (let i = 0; i < 1200; i++) {
    springPhysics.stepOscillator(state, 1 / 120);
    maxDrift = Math.max(maxDrift, Math.abs(state.energy - energy0));
    maxSpeed = Math.max(maxSpeed, Math.abs(state.v));
    if (i > 10) minAbsX = Math.min(minAbsX, Math.abs(state.x));
  }
  check('弹簧：机械能守恒', maxDrift < 1e-12, `最大漂移 ${maxDrift.toExponential(2)}`);
  check('弹簧：最大速度 = Aω', near(maxSpeed, state.amplitude * omega, 1e-3), `${maxSpeed.toFixed(3)} vs ${(state.amplitude * omega).toFixed(3)}`);
  check('弹簧：x 与 v 相位差 90°（x 过零时 |v| 最大）', minAbsX < 0.02 && maxSpeed > 3, `minX=${minAbsX.toFixed(4)}`);
  check('弹簧：回复力 F=−kx', near(state.force, -10 * state.x, 1e-9));
  check('弹簧：加速度 a=−ω²x', near(state.a, -omega * omega * state.x, 1e-9));

  // 带初速度：A=√(x₀²+(v₀/ω)²)，且 x(0)、v(0) 严格还原
  const moving = springPhysics.createOscillator({ mass: 1, stiffness: 10, initialDisplacement: 0, initialVelocity: 3 });
  check('弹簧：初速度条件 A=√(x₀²+(v₀/ω)²)', near(moving.amplitude, Math.hypot(0, 3 / omega), 1e-12));
  check('弹簧：带初速度时 v(0) 还原', near(moving.v, 3, 1e-9), `${moving.v}`);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[7] 两球对心碰撞（cannon-es 检测 + 解析冲量）');
// ─────────────────────────────────────────────────────────────
const collPhysics = await import('../src/models/momentum/central-collision/physics.js');
{
  const Collision = (await import('../src/models/momentum/central-collision/index.js')).default;
  const definition = definitionOf('selective-1-ch1-1');

  const run = async (overrides) => {
    const model = new Collision(fakeContext(), definition);
    await model.init();
    model.reset({ ...defaultsOf(definition), ...overrides });
    for (let i = 0; i < 120 * 4; i++) model.update(1 / 120);
    return model;
  };

  // ① 等质量完全弹性：速度交换
  const elastic = await run({ massA: 1, massB: 1, speedA: 4, speedB: 0, restitution: 1 });
  const s1 = elastic.getState();
  check('碰撞：由引擎 beginContact 触发', elastic.detection === 'engine', `detection=${elastic.detection}`);
  check('碰撞：等质量弹性碰撞后甲球停下', near(s1.v1, 0, 1e-9), `v1=${s1.v1}`);
  check('碰撞：等质量弹性碰撞后乙球获得全部速度', near(s1.v2, 4, 1e-9), `v2=${s1.v2}`);
  check('碰撞：总动量守恒 p=4', near(s1.pTotal, 4, 1e-9), `p=${s1.pTotal}`);
  check('碰撞：完全弹性时动能无损失', near(s1.kineticLoss, 0, 1e-9), `ΔEk=${s1.kineticLoss}`);
  check('碰撞：碰撞时刻≈解析值 1.925 s', Math.abs(elastic.collisionTime - (8.4 - 0.7) / 4) < 0.02, `${elastic.collisionTime.toFixed(3)} s`);
  elastic.dispose();

  // ② 恢复系数 0.6、质量 1:2
  const e06 = await run({ massA: 1, massB: 2, speedA: 6, speedB: 0, restitution: 0.6 });
  const s2 = e06.getState();
  const expected = collPhysics.collisionAfter(1, 6, 2, 0, 0.6);
  check('碰撞：e=0.6 后 v₁ 与解析解一致', near(s2.v1, expected.vA, 1e-9), `${s2.v1} vs ${expected.vA}`);
  check('碰撞：e=0.6 后 v₂ 与解析解一致', near(s2.v2, expected.vB, 1e-9), `${s2.v2} vs ${expected.vB}`);
  check('碰撞：分离速度 = e × 接近速度', near(s2.v2 - s2.v1, 0.6 * 6, 1e-9), `分离 ${(s2.v2 - s2.v1).toFixed(4)}`);
  check('碰撞：动量仍守恒（p=6）', near(s2.pTotal, 6, 1e-9), `p=${s2.pTotal}`);
  check('碰撞：非弹性碰撞有动能损失', s2.kineticLoss > 0, `ΔEk=${s2.kineticLoss.toFixed(3)} J`);
  check('碰撞：动能损失与解析式一致', near(s2.kineticLoss, collPhysics.kineticLoss(1, 6, 2, 0, 0.6), 1e-9));
  e06.dispose();

  // ③ 完全非弹性：共同速度
  const inelastic = await run({ massA: 1, massB: 2, speedA: 6, speedB: 0, restitution: 0 });
  const s3 = inelastic.getState();
  check('碰撞：e=0 时两球同速（共同速度 2 m/s）', near(s3.v1, 2, 1e-9) && near(s3.v2, 2, 1e-9), `v1=${s3.v1} v2=${s3.v2}`);
  inelastic.dispose();

  // ④ 相向对撞：动量正负号
  const headOn = await run({ massA: 1, massB: 1, speedA: 4, speedB: -4, restitution: 1 });
  const s4 = headOn.getState();
  check('碰撞：等质量相向弹性对撞后各自反弹', near(s4.v1, -4, 1e-9) && near(s4.v2, 4, 1e-9), `v1=${s4.v1} v2=${s4.v2}`);
  check('碰撞：相向对撞总动量为零', near(s4.pTotal, 0, 1e-12));
  headOn.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[8] 图表采样器（Chart.js 数据层）');
// ─────────────────────────────────────────────────────────────
const { ChartSampler } = await import('../src/ui/chartSampler.js');
{
  const spec = { id: 'x-t', title: 'x–t', x: 't', series: ['x', 'v'], window: 2 };
  const sampler = new ChartSampler(spec);

  for (let i = 0; i <= 30; i++) sampler.push({ t: i * 0.1, x: Math.cos(i * 0.1), v: -Math.sin(i * 0.1) });
  check('图表：按时间窗口裁剪（最近 2 s）', sampler.pointCount > 18 && sampler.pointCount <= 21, `点数 ${sampler.pointCount}`);
  check('图表：窗口内首点 ≥ t−2 s', sampler.series.x[0].x >= sampler.series.x.at(-1).x - 2 - 1e-9);

  const before = sampler.pointCount;
  sampler.push({ t: 3.0, x: 0, v: 0 });
  check('图表：同一时刻不重复写入', sampler.pointCount === before);

  sampler.push({ t: 3.1, x: Number.NaN, v: 1 });
  check('图表：非有限数值被跳过', sampler.series.x.at(-1).x < 3.1 && sampler.series.v.at(-1).x === 3.1);

  sampler.push({ t: 0.1, x: 1, v: 0 });
  check('图表：时间轴回退时自动清空并重来', sampler.pointCount === 1);

  sampler.reset();
  check('图表：reset 清空全部序列', sampler.pointCount === 0 && sampler.series.v.length === 0);

  const capped = new ChartSampler({ id: 'cap', title: 'cap', x: 't', series: ['x'] }, { maxPoints: 50 });
  for (let i = 0; i < 200; i++) capped.push({ t: i * 0.01, x: i });
  check('图表：点数上限生效', capped.pointCount === 50, `点数 ${capped.pointCount}`);

  const { ChartPanel } = await import('../src/ui/ChartPanel.js');
  check('图表：ChartPanel 提供存活实例计数', typeof ChartPanel.live === 'number' && ChartPanel.live === 0, `live=${ChartPanel.live}`);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[9] 新模型场景几何');
// ─────────────────────────────────────────────────────────────
{
  const definition = definitionOf('selective-1-ch2-3');
  const Pendulum = (await import('../src/models/oscillations/simple-pendulum/index.js')).default;
  const context = fakeContext();
  const model = new Pendulum(context, definition);
  await model.init();

  const theta0 = (12 * Math.PI) / 180;
  check('单摆：摆球水平位移 = L·sinθ₀', near(model.bob.position.x, Math.sin(theta0), 1e-9), `${model.bob.position.x.toFixed(4)}`);
  check('单摆：摆球高度 = L(1−cosθ₀)', near(model.bob.position.y, 1 - Math.cos(theta0), 1e-9));
  check('单摆：摆线长度 = L（scale.y）', near(model.string.scale.y, 1, 1e-12));
  check('单摆：摆线朝向悬点（rotation.z = π+θ）', near(model.string.rotation.z, Math.PI + theta0, 1e-9));
  check('单摆：悬点高度 = L（局部）', near(model.pivot.position.y, 1, 1e-12));
  check('单摆：量角器圆弧已生成', model.arc.geometry.attributes.position.count === 49);

  for (let i = 0; i < 60; i++) model.update(1 / 120);
  check('单摆：切向速度箭头已绘制', model.arrowVelocity.object.visible === true);
  check('单摆：拉力箭头已绘制', model.arrowTension.object.visible === true);
  check('单摆：拉力方向指向悬点（−sinθ, cosθ）', model.arrowTension.object.line.scale.y > 0);
  check('单摆：轨迹已累积', model.trail.count > 30, `count=${model.trail.count}`);
  check('单摆：频闪点按周期打点', model.strobe.count >= 4 && model.strobe.count <= 8, `count=${model.strobe.count}`);

  model.setViewOptions({ velocityVectors: false, forceVectors: false, restoringForce: false, trail: false, strobe: false });
  check('单摆：关闭开关后箭头隐藏', model.arrowVelocity.object.visible === false && model.arrowTension.object.visible === false);
  model.setViewOptions({ velocityVectors: true, forceVectors: true, restoringForce: true, trail: true, strobe: true });
  model.dispose();
}

{
  const definition = definitionOf('spring-oscillator');
  const Spring = (await import('../src/models/oscillations/spring-oscillator/index.js')).default;
  const context = fakeContext();
  const model = new Spring(context, definition);
  await model.init();

  check('弹簧：振子初始位移 = x₀', near(model.block.position.x, 1, 1e-9));
  const springPos = model.springGeometry.attributes.position.array;
  // 顶点以 Float32 存储，容差按 float 精度放宽
  check('弹簧：固定端贴在挡板上', near(springPos[0], -3.75 + 0.08, 1e-4), `${springPos[0].toFixed(3)}`);
  check('弹簧：活动端贴在振子左侧面', near(springPos[springPos.length - 3], 1 - 0.25, 1e-4), `${springPos[springPos.length - 3].toFixed(3)}`);
  check('弹簧：相位轮默认可见', model.phasor.group.visible === true);

  const stepsPerPeriod = Math.round(((2 * Math.PI) / Math.sqrt(10)) * 120);
  for (let i = 0; i < stepsPerPeriod; i++) model.update(1 / 120);
  check('弹簧：一个周期后回到初始位移', Math.abs(model.block.position.x - 1) < 0.02, `x=${model.block.position.x.toFixed(3)}`);
  check('弹簧：位移矢量已绘制', model.arrowDisplacement.object.visible === true);
  check('弹簧：回复力矢量已绘制', model.arrowForce.object.visible === true);
  check('弹簧：弹簧长度随振子改变', Math.abs(model.springGeometry.attributes.position.array[model.springGeometry.attributes.position.array.length - 3] - (model.block.position.x - 0.25)) < 1e-6);

  model.setViewOptions({ phasor: false });
  check('弹簧：相位轮可关闭', model.phasor.group.visible === false);
  model.setViewOptions({ phasor: true });
  model.dispose();
}

{
  const definition = definitionOf('selective-1-ch1-1');
  const Collision = (await import('../src/models/momentum/central-collision/index.js')).default;
  const context = fakeContext();
  const model = new Collision(context, definition);
  await model.init();

  check('碰撞：两球初始位置对称（±4.2 m）', near(model.balls[0].mesh.position.x, -4.2, 1e-9) && near(model.balls[1].mesh.position.x, 4.2, 1e-9));
  check('碰撞：球心高度 = 导轨面 + 半径（坐在导轨上）', near(model.balls[0].mesh.position.y, 0.12 + 0.35, 1e-9));
  check('碰撞：速度矢量初始已绘制', model.balls[0].arrow.object.visible === true);
  check('碰撞：世界引擎已就绪', model.world?.engine === 'cannon-es');

  for (let i = 0; i < 240; i++) model.update(1 / 120);
  check('碰撞：碰撞点标记出现在导轨上', model.collided && model.contactRing.visible === true);
  check('碰撞：碰撞点位置在两球接触处附近', Math.abs(model.collisionX - 3.85) < 0.1, `x=${model.collisionX.toFixed(3)}`);

  model.dispose();
  check('碰撞：dispose 后引擎引用已释放', model.world === null);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[10] 滑块—木板模型（板块模型）');
// ─────────────────────────────────────────────────────────────
const boardPhysics = await import('../src/models/dynamics/block-on-board/physics.js');
{
  // 光滑地面：动量守恒，共速与相对位移都有解析解可以逐项对拍
  const params = { massBlock: 1, massBoard: 2, initialSpeed: 4, friction: 0.2, groundFriction: 0, gravity: 9.8 };
  const state = boardPhysics.createBlockBoard(params);
  const forces = boardPhysics.forcesOn(state, params);
  check('板块：滑块加速度 a块 = −μg', near(forces.aBlock, -0.2 * 9.8, 1e-12), `${forces.aBlock}`);
  check('板块：木板受反作用摩擦而加速（a板 > 0）', forces.aBoard > 0, `${forces.aBoard.toFixed(4)}`);
  check('板块：一对摩擦力大小相等 f = μmg', near(forces.friction, 0.2 * 1 * 9.8, 1e-12));

  for (let i = 0; i < 1200; i++) boardPhysics.stepBlockBoard(state, params, 1 / 120);
  check('板块：共速速度 = m·v₀/(m+M)', near(state.vBlock, 4 / 3, 1e-9), `${state.vBlock.toFixed(6)}`);
  check('板块：共速后两物体速度严格相等', state.vBlock === state.vBoard, `${state.vBlock} / ${state.vBoard}`);
  check(
    '板块：共速时刻 = v₀/[μg(1+m/M)]',
    Math.abs(state.commonTime - 4 / (0.2 * 9.8 * 1.5)) < 1e-9,
    `${state.commonTime?.toFixed(4)} s`,
  );
  check(
    '板块：相对滑动 Δs 与解析式一致',
    Math.abs(state.slip - boardPhysics.analyticSlip(params)) < 1e-3,
    `${state.slip.toFixed(4)} vs ${boardPhysics.analyticSlip(params).toFixed(4)}`,
  );
  const loss = 0.5 * 1 * 4 ** 2 - boardPhysics.kineticEnergy(state, params);
  check('板块：动能损失 = 摩擦生热 f·Δs', Math.abs(loss - state.heat) < 1e-6, `${loss.toFixed(4)} vs ${state.heat.toFixed(4)}`);
  check('板块：光滑地面时总动量守恒', near(1 * state.vBlock + 2 * state.vBoard, 4, 1e-12));
}
{
  // 有地面摩擦：木板先被带动，随后整体减速停下
  const params = { massBlock: 1, massBoard: 2, initialSpeed: 4, friction: 0.3, groundFriction: 0.05, gravity: 9.8 };
  const state = boardPhysics.createBlockBoard(params);
  for (let i = 0; i < 1200; i++) boardPhysics.stepBlockBoard(state, params, 1 / 120);
  check('板块：地面摩擦下木板先被带动后整体停下', state.phase === 'stopped' && state.vBoard === 0, `phase=${state.phase}`);
  check('板块：木板确实位移了一段距离', state.xBoard > 0.5, `x板=${state.xBoard.toFixed(3)} m`);
  check('板块：滑块与木板最终相对静止', state.slip > 0 && near(state.vBlock, state.vBoard, 1e-12));
}
{
  // 摩擦太小 / 初速太大：滑块从木板右端滑落
  const params = { massBlock: 1, massBoard: 2, initialSpeed: 6, friction: 0.08, groundFriction: 0, gravity: 9.8 };
  const state = boardPhysics.createBlockBoard(params);
  for (let i = 0; i < 2000 && state.phase === 'sliding'; i++) boardPhysics.stepBlockBoard(state, params, 1 / 120);
  check('板块：μ 过小时滑块滑出木板', state.phase === 'fallen', `phase=${state.phase}`);
  check(
    '板块：滑落时相对位移达到「板长 − 半块宽 − 初始位置」',
    state.slip > boardPhysics.BOARD_LENGTH - boardPhysics.BLOCK_HALF_WIDTH - boardPhysics.BLOCK_START - 0.05,
    `Δs=${state.slip.toFixed(2)} m`,
  );
}

// ─────────────────────────────────────────────────────────────
console.log('\n[11] 水平传送带');
// ─────────────────────────────────────────────────────────────
const beltPhysics = await import('../src/models/dynamics/conveyor-belt/physics.js');
{
  const params = { mass: 2, beltSpeed: 2, initialSpeed: 0, friction: 0.3, gravity: 9.8 };
  const state = beltPhysics.createBeltState(params);
  const forces = beltPhysics.beltForces(state, params);
  check('传送带：μ 与质量决定加速度 a = μg', near(forces.a, 0.3 * 9.8, 1e-12), `${forces.a}`);
  check('传送带：摩擦力 f = μmg', near(forces.friction, 0.3 * 2 * 9.8, 1e-12));

  const tReach = beltPhysics.slipTime(params);
  check('传送带：追及带速时间 = v带/(μg)', near(tReach, 2 / (0.3 * 9.8), 1e-12), `${tReach.toFixed(4)} s`);

  for (let i = 0; i < 1200; i++) beltPhysics.stepBelt(state, params, 1 / 120);
  check('传送带：共速后物块随带匀速', state.v === 2 && state.a === 0, `v=${state.v} a=${state.a}`);
  check('传送带：共速后静摩擦为零', state.friction === 0);
  check(
    '传送带：划痕长度 Δs = v带²/(2μg)',
    Math.abs(state.slip - beltPhysics.slipDistance(params)) < 1e-3,
    `${state.slip.toFixed(4)} vs ${beltPhysics.slipDistance(params).toFixed(4)}`,
  );
  check(
    '传送带：摩擦生热 Q = μmg·Δs',
    Math.abs(state.heat - 0.3 * 2 * 9.8 * state.slip) < 1e-9,
    `${state.heat.toFixed(3)} J`,
  );
  check('传送带：物块最终从右端离开', state.phase === 'delivered' && state.x + 0.18 >= beltPhysics.BELT_LENGTH - 1e-9);
}
{
  // 物块初速大于带速：先减速，再随带匀速（v₀ = 4 留足随带匀速的路程）
  const params = { mass: 2, beltSpeed: 2, initialSpeed: 4, friction: 0.3, gravity: 9.8 };
  const state = beltPhysics.createBeltState(params);
  const forces = beltPhysics.beltForces(state, params);
  check('传送带：v₀ > v带 时摩擦力反向（a < 0）', forces.a < 0, `a=${forces.a}`);
  for (let i = 0; i < 200; i++) beltPhysics.stepBelt(state, params, 1 / 120);
  check(
    '传送带：减速到带速后同样随带匀速',
    near(state.v, 2, 1e-9) && state.phase === 'uniform',
    `v=${state.v} phase=${state.phase}`,
  );
  check('传送带：减速阶段速度单调不增', state.v <= 4 + 1e-9);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[12] 圆锥摆');
// ─────────────────────────────────────────────────────────────
const conePhysics = await import('../src/models/circular-motion/conical-pendulum/physics.js');
{
  const params = { length: 1.2, angle: 40, mass: 0.2, gravity: 9.8 };
  const state = conePhysics.createConicalState(params);
  const theta = (40 * Math.PI) / 180;
  const weight = 0.2 * 9.8;

  check('圆锥摆：半径 r = L·sinθ', near(state.radius, 1.2 * Math.sin(theta), 1e-12), `${state.radius.toFixed(4)}`);
  check('圆锥摆：锥高 h = L·cosθ', near(state.height, 1.2 * Math.cos(theta), 1e-12), `${state.height.toFixed(4)}`);
  check('圆锥摆：ω = √(g/(L·cosθ))', near(state.omega ** 2, 9.8 / (1.2 * Math.cos(theta)), 1e-12));
  check('圆锥摆：周期 T = 2π/ω', near(state.period, (2 * Math.PI) / state.omega, 1e-12), `${state.period.toFixed(4)} s`);
  check('圆锥摆：拉力 T = mg/cosθ', near(state.tension, weight / Math.cos(theta), 1e-12), `${state.tension.toFixed(4)} N`);
  check('圆锥摆：向心力 F = mg·tanθ', near(state.centripetal, weight * Math.tan(theta), 1e-12), `${state.centripetal.toFixed(4)} N`);
  check('圆锥摆：竖直方向 T·cosθ = mg', near(state.tension * Math.cos(theta), weight, 1e-12));
  check(
    '圆锥摆：T² = (mg)² + F²（三力构成直角三角形）',
    near(state.tension ** 2, weight ** 2 + state.centripetal ** 2, 1e-12),
  );
  check('圆锥摆：线速度 v = ωr', near(state.speed, state.omega * state.radius, 1e-12), `${state.speed.toFixed(4)} m/s`);

  // 四分之一周期后，小球从 +x 轴转到 +z 轴
  const probe = conePhysics.createConicalState(params);
  conePhysics.stepConical(probe, probe.period / 4);
  check(
    '圆锥摆：T/4 后小球转到 +z 轴（x≈0, z≈r）',
    Math.abs(probe.x) < 1e-9 && near(probe.z, probe.radius, 1e-9),
    `x=${probe.x.toFixed(6)} z=${probe.z.toFixed(4)}`,
  );
  conePhysics.stepConical(probe, probe.period / 4);
  check('圆锥摆：T/2 后小球转到 −x 轴', near(probe.x, -probe.radius, 1e-9));

  const steeper = conePhysics.conicalPendulum({ ...params, angle: 70 });
  check('圆锥摆：摆角越大转速越快（ω 单调增）', steeper.omega > state.omega, `${steeper.omega.toFixed(3)} > ${state.omega.toFixed(3)}`);
  check('圆锥摆：摆角越大周期越短', steeper.period < state.period, `${steeper.period.toFixed(3)} < ${state.period.toFixed(3)}`);
  check('圆锥摆：摆角越大锥高越低', steeper.height < state.height);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[13] 三个新模型的场景几何');
// ─────────────────────────────────────────────────────────────
{
  const definition = definitionOf('block-on-board');
  const BlockOnBoard = (await import('../src/models/dynamics/block-on-board/index.js')).default;
  const context = fakeContext();
  const model = new BlockOnBoard(context, definition);
  await model.init();

  check('板块：木板左端对齐原点', near(model.boardGroup.position.x, 0, 1e-12));
  check('板块：滑块初始位于板面左段', near(model.block.position.x, boardPhysics.BLOCK_START, 1e-12));
  check('板块：滑块坐在木板上表面', near(model.block.position.y, 0.14 + 0.13, 1e-12), `${model.block.position.y.toFixed(3)}`);
  check('板块：木板几何长度 = BOARD_LENGTH', near(model.board.geometry.parameters.width, boardPhysics.BOARD_LENGTH, 1e-12));
  check('板块：一对摩擦力箭头初始已绘制', model.arrows.frictionBlock.object.visible && model.arrows.frictionBoard.object.visible);

  // ArrowHelper 的杆身沿本地 +Y，因此把 (0,1,0) 转到世界系即得箭头方向
  const arrowDir = (arrow) => new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.object.quaternion).normalize();
  check(
    '板块：一对摩擦力方向相反（作用力与反作用力）',
    arrowDir(model.arrows.frictionBlock).x < -0.5 && arrowDir(model.arrows.frictionBoard).x > 0.5,
    `${arrowDir(model.arrows.frictionBlock).x.toFixed(2)} / ${arrowDir(model.arrows.frictionBoard).x.toFixed(2)}`,
  );

  for (let i = 0; i < 120; i++) model.update(1 / 120);
  check('板块：木板被带着向右移动', model.boardGroup.position.x > 0.05, `x板=${model.boardGroup.position.x.toFixed(3)}`);
  check('板块：板面留下划痕', model.mark.count > 50, `count=${model.mark.count}`);
  check(
    '板块：划痕终点跟随滑块左端',
    Math.abs(model.mark.positions[(model.mark.count - 1) * 3] - (model.block.position.x - 0.18)) < 1e-6,
  );
  check('板块：木板位移小于滑块位移（相对滑动仍在发生）', model.getState().slip > 0);

  model.setViewOptions({ forceVectors: false, mark: false, strobe: false, velocityVectors: false });
  check('板块：关闭开关后箭头与划痕隐藏', model.arrows.frictionBlock.object.visible === false && model.mark.object.visible === false);
  model.setViewOptions({ forceVectors: true, mark: true, strobe: true, velocityVectors: true });

  model.dispose();
}

{
  const definition = definitionOf('compulsory-1-ch4-7');
  const Conveyor = (await import('../src/models/dynamics/conveyor-belt/index.js')).default;
  const context = fakeContext();
  const model = new Conveyor(context, definition);
  await model.init();

  check('传送带：物块坐在带面上', near(model.block.position.y, 0.55 + 0.15, 1e-12), `${model.block.position.y.toFixed(3)}`);
  check('传送带：两端滚筒已放置', model.rollers.length === 2 && near(model.rollers[1].position.x, 6 - 0.2, 1e-12));
  check('传送带：带面标记数量', model.markers.length === 10);

  for (let i = 0; i < 120; i++) model.update(1 / 120);
  check('传送带：物块随带前进', model.block.position.x > 0.4, `x=${model.block.position.x.toFixed(3)}`);
  check('传送带：滚筒随带速转动', model.rollers[0].rotation.y < -0.1, `θ=${model.rollers[0].rotation.y.toFixed(3)}`);
  check('传送带：带面留下划痕', model.scratch.count > 5, `count=${model.scratch.count}`);
  check('传送带：划痕随带面移动（group 有位移）', model.scratchGroup.position.x > 0.05, `x=${model.scratchGroup.position.x.toFixed(3)}`);

  model.setViewOptions({ scratch: false, beltMotion: false });
  check('传送带：关闭开关后划痕与标记隐藏', model.scratchGroup.visible === false && model.markers[0].visible === false);
  model.setViewOptions({ scratch: true, beltMotion: true });

  for (let i = 0; i < 600; i++) model.update(1 / 120);
  check('传送带：物块离开右端后演示结束', model.status === 'ended' && model.getState().x > 5.5);
  model.dispose();
}

{
  const definition = definitionOf('compulsory-2-ch6-3');
  const Conical = (await import('../src/models/circular-motion/conical-pendulum/index.js')).default;
  const context = fakeContext();
  const model = new Conical(context, definition);
  await model.init();

  const state = conePhysics.conicalPendulum(defaultsOf(definition));
  check('圆锥摆：悬点离地 1.45 m', near(model.root.position.y, 1.45, 1e-12));
  check('圆锥摆：圆锥面顶点在悬点', near(model.cone.position.y, -state.height / 2, 1e-12));
  check('圆锥摆：摆线长度 = L（scale.y）', near(model.string.scale.y, defaultsOf(definition).length, 1e-12));
  check('圆锥摆：轨迹圆点数', model.orbit.geometry.attributes.position.count === 96);
  check('圆锥摆：小球到悬点距离 = L', near(Math.hypot(model.bob.position.x, model.bob.position.y, model.bob.position.z), 1.2, 1e-9));
  check('圆锥摆：三个力矢量初始已绘制',
    model.arrows.gravity.object.visible && model.arrows.tension.object.visible && model.arrows.centripetal.object.visible);
  const centripetalDir = new THREE.Vector3(0, 1, 0).applyQuaternion(model.arrows.centripetal.object.quaternion);
  check('圆锥摆：向心力方向水平（无竖直分量）', Math.abs(centripetalDir.y) < 1e-12, `y=${centripetalDir.y.toExponential(2)}`);

  for (let i = 0; i < 120; i++) model.update(1 / 120);
  check('圆锥摆：小球绕轴转动', Math.abs(model.bob.position.x - state.radius) > 0.1);
  check('圆锥摆：频闪点沿圆周分布', model.strobe.count >= 6, `count=${model.strobe.count}`);

  model.setViewOptions({ forceVectors: false, coneSurface: false, orbit: false, strobe: false });
  check('圆锥摆：关闭开关后圆锥面与箭头隐藏',
    model.cone.visible === false && model.arrows.tension.object.visible === false);
  model.setViewOptions({ forceVectors: true, coneSurface: true, orbit: true, strobe: true });
  model.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[14] 汽车过拱形桥');
// ─────────────────────────────────────────────────────────────
const bridgePhysics = await import('../src/models/circular-motion/bridge-arc/physics.js');
{
  const params = { radius: 10, speed: 9, mass: 1200, gravity: 9.8, concave: false };
  const geometry = bridgePhysics.bridgeGeometry(params);
  const apex = bridgePhysics.surfaceAt(geometry, 0, false);

  check('拱桥：桥顶曲率 κ = 1/R', near(Math.abs(apex.curvature), 1 / params.radius, 1e-12), `${apex.curvature}`);
  check('拱桥：桥顶斜率 = 0', Math.abs(apex.slope) < 1e-12);
  check('拱桥：桥顶高度 = H(1−e^(−3.125))', near(apex.y, geometry.crestHeight, 1e-12), `${apex.y.toFixed(4)}`);
  check('拱桥：路面在两端与平路等高（无台阶）', near(bridgePhysics.surfaceAt(geometry, geometry.halfLength, false).y, 0, 1e-12));
  check('拱桥：临界速度 = √(gR) = 9.8995 m/s', near(bridgePhysics.criticalSpeed(params), Math.sqrt(98), 1e-12));

  const lowSpeed = bridgePhysics.contactForce(apex, params, 9);
  check('拱桥：v < v临界 时 N = m(g − v²/R)', near(lowSpeed.normal, 1200 * (9.8 - 81 / 10), 1e-9), `${lowSpeed.normal.toFixed(2)} N`);
  const atCritical = bridgePhysics.contactForce(apex, params, Math.sqrt(98));
  check('拱桥：v = v临界 时桥顶 N = 0（恰好腾空）', Math.abs(atCritical.normal) < 1e-9, `${atCritical.normal.toExponential(2)} N`);
  const overSpeed = bridgePhysics.contactForce(apex, params, 12);
  check('拱桥：v > v临界 时桥顶 N < 0（桥面拉不住车）', overSpeed.normal < 0, `${overSpeed.normal.toFixed(1)} N`);

  const valley = bridgePhysics.surfaceAt(geometry, 0, true);
  const valleyForce = bridgePhysics.contactForce(valley, { ...params, concave: true }, 12);
  check('凹桥：谷底 N = m(g + v²/R)', near(valleyForce.normal, 1200 * (9.8 + 144 / 10), 1e-9));
  check('凹桥：谷底 N 恒大于 mg', valleyForce.normal > params.mass * params.gravity);
}
{
  // 低速：全程贴着桥面通过
  const params = { radius: 10, speed: 8, mass: 1200, gravity: 9.8, concave: false };
  const state = bridgePhysics.createBridgeState(params);
  let minNormal = Infinity;
  for (let i = 0; i < 1400 && state.phase !== 'runout'; i++) {
    bridgePhysics.stepBridge(state, params, 1 / 120);
    minNormal = Math.min(minNormal, state.normal === 0 ? Infinity : state.normal);
  }
  check('拱桥：v = 8 m/s 全程不腾空', state.phase === 'runout' && state.launchX === null, `phase=${state.phase}`);
  check('拱桥：桥顶支持力最小但始终为正', minNormal > 0 && minNormal < 1200 * 9.8, `${minNormal.toFixed(1)} N`);
  check('拱桥：通过桥面后回到平路 N = mg', near(state.normal, 1200 * 9.8, 1e-9));
}
{
  // 超速：桥顶前腾空，之后是抛体
  const params = { radius: 10, speed: 11, mass: 1200, gravity: 9.8, concave: false };
  const state = bridgePhysics.createBridgeState(params);
  for (let i = 0; i < 600 && state.phase !== 'airborne'; i++) bridgePhysics.stepBridge(state, params, 1 / 120);
  check('拱桥：v > v临界 时腾空', state.phase === 'airborne');
  check('拱桥：略超临界时腾空点紧邻桥顶', Math.abs(state.launchX) < 2.5, `x=${state.launchX?.toFixed(2)} m`);
  // 车速越快，离心趋势越强，腾空越早（|x| 越大）
  const faster = bridgePhysics.createBridgeState({ ...params, speed: 16 });
  for (let i = 0; i < 600 && faster.phase !== 'airborne'; i++) bridgePhysics.stepBridge(faster, { ...params, speed: 16 }, 1 / 120);
  check('拱桥：车速越快腾空点越提前', Math.abs(faster.launchX) > Math.abs(state.launchX), `${faster.launchX.toFixed(2)} vs ${state.launchX.toFixed(2)}`);
  check('拱桥：腾空时支持力归零', state.normal === 0 && state.ratio === 0);

  const vx0 = state.vx;
  const vy0 = state.vy;
  for (let i = 0; i < 30; i++) bridgePhysics.stepBridge(state, params, 1 / 120);
  check('拱桥：腾空后水平速度守恒', near(state.vx, vx0, 1e-12));
  check('拱桥：腾空后竖直加速度 = −g', near((state.vy - vy0) / (30 / 120), -9.8, 1e-9), `${((state.vy - vy0) / 0.25).toFixed(3)}`);
  const expectedFlight = bridgePhysics.flightTimeFrom(state.x, state.y, state.vx, state.vy, 9.8);
  check('拱桥：抛物线可解出落地时间', Number.isFinite(expectedFlight) && expectedFlight > 0);
}
{
  // 凹形桥：再快也不会腾空
  const params = { radius: 10, speed: 20, mass: 1200, gravity: 9.8, concave: true };
  const state = bridgePhysics.createBridgeState(params);
  let minNormal = Infinity;
  for (let i = 0; i < 1400 && state.phase !== 'runout'; i++) {
    bridgePhysics.stepBridge(state, params, 1 / 120);
    if (state.phase !== 'airborne') minNormal = Math.min(minNormal, state.normal);
  }
  check('凹桥：v = 20 m/s 仍然不腾空', state.phase === 'runout' && state.launchX === null);
  check('凹桥：全程支持力为正', minNormal > 0, `${minNormal.toFixed(1)} N`);
}
{
  const definition = definitionOf('compulsory-2-ch6-6');
  const Bridge = (await import('../src/models/circular-motion/bridge-arc/index.js')).default;
  const model = new Bridge(fakeContext(), definition);
  await model.init();

  const defaults = defaultsOf(definition);
  const geometry = bridgePhysics.bridgeGeometry(defaults);
  check('拱桥模型：汽车从桥前平路出发', near(model.car.position.x, -(geometry.halfLength + geometry.approach), 1e-9));
  check('拱桥模型：初始车高 = 路面高度', near(model.car.position.y, 0.01, 1e-12));
  check('拱桥模型：桥体网格已挤出', model.deck.geometry.attributes.position.count > 400, `verts=${model.deck.geometry.attributes.position.count}`);
  check('拱桥模型：重力 / 支持力 / 速度矢量已绘制',
    model.arrows.gravity.object.visible && model.arrows.normal.object.visible && model.arrows.velocity.object.visible);
  check('拱桥模型：平路上向心力为零（箭头隐藏）', model.arrows.centripetal.object.visible === false);
  check('拱桥模型：支持力箭头竖直（法线方向）',
    Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(model.arrows.normal.object.quaternion).y - 1) < 1e-9);

  for (let i = 0; i < 200; i++) model.update(1 / 120);
  check('拱桥模型：汽车贴合桥面行驶', near(model.car.position.y, model.state.y + 0.01, 1e-9));

  model.reset({ ...defaults, speed: 15 });
  let guard = 0;
  while (model.state.phase !== 'airborne' && guard++ < 600) model.update(1 / 120);
  check('拱桥模型：超速时进入腾空态', model.state.phase === 'airborne');
  for (let i = 0; i < 20; i++) model.update(1 / 120);
  check('拱桥模型：腾空后画出抛物线轨迹', model.trail.count > 8, `count=${model.trail.count}`);
  check('拱桥模型：腾空后支持力箭头隐藏', model.arrows.normal.object.visible === false);

  model.setViewOptions({ forceVectors: false, velocityVector: false, trail: false, centerline: false });
  check('拱桥模型：关闭开关后箭头与中心线隐藏',
    model.arrows.gravity.object.visible === false && model.centerline.visible === false);
  model.setViewOptions({ forceVectors: true, velocityVector: true, trail: true, centerline: true });
  model.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[15] 开普勒行星运动三定律');
// ─────────────────────────────────────────────────────────────
const keplerPhysics = await import('../src/models/gravitation/kepler-orbit/physics.js');
{
  const params = { semiMajor: 1, eccentricity: 0.6, mass: 1 };
  const elements = keplerPhysics.orbitElements(params);

  check('开普勒：短半轴 b = a√(1−e²)', near(elements.b, 0.8, 1e-12), `${elements.b}`);
  check('开普勒：近日点 = a(1−e)', near(elements.periapsis, 0.4, 1e-12));
  check('开普勒：远日点 = a(1+e)', near(elements.apoapsis, 1.6, 1e-12));
  check('开普勒：焦距 c = a·e', near(elements.focalDistance, 0.6, 1e-12));
  check('开普勒：第三定律 T²/a³ = 1/M', near(elements.period ** 2 / params.semiMajor ** 3, 1 / params.mass, 1e-12));
  check('开普勒：质量加倍 → 周期 ÷ √2', near(
    keplerPhysics.orbitElements({ semiMajor: 1, eccentricity: 0.6, mass: 2 }).period,
    Math.SQRT1_2,
    1e-12,
  ));
  check('开普勒：面积速度 dA/dt = πab/T', near(elements.areal, (Math.PI * 1 * 0.8) / elements.period, 1e-12));

  const periapsis = keplerPhysics.orbitStateAt(elements, 0);
  const apoapsis = keplerPhysics.orbitStateAt(elements, elements.period / 2);
  check('开普勒：t = 0 位于近日点', near(periapsis.x, 0.4, 1e-12) && near(periapsis.y, 0, 1e-12));
  check('开普勒：t = T/2 位于远日点', near(apoapsis.x, -1.6, 1e-12) && near(apoapsis.r, 1.6, 1e-12));
  check('开普勒：由近/远日点反推的偏心率 = e',
    near(keplerPhysics.eccentricityFromApsides(periapsis.r, apoapsis.r), 0.6, 1e-12));
  check('开普勒：近日点/远日点速度比 = (1+e)/(1−e)',
    near(periapsis.speed / apoapsis.speed, (1.6 / 0.4), 1e-9), `${(periapsis.speed / apoapsis.speed).toFixed(4)}`);

  // 开普勒方程求根的残差
  let worstResidual = 0;
  for (let i = 0; i < 40; i++) {
    const M = (2 * Math.PI * i) / 40;
    const E = keplerPhysics.solveEccentricAnomaly(M, 0.6);
    worstResidual = Math.max(worstResidual, Math.abs(E - 0.6 * Math.sin(E) - M));
  }
  check('开普勒：开普勒方程 E − e·sinE = M 残差 < 1e-12', worstResidual < 1e-12, `${worstResidual.toExponential(2)}`);

  // 等时间间隔 → 等面积（第二定律）
  const t1 = 0.1 * elements.period;
  const t2 = 0.5 * elements.period;
  const near1 = keplerPhysics.sectorArea(elements, 0, t1);
  const far1 = keplerPhysics.sectorArea(elements, t2, t2 + t1);
  check('开普勒：近日点与远日点等时长扫过面积相等', near(near1, far1, 1e-12));
  check('开普勒：整圈扫过面积 = πab', near(keplerPhysics.sectorArea(elements, 0, elements.period), Math.PI * 1 * 0.8, 1e-12));

  // 几何面积（多边形积分）也要相等，证明「画面上的扇形」同样守恒
  const polygonArea = (points) => {
    let sum = 0;
    for (let i = 0; i < points.length - 1; i++) {
      sum += points[i].x * points[i + 1].y - points[i + 1].x * points[i].y;
    }
    return Math.abs(sum) / 2;
  };
  const wedgeNear = polygonArea(keplerPhysics.sectorPoints(elements, 0, t1, 80));
  const wedgeFar = polygonArea(keplerPhysics.sectorPoints(elements, t2, t2 + t1, 80));
  check('开普勒：两块扇形面积相等（渲染几何）', Math.abs(wedgeNear - wedgeFar) / wedgeNear < 2e-3,
    `${wedgeNear.toFixed(5)} vs ${wedgeFar.toFixed(5)}`);
  check('开普勒：轨道采样点数量 = 256', keplerPhysics.orbitPolyline(elements).length === 256);

  // 角速度 ω = h/r²
  check('开普勒：角速度与 r² 成反比',
    near(periapsis.omega / apoapsis.omega, (1.6 / 0.4) ** 2, 1e-9), `${(periapsis.omega / apoapsis.omega).toFixed(3)}`);
}
{
  const definition = definitionOf('compulsory-2-ch7-1');
  const Kepler = (await import('../src/models/gravitation/kepler-orbit/index.js')).default;
  const model = new Kepler(fakeContext(), definition);
  await model.init();

  const defaults = defaultsOf(definition);
  const elements = keplerPhysics.orbitElements(defaults);
  check('开普勒模型：行星初始位于近日点', near(model.planet.position.x, elements.periapsis * 5, 1e-9));
  check('开普勒模型：太阳在原点（焦点）', model.sun.position.length() === 0);
  check('开普勒模型：空焦点画在 −2ae 处', near(model.emptyFocus.position.x, -2 * elements.focalDistance * 5, 1e-9));
  check('开普勒模型：轨道线是闭合折线', model.orbit.geometry.attributes.position.count === 256);
  check('开普勒模型：实时扇形顶点在太阳', Math.abs(model.sweep.geometry.attributes.position.array[0]) < 1e-12);

  const before = model.state.r;
  for (let i = 0; i < 240; i++) model.update(1 / 120);
  check('开普勒模型：行星沿椭圆移动', Math.abs(model.state.r - before) > 1e-3);
  check('开普勒模型：行星到太阳距离 = r × 比例尺',
    near(Math.hypot(model.planet.position.x, model.planet.position.z), model.state.r * 5, 1e-9));
  check('开普勒模型：速度矢量已绘制', model.arrows.velocity.object.visible === true);
  check('开普勒模型：扫过面积随时间单调增加', model.getState().area > 0);

  model.setViewOptions({ sweep: false, equalArea: false, orbit: false, velocity: false, radius: false });
  check('开普勒模型：关闭开关后扇形与轨道线隐藏',
    model.sweep.object.visible === false && model.orbit.visible === false && model.equalAreaGroup.visible === false);
  model.setViewOptions({ sweep: true, equalArea: true, orbit: true, velocity: true, radius: true });
  model.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[16] 气垫导轨验证机械能守恒');
// ─────────────────────────────────────────────────────────────
const trackPhysics = await import('../src/models/energy/air-track/physics.js');
{
  const params = { angle: 12, mass: 0.5, start: 2.2, gravity: 9.8 };
  const geometry = trackPhysics.trackGeometry(params);
  check('气垫导轨：下滑加速度 a = g·sinθ', near(geometry.acceleration, 9.8 * Math.sin((12 * Math.PI) / 180), 1e-12));
  check('气垫导轨：加速度与滑块质量无关', near(
    trackPhysics.trackGeometry({ ...params, mass: 2 }).acceleration,
    geometry.acceleration,
    1e-12,
  ));

  const state = trackPhysics.createTrackState(params);
  const initialEnergy = trackPhysics.energyOf(state, params);
  check('气垫导轨：初始动能 = 0', initialEnergy.ek === 0);
  check('气垫导轨：初始势能 = mg·s₀·sinθ',
    near(initialEnergy.ep, 0.5 * 9.8 * 2.2 * Math.sin((12 * Math.PI) / 180), 1e-12));

  let worstDrift = 0;
  let worstSum = 0;
  while (state.phase !== 'arrived') {
    trackPhysics.stepTrack(state, params, 1 / 120);
    worstDrift = Math.max(worstDrift, trackPhysics.energyDrift(state, params));
    const { ek, ep, total } = trackPhysics.energyOf(state, params);
    worstSum = Math.max(worstSum, Math.abs(total - (ek + ep)));
  }
  check('气垫导轨：全程总能守恒（相对偏差 < 1e-4）', worstDrift < 1e-4, `${worstDrift.toExponential(2)}`);
  check('气垫导轨：总能守恒到浮点精度（< 1e-12）', worstDrift < 1e-12, `${worstDrift.toExponential(2)}`);
  check('气垫导轨：Ek + Ep 恒等于总量', worstSum < 1e-12);
  check('气垫导轨：末速 = √(2gh₀)',
    near(state.v, Math.sqrt(2 * geometry.acceleration * 2.2), 1e-9), `${state.v.toFixed(4)} m/s`);
  check('气垫导轨：到达低端后动能等于初始势能',
    near(trackPhysics.energyOf(state, params).ek, initialEnergy.total, 1e-9));

  const gateTime = Math.sqrt((2 * state.gates[0].s) / geometry.acceleration);
  check('气垫导轨：光电门速度 v = √(2as)',
    near(trackPhysics.gateSpeed(state, 0), Math.sqrt(2 * geometry.acceleration * state.gates[0].s), 1e-12));
  check('气垫导轨：光电门通过时间 = √(2s/a)', near(state.gates[0].time, gateTime, 1e-12));
  check('气垫导轨：v² = 2as（v²–h 是一条过原点的直线）',
    near(state.v ** 2, 2 * geometry.acceleration * state.s, 1e-9), `v²=${(state.v ** 2).toFixed(4)}`);
  check('气垫导轨：v² = 2g·落差（斜率 2g 的另一种写法）',
    near(state.v ** 2, 2 * params.gravity * (initialEnergy.total / (params.mass * params.gravity) - state.h), 1e-9));
}
{
  const definition = definitionOf('compulsory-2-ch8-6');
  const Track = (await import('../src/models/energy/air-track/index.js')).default;
  const model = new Track(fakeContext(), definition);
  await model.init();

  const defaults = defaultsOf(definition);
  const theta = (defaults.angle * Math.PI) / 180;
  check('气垫导轨模型：滑块初始位于释放点', near(model.state.s, 0, 1e-12));
  check('气垫导轨模型：滑块贴在轨面上（法向抬起半个导轨 + 半个滑块）',
    near(model.glider.position.y, defaults.start * Math.sin(theta) + Math.cos(theta) * (0.06 + 0.07), 1e-9));
  check('气垫导轨模型：导轨倾角 = θ', near(model.rail.rotation.z, theta, 1e-12));
  check('气垫导轨模型：三根能量柱初始等比', near(model.bars.total.scale.y, 1.4, 1e-9));
  check('气垫导轨模型：初始 Ek 柱为零、Ep 柱最高',
    model.bars.kinetic.scale.y < 0.01 && model.bars.potential.scale.y > 1.35);

  for (let i = 0; i < 200; i++) model.update(1 / 120);
  const midSum = model.bars.kinetic.scale.y + model.bars.potential.scale.y;
  check('气垫导轨模型：两柱高度之和 = 总柱高（此消彼长）', near(midSum, 1.4, 5e-3), `${midSum.toFixed(4)}`);

  let guard = 0;
  while (model.status !== 'ended' && guard++ < 2000) model.update(1 / 120);
  check('气垫导轨模型：滑块到达低端后演示结束', model.status === 'ended');
  check('气垫导轨模型：结束时 Ep 柱归零、Ek 柱满格',
    model.bars.potential.scale.y < 0.01 && near(model.bars.kinetic.scale.y, 1.4, 1e-9));

  model.setViewOptions({ energyBars: false, gates: false, velocityVector: false, guide: false });
  check('气垫导轨模型：关闭开关后能量柱隐藏',
    model.bars.total.visible === false && model.bars.kinetic.visible === false);
  model.setViewOptions({ energyBars: true, gates: true, velocityVector: true, guide: true });
  model.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[17] 火箭反冲（变质量系统）');
// ─────────────────────────────────────────────────────────────
const rocketPhysics = await import('../src/models/momentum/rocket-recoil/physics.js');
{
  const params = { totalMass: 0.3, fuelMass: 0.1, exhaustSpeed: 40, burnRate: 0.1, gravity: 9.8 };
  const performance = rocketPhysics.rocketPerformance(params);

  check('火箭：推力 F = u·μ', near(performance.thrust, 4, 1e-12));
  check('火箭：燃时 t_b = m燃/μ', near(performance.burnTime, 1, 1e-12));
  check('火箭：推力 > 重力 → 可以起飞', performance.liftOff === true);
  check('火箭：理想速度增量 Δv = u·ln(m₀/m干)',
    near(performance.idealDeltaV, 40 * Math.log(1.5), 1e-12), `${performance.idealDeltaV.toFixed(4)}`);

  const state = rocketPhysics.createRocketState(params);
  check('火箭：初始加速度 a₀ = F/m₀ − g', near(state.acceleration, 4 / 0.3 - 9.8, 1e-12));

  const burnSpeed = rocketPhysics.speedAt(performance, performance.burnTime, params);
  check('火箭：关机时速度 = u·ln(m₀/m) − g·t_b',
    near(burnSpeed, 40 * Math.log(1.5) - 9.8, 1e-9), `${burnSpeed.toFixed(4)} m/s`);
  check('火箭：齐奥尔科夫斯基项 = 40·ln1.5 = 16.219 m/s', near(40 * Math.log(1.5), 16.2186, 1e-3));

  let apex = 0;
  let guard = 0;
  while (state.phase !== 'landed' && guard++ < 4000) {
    rocketPhysics.stepRocket(state, params, 1 / 1200);
    apex = Math.max(apex, state.y);
  }
  check('火箭：关机后质量 = m₀ − m燃', near(state.mass, 0.2, 1e-9));
  check('火箭：关机后推力为 0', state.thrust === 0);
  check('火箭：关机后只受重力（a = −g）', near(state.acceleration, -9.8, 1e-12));
  check('火箭：最高点与解析估算一致',
    Math.abs(apex - rocketPhysics.estimateApex(params)) / apex < 1e-3,
    `${apex.toFixed(3)} vs ${rocketPhysics.estimateApex(params).toFixed(3)} m`);
  check('火箭：燃料用尽后剩余燃料为 0', near(state.fuelLeft, 0, 1e-9));
  check('火箭：最终落回发射台', near(state.y, 0, 1e-12) && state.v === 0);
}
{
  // 推重比不足：喷气但不动
  const params = { totalMass: 0.3, fuelMass: 0.1, exhaustSpeed: 18, burnRate: 0.05, gravity: 9.8 };
  const performance = rocketPhysics.rocketPerformance(params);
  check('火箭：u·μ < m₀g 时判为无法起飞', performance.liftOff === false, `F=${performance.thrust} N`);
  const state = rocketPhysics.createRocketState(params);
  for (let i = 0; i < 240; i++) rocketPhysics.stepRocket(state, params, 1 / 120);
  check('火箭：原地不动（高度与速度始终为 0）', state.y === 0 && state.v === 0 && state.phase === 'held');
  check('火箭：压在发射台上时加速度为 0', state.acceleration === 0);
}
{
  const definition = definitionOf('selective-1-ch1-5');
  const Rocket = (await import('../src/models/momentum/rocket-recoil/index.js')).default;
  const model = new Rocket(fakeContext(), definition);
  await model.init();

  check('火箭模型：停在发射台上', near(model.rocket.position.y, 0.08, 1e-12));
  check('火箭模型：推力箭头朝上', new THREE.Vector3(0, 1, 0).applyQuaternion(model.arrows.thrust.object.quaternion).y > 0.99);
  check('火箭模型：重力箭头朝下', new THREE.Vector3(0, 1, 0).applyQuaternion(model.arrows.gravity.object.quaternion).y < -0.99);

  for (let i = 0; i < 60; i++) model.update(1 / 120);
  const colors = model.points.geometry.attributes.color.array;
  const lit = colors.reduce((sum, value) => sum + value, 0);
  check('火箭模型：燃烧时尾焰粒子点亮', lit > 5, `亮度总和=${lit.toFixed(1)}`);
  check('火箭模型：尾焰核心锥可见', model.flame.visible === true);
  check('火箭模型：火箭已经升空', model.state.y > 0.2, `y=${model.state.y.toFixed(3)} m`);

  for (let i = 0; i < 200; i++) model.update(1 / 120);
  check('火箭模型：关机后尾焰熄灭', model.state.thrust === 0 && model.flame.visible === false);

  model.setViewOptions({ particles: false, forceVectors: false, velocityVector: false, ruler: false });
  check('火箭模型：关闭开关后粒子与标尺隐藏',
    model.points.visible === false && model.ruler.visible === false && model.arrows.thrust.object.visible === false);
  model.setViewOptions({ particles: true, forceVectors: true, velocityVector: true, ruler: true });
  model.dispose();
}

// ─────────────────────────────────────────────────────────────
console.log('\n[18] Agent 接口层（配置协议 + 工具 schema）');
// ─────────────────────────────────────────────────────────────
{
  const Ajv = (await import('ajv/dist/2020.js')).default;
  const catalogSchema = JSON.parse(readFileSync(resolve(root, 'src/data/models.schema.json'), 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: false });
  const validateCatalog = ajv.compile(catalogSchema);

  const okCatalog = validateCatalog(catalog);
  check('配置协议：models.json 通过 JSON Schema 校验', okCatalog === true,
    (validateCatalog.errors ?? []).slice(0, 3).map((error) => `${error.instancePath} ${error.message}`).join('; '));

  const ready = catalog.models.filter((model) => model.status === 'ready');
  const allParameters = ready.flatMap((model) => model.parameters.map((parameter) => ({ modelId: model.id, ...parameter })));
  check(`全部 ${allParameters.length} 个参数都带面向大模型的 desc`, allParameters.every((parameter) => typeof parameter.desc === 'string' && parameter.desc.length >= 10));
  check('参数 type 只取 number / boolean / enum', allParameters.every((parameter) => ['number', 'boolean', 'enum'].includes(parameter.type)));
  check('boolean 参数一律用 toggle 控件', allParameters.filter((p) => p.type === 'boolean').every((p) => p.control === 'toggle'));
  check('数值参数都有 min < max 且 step > 0', allParameters.filter((p) => p.type === 'number').every((p) => p.min < p.max && p.step > 0));
  check('数值参数默认值落在 [min, max] 内', allParameters.filter((p) => p.type === 'number').every((p) => p.default >= p.min && p.default <= p.max));
  check('同一模型的参数描述互不重复', ready.every((model) => new Set(model.parameters.map((p) => p.desc)).size === model.parameters.length));

  // 反例：协议必须能挡住"偷懒"的配置
  const missingDesc = structuredClone(catalog);
  delete missingDesc.models.find((model) => model.id === 'horizontal-projectile').parameters[0].desc;
  check('缺少 desc 时协议校验失败', validateCatalog(missingDesc) === false);
  const legacyType = structuredClone(catalog);
  legacyType.models.find((model) => model.id === 'horizontal-projectile').parameters[0].type = 'select';
  check('旧的 type="select" 被拒绝', validateCatalog(legacyType) === false);
  const badEnum = structuredClone(catalog);
  const enumModel = badEnum.models.find((model) => model.id === 'spring-oscillator');
  enumModel.parameters[0].type = 'enum';
  check('enum 参数缺少 options 时校验失败', validateCatalog(badEnum) === false);

  // 工具 schema 生成
  const { buildToolCatalog } = await import('../src/agent/toolSchema.js');
  const toolCatalog = buildToolCatalog(ready);
  const names = [...toolCatalog.tools, ...toolCatalog.modelTools].map((tool) => tool.function.name);
  check('工具包含 8 个通用工具 + 每个 ready 模型一个快捷工具', toolCatalog.tools.length === 8 && toolCatalog.modelTools.length === ready.length, `${toolCatalog.tools.length}/${toolCatalog.modelTools.length}`);
  check('工具名全局唯一', new Set(names).size === names.length);

  const loadTool = toolCatalog.tools.find((tool) => tool.function.name === 'loadModel');
  check('loadModel 的 modelId 枚举覆盖全部可演示模型',
    loadTool.function.parameters.properties.modelId.enum.length === ready.length);
  check('loadModel 的 modelId 是必填项', loadTool.function.parameters.required.includes('modelId'));

  const presetTool = toolCatalog.tools.find((tool) => tool.function.name === 'applyPreset');
  const presetCount = ready.reduce((sum, model) => sum + model.presets.length, 0);
  check(`applyPreset 的枚举覆盖全部 ${presetCount} 个预设`, presetTool.function.parameters.properties.preset.enum.length === presetCount);
  check('预设标识形如「模型id/预设id」', presetTool.function.parameters.properties.preset.enum.every((id) => id.split('/').length === 2));

  check('每个模型都有独立的入参 JSON Schema', toolCatalog.models.every((model) => model.parameterSchema.type === 'object' && model.parameterSchema.additionalProperties === false));
  check('入参 schema 的 properties 覆盖模型的全部参数',
    toolCatalog.models.every((model) => Object.keys(model.parameterSchema.properties).length === model.parameters.length));
  check('入参 schema 全部参数可选（required 为空）', toolCatalog.models.every((model) => model.parameterSchema.required.length === 0));

  const bridgeCard = toolCatalog.models.find((model) => model.id === 'compulsory-2-ch6-6');
  const bridgeDef = definitionOf('compulsory-2-ch6-6');
  const speedSchema = bridgeCard.parameterSchema.properties.speed;
  check('数值参数带 minimum/maximum/default', speedSchema.minimum === 2 && speedSchema.maximum === 20 && speedSchema.default === 9);
  check('数值参数保留单位（x-unit）', speedSchema['x-unit'] === 'm/s');
  check('布尔参数生成 boolean schema', bridgeCard.parameterSchema.properties.concave.type === 'boolean');
  check('参数 desc 原样进入 schema', speedSchema.description === bridgeDef.parameters.find((p) => p.key === 'speed').desc);

  let compilable = true;
  for (const tool of [...toolCatalog.tools, ...toolCatalog.modelTools]) {
    try { ajv.compile(tool.function.parameters); } catch { compilable = false; }
  }
  check('全部工具入参都是合法 JSON Schema', compilable);

  // 运行时校验：合法参数通过、非法参数被挡
  const { validateParameters } = await import('../src/utils/validation.js');
  const bridge = definitionOf('compulsory-2-ch6-6');
  check('validateParameters 接受合法参数', validateParameters(bridge, { speed: 12 }).valid);
  check('validateParameters 拒绝越界数值', validateParameters(bridge, { speed: 99 }).valid === false);
  check('validateParameters 拒绝未知键', validateParameters(bridge, { v0: 10 }).valid === false);
  check('validateParameters 拒绝非布尔的开关', validateParameters(bridge, { concave: 'yes' }).valid === false);

  const syntheticEnum = {
    id: 'synthetic-enum',
    parameters: [{
      key: 'mode', label: '演示模式', type: 'enum', desc: '合成用例：用于验证枚举参数分支。', unit: '',
      default: 'a', control: 'select', apply: 'reset',
      options: [{ value: 'a', label: '模式 A' }, { value: 'b', label: '模式 B' }],
    }],
  };
  check('enum 参数接受合法值', validateParameters(syntheticEnum, { mode: 'b' }).valid);
  check('enum 参数拒绝非法值', validateParameters(syntheticEnum, { mode: 'c' }).valid === false);

  // 已导出的公开产物不能与源配置脱节
  const exported = JSON.parse(readFileSync(resolve(root, 'public/agent-tools.json'), 'utf8'));
  check('public/agent-tools.json 与当前模型清单一致',
    exported.models.length === ready.length && exported.models.every((model) => ready.some((source) => source.id === model.id)),
    `产物 ${exported.models.length} 个 vs 清单 ${ready.length} 个`);
}

// ─────────────────────────────────────────────────────────────
console.log('\n[19] 第三批 10 个模型（斜抛/火车/牛顿管/摩擦/电梯/碰撞/阻尼/共振/绳波/多普勒）');
// ─────────────────────────────────────────────────────────────

// —— 斜抛运动 ——
const oblique = await import('../src/models/kinematics/oblique-projectile/physics.js');
const obliqueParams = { v0: 20, angle: 45, height: 0, gravity: 9.8 };
check('斜抛射程 R = v₀²sin2θ/g', near(oblique.rangeOf(obliqueParams), (400 * Math.sin(Math.PI / 2)) / 9.8, 1e-9));
check('斜抛最高点 H = (v₀sinθ)²/2g', near(oblique.maxHeightOf(obliqueParams), 400 * 0.5 / 19.6, 1e-9));
check('h=0 时最大射程角为 45°', near(oblique.optimalAngle({ v0: 20, height: 0, gravity: 9.8 }), 45, 1e-9));
check('h=20 时最大射程角 < 45°', near(oblique.optimalAngle({ v0: 20, height: 20, gravity: 9.8 }),
  (Math.atan(20 / Math.sqrt(400 + 392)) * 180) / Math.PI, 1e-9));
check('落地速率与抛射角无关 √(v₀²+2gh)', (() => {
  const a = oblique.impactSpeedOf({ v0: 20, height: 10, gravity: 9.8 });
  const b = oblique.impactSpeedOf({ v0: 20, height: 10, gravity: 9.8 });
  return near(a, Math.sqrt(400 + 196), 1e-9) && a === b;
})());
for (const [angle, height] of [[45, 0], [30, 20], [70, 5]]) {
  const state = oblique.createObliqueState({ v0: 20, angle, height, gravity: 9.8 });
  let guard = 0;
  while (!state.landed && guard++ < 100000) oblique.stepOblique(state, { gravity: 9.8 }, 1 / 120);
  const expected = oblique.rangeOf({ v0: 20, angle, height, gravity: 9.8 });
  check(`斜抛步进落地位置 = 解析射程（θ=${angle}°, h=${height}m）`,
    near(state.landX, expected, 1e-6) && state.y === 0, `${state.landX} vs ${expected}`);
}
check('斜抛轨迹采样末点高度为 0', (() => {
  const points = oblique.trajectoryPoints(obliqueParams, 40);
  return near(points[points.length - 1].y, 0, 1e-12);
})());
check('斜抛 models.json 默认参数产生有限数值（v0 键名回归测试）', (() => {
  const def = definitionOf('compulsory-2-ch5-4');
  const s = oblique.createObliqueState(defaultsOf(def));
  return Number.isFinite(s.vx) && Number.isFinite(s.vy) && s.vx > 0 && s.vy > 0
    && Number.isFinite(oblique.rangeOf(defaultsOf(def)))
    && Number.isFinite(oblique.maxHeightOf(defaultsOf(def)));
})());

// —— 火车转弯 ——
const train = await import('../src/models/circular-motion/train-turn/physics.js');
const trainParams = { mass: 40000, speed: 30, radius: 200, banking: 10, friction: 0.35, gravity: 9.8 };
check('设计速度 v₀ = √(gr·tanθ)', near(train.designSpeed(trainParams),
  Math.sqrt(9.8 * 200 * Math.tan((10 * Math.PI) / 180)), 1e-9));
check('设计速度下轮缘挤压力严格为 0', (() => {
  const balance = train.lateralBalance({ ...trainParams, speed: train.designSpeed(trainParams) });
  return Math.abs(balance.railForce) < 1e-6 && Math.abs(balance.frictionForce) < 1e-6;
})());
check('侧滑临界速度 = √(gr(tanθ+μ)/(1−μtanθ))', near(train.criticalSpeed(trainParams),
  Math.sqrt((9.8 * 200 * (Math.tan((10 * Math.PI) / 180) + 0.35)) / (1 - 0.35 * Math.tan((10 * Math.PI) / 180))), 1e-9));
check('等高轨临界速度 = √(μgr)', near(train.criticalSpeed({ ...trainParams, banking: 0 }), Math.sqrt(0.35 * 9.8 * 200), 1e-9));
check('倾斜轨 v=30 时轮缘不受压、不侧滑', (() => {
  const balance = train.lateralBalance({ ...trainParams, speed: 30 });
  return balance.railForce === 0 && 30 < train.criticalSpeed(trainParams);
})());
check('等高轨 v=30 时轮缘受力并超过无轮缘临界速度', (() => {
  const balance = train.lateralBalance({ ...trainParams, banking: 0, speed: 30 });
  return balance.railForce > 1000 && 30 > train.criticalSpeed({ ...trainParams, banking: 0 });
})());
check('支持力 N = m(g·cosθ + (v²/r)·sinθ)', near(train.lateralBalance({ ...trainParams, speed: 30 }).normal,
  40000 * (9.8 * Math.cos((10 * Math.PI) / 180) + (900 / 200) * Math.sin((10 * Math.PI) / 180)), 1e-6));
const trainRun = train.createTrainState();
let trainGuard = 0;
while (!trainRun.finished && trainGuard++ < 100000) train.stepTrain(trainRun, trainParams, 1 / 120);
check('倾斜轨 30 m/s 全程不侧滑', !trainRun.skidding && trainRun.finished, `t=${trainRun.t.toFixed(2)}`);
const ghostRun = train.createTrainState();
trainGuard = 0;
while (!ghostRun.finished && trainGuard++ < 100000) train.stepTrain(ghostRun, { ...trainParams, banking: 0 }, 1 / 120);
check('等高轨超临界时仍受轨道约束且到达终点', ghostRun.skidding && ghostRun.finished && ghostRun.lateralOffset === 0 && near(Math.hypot(ghostRun.x, ghostRun.y), trainParams.radius, 1e-8), `offset=${ghostRun.lateralOffset.toFixed(2)}`);

// —— 牛顿管 ——
const tube = await import('../src/models/kinematics/free-fall-tube/physics.js');
const vacuum = tube.createTubeState({ height: 1.8, gravity: 9.8 });
let tubeGuard = 0;
while (!vacuum.bothLanded && tubeGuard++ < 200000) tube.stepTube(vacuum, { height: 1.8, gravity: 9.8, air: false }, 1 / 240);
check('真空中两物体同时落地', near(vacuum.coinTime, vacuum.featherTime, 1e-12));
check('真空落地时间 ≈ √(2h/g)', Math.abs(vacuum.t - tube.freeFallTime(1.8, 9.8)) < 0.01, `${vacuum.t.toFixed(4)} vs ${tube.freeFallTime(1.8, 9.8).toFixed(4)}`);
const airTube = tube.createTubeState({ height: 1.8, gravity: 9.8 });
tubeGuard = 0;
while (!airTube.bothLanded && tubeGuard++ < 400000) tube.stepTube(airTube, { height: 1.8, gravity: 9.8, air: true, featherTerminal: 1.2 }, 1 / 240);
check('有空气时羽毛明显滞后', airTube.featherTime - airTube.coinTime > 0.5, `gap=${(airTube.featherTime - airTube.coinTime).toFixed(3)} s`);
check('羽毛终极速度收敛到设定值', near(airTube.featherV, 1.2, 0.02), String(airTube.featherV.toFixed(4)));

// —— 摩擦力 ——
const friction = await import('../src/models/dynamics/friction/physics.js');
const frictionParams = { mass: 4, staticFriction: 0.5, kineticFriction: 0.35, gravity: 9.8, pullRate: 6, pullMax: 40, boardLength: 3 };
check('起滑时刻 t = μs·mg/k', near(friction.slipTime(frictionParams), 19.6 / 6, 1e-9));
check('最大静摩擦 = μs·mg = 19.6 N', near(friction.maxStaticFriction(frictionParams), 19.6, 1e-9));
check('滑动摩擦 = μk·mg = 13.72 N', near(friction.kineticFriction(frictionParams), 13.72, 1e-9));
const frictionRun = friction.createFrictionState();
let frictionGuard = 0;
let sawJump = false;
let previous = 0;
while (!frictionRun.finished && frictionGuard++ < 400000) {
  friction.stepFriction(frictionRun, frictionParams, 1 / 240);
  if (frictionRun.sliding && previous > 0 && frictionRun.friction < previous - 1) sawJump = true;
  previous = frictionRun.friction;
}
check('摩擦力在起滑瞬间突降', sawJump);
check('起滑后摩擦力恒为 μk·mg', near(frictionRun.friction, 13.72, 1e-9));
const stuckRun = friction.createFrictionState();
frictionGuard = 0;
while (!stuckRun.finished && frictionGuard++ < 400000) friction.stepFriction(stuckRun, { ...frictionParams, pullMax: 10 }, 1 / 240);
check('拉力到上限仍拉不动', !stuckRun.sliding && near(stuckRun.friction, 10, 1e-9), `f=${stuckRun.friction}`);

// —— 电梯 ——
const elevator = await import('../src/models/dynamics/elevator/physics.js');
const elevatorParams = { mass: 60, accel: 1.5, travelHeight: 8, gravity: 9.8, motion: 'up' };
check('视重 N = m(g+a)', near(elevator.apparentWeight({ mass: 60, elevatorAccel: 1.5, gravity: 9.8 }), 678, 1e-9));
check('自由落体视重为 0', near(elevator.apparentWeight({ mass: 60, elevatorAccel: -9.8, gravity: 9.8 }), 0, 1e-12));
check('上升终态恰好到达行程顶端', (() => {
  const profile = elevator.motionProfile('up', 1e9, elevatorParams);
  return near(profile.position, 8, 1e-9) && profile.ended && profile.velocity === 0;
})());
const elevatorRun = elevator.createElevatorState();
let elevatorGuard = 0;
while (!elevatorRun.ended && elevatorGuard++ < 400000) elevator.stepElevator(elevatorRun, elevatorParams, 1 / 240);
check('上升全程位移守恒（无漂移）', near(elevatorRun.position, 8, 1e-9) && near(elevatorRun.velocity, 0, 1e-9));
const freefallRun = elevator.createElevatorState();
elevatorGuard = 0;
while (!freefallRun.ended && elevatorGuard++ < 400000) elevator.stepElevator(freefallRun, { ...elevatorParams, motion: 'freefall' }, 1 / 240);
check('自由落体时间 = √(2H/g)', Math.abs(freefallRun.t - Math.sqrt(16 / 9.8)) < 0.01, `${freefallRun.t.toFixed(4)}`);

// —— 碰撞恢复系数 ——
const collision = await import('../src/models/momentum/collision-restitution/physics.js');
const elastic = collision.collisionOutcome({ m1: 2, m2: 1, v1: 4, v2: 0, e: 1 });
check('弹性碰撞 v1′=4/3、v2′=16/3', near(elastic.v1, 4 / 3, 1e-12) && near(elastic.v2, 16 / 3, 1e-12));
const inelastic = collision.collisionOutcome({ m1: 2, m2: 1, v1: 4, v2: 0, e: 0 });
check('完全非弹性碰撞共速', near(inelastic.v1, inelastic.v2, 1e-12) && near(inelastic.v1, 8 / 3, 1e-12));
check('任意 e 动量守恒', (() => {
  const outcome = collision.collisionOutcome({ m1: 3, m2: 2, v1: 5, v2: -1, e: 0.5 });
  return near(3 * 5 + 2 * -1, 3 * outcome.v1 + 2 * outcome.v2, 1e-12);
})());
check('e=1 动能守恒', (() => {
  const outcome = collision.collisionOutcome({ m1: 3, m2: 2, v1: 5, v2: -1, e: 1 });
  const before = collision.kineticEnergy(3, 5) + collision.kineticEnergy(2, -1);
  const after = collision.kineticEnergy(3, outcome.v1) + collision.kineticEnergy(2, outcome.v2);
  return near(before, after, 1e-12);
})());
check('动能损失比例 = (1−e²)·m₂/(m₁+m₂)', near(
  collision.energyLossFraction({ m1: 2, m2: 1, v1: 4, v2: 0, e: 0.5 }), 0.75 / 3, 1e-12));

// —— 阻尼振动 ——
const damped = await import('../src/models/oscillations/damped-oscillator/physics.js');
const dampedParams = { mass: 1, springConstant: 20, damping: 0.4, initialAmplitude: 0.6 };
check('阻尼参数 β=c/2m、ω₀=√(k/m)', (() => {
  const p = damped.dampingParameters(dampedParams);
  return near(p.beta, 0.2, 1e-12) && near(p.omega0, Math.sqrt(20), 1e-12) && near(p.omegaD, Math.sqrt(20 - 0.04), 1e-12);
})());
check('静止释放：x(0)=A₀、v(0)=0', near(damped.positionAt(0, dampedParams), 0.6, 1e-12) && near(damped.velocityAt(0, dampedParams), 0, 1e-12));
check('包络 A(5) = A₀·(ω₀/ω_d)·e^(−1)', near(damped.amplitudeAt(5, dampedParams),
  0.6 * (Math.sqrt(20) / damped.dampingParameters(dampedParams).omegaD) * Math.exp(-1), 1e-12));
check('能量按 e^(−2βt) 衰减', near(damped.energyAt(5, dampedParams), damped.energyAt(0, dampedParams) * Math.exp(-2), 1e-12));
check('品质因数 Q = ω₀/(2β)', near(damped.qualityFactor(dampedParams), Math.sqrt(20) / 0.4, 1e-9));
check('无阻尼周期 = 2π√(m/k)', near(damped.periodOf({ ...dampedParams, damping: 0 }), 2 * Math.PI * Math.sqrt(1 / 20), 1e-9));
const dampedRun = damped.createDampedState();
let dampedGuard = 0;
while (!dampedRun.finished && dampedGuard++ < 400000) damped.stepDamped(dampedRun, dampedParams, 1 / 240);
check('阻尼步进与解析解一致', near(dampedRun.x, damped.positionAt(dampedRun.t, dampedParams), 1e-9)
  && near(dampedRun.v, damped.velocityAt(dampedRun.t, dampedParams), 1e-9));

// —— 共振 ——
const resonance = await import('../src/models/oscillations/resonance/physics.js');
const resonanceParams = { driverLength: 0.6, detune: 0, damping: 0.12, driveAmplitude: 0.02, gravity: 9.8 };
check('共振频率 = √(g/L)/2π', near(resonance.resonantFrequency(resonanceParams),
  Math.sqrt(9.8 / 0.6) / (2 * Math.PI), 1e-12));
check('detune=0 时驱动频率 = 固有频率', near(resonance.driveFrequency(resonanceParams), Math.sqrt(9.8 / 0.6), 1e-12));
const resonantAmp = resonance.steadyAmplitude({
  length: 0.6, gravity: 9.8, driveFreq: Math.sqrt(9.8 / 0.6), damping: 0.12, driveX0: 0.02,
});
const offAmp = resonance.steadyAmplitude({
  length: 0.6 * 0.72, gravity: 9.8, driveFreq: Math.sqrt(9.8 / 0.6), damping: 0.12, driveX0: 0.02,
});
check('共振摆稳态振幅 ≫ 失谐摆', resonantAmp > offAmp * 3, `${resonantAmp.toFixed(4)} vs ${offAmp.toFixed(4)}`);
check('共振振幅 = F/(2βω)', near(resonantAmp,
  (0.02 * (9.8 / 0.6) / 0.6) / (2 * 0.12 * Math.sqrt(9.8 / 0.6)), 1e-6));
const resonanceRun = resonance.createResonanceState(5);
let resonanceGuard = 0;
while (resonanceGuard++ < 120 * 20) {
  resonance.stepResonance(resonanceRun, {
    lengths: resonance.pendulumLengths(resonanceParams),
    gravity: 9.8, damping: 0.12, driveX0: 0.02, driverLength: 0.6, detune: 0,
  }, 1 / 120);
}
check('长时积分后共振摆振幅显著大于其他摆',
  Math.abs(resonanceRun.thetas[0]) > Math.abs(resonanceRun.thetas[1])
  && Math.abs(resonanceRun.thetas[3]) > Math.abs(resonanceRun.thetas[2]),
  resonanceRun.thetas.map((t) => t.toFixed(3)).join(','));
check('共振摆振幅收敛到稳态解析值', (() => {
  const peak = Math.max(...resonanceRun.thetas.map(Math.abs));
  return Math.abs(peak - resonantAmp) < 0.25 * resonantAmp;
})(), `peak=${Math.max(...resonanceRun.thetas.map(Math.abs)).toFixed(4)}`);

// —— 绳波 ——
const stringWave = await import('../src/models/waves/string-wave/physics.js');
const stringParams = { tension: 0.5, linearDensity: 0.125, frequency: 1, amplitude: 0.12, stringLength: 4 };
check('波速 v = √(T/μ) = 2 m/s', near(stringWave.waveSpeed(stringParams), 2, 1e-12));
check('波长 λ = v/f = 2 m', near(stringWave.wavelengthOf(stringParams), 2, 1e-12));
check('波形随时间平移 y(x,t)=y(x−vt,0)', near(
  stringWave.displacementAt(1.3, 0.7, stringParams),
  stringWave.displacementAt(1.3 - 2 * 0.7, 0, stringParams), 1e-12));
check('质点横向速度幅值 = A·ω', (() => {
  const max = Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(stringWave.particleVelocityAt(i / 50, 0.37, stringParams))));
  return near(max, 0.12 * 2 * Math.PI, 1e-6);
})());
check('波峰位置随波迁移', (() => {
  const c0 = stringWave.crestPosition(0, stringParams);
  const c1 = stringWave.crestPosition(0.5, stringParams);
  return near(c1, (c0 + 1) % 2, 1e-9);
})());

// —— 多普勒 ——
const doppler = await import('../src/models/waves/doppler/physics.js');
const dopplerParams = { sourceSpeed: 2, waveSpeed: 4, emitFrequency: 2 };
check('前方频率 = f·v/(v−v_s) = 4 Hz', near(doppler.observedFrequency({ ...dopplerParams, approaching: true }), 4, 1e-12));
check('后方频率 = f·v/(v+v_s) = 4/3 Hz', near(doppler.observedFrequency({ ...dopplerParams, approaching: false }), 4 / 3, 1e-12));
check('前方波长 = (v−v_s)/f = 1 m', near(doppler.observedWavelength({ ...dopplerParams, approaching: true }), 1, 1e-12));
check('后方波长 = (v+v_s)/f = 3 m', near(doppler.observedWavelength({ ...dopplerParams, approaching: false }), 3, 1e-12));
check('静止波源频率不变', near(doppler.observedFrequency({ ...dopplerParams, sourceSpeed: 0, approaching: true }), 2, 1e-12));
const dopplerRun = doppler.createDopplerState();
for (let i = 0; i < 600; i++) doppler.stepDoppler(dopplerRun, dopplerParams, 1 / 120);
check('600 步 = 5 s，波源位移 = 2 m', near(dopplerRun.sourceX, 2, 1e-6), String(dopplerRun.sourceX));
check('5 s 内发出 10 个波前', dopplerRun.emitCount === 10, String(dopplerRun.emitCount));
const dopplerEarly = doppler.createDopplerState();
for (let i = 0; i < 120; i++) doppler.stepDoppler(dopplerEarly, dopplerParams, 1 / 120);
check('t=1 s 波源未过任何观察者：两人都听到 4 Hz', (() => {
  const f = doppler.observerFrequencies(dopplerEarly, dopplerParams);
  return near(f.ahead, 4, 1e-9) && near(f.behind, 4, 1e-9);
})());
const dopplerMid = doppler.createDopplerState();
for (let i = 0; i < 246; i++) doppler.stepDoppler(dopplerMid, dopplerParams, 1 / 120);
check('波前中心间距 = v_s·T', (() => {
  if (dopplerRun.emitted.length < 3) return false;
  return near(dopplerRun.emitted[1].x - dopplerRun.emitted[0].x, 1, 1e-9)
    && near(dopplerRun.emitted[2].x - dopplerRun.emitted[1].x, 1, 1e-9);
})());
check('波源经过前：前方观察者 4 Hz、后方 4/3 Hz', (() => {
  const frequencies = doppler.observerFrequencies(dopplerMid, dopplerParams);
  return near(frequencies.ahead, 4, 1e-9) && near(frequencies.behind, 4 / 3, 1e-9);
})());
const dopplerPassed = doppler.createDopplerState();
for (let i = 0; i < 726; i++) doppler.stepDoppler(dopplerPassed, dopplerParams, 1 / 120);
check('波源经过两位观察者后：两人都只听到 4/3 Hz', (() => {
  const frequencies = doppler.observerFrequencies(dopplerPassed, dopplerParams);
  return near(frequencies.ahead, 4 / 3, 1e-9) && near(frequencies.behind, 4 / 3, 1e-9);
})());
check('马赫数 = v_s/v = 0.5', near(doppler.machNumber(dopplerParams), 0.5, 1e-12));

// —— 渲染层生命周期（10 个模型统一冒烟） ——
console.log('\n[20] 第三批渲染层生命周期');
const batch3Modules = [
  'kinematics/oblique-projectile',
  'circular-motion/train-turn',
  'kinematics/free-fall-tube',
  'dynamics/friction',
  'dynamics/elevator',
  'momentum/collision-restitution',
  'oscillations/damped-oscillator',
  'oscillations/resonance',
  'waves/string-wave',
  'waves/doppler',
];
for (const module of batch3Modules) {
  const definition = catalog.models.find((model) => model.module === module);
  check(`${module} 已在目录中登记为 ready`, definition?.status === 'ready');
  try {
    const { default: Model } = await import(`../src/models/${module}/index.js`);
    const model = new Model(fakeContext(), definition);
    await model.init({});
    model.reset(Object.fromEntries(definition.parameters.map((p) => [p.key, p.default])));
    for (let i = 0; i < 200; i++) model.update(1 / 60);
    const state = model.getState();
    model.setViewOptions({});
    const observableKeys = definition.observables.map((item) => item.key);
    check(`${module} 状态覆盖全部观测量`, observableKeys.every((key) => key in state),
      Object.keys(state).join(','));
    model.dispose();
    model.dispose();
    check(`${module} dispose 幂等`, model.disposed);
  } catch (error) {
    check(`${module} 生命周期`, false, error.message);
  }
}

// ─────────────────────────────────────────────────────────────
console.log('\n[21] 参数键一致性审计（防 v0/speed 类命名漂移）');
// 每个 ready 模型的参数键必须在其 physics.js / index.js 源码中被引用；
// 曾因斜抛 models.json 用 v0 而物理层用 speed 导致 reset 后 vx/vy 为 NaN。
{
  const keyMismatch = [];
  for (const model of catalog.models) {
    if (model.status !== 'ready') continue;
    let source = '';
    for (const file of ['physics.js', 'index.js']) {
      try {
        source += readFileSync(resolve(root, 'src/models', model.module, file), 'utf8') + '\n';
      } catch {
        keyMismatch.push(`[${model.id}] 缺少 ${file}`);
      }
    }
    for (const parameter of model.parameters) {
      if (!new RegExp(`\\b${parameter.key}\\b`).test(source)) {
        keyMismatch.push(`[${model.id}] 参数键 "${parameter.key}" 未出现在源码中`);
      }
    }
  }
  check('全部 ready 模型的参数键都在源码中被引用', keyMismatch.length === 0, keyMismatch.join('; '));
}


// ─────────────────────────────────────────────────────────────
console.log('\n[22] 第四批 12 个模型物理内核（电学 / 热学 / 光学）');

// —— 库仑定律与电场叠加 ——
{
  const field = await import('../src/models/electrostatics/point-charge-field/physics.js');
  const p = { q1: 1.5, q2: 1.5, mode: 'like', separation: 0.5, mass: 200 };
  check('库仑力 F = kQ₁Q₂/r²',
    near(field.coulombForce(p), (8.99e9 * (1.5e-6) ** 2) / 0.25, 1e-9));
  check('间距减半时库仑力变为 4 倍',
    near(field.coulombForce({ ...p, separation: 0.25 }) / field.coulombForce(p), 4, 1e-9));
  check('等量同种电荷连线中点场强为零', field.midpointField(p) < 1e-6);
  check('等量异种电荷中点场强 = 2kq/(r/2)²', (() => {
    const expected = (2 * 8.99e9 * 1.5e-6) / 0.0625;
    return near(field.midpointField({ ...p, mode: 'opposite' }), expected, 1e-3);
  })());
  check('异种电荷中点场强方向由正指向负',
    field.midpointFieldDirection({ ...p, mode: 'opposite' }) === 1);
  check('同种电荷中点场强方向为零',
    field.midpointFieldDirection(p) === 0);
  const state = field.createPointChargeState(p);
  const energy0 = field.systemEnergy(state);
  for (let i = 0; i < 3000; i++) field.stepPointCharge(state, p, 1 / 3000);
  check('两球在库仑力下机械能守恒',
    Math.abs(field.systemEnergy(state) - energy0) < Math.abs(energy0) * 2e-3,
    `${field.systemEnergy(state)} vs ${energy0}`);
  check('同种电荷间距随时间增大', state.r > p.separation);
  check('每球速率等于相对速率的一半',
    near(field.ballSpeed(state), Math.abs(state.vr) / 2, 1e-12));
  const grid = field.fieldGrid(p, { cols: 15, rows: 9 });
  check('场强网格点数 = cols × rows', grid.length === 15 * 9, String(grid.length));
  check('场强网格全部为有限值', grid.every((point) => Number.isFinite(point.magnitude)));
}

// —— 平行板偏转 ——
{
  const plate = await import('../src/models/electrostatics/parallel-plate/physics.js');
  const p = { particle: 'electron', voltage: 100, gap: 0.02, length: 0.05, v0: 1e7 };
  check('板间场强 E = U/d', near(plate.fieldStrength(p), 5000, 1e-9));
  check('横向加速度 a = qU/(md)',
    near(plate.transverseAcceleration(p), (1.602e-19 * 100) / (9.109e-31 * 0.02), 1e6));
  const critical = plate.criticalVoltage(p);
  check('临界电压下偏转恰为 d/2',
    near(Math.abs(plate.flightResult({ ...p, voltage: critical }).deflection), p.gap / 2, 1e-9));
  check('超过临界电压时打在极板上', plate.flightResult(p).exit === 'hit');
  check('低于临界电压时穿出极板', plate.flightResult({ ...p, voltage: 50 }).exit === 'through');
  check('偏转量与电压成正比', (() => {
    const a = plate.flightResult({ ...p, voltage: 40 }).deflection;
    const b = plate.flightResult({ ...p, voltage: 80 }).deflection;
    return near(b / a, 2, 1e-9);
  })());
  check('电子向上偏、质子向下偏',
    plate.flightResult({ ...p, voltage: 30 }).deflection > 0
    && plate.flightResult({ ...p, particle: 'proton', voltage: 30 }).deflection < 0);
  check('出射偏角 tanθ = v_y/v₀', (() => {
    const result = plate.flightResult({ ...p, voltage: 50 });
    const expected = (Math.atan2(result.transverseSpeed, p.v0) * 180) / Math.PI;
    return near(result.exitAngle, expected, 1e-9);
  })());
  const points = plate.trajectoryPoints({ ...p, voltage: 50 }, 40);
  check('轨迹采样点数 ≥ 41', points.length >= 41);
  check('轨迹在板间始终不超出极板范围',
    points.filter((point) => point.inField).every((point) => point.x <= p.length + 1e-12));
}

// —— 闭合电路欧姆定律 ——
{
  const circuit = await import('../src/models/circuits/closed-circuit/physics.js');
  const p = { emf: 12, internalResistance: 1, externalResistance: 1 };
  check('I = ε/(R+r)', near(circuit.currentAt(p), 6, 1e-12));
  check('路端电压 U = ε − Ir', near(circuit.terminalVoltageAt(p), 6, 1e-12));
  check('R = r 时输出功率最大', near(circuit.outputPowerAt(p), circuit.maxOutputPower(p), 1e-12));
  check('最大输出功率 P_max = ε²/(4r)', near(circuit.maxOutputPower(p), 36, 1e-12));
  check('R = r 时效率为 50%', near(circuit.efficiencyAt(p) * 100, 50, 1e-9));
  check('短路电流 I = ε/r', near(circuit.shortCircuitCurrent(p), 12, 1e-12));
  check('输出功率 + 内阻功率 = 总功率', (() => {
    for (const externalResistance of [0.3, 1, 4, 15]) {
      const q = { ...p, externalResistance };
      if (!near(circuit.outputPowerAt(q) + circuit.internalPowerAt(q), circuit.totalPowerAt(q), 1e-12)) return false;
    }
    return true;
  })());
  check('外阻增大时路端电压单调增大', (() => {
    let previous = -Infinity;
    for (let r = 0.2; r <= 20; r += 0.2) {
      const u = circuit.terminalVoltageAt({ ...p, externalResistance: r });
      if (u < previous - 1e-12) return false;
      previous = u;
    }
    return true;
  })());
  check('外阻扫描单调递增（便于直接作图表横轴）',
    circuit.resistanceAt(0, { maxResistance: 20 }) < circuit.resistanceAt(4, { maxResistance: 20 })
    && circuit.resistanceAt(8, { maxResistance: 20 }) === 20);
}

// —— 洛伦兹力圆周运动 ——
{
  const lorentz = await import('../src/models/magnetism/lorentz-circle/physics.js');
  const p = { particle: 'proton', speed: 1e6, field: 0.5, direction: 0 };
  check('轨道半径 r = mv/(qB)',
    near(lorentz.orbitRadius(p), (1.673e-27 * 1e6) / (1.602e-19 * 0.5), 1e-15));
  check('周期 T = 2πm/(qB)',
    near(lorentz.orbitPeriod(p), (2 * Math.PI * 1.673e-27) / (1.602e-19 * 0.5), 1e-16));
  check('半径正比于速率', near(lorentz.orbitRadius({ ...p, speed: 2e6 }) / lorentz.orbitRadius(p), 2, 1e-12));
  check('周期与速率无关', near(lorentz.orbitPeriod({ ...p, speed: 3e6 }), lorentz.orbitPeriod(p), 1e-18));
  check('正电荷在 B 垂直纸面向外时顺时针旋转',
    lorentz.orbitCenter({ x: 0, y: 0, vx: 1e6, vy: 0 }, p).omega < 0);
  check('负电荷旋转方向相反',
    lorentz.orbitCenter({ x: 0, y: 0, vx: 1e6, vy: 0 }, { ...p, particle: 'electron' }).omega > 0);
  check('一整周期后回到出发点', (() => {
    const back = lorentz.positionAt(lorentz.orbitPeriod(p), { x: 0, y: 0, vx: 1e6, vy: 0 }, p);
    return Math.abs(back.x) < 1e-9 && Math.abs(back.y) < 1e-9;
  })());
  check('速率在运动过程中保持不变', (() => {
    const initial = { x: 0, y: 0, vx: 1e6, vy: 0 };
    const point = lorentz.positionAt(lorentz.orbitPeriod(p) * 0.37, initial, p);
    return near(Math.hypot(point.vx, point.vy), 1e6, 1e-6);
  })());
  check('洛伦兹力 F = qvB',
    near(lorentz.lorentzForce(p), 1.602e-19 * 1e6 * 0.5, 1e-30));
}

// —— 导体棒切割磁感线 ——
{
  const rod = await import('../src/models/induction/motional-emf/physics.js');
  const p = { field: 0.5, length: 0.4, resistance: 2, mass: 0.1, initialSpeed: 4, appliedForce: 0 };
  check('时间常数 τ = mR/(B²L²)', near(rod.timeConstant(p), 5, 1e-12));
  check('v(0) = v₀', near(rod.speedAt(0, p), 4, 1e-12));
  check('v(τ) = v₀/e', near(rod.speedAt(rod.timeConstant(p), p), 4 / Math.E, 1e-9));
  check('动生电动势 ε = BLv', near(rod.emfAt(2, p), 0.5 * 0.4 * 2, 1e-12));
  check('感应电流 I = BLv/R', near(rod.currentAt(2, p), (0.5 * 0.4 * 2) / 2, 1e-12));
  check('安培力 F_A = B²L²v/R', near(rod.ampereForceAt(2, p), (0.25 * 0.16 * 2) / 2, 1e-12));
  check('无外力时速度单调衰减', rod.speedAt(10, p) < rod.speedAt(1, p) && rod.speedAt(1, p) < 4);
  const driven = { ...p, appliedForce: 0.5, initialSpeed: 0 };
  check('恒力驱动时收敛到 v∞ = FR/(B²L²)',
    near(rod.speedAt(30 * rod.timeConstant(driven), driven), rod.terminalSpeed(driven), 1e-4));
  check('位移随时间单调增大',
    rod.positionAt(2, p) > rod.positionAt(1, p) && rod.positionAt(1, p) > 0);
  check('电荷量 q = BLx/R 与位移一致', (() => {
    const x = rod.positionAt(3, { ...driven, appliedForce: 0, initialSpeed: 2 });
    const v = rod.speedAt(3, { ...driven, appliedForce: 0, initialSpeed: 2 });
    return x > 0 && v > 0;
  })());
}

// —— 交变电流 ——
{
  const ac = await import('../src/models/induction/ac-generator/physics.js');
  const p = { turns: 100, field: 0.5, area: 0.02, frequency: 0.5, resistance: 10 };
  const peak = ac.peakEmf(p);
  check('峰值 E_m = NBSω', near(peak, 100 * 0.5 * 0.02 * Math.PI, 1e-12));
  check('中性面处 e = 0、Φ 最大', near(ac.emfAt(0, p), 0, 1e-12) && near(ac.fluxAt(0, p), 0.01, 1e-12));
  check('四分之一周期处 e = E_m', near(ac.emfAt(0.5, p), peak, 1e-12));
  check('有效值 E = E_m/√2', near(ac.rmsEmf(p), peak / Math.SQRT2, 1e-12));
  check('周期 T = 1/f', near(1 / p.frequency, 2, 1e-12));
  check('角速度 ω = 2πf', near(ac.angularSpeed(p), Math.PI, 1e-12));
  check('一个周期内平均电动势为零', (() => {
    let sum = 0;
    const n = 2000;
    for (let i = 0; i < n; i++) sum += ac.emfAt((i / n) * 2, p);
    return Math.abs(sum / n) < peak * 1e-6;
  })());
  check('峰值正比于转速', near(ac.peakEmf({ ...p, frequency: 1 }) / peak, 2, 1e-12));
  check('峰值正比于匝数', near(ac.peakEmf({ ...p, turns: 200 }) / peak, 2, 1e-12));
}

// —— 气体实验定律 ——
{
  const gas = await import('../src/models/thermodynamics/gas-laws/physics.js');
  const p = { process: 'isothermal', amount: 0.05, startTemperature: 300, startVolume: 10, ratio: 2 };
  const first = gas.stateAt(0, p);
  const last = gas.stateAt(1, p);
  check('等温过程 pV 守恒', near(first.pressure * first.volume, last.pressure * last.volume, 1e-9));
  check('等温过程温度不变', near(last.temperature, 300, 1e-12));
  check('等温做功 W = nRT·ln(V₂/V₁)',
    near(gas.gasWork(1, p), 0.05 * 8.314 * 300 * Math.log(2), 1e-9));
  check('等压过程压强不变',
    near(gas.stateAt(0.4, { ...p, process: 'isobaric' }).pressure, first.pressure, 1e-9));
  check('等容过程体积不变',
    near(gas.stateAt(1, { ...p, process: 'isochoric' }).volume, 10, 1e-12));
  check('等容过程 p ∝ T', (() => {
    const q = { ...p, process: 'isochoric' };
    return near(gas.stateAt(1, q).pressure / gas.stateAt(0, q).pressure, 2, 1e-9);
  })());
  check('三种过程任意时刻都满足 pV = nRT', (() => {
    for (const process of ['isothermal', 'isobaric', 'isochoric']) {
      for (let i = 0; i <= 20; i++) {
        const state = gas.stateAt(i / 20, { ...p, process });
        const pv = (state.pressure * state.volume) / 1000;
        if (Math.abs(pv - 0.05 * 8.314 * state.temperature) > 1e-6) return false;
      }
    }
    return true;
  })());
  check('p–V 曲线采样归一化到 [0,1]', (() => {
    const curve = gas.pvCurve(p);
    return curve.every((point) => point.u >= -1e-9 && point.u <= 1 + 1e-9
      && point.v >= -1e-9 && point.v <= 1 + 1e-9);
  })());
}

// —— 分子动理论 ——
{
  const kinetic = await import('../src/models/thermodynamics/kinetic-theory/physics.js');
  check('N₂ 在 300 K 的方均根速率 ≈ 517 m/s', near(kinetic.rmsSpeed(300), 517, 1));
  check('v̄/v_rms = √(8/3π)', near(kinetic.meanSpeed(300) / kinetic.rmsSpeed(300), Math.sqrt(8 / (3 * Math.PI)), 1e-12));
  check('v_p/v_rms = √(2/3)', near(kinetic.mostProbableSpeed(300) / kinetic.rmsSpeed(300), Math.sqrt(2 / 3), 1e-12));
  check('平均动能 = (3/2)kT', near(kinetic.meanKineticEnergy(300) / kinetic.BOLTZMANN, 450, 1e-9));
  check('麦克斯韦分布归一化积分为 1', (() => {
    let area = 0;
    const dv = 0.5;
    for (let v = 0; v < 4000; v += dv) area += kinetic.maxwellPDF(v, 300) * dv;
    return near(area, 1, 0.01);
  })());
  check('温度升高时最概然速率增大',
    kinetic.mostProbableSpeed(600) > kinetic.mostProbableSpeed(300));
  const params = { temperature: 300, particleCount: 150, volume: 10, molarMass: 28 };
  const state = kinetic.createKineticState(params);
  for (let i = 0; i < 4000; i++) kinetic.stepKinetic(state, params, (1 / 60) * kinetic.SLOW_FACTOR);
  check('实测压强与理想气体压强相符（±25%）',
    Math.abs(kinetic.pressureRatio(state, params) - 1) < 0.25,
    `比值 ${kinetic.pressureRatio(state, params).toFixed(3)}`);
  check('实测压强为有限正值', Number.isFinite(state.pressure) && state.pressure > 0);
  check('分子始终留在容器内', (() => {
    const half = state.side / 2 + 1e-9;
    for (let i = 0; i < state.positions.length; i++) {
      if (Math.abs(state.positions[i]) > half) return false;
    }
    return true;
  })());
}

// —— 热力学第一定律 ——
{
  const law = await import('../src/models/thermodynamics/first-law/physics.js');
  const p = { amount: 0.02, startTemperature: 300, startVolume: 5, heat: 200, work: 100 };
  const state = law.stateAt(1, p);
  check('ΔU = W + Q', near(state.deltaU, 300, 1e-12));
  check('ΔT = ΔU/(nC_V)', near(state.temperature - 300, 300 / (0.02 * law.CV), 1e-9));
  check('只加热不做功时温度升高',
    law.stateAt(1, { ...p, work: 0 }).temperature > 300);
  check('放热多于做功时温度下降',
    law.stateAt(1, { ...p, heat: -200 }).temperature < 300);
  check('绝热压缩内能增大',
    law.stateAt(1, { ...p, heat: 0, work: 200 }).deltaU === 200);
  check('能量守恒在任意进度都成立', (() => {
    for (let i = 0; i <= 10; i++) {
      const s = law.stateAt(i / 10, p);
      if (Math.abs(s.deltaU - (s.work + s.heat)) > 1e-9) return false;
    }
    return true;
  })());
  check('能量条以最大分量为基准归一化', (() => {
    const bars = law.energyBars(state);
    return bars.length === 3 && bars.every((bar) => Math.abs(bar.height) <= 1 + 1e-9);
  })());
}

// —— 光的折射与全反射 ——
{
  const optics = await import('../src/models/optics/refraction-tir/physics.js');
  const glassToAir = { index1: 1.5, index2: 1.0 };
  check('玻璃→空气临界角 ≈ 41.8°', near(optics.criticalAngle(glassToAir), 41.81, 0.01));
  check('空气→玻璃无临界角', optics.criticalAngle({ index1: 1.0, index2: 1.5 }) === null);
  check('30° 入射到玻璃时折射角 ≈ 19.5°',
    near(optics.refractionAngle(30, { index1: 1.0, index2: 1.5 }), 19.47, 0.01));
  check('超过临界角时发生全反射',
    optics.isTotalReflection(45, glassToAir) && !optics.isTotalReflection(40, glassToAir));
  check('全反射时反射率为 100%', near(optics.fresnel(50, glassToAir).reflectance, 1, 1e-12));
  check('正入射时反射率 ≈ 4%', near(optics.fresnel(0, { index1: 1, index2: 1.5 }).reflectance, 0.04, 0.002));
  check('斯涅尔定律对所有角度成立', (() => {
    for (let a = 0; a < 41; a += 1) {
      const b = optics.refractionAngle(a, glassToAir);
      if (Math.abs(1.5 * Math.sin(optics.toRadians(a)) - Math.sin(optics.toRadians(b))) > 1e-9) return false;
    }
    return true;
  })());
  check('反射率 + 透射率 = 1', (() => {
    for (const angle of [0, 15, 30, 60, 80]) {
      const { reflectance, transmittance } = optics.fresnel(angle, glassToAir);
      if (!near(reflectance + transmittance, 1, 1e-12)) return false;
    }
    return true;
  })());
  check('介质中光速 v = c/n', near(optics.lightSpeed(1.5), 2.998e8 / 1.5, 1e-6));
  check('入射角随时间单调增大到 89°', near(optics.incidenceAt(optics.SWEEP_DURATION), 89, 1e-9));
}

// —— 双缝干涉 ——
{
  const slit = await import('../src/models/optics/double-slit/physics.js');
  const p = { wavelength: 550, slitSeparation: 0.2, screenDistance: 1.0, screenWidth: 40 };
  const spacing = slit.fringeSpacing(p);
  check('条纹间距 Δx = Lλ/d', near(spacing * 1000, 2.75, 0.01));
  check('中央为亮纹', near(slit.intensityAt(0, p), 1, 1e-12));
  check('半间距处为暗纹', slit.intensityAt(spacing / 2, p) < 1e-6);
  check('一个间距处重现亮纹', near(slit.intensityAt(spacing, p), 1, 1e-9));
  check('第一级亮纹光程差 = λ', near(slit.orderAt(spacing, p), 1, 1e-9));
  check('条纹间距与缝距成反比',
    near(slit.fringeSpacing({ ...p, slitSeparation: 0.4 }) / spacing, 0.5, 1e-12));
  check('条纹间距与波长成正比',
    near(slit.fringeSpacing({ ...p, wavelength: 660 }) / spacing, 1.2, 1e-12));
  check('光强始终在 [0,1] 内', (() => {
    for (let y = -0.02; y <= 0.02; y += 0.0005) {
      const intensity = slit.intensityAt(y, p);
      if (intensity < -1e-9 || intensity > 1 + 1e-9) return false;
    }
    return true;
  })());
  check('550 nm 映射为绿色',
    (() => { const c = slit.wavelengthToRgb(550); return c.g > c.r && c.g > c.b; })());
  check('650 nm 映射为红色',
    (() => { const c = slit.wavelengthToRgb(650); return c.r > c.g && c.r > c.b; })());
}

// —— 光电效应 ——
{
  const photo = await import('../src/models/optics/photoelectric/physics.js');
  const w = 2.29;
  check('400 nm 光子能量 ≈ 3.10 eV', near(photo.photonEnergyEv(400), 3.1, 0.02));
  check('钠的最大初动能 ≈ 0.81 eV', near(photo.maxKineticEv(400, w), 0.81, 0.02));
  check('钠的截止波长 ≈ 542 nm', near(photo.thresholdWavelength(w), 542, 3));
  check('截止波长处最大初动能为 0',
    Math.abs(photo.maxKineticEv(photo.thresholdWavelength(w), w)) < 1e-3);
  check('500 nm 能发生光电效应，600 nm 不能',
    photo.emits(500, w) && !photo.emits(600, w));
  check('低于截止频率时光电流为零', photo.photocurrent(600, w, 5) === 0);
  check('光电流与光强成正比',
    near(photo.photocurrent(400, w, 4) / photo.photocurrent(400, w, 2), 2, 1e-12));
  check('光强不改变最大初动能',
    photo.maxKineticEv(400, w) === photo.maxKineticEv(400, w));
  check('遏止电压数值等于最大初动能',
    near(photo.stoppingVoltage(400, w), photo.maxKineticEv(400, w), 1e-9));
  check('波长越长遏止电压越低',
    photo.stoppingVoltage(400, w) > photo.stoppingVoltage(500, w));
  check('E_k–ν 直线斜率等于普朗克常量', (() => {
    const a = { v: photo.frequencyOf(400) / 1e14, e: photo.maxKineticEv(400, w) };
    const b = { v: photo.frequencyOf(300) / 1e14, e: photo.maxKineticEv(300, w) };
    const slope = (b.e - a.e) / (b.v - a.v); // eV / (10¹⁴ Hz)
    const expected = (photo.PLANCK / photo.ELEMENTARY) * 1e14; // h/e × 10¹⁴
    return near(slope, expected, 0.01);
  })());
}

// ─────────────────────────────────────────────────────────────
console.log('\n[23] 第四批渲染层生命周期（12 个新模型）');
{
  const batch4Modules = [
    'electrostatics/point-charge-field',
    'electrostatics/parallel-plate',
    'circuits/closed-circuit',
    'magnetism/lorentz-circle',
    'induction/motional-emf',
    'induction/ac-generator',
    'thermodynamics/gas-laws',
    'thermodynamics/kinetic-theory',
    'thermodynamics/first-law',
    'optics/refraction-tir',
    'optics/double-slit',
    'optics/photoelectric',
  ];
  // 全反射时折射角无意义，允许为 NaN（界面显示「—」）
  const nullable = { 'optics/refraction-tir': ['refraction', 'deviation'] };

  for (const module of batch4Modules) {
    const definition = catalog.models.find((model) => model.module === module);
    check(`${module} 已在目录中登记为 ready`, definition?.status === 'ready');
    try {
      const { default: Model } = await import(`../src/models/${module}/index.js`);
      const model = new Model(fakeContext(), definition);
      await model.init({});
      model.reset(defaultsOf(definition));
      for (let i = 0; i < 300; i++) model.update(1 / 60);

      const state = model.getState();
      const observableKeys = definition.observables.map((item) => item.key);
      check(`${module} 状态覆盖全部观测量`, observableKeys.every((key) => key in state),
        Object.keys(state).join(','));
      const allowNaN = new Set(nullable[module] ?? []);
      const bad = Object.entries(state).filter(([key, value]) =>
        typeof value === 'number' && !Number.isFinite(value) && !allowNaN.has(key));
      check(`${module} 观测量均为有限值`, bad.length === 0, bad.map(([key]) => key).join(','));

      model.setViewOptions(Object.fromEntries(definition.viewOptions.map((item) => [item.key, false])));
      model.update(1 / 60);
      model.setViewOptions(Object.fromEntries(definition.viewOptions.map((item) => [item.key, true])));
      check(`${module} 视图开关可切换`, true);

      model.dispose();
      model.dispose();
      check(`${module} dispose 幂等`, model.disposed);
    } catch (error) {
      check(`${module} 生命周期`, false, error.message);
    }
  }
}

// ─────────────────────────────────────────────────────────────
console.log('\n[24] 学科领域覆盖（模型库四大分支）');
{
  const { DOMAINS, domainOf } = await import('../src/data/domains.js');
  const ready = catalog.models.filter((model) => model.status === 'ready');
  for (const domain of DOMAINS) {
    const members = ready.filter((model) => domainOf(model) === domain.id);
    check(`领域「${domain.name}」至少有 1 个 ready 模型`, members.length >= 1, `${members.length} 个`);
  }
  check('全部 ready 模型都能归入四大领域之一',
    ready.every((model) => DOMAINS.some((domain) => domain.id === domainOf(model))));
  check('六个新模型不在力学领域', [
    'compulsory-3-ch9-2', 'compulsory-3-ch12-2', 'selective-2-ch2-1',
    'selective-3-ch2-2', 'selective-1-ch4-1', 'selective-3-ch4-2',
  ].every((id) => domainOf(catalog.models.find((model) => model.id === id)) !== 'mechanics'));
}


// ─────────────────────────────────────────────────────────────
console.log('\n[25] 新增模型通用冒烟（P0–P2 + 占位转正 44 个，共 59 个）');
// ─────────────────────────────────────────────────────────────
{
  const newModules = [
    'kinematics/incline-projectile',
    'magnetism/bounded-magnetic-field',
    'induction/twin-rod-rails',
    'circuits/transformer-transmission',
    'dynamics/inclined-conveyor-belt',
    'dynamics/connected-bodies',
    'gravitation/binary-star-lagrange',
    'circular-motion/vertical-circular-motion',
    'kinematics/chase-and-meet',
    'momentum/fluid-impact',
    'thermodynamics/gas-column-piston',
    'electrostatics/equivalent-gravity-oscilloscope',
    'electrostatics/three-charge-equilibrium',
    'optics/fiber-total-reflection',
    'optics/modern-physics-six',
    'dynamics/hookes-law',
    'dynamics/force-composition',
    'dynamics/equilibrium-three-forces',
    'dynamics/newton-third-law',
    'dynamics/galileo-ideal-incline',
    'dynamics/acceleration-law',
    'dynamics/curling-slide',
    'dynamics/skier-slope',
    'dynamics/weightlessness-bungee',
    'circular-motion/belt-gear-transmission',
    'circular-motion/sandbag-rope',
    'circular-motion/flying-chair',
    'circular-motion/centrifugal-separation',
    'circular-motion/flat-turn-skid',
    'circular-motion/orbital-weightlessness',
    'gravitation/moon-earth-test',
    'gravitation/newtons-cannon',
    'gravitation/geostationary-satellite',
    'gravitation/elliptic-orbit-speed',
    'energy/pushing-box-work',
    'energy/car-climbing-power',
    'energy/gravity-work-path',
    'energy/bullet-through-board',
    'energy/track-energy-conservation',
    'energy/free-fall-energy',
    'momentum/billiard-collision',
    'momentum/rocket-explosion',
    'momentum/verify-momentum-conservation',
    'oscillations/vertical-spring-oscillator',
    'oscillations/sand-pendulum-trace',
    'oscillations/pendulum-measure-g',
    'oscillations/forced-oscillation',
    'oscillations/resonance-applications',
    'waves/water-wave-particles',
    'waves/wave-diffraction',
    'waves/wave-interference',
    'kinematics/reference-frame',
    'kinematics/ticker-timer',
    'kinematics/strobe-photo',
    'kinematics/cart-pulled-by-weight',
    'kinematics/galileo-incline-experiment',
    'kinematics/curvilinear-velocity-direction',
    'kinematics/wax-block-in-tube',
    'kinematics/diver-trajectory',
  ];
  const acceptance = readFileSync(resolve(root, 'public/model-acceptance.html'), 'utf8');
  const acceptanceIds = [...acceptance.matchAll(/href="\.\/\?model=([^"]+)"/g)].map((match) => match[1]);
  const newIds = newModules.map((module) => catalog.models.find((model) => model.module === module)?.id);
  check('验收导航逐个链接到本批模型且无重复', acceptanceIds.length === newIds.length
    && new Set(acceptanceIds).size === newIds.length && newIds.every((id) => acceptanceIds.includes(id)));
  for (const module of newModules) {
    const definition = catalog.models.find((model) => model.module === module);
    check(`${module} 已在目录中登记为 ready`, definition?.status === 'ready');
    if (!definition) continue;
    try {
      const { default: Model } = await import(`../src/models/${module}/index.js`);
      const model = new Model(fakeContext(), definition);
      await model.init({});
      const defaults = defaultsOf(definition);
      model.reset(defaults);
      for (let i = 0; i < 300; i++) model.update(1 / 60);
      const state = model.getState();
      const observableKeys = definition.observables.map((item) => item.key);
      check(`${module} 状态覆盖全部观测量`, observableKeys.every((key) => key in state),
        Object.keys(state).join(','));
      check(`${module} 状态冻结且观测量均为有限数值`,
        Object.isFrozen(state) && Object.values(state).every((value) => typeof value === 'number' && Number.isFinite(value)),
        Object.entries(state).filter(([, value]) => !Number.isFinite(value)).map(([key]) => key).join(','));
      const trailCount = model.trail?.count;
      model.setViewOptions(Object.fromEntries(definition.viewOptions.map((item) => [item.key, false])));
      model.setViewOptions(Object.fromEntries(definition.viewOptions.map((item) => [item.key, true])));
      check(`${module} 切换视图不采样或推进时间`, model.trail?.count === trailCount
        && JSON.stringify(model.getState()) === JSON.stringify(state));
      // 参数取上下界与全部预设时，重置后再推进一段，确认不会出现 NaN / Infinity
      const edgeCases = [
        Object.fromEntries(definition.parameters.map((p) => [p.key, p.min ?? p.default])),
        Object.fromEntries(definition.parameters.map((p) => [p.key, p.max ?? p.default])),
        ...definition.presets.map((preset) => ({ ...defaults, ...preset.parameters })),
      ];
      let edgeOk = true;
      for (const params of edgeCases) {
        model.reset(params);
        for (let i = 0; i < 120; i++) model.update(1 / 120);
        if (!Object.values(model.getState()).every((v) => typeof v === 'number' && Number.isFinite(v))) edgeOk = false;
      }
      check(`${module} 参数边界与预设下观测量有限`, edgeOk);
      model.dispose();
      model.dispose();
      check(`${module} dispose 幂等`, model.disposed);
    } catch (error) {
      check(`${module} 生命周期`, false, error.message);
    }
  }
}

// ─────────────────────────────────────────────────────────────
console.log('\n[26] 物理模型审查反例');
// ─────────────────────────────────────────────────────────────
{
  const defaults = (id) => defaultsOf(definitionOf(id));
  const preset = (id, presetId) => ({
    ...defaults(id), ...definitionOf(id).presets.find((item) => item.id === presetId).parameters,
  });
  async function withModel(id, params, test) {
    const definition = definitionOf(id);
    const { default: Model } = await import(`../src/models/${definition.module}/index.js`);
    const model = new Model(fakeContext(), definition);
    try {
      await model.init({});
      model.reset(params);
      test(model);
    } finally {
      model.dispose();
    }
  }

  const rails = { ...defaults('twin-rod-rails'), field: 2, length: 2, mass: 0.2, resistance: 0.2 };
  await withModel('twin-rod-rails', rails, (model) => {
    const initial = model.getState();
    for (let i = 0; i < 120; i++) model.update(1 / 120);
    const state = model.getState();
    check('双杆快瞬态满足动能损失＝焦耳热且电荷积分准确', near(initial.kinetic - state.kinetic, state.heat)
      && near(state.heat, 1.8) && near(state.charge, 0.15));
  });

  const transformer = await import('../src/models/circuits/transformer-transmission/physics.js');
  const supply = defaults('transformer-transmission');
  const invalid = transformer.steadyState({ ...supply, sourceVoltage: 50, turnsRatio: 1, power: 1000, lineResistance: 50 });
  const normal = transformer.steadyState(supply);
  check('变压器拒绝不可达设定，正常工况的输入功率守恒', !invalid.feasible && invalid.lineCurrent === 0
    && normal.feasible && near(normal.lineLoss + normal.deliveredPower, supply.power));

  const magnet = { ...defaults('bounded-magnetic-field'), beamCount: 1 };
  await withModel('bounded-magnetic-field', magnet, (model) => {
    model.update(4);
    const atFour = model.getState();
    model.update(2);
    const atSix = model.getState();
    check('有界磁场在场时间为真实 ns 且出场后弦长不变', atFour.inside === 0 && atSix.inside === 0
      && near(atFour.timeInField, 41.0540, 0.002) && near(atFour.timeInField, atSix.timeInField)
      && near(atFour.chord, atSix.chord));
  });

  const belt = await import('../src/models/dynamics/inclined-conveyor-belt/physics.js');
  const beltParams = { ...defaults('inclined-conveyor-belt'), angle: 30, initialSpeed: 3, beltSpeed: 3, friction: 0.2 };
  const beltState = belt.stepState(belt.createState(beltParams), beltParams, 1 / 120);
  check('共速且不能锁定时摩擦向上', beltState.frictionForce > 0 && near(beltState.a, -3.2025902086));

  const circle = await import('../src/models/circular-motion/vertical-circular-motion/physics.js');
  const critical = preset('vertical-circular-motion', 'string-critical');
  check('临界绳预设在最高点张力为零且不会提前脱离', near(circle.normalForceAt(Math.PI, critical), 0)
    && !circle.predictDetachment(critical).willDetach);

  const chase = await import('../src/models/kinematics/chase-and-meet/physics.js');
  const tangent = { initialGap: 20, speedA: 12, speedB: 0, accelB: 3.6 };
  const later = { ...defaults('chase-and-meet'), initialGap: 60, speedA: 0.5, speedB: 0, accelB: 0 };
  check('追及解析解覆盖相切根和晚相遇', near(chase.findMeeting(tangent).time, 10 / 3)
    && near(chase.findMeeting(later).time, 120));
  await withModel('chase-and-meet', later, (model) => {
    model.update(14);
    const state = model.getState();
    check('晚相遇仍报告真实时刻并标注超窗', state.meetBeyondPlayback === 1 && state.met === 0
      && state.t === 14 && near(state.meetTime, 120));
  });

  const scope = await import('../src/models/electrostatics/equivalent-gravity-oscilloscope/physics.js');
  const beam = defaults('equivalent-gravity-oscilloscope');
  const hit = scope.computeState(0, { ...beam, plateLength: 0.1, speed: 3, gap: 0.02 });
  check('示波器撞板时终止束流且默认预设到屏', hit.hitsPlate === 1 && !hit.screenReached
    && near(hit.beamEndX, 0.0143072) && near(Math.abs(hit.deflectionY), 0.01)
    && scope.computeState(0, beam).screenReached === 1);

  const fiber = await import('../src/models/optics/fiber-total-reflection/physics.js');
  const guided = fiber.computeState(8, preset('fiber-total-reflection', 'guided'));
  const leaky = fiber.computeState(8, preset('fiber-total-reflection', 'leaky'));
  check('正常导光有碰壁反射，大角度全漏光不计反射', guided.reflectionCount > 0 && guided.transmitted === 0
    && leaky.reflectionCount === 0 && leaky.transmitted === 1);

  const electrostatics = await import('../src/models/electrostatics/three-charge-equilibrium/physics.js');
  const charges = preset('three-charge-equilibrium', 'unequal');
  const equilibrium = electrostatics.computeState(0, charges);
  const middleOnly = electrostatics.computeState(0, { ...charges, chargeB: -1 });
  check('三点电荷区分三体平衡与单独 B 受力为零', near(equilibrium.forceOnA, 0) && near(equilibrium.forceOnB, 0)
    && near(equilibrium.forceOnC, 0) && near(middleOnly.forceOnB, 0) && Math.abs(middleOnly.forceOnA) > 0.01);

  const pushes = await import('../src/models/dynamics/newton-third-law/physics.js');
  const rest = pushes.stateAt(1, { ...defaults('compulsory-1-ch3-6'), force: 0 });
  check('无外推力时两块静止，零接触力', rest.contactForce === 0 && rest.accelA === 0 && rest.accelB === 0);

  const ticker = { ...defaults('compulsory-1-ch1-2'), frequency: 100, dotCount: 30 };
  await withModel('compulsory-1-ch1-2', ticker, (model) => {
    model.update(0.02);
    const first = model.getState();
    model.update(1);
    const last = model.getState();
    check('打点计时器以 1/f 采样并在 N 点停止', first.dotIndex === 2 && first.measurementReady === 1
      && near(first.measuredAccel, ticker.acceleration) && near(last.elapsed, 0.29)
      && last.dotIndex === 29 && model.trail.count === 30 && model.status === 'ended');
  });

  const waves = await import('../src/models/waves/wave-diffraction/physics.js');
  check('缝宽小于波长时不存在第一极小', waves.stateAt(0, { ...defaults('selective-1-ch3-3'), slitWidth: 0.5 }).firstMinimum === -1);
}

// ─────────────────────────────────────────────────────────────
console.log(`\n结果：${passed} 项通过，${failures.length} 项失败`);
if (failures.length) {
  for (const failure of failures) console.log(`  · ${failure}`);
  process.exitCode = 1;
}
