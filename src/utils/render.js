import * as THREE from 'three';

/**
 * 通用渲染工具：矢量箭头 / 频闪点池 / 轨迹线 / 十字准星 / 参考线。
 * 全部为纯 Three.js 封装，不依赖 DOM；几何体与材质由调用方通过
 * ResourceTracker 统一追踪（通常 track 一次模型根节点即可）。
 */

const _normalized = new THREE.Vector3();

/** 力 / 速度矢量箭头。零长度自动隐藏，方向不要求归一化。 */
export class VectorArrow {
  constructor(color, { opacity = 1 } = {}) {
    this.object = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      1,
      color,
      0.3,
      0.17,
    );
    this.object.visible = false;
    // 矢量是教学标注，作为覆盖层显示，避免被斜面/车身等实体吞没。
    for (const part of [this.object.line, this.object.cone]) {
      part.renderOrder = 1000;
      part.material.depthTest = false;
      part.material.depthWrite = false;
    }
    if (opacity < 1) {
      for (const material of [this.object.line.material, this.object.cone.material]) {
        material.transparent = true;
        material.opacity = opacity;
      }
    }
  }

  /** origin / direction 接受二维或三维坐标，二维 z 缺省为 0。 */
  set(origin, direction, length) {
    const dz = direction.z ?? 0;
    const oz = origin.z ?? 0;
    const dl = Math.hypot(direction.x, direction.y, dz);
    if (!(length > 0.003) || dl === 0 || !Number.isFinite(dl) || !Number.isFinite(length) || ![origin.x, origin.y, oz].every(Number.isFinite)) {
      this.object.visible = false;
      return this;
    }
    this.object.visible = true;
    this.object.position.set(origin.x, origin.y, oz);
    this.object.setDirection(_normalized.set(direction.x / dl, direction.y / dl, dz / dl));
    const head = Math.min(length, 0.4, Math.max(0.07, length * 0.24));
    this.object.setLength(length, head, head * 0.55);
    return this;
  }

  hide() {
    this.object.visible = false;
    return this;
  }
}

/** 频闪点对象池：模拟教材中的频闪照片，每隔固定时间在轨迹上留一个点。 */
export class StrobePool {
  constructor({ color, count = 160, radius = 0.08, opacity = 0.95 } = {}) {
    this.group = new THREE.Group();
    this.geometry = new THREE.SphereGeometry(radius, 12, 10);
    this.material = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
    });
    this.items = [];
    for (let i = 0; i < count; i++) {
      const dot = new THREE.Mesh(this.geometry, this.material);
      dot.visible = false;
      this.group.add(dot);
      this.items.push(dot);
    }
    this.count = 0;
  }

  /** position: 含 x,y,z 的对象（如 THREE.Vector3 或模型状态） */
  push(position) {
    const dot = this.items[this.count];
    if (!dot) return false;
    dot.position.set(position.x, position.y, position.z ?? 0);
    dot.visible = true;
    this.count++;
    return true;
  }

  reset() {
    for (const dot of this.items) dot.visible = false;
    this.count = 0;
  }
}

/** 运动轨迹拖尾线：预分配缓冲 + drawRange，避免每帧重建几何。 */
export class TrailLine {
  constructor({ color, maxPoints = 3000, opacity = 0.6 } = {}) {
    this.maxPoints = maxPoints;
    this.positions = new Float32Array(maxPoints * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setDrawRange(0, 0);
    this.object = new THREE.Line(
      this.geometry,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
    );
    this.object.frustumCulled = false;
    this.count = 0;
  }

  push(position) {
    if (this.count >= this.maxPoints) return false;
    const i = this.count * 3;
    this.positions[i] = position.x;
    this.positions[i + 1] = position.y;
    this.positions[i + 2] = position.z ?? 0;
    this.count++;
    this.geometry.setDrawRange(0, this.count);
    this.geometry.attributes.position.needsUpdate = true;
    return true;
  }

  reset() {
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
  }
}

/** 十字准星：用于分运动投影（地面 / 竖直墙面）。 */
export class Crosshair {
  constructor(color, size = 0.3, opacity = 0.95) {
    this.object = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(
          new Float32Array([-size, 0, 0, size, 0, 0, 0, -size, 0, 0, size, 0]),
          3,
        ),
      ),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
    );
    this.object.frustumCulled = false;
  }
}

/** 两点参考线（端点每帧更新）：把分运动与合运动的关系连成矩形。 */
export class GuideLine {
  constructor(color, opacity = 0.35) {
    this.object = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
    );
    this.object.frustumCulled = false;
  }

  set(x1, y1, z1, x2, y2, z2) {
    const p = this.object.geometry.attributes.position.array;
    p[0] = x1; p[1] = y1; p[2] = z1;
    p[3] = x2; p[4] = y2; p[5] = z2;
    this.object.geometry.attributes.position.needsUpdate = true;
    return this;
  }
}

/** 替换 Mesh 的几何体并交由资源追踪器管理（用于随参数重建的几何，如斜面楔块）。 */
export function swapGeometry(tracker, mesh, nextGeometry) {
  tracker.release(mesh.geometry);
  mesh.geometry = nextGeometry;
  tracker.track(nextGeometry);
  return mesh;
}

/**
 * 场景内曲线面板：浅色底板 + 坐标轴 + 一条曲线 + 一个标记点。
 *
 * 用于把「函数图像」直接放进 3D 场景（p–V 图、U–R 曲线、e–t 波形……），
 * 与 Chart.js 的时间序列图表互补：这里画的是状态量之间的关系，
 * 不随时间累积，因此切换参数后立即重画。
 *
 * 坐标一律用归一化的 (u, v) ∈ [0,1]，调用方不必关心面板尺寸。
 */
export class PlotPanel {
  constructor({
    width = 2.2,
    height = 1.4,
    color = 0xe4ebf4,
    opacity = 0.97,
    curveColor = 0x7c3aed,
    markerColor = 0xdb3a5c,
    axisColor = 0x8fa3b8,
    samples = 120,
  } = {}) {
    this.width = width;
    this.height = height;
    this.samples = samples;
    this.object = new THREE.Group();

    this.background = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.18, height + 0.18),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide }),
    );

    const hw = width / 2;
    const hh = height / 2;
    this.axes = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(
          new Float32Array([
            -hw, -hh, 0.001, hw, -hh, 0.001, // 横轴
            -hw, -hh, 0.001, -hw, hh, 0.001, // 纵轴
            hw, -hh, 0.001, hw, -hh + 0.05, 0.001,
            -hw, hh, 0.001, -hw + 0.05, hh, 0.001,
          ]),
          3,
        ),
      ),
      new THREE.LineBasicMaterial({ color: axisColor }),
    );

    this.positions = new Float32Array((samples + 1) * 3);
    this.curve = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.positions, 3)),
      new THREE.LineBasicMaterial({ color: curveColor }),
    );
    this.curve.frustumCulled = false;
    this.curve.geometry.setDrawRange(0, 0);

    this.marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 12, 10),
      new THREE.MeshBasicMaterial({ color: markerColor }),
    );

    // 外框：让面板在浅色背景上也能读成一块「图表区」
    this.border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-hw - 0.09, -hh - 0.09, 0.0015),
        new THREE.Vector3(hw + 0.09, -hh - 0.09, 0.0015),
        new THREE.Vector3(hw + 0.09, hh + 0.09, 0.0015),
        new THREE.Vector3(-hw - 0.09, hh + 0.09, 0.0015),
      ]),
      new THREE.LineBasicMaterial({ color: 0xa8b8c9 }),
    );

    this.object.add(this.background, this.border, this.axes, this.curve, this.marker);
  }

  /** 写入曲线，points 为 [{u,v}]，u/v ∈ [0,1] */
  setCurve(points) {
    const count = Math.min(points.length, this.samples + 1);
    const hw = this.width / 2;
    const hh = this.height / 2;
    for (let i = 0; i < count; i++) {
      const point = points[i];
      this.positions[i * 3] = -hw + THREE.MathUtils.clamp(point.u, 0, 1) * this.width;
      this.positions[i * 3 + 1] = -hh + THREE.MathUtils.clamp(point.v, 0, 1) * this.height;
      this.positions[i * 3 + 2] = 0.002;
    }
    this.curve.geometry.setDrawRange(0, count);
    this.curve.geometry.attributes.position.needsUpdate = true;
    return this;
  }

  setMarker(u, v) {
    const hw = this.width / 2;
    const hh = this.height / 2;
    this.marker.position.set(-hw + THREE.MathUtils.clamp(u, 0, 1) * this.width, -hh + THREE.MathUtils.clamp(v, 0, 1) * this.height, 0.02);
    return this;
  }

  setMarkerVisible(visible) {
    this.marker.visible = visible;
    return this;
  }

  dispose() {
    this.object.traverse((node) => {
      node.geometry?.dispose();
      node.material?.dispose();
    });
  }
}
