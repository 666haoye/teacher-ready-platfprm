import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EventBus } from './EventBus.js';
import { ModelManager } from './ModelManager.js';
import { ResourceTracker } from './ResourceTracker.js';
import { SimulationClock } from './SimulationClock.js';
import { fitView } from '../utils/fitView.js';

const BASE_FOV = 42;

export class Engine {
  constructor(container, registry, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.active = true;
    this.scene = new THREE.Scene();
    this.resources = new ResourceTracker();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 2000);
    this.camera.position.set(8, 7, 11);
    this.camera.lookAt(0, 0, 0);
    this.defaultView = { position: [8, 7, 11], target: [0, 0, 0], fov: BASE_FOV };

    // alpha + preserveDrawingBuffer：舞台渐变由 CSS 承载（透明画布更柔和），
    // 同时保证“导出当前画面”能取到真实像素而不是被清空的缓冲区。
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'engine-canvas';
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 40;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0, 0);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#c9d3de', 2.2));
    const sunlight = new THREE.DirectionalLight('#ffffff', 2.2);
    sunlight.position.set(6, 12, 8);
    this.scene.add(sunlight);
    const fill = new THREE.DirectionalLight('#e8f1ff', 0.55);
    fill.position.set(-8, 6, -6);
    this.scene.add(fill);

    // 网格刻意压淡：课堂投影时不应和数据争夺注意力
    const grid = new THREE.GridHelper(24, 24, '#c3cfdb', '#dfe7ef');
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    grid.material.depthWrite = false;
    this.scene.add(this.resources.track(grid));

    const axes = new THREE.AxesHelper(2.6);
    axes.material.transparent = true;
    axes.material.opacity = 0.32;
    axes.material.depthWrite = false;
    this.scene.add(this.resources.track(axes));

    this.events = new EventBus();
    this.clock = new SimulationClock({
      onStep: (dt) => this.step(dt),
      onRender: (time) => {
        if (!this.active) return;
        this.renderNow();
        callbacks.onFrame?.(time);
      },
      onState: (state) => callbacks.onClockState?.(state),
    });
    this.models = new ModelManager({
      registry,
      context: { scene: this.scene, renderer: this.renderer, camera: this.camera, events: this.events },
      clock: this.clock,
      onChange: callbacks.onModelChange,
      onError: callbacks.onModelError,
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  step(dt) {
    const model = this.models.current;
    if (!model || model.status === 'ended') return false;
    model.update(dt);
    return model.status !== 'ended';
  }

  /** 立即绘制一帧（导出截图前必须调用，保证缓冲区里是当前画面） */
  renderNow() {
    const model = this.models?.current;
    const bounds = model?.getViewBounds();
    if (bounds && !bounds.isEmpty() && (this.fittedBounds !== bounds || this.fittedRevision !== model.viewRevision || this.fittedAspect !== this.camera.aspect)) {
      fitView(this.camera, this.controls, bounds);
      this.fittedBounds = bounds;
      this.fittedRevision = model.viewRevision;
      this.fittedAspect = this.camera.aspect;
    }
    const hasMultipleViews = typeof model?.renderViews === 'function';
    this.controls.enabled = !hasMultipleViews;
    if (hasMultipleViews) {
      const size = this.renderer.getSize(new THREE.Vector2());
      model.renderViews(this.renderer, this.scene, size.x, size.y);
    } else {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * 应用取景：模型可在 models.json 里声明 camera（位置 + 注视点）。
   * 尺度差异大的模型（单摆 1 m、平抛 10 m 高）共用一套默认视角会取景失败。
   */
  setView(view) {
    this.defaultView = {
      position: view?.position ?? [8, 7, 11],
      target: view?.target ?? [0, 0, 0],
      fov: view?.fov ?? BASE_FOV,
    };
    this.#applyView(this.defaultView);
  }

  /** 「重置视角」回到当前模型声明的默认取景 */
  resetView() {
    this.#applyView(this.defaultView);
  }

  #applyView({ position, target, fov = BASE_FOV }) {
    this.fittedBounds = null;
    // 视角尺度差异大的模型（6 m 火箭 vs 40 m 桥）除了位置还要调焦距
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(position[0], position[1], position[2]);
    this.controls.target.set(target[0], target[1], target[2]);
    this.controls.update();
    if (this.active) this.renderNow();
  }

  /**
   * 首页（模型广场）可见时停掉渲染循环，避免在 0 尺寸画布上白烧 GPU。
   * 回到沙盒后需手动调用 resize()，因为容器尺寸已变化。
   */
  setActive(active) {
    const next = Boolean(active);
    if (this.active === next) return;
    this.active = next;
    if (next) this.resize();
  }

  resize() {
    const { width, height } = this.container.getBoundingClientRect();
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.models?.current?.resize({ width, height });
    if (this.active) this.renderNow();
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.models.dispose();
    this.clock.dispose();
    this.controls.dispose();
    this.events.clear();
    this.resources.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scene.clear();
  }
}
