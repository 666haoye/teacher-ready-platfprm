// 轻量物理构件积木库：
// 1) SNIPPET_CATALOG 供节点 2（qwen4-max）在 JSON 蓝图中“点菜”选用；
// 2) selectSnippetsForCoder(ids) 只把点菜命中的代码片段传给节点 3（deepseek-flash），
//    既保证 Three.js r128 几何与物理边界不写崩，又大幅节省 Token。

export const SNIPPET_CATALOG = Object.freeze([
  {
    id: 'incline_ramp',
    name: '可调倾角斜面底座',
    domains: ['kinematics_mechanics'],
    useWhen: '题目包含固定斜面、斜坡、滑道、倾角 θ',
  },
  {
    id: 'slider_block',
    name: '滑块 / 木块 / 长木板构件',
    domains: ['kinematics_mechanics'],
    useWhen: '题目包含滑块、木块、小物块、长木板、板块模型或桌面支撑面',
  },
  {
    id: 'spring_coil',
    name: '连续伸缩螺旋弹簧',
    domains: ['kinematics_mechanics'],
    useWhen: '题目包含轻质弹簧、压缩/拉伸弹簧、弹簧振子或弹性势能',
  },
  {
    id: 'conveyor_belt',
    name: '传送带与动态带面纹路',
    domains: ['kinematics_mechanics'],
    useWhen: '题目包含水平或倾斜传送带、皮带轮传动',
  },
  {
    id: 'pendulum_rig',
    name: '支架、轻线/轻杆与摆球',
    domains: ['kinematics_mechanics'],
    useWhen: '题目包含单摆、圆锥摆、竖直面绳球/杆球圆周运动',
  },
  {
    id: 'arc_track',
    name: '圆弧 / 拱桥轨道',
    domains: ['kinematics_mechanics'],
    useWhen: '题目包含拱桥、凹形桥、光滑圆弧轨道、竖直圆轨道',
  },
  {
    id: 'em_field_zone',
    name: '匀强电磁场区域与轨迹线',
    domains: ['electromagnetism'],
    useWhen: '题目包含匀强磁场、匀强电场、带电粒子偏转、导体棒切割磁感线',
  },
  {
    id: 'gas_cylinder',
    name: '气缸、活塞与分子微粒盒',
    domains: ['thermodynamics'],
    useWhen: '题目包含气缸活塞、密闭理想气体等温/等压/等容/绝热变化',
  },
  {
    id: 'vector_arrow',
    name: '受力 / 速度 / 加速度矢量箭头工具',
    domains: ['kinematics_mechanics', 'electromagnetism', 'thermodynamics', 'optics_modern', 'abstract_general'],
    useWhen: '需要动态展示速度、加速度、重力、支持力、摩擦力、洛伦兹力等矢量',
  },
]);

const SNIPPET_CODE = {
  incline_ramp: `// [积木 incline_ramp] 创建倾角 thetaRad、底长 baseLen 的直角斜面，斜边上表面经过原点 (0,0,0) 至 (baseLen, baseLen*tan, 0)
function createInclineRamp(THREE, { baseLen = 8, thetaRad = Math.PI / 6, depth = 3, color = 0x8b5a2b } = {}) {
  const height = baseLen * Math.tan(thetaRad);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.lineTo(baseLen, 0); shape.lineTo(baseLen, height); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.06 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, baseLen, height, thetaRad, slopeLength: baseLen / Math.cos(thetaRad) };
}`,

  slider_block: `// [积木 slider_block] 创建物块并带边框线，方便区分滑块与木板
function createBlock(THREE, { w = 1.0, h = 0.6, d = 0.8, color = 0x264b8c, metalness = 0.15, roughness = 0.5 } = {}) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const box = new THREE.Mesh(geo, mat);
  box.castShadow = true; box.receiveShadow = true;
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  group.add(box, edge);
  return group;
}`,

  spring_coil: `// [积木 spring_coil] 连续伸缩螺旋弹簧：每帧调用 update(startVec3, endVec3) 保证两端严密贴合，绝不跳回原长
function createSpringCoil(THREE, { coils = 10, radius = 0.22, color = 0xdce0df } = {}) {
  const segments = coils * 16;
  const positions = new Float32Array((segments + 1) * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
  const dir = new THREE.Vector3(), up = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  line.updateEndpoints = (start, end) => {
    dir.subVectors(end, start);
    const len = Math.max(dir.length(), 0.05);
    const axis = dir.clone().divideScalar(len);
    up.set(Math.abs(axis.y) < 0.9 ? 0 : 1, Math.abs(axis.y) < 0.9 ? 1 : 0, 0);
    u.crossVectors(axis, up).normalize();
    v.crossVectors(axis, u).normalize();
    const pos = geo.attributes.position.array;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = t * coils * Math.PI * 2;
      const r = (i === 0 || i === segments) ? 0 : radius;
      const cx = start.x + dir.x * t + (u.x * Math.cos(angle) + v.x * Math.sin(angle)) * r;
      const cy = start.y + dir.y * t + (u.y * Math.cos(angle) + v.y * Math.sin(angle)) * r;
      const cz = start.z + dir.z * t + (u.z * Math.cos(angle) + v.z * Math.sin(angle)) * r;
      pos[i * 3] = cx; pos[i * 3 + 1] = cy; pos[i * 3 + 2] = cz;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return line;
}`,

  conveyor_belt: `// [积木 conveyor_belt] 传送带框架与条纹皮带，每帧调用 advanceBelt(vBelt * dt)
function createConveyorBelt(THREE, { length = 8, width = 1.8, radius = 0.35, color = 0x205749 } = {}) {
  const group = new THREE.Group();
  const belt = new THREE.Mesh(new THREE.BoxGeometry(length, radius * 2, width), new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
  const rollerGeo = new THREE.CylinderGeometry(radius, radius, width * 1.04, 24);
  rollerGeo.rotateX(Math.PI / 2);
  const rollerMat = new THREE.MeshStandardMaterial({ color: 0xdce0df, metalness: 0.85, roughness: 0.25 });
  const r1 = new THREE.Mesh(rollerGeo, rollerMat); r1.position.x = -length / 2;
  const r2 = new THREE.Mesh(rollerGeo, rollerMat); r2.position.x = length / 2;
  group.add(belt, r1, r2);
  const cleats = [];
  const count = Math.max(6, Math.round(length * 1.2));
  for (let i = 0; i < count; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, width * 0.96), new THREE.MeshStandardMaterial({ color: 0xbc853e }));
    c.position.y = radius + 0.02;
    group.add(c); cleats.push(c);
  }
  let phase = 0;
  group.advanceBelt = (ds) => {
    phase = ((phase + ds) % length + length) % length;
    r1.rotation.z -= ds / radius; r2.rotation.z -= ds / radius;
    for (let i = 0; i < cleats.length; i++) {
      const offset = ((phase + (i / cleats.length) * length) % length) - length / 2;
      cleats[i].position.x = offset;
    }
  };
  group.advanceBelt(0);
  return group;
}`,

  pendulum_rig: `// [积木 pendulum_rig] 摆架 + 轻线 + 摆球（默认苗银材质，可根据主题覆盖）
function createPendulumRig(THREE, { pivotY = 4.2, bobRadius = 0.28, bobColor = 0xdce0df, metalness = 0.92, roughness = 0.22 } = {}) {
  const group = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.24), new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.72 }));
  bar.position.y = pivotY + 0.07;
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, pivotY, 0), new THREE.Vector3(0, pivotY - 2, 0)]);
  const cord = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x264b8c }));
  const bob = new THREE.Mesh(new THREE.SphereGeometry(bobRadius, 28, 28), new THREE.MeshStandardMaterial({ color: bobColor, metalness, roughness }));
  group.add(bar, cord, bob);
  group.setBobPosition = (x, y, z = 0) => {
    bob.position.set(x, y, z);
    const p = lineGeo.attributes.position.array;
    p[3] = x; p[4] = y; p[5] = z;
    lineGeo.attributes.position.needsUpdate = true;
  };
  return group;
}`,

  arc_track: `// [积木 arc_track] 圆弧/拱桥轨道：圆心 (cx, cy, 0)，半径 R，起止角 [startAngle, endAngle]
function createArcTrack(THREE, { cx = 0, cy = 0, radius = 4, startAngle = 0, endAngle = Math.PI, segments = 48, tubeRadius = 0.14, color = 0xa84f39 } = {}) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / segments);
    pts.push(new THREE.Vector3(cx + radius * Math.cos(a), cy + radius * Math.sin(a), 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, tubeRadius, 12, false), new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.1 }));
  return { mesh, pts };
}`,

  em_field_zone: `// [积木 em_field_zone] 半透明电磁场边界框 + 场向标线（学术蓝纯净风）
function createEmFieldZone(THREE, { width = 8, height = 6, depth = 4, color = 0x38bdf8, opacity = 0.12 } = {}) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(width, height, depth);
  const box = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65 }));
  group.add(box, edges);
  return group;
}`,

  gas_cylinder: `// [积木 gas_cylinder] 半透明气缸 + 可移动金属活塞
function createGasCylinder(THREE, { radius = 1.2, height = 4.2, color = 0x38bdf8 } = {}) {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 32, 1, true), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  wall.position.y = height / 2;
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.12, 32), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 }));
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.22, 32), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }));
  group.add(wall, bottom, piston);
  group.setPistonY = (y) => { piston.position.y = Math.max(0.2, Math.min(height - 0.15, y)); };
  group.setPistonY(height * 0.55);
  return group;
}`,

  vector_arrow: `// [积木 vector_arrow] 安全矢量箭头更新器（零向量自动隐藏，绝不产生 NaN）
function updateSafeArrow(THREE, arrow, origin, vec, scale = 0.35) {
  const mag = vec.length();
  if (!Number.isFinite(mag) || mag < 1e-4) { arrow.visible = false; return; }
  arrow.visible = true;
  arrow.position.copy(origin);
  arrow.setDirection(vec.clone().divideScalar(mag));
  const len = Math.min(4.5, Math.max(0.35, mag * scale));
  arrow.setLength(len, Math.min(0.32, len * 0.28), Math.min(0.18, len * 0.18));
}`,
};

export function getCatalogSummary({ allowVectorArrow = true } = {}) {
  return SNIPPET_CATALOG
    .filter((item) => allowVectorArrow || item.id !== 'vector_arrow')
    .map((item) => `- ${item.id}（${item.name}）：${item.useWhen}`)
    .join('\n');
}

export function selectSnippetsForCoder(requestedIds = [], domain = 'abstract_general', { allowVectorArrow = true } = {}) {
  const validIds = new Set(SNIPPET_CATALOG.map((item) => item.id));
  const picked = [];
  for (const id of requestedIds || []) {
    if (typeof id === 'string' && validIds.has(id) && !picked.includes(id)) {
      if (!allowVectorArrow && id === 'vector_arrow') continue;
      picked.push(id);
    }
  }
  if (allowVectorArrow && !picked.includes('vector_arrow')) picked.push('vector_arrow');
  if (picked.length <= 1 && domain === 'electromagnetism' && !picked.includes('em_field_zone')) picked.unshift('em_field_zone');
  if (picked.length <= 1 && domain === 'thermodynamics' && !picked.includes('gas_cylinder')) picked.unshift('gas_cylinder');
  return picked.slice(0, 5).map((id) => ({
    id,
    code: SNIPPET_CODE[id],
  }));
}
