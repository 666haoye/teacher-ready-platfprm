import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { ResourceTracker } from '../src/core/ResourceTracker.js';
import { TrailLine, VectorArrow } from '../src/utils/render.js';
import { visibleBounds } from '../src/utils/visibleBounds.js';
import { fitView } from '../src/utils/fitView.js';

const catalog = JSON.parse(readFileSync(new URL('../src/data/models.json', import.meta.url)));
const selected = catalog.models.filter(d => existsSync(new URL(`../src/models/${d.module}/index.js`, import.meta.url))).map(d => d.module);
let count = 0;
const results = [];
for (const definition of catalog.models) {
  const path = new URL(`../src/models/${definition.module}/index.js`, import.meta.url);
  if (!existsSync(path)) continue;
  count++;
  const source = readFileSync(path, 'utf8');
  // 静态规则只能提示审查，不代表证明没有泄漏。
  const flags = [];
  if (!/from ['"]three['"]/.test(source)) flags.push('核对 Three 依赖来源');
  if (!/extends BaseModel/.test(source)) flags.push('核对独立生命周期');
  if (/requestAnimationFrame|setInterval|addEventListener|WebGLRenderer/.test(source)) flags.push('核对自建循环/监听/Renderer');
  if (!/resources\.track/.test(source)) flags.push('核对资源登记');
  for (const match of source.matchAll(/this\.(\w+)\.geometry\s*=\s*new THREE/g)) {
    if (!source.includes(`resources.track(this.${match[1]}.geometry)`)) flags.push(`核对重建后的 ${match[1]}.geometry 登记`);
  }
  
  console.log(`[扫描] ${definition.name}: ${flags.join('；') || '基本约定通过'}`);
  
  const { default: Model } = await import(path);
  const scene = new THREE.Scene();
  const model = new Model({ scene, clock: { reset() {} }, events: { clearScope() {} } }, definition);
  const disposal = new Map();
  const watch = () => model.root.traverse(node => {
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const resource of [...(node.isInstancedMesh ? [node] : []), node.geometry, ...materials]) {
      if (!resource || disposal.has(resource)) continue;
      disposal.set(resource, 0);
      resource.addEventListener('dispose', () => disposal.set(resource, disposal.get(resource) + 1));
    }
  });
  await model.init();
  watch();
  const baseline = model.resources.size;
  const defaults = Object.fromEntries(definition.parameters.map(p => [p.key, p.default]));
  const cases = [defaults, ...["min", "max"].map(edge => Object.fromEntries(definition.parameters.map(p => [p.key, p[edge] ?? p.default]))), ...(definition.presets ?? []).map(p => ({ ...defaults, ...p.parameters })), ...definition.parameters.flatMap(p => typeof p.min === 'number' ? [{ ...defaults, [p.key]: p.min }, { ...defaults, [p.key]: p.max }] : [])];
  for (let cycle = 0; cycle < 3; cycle++) for (const params of cases) {
    model.reset(params);
    watch();
    assert.equal(model.resources.size, baseline, `${definition.name}: reset 资源增长`);
    const before = new Set(); model.root.traverse(n => { before.add(n); if(n.geometry) before.add(n.geometry); for(const m of (Array.isArray(n.material) ? n.material : [n.material])) if(m) before.add(m); });
    for (let step = 0; step < 720; step++) {
      model.update(1 / 120);
      if (step % 120 === 0) {
        const sampled = model.getViewBounds();
        assert(!sampled.isEmpty() && [...sampled.min, ...sampled.max].every(Number.isFinite), `${definition.name}: 运动中取景无效`);
      }
    }
    model.root.traverse(n => { for(const m of (Array.isArray(n.material) ? n.material : [n.material])) if(m) assert(before.has(m), `${definition.name}: update 新建材质`); assert(before.has(n), `${definition.name}: update 新建节点`); if(n.geometry) assert(before.has(n.geometry), `${definition.name}: update 重建几何`); });
    const bounds = model.getViewBounds();
    model.root.updateMatrixWorld(true);
    model.root.traverse(node => {
      assert(node.matrixWorld.elements.every(Number.isFinite), `${definition.name}: ${node.type} 无效世界坐标`);
      const positions = node.geometry?.attributes.position?.array;
      if (positions) assert(positions.every(Number.isFinite), `${definition.name}: 无效顶点`);
    });
    for (const aspect of [16 / 9, 4 / 3, 9 / 16]) {
      const camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 2000);
      camera.position.set(8, 7, 11);
      const controls = { target: new THREE.Vector3(), update() {} };
      fitView(camera, controls, bounds);
      camera.updateMatrixWorld();
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z]) {
            const ndc = new THREE.Vector3(x, y, z).project(camera);
            assert(Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && Math.abs(ndc.z) <= 1, '取景越界');
          }
    }
  }
  if (definition.module.endsWith('/horizontal-projectile')) assert(model.balls.every(b => b.strobe.items.filter(d => d.visible).every(d => d.position.z === 0)));
  if (definition.module.endsWith('/conveyor-belt')) {
    model.reset({ ...defaults, beltSpeed: 0.5, initialSpeed: 8 });
    assert(model.arrows.velocity.object.line.scale.y <= 1.2, '速度箭头越界');
  }
  for (const value of [false, true]) model.setViewOptions(Object.fromEntries((definition.viewOptions ?? []).map(v => [v.key, value])));
  watch();
  model.dispose();
  model.dispose();
  assert.equal(model.resources.size, 0);
  assert.equal(scene.children.length, 0);
  for (const times of disposal.values()) assert.equal(times, 1, 'GPU 资源必须恰好释放一次');
  results.push({ id: definition.id, name: definition.name, parameterCases: cases.length, resetCycles: 3, simulatedSecondsPerCase: 6, aspects: 3, resourcesObserved: disposal.size, result: 'passed' });
  console.log(`[深检通过] ${definition.name}: 参数边界、重复重置、有限坐标、三种屏幕比例、释放事件`);
}
// 异步加载结束时模型已经退出，整棵晚到子树仍须释放。
const tracker = new ResourceTracker();
tracker.dispose();
const group = new THREE.Group();
const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
group.add(mesh);
let lateDisposed = 0;
mesh.geometry.addEventListener('dispose', () => lateDisposed++);
mesh.material.addEventListener('dispose', () => lateDisposed++);
tracker.track(group);
assert.equal(lateDisposed, 2);
console.log(`巡检完成：扫描 ${count} 个模块，深检 ${selected.length} 个。静态扫描提示不等于已确认缺陷。`);

// 扫描发现的两处曲线泄漏，单独验证重建和销毁，不计入三模型深检。
for (const name of ['resonance', 'damped-oscillator']) {
  const definition = catalog.models.find(d => d.module === `oscillations/${name}`);
  const { default: Model } = await import(`../src/models/${definition.module}/index.js`);
  const scene = new THREE.Scene();
  const model = new Model({ scene, clock: { reset() {} }, events: { clearScope() {} } }, definition);
  await model.init();
  const parameters = Object.fromEntries(definition.parameters.map(p => [p.key, p.default]));
  const lines = name === 'resonance' ? [model.curve] : [model.envelopePos, model.envelopeNeg];
  for (let i = 0; i < 20; i++) {
    let released = 0;
    lines.forEach(line => line.geometry.addEventListener('dispose', () => released++));
    model.reset(parameters);
    assert.equal(released, lines.length, `${name}: 重建旧曲线未释放`);
  }
  let released = 0;
  lines.forEach(line => line.geometry.addEventListener('dispose', () => released++));
  model.dispose();
  assert.equal(released, lines.length, `${name}: 最后一组曲线未释放`);
  console.log(`[泄漏专项通过] ${name}: 20 次曲线重建和退出释放`);
}

mkdirSync("audit-artifacts", { recursive: true });
writeFileSync("audit-artifacts/model-results.json", JSON.stringify(results, null, 2));

const trail = new TrailLine({color: 0xffffff, maxPoints: 10});
trail.push({x: 1000, y: 1000, z: 0});
visibleBounds(trail.object);
trail.reset();
trail.push({x: 1, y: 1, z: 0});
assert.equal(visibleBounds(trail.object).max.x, 1, '重置后残留轨迹污染取景');
trail.geometry.dispose(); trail.object.material.dispose();

const arrow = new VectorArrow(0xff0000);
arrow.set({x: 0, y: 0}, {x: 1, y: 1}, 1);
arrow.object.updateMatrixWorld(true);
assert(arrow.object.visible && arrow.object.matrixWorld.elements.every(Number.isFinite), '二维矢量必须可见且坐标有效');
arrow.set({x: 0, y: 0}, {x: NaN, y: 1}, 1);
assert(!arrow.object.visible, '无效矢量必须隐藏');
arrow.object.dispose();
