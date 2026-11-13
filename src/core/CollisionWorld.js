/**
 * 外部物理引擎适配层（cannon-es）。
 *
 * 设计目标：把「第三方引擎」关在一个对象里，模型层只依赖这层抽象，
 * 因此引擎可以整体替换（rapier / ammo / 自研），模型代码不用改。
 *
 * 职责划分（本项目的刻意选择）：
 *   · cannon-es 负责刚体位置积分与**相交检测**（broadphase + narrowphase，
 *     `beginContact` 事件给出接触发生的精确时刻）；
 *   · 冲量由模型侧的解析解施加 —— 引擎原生冲量受求解器穿透修正影响，
 *     实测有效恢复系数会被抬高（设 0.6 实测约 0.78），对教学演示不可接受。
 *     这样既保留了引擎的碰撞检测能力，又保证「动量守恒 + 恢复系数」严格成立。
 *
 * 加载方式：`cannon-es` 用动态 import，会被 Vite 拆成独立 chunk，
 * 只有打开碰撞模型时才下载，不影响其他模型的首屏体积。
 */

export class CollisionWorld {
  constructor(CANNON, { restitution = 0.6, fixedStep = 1 / 240, maxSubSteps = 8 } = {}) {
    this.CANNON = CANNON;
    this.engine = 'cannon-es';
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
    this.world.broadphase = new CANNON.NaiveBroadphase();
    this.world.solver.iterations = 20;
    this.world.allowSleep = false;

    this.material = new CANNON.Material('ball');
    this.contactMaterial = new CANNON.ContactMaterial(this.material, this.material, {
      friction: 0,
      restitution,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
    });
    this.world.addContactMaterial(this.contactMaterial);

    this.fixedStep = fixedStep;
    this.maxSubSteps = maxSubSteps;
    this.bodies = new Map();
    this.contacts = 0;
    this.pendingContact = false;
    this.onContact = () => {
      this.contacts++;
      this.pendingContact = true;
    };
    this.world.addEventListener('beginContact', this.onContact);
  }

  addSphere(key, { mass = 1, radius = 0.35, x = 0, y = radius, z = 0, vx = 0, vy = 0, vz = 0 } = {}) {
    const { CANNON } = this;
    const body = new CANNON.Body({
      mass,
      material: this.material,
      shape: new CANNON.Sphere(radius),
      position: new CANNON.Vec3(x, y, z),
    });
    // 关闭引擎原生接触响应：位置照常积分，冲量由解析解给出
    body.collisionResponse = false;
    body.linearDamping = 0;
    body.angularDamping = 0;
    body.velocity.set(vx, vy, vz);
    this.world.addBody(body);
    this.bodies.set(key, body);
    return body;
  }

  body(key) {
    return this.bodies.get(key);
  }

  read(key) {
    const body = this.bodies.get(key);
    if (!body) return null;
    return {
      x: body.position.x,
      y: body.position.y,
      z: body.position.z,
      vx: body.velocity.x,
      vy: body.velocity.y,
      vz: body.velocity.z,
    };
  }

  setState(key, { x, y, z = 0, vx = 0, vy = 0, vz = 0 }) {
    const body = this.bodies.get(key);
    if (!body) return;
    body.position.set(x, y, z);
    body.velocity.set(vx, vy, vz);
    body.angularVelocity.set(0, 0, 0);
    body.force.setZero?.();
    body.torque.setZero?.();
    body.previousPosition?.set?.(x, y, z);
    body.interpolatedPosition?.set?.(x, y, z);
    body.wakeUp();
  }

  setMass(key, mass) {
    const body = this.bodies.get(key);
    if (!body) return;
    body.mass = mass;
    body.updateMassProperties();
  }

  setRestitution(value) {
    this.contactMaterial.restitution = value;
  }

  removeBody(key) {
    const body = this.bodies.get(key);
    if (!body) return;
    this.world.removeBody(body);
    this.bodies.delete(key);
  }

  step(dt) {
    this.pendingContact = false;
    this.world.step(this.fixedStep, dt, this.maxSubSteps);
  }

  dispose() {
    this.world.removeEventListener('beginContact', this.onContact);
    for (const body of this.bodies.values()) this.world.removeBody(body);
    this.bodies.clear();
    this.world.contacts.length = 0;
    this.world.clearForces?.();
  }
}

/** 异步工厂：动态 import 引擎，按需加载 */
export async function createCollisionWorld(options) {
  const CANNON = await import('cannon-es');
  return new CollisionWorld(CANNON, options);
}
