/**
 * Three.js 共享安全舞台 (model-studio/shared/stage3d.js)
 * 特性：
 * - 安全边界轨道相机（防止穿地/穿模，支持鼠标拖拽、滚轮缩放、双指触控、键盘微调）
 * - 平滑视角过渡（兼容 prefers-reduced-motion）
 * - WebGL 不可用自动优雅降级并回调提示
 * - 自动监听 window resize 与 ResizeObserver，严格释放 GPU 资源
 */
import * as THREE from 'three';
import { clamp, lerp } from './math.js';

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl')),
    );
  } catch {
    return false;
  }
}

export function createStage3D(container, options = {}) {
  const {
    background = 0xf4f2ea,
    fov = 42,
    near = 0.1,
    far = 200,
    minDistance = 2.6,
    maxDistance = 24,
    minPolar = 0.18,
    maxPolar = Math.PI * 0.48,
    defaultPose = { theta: 0.62, phi: 1.08, radius: 9.2, target: [0, 0.8, 0] },
    onFallback = () => {},
  } = options;

  if (!isWebGLAvailable()) {
    onFallback('当前浏览器环境不支持 WebGL，已自动切换至 2D 定量分析视图。');
    return null;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch {
    onFallback('WebGL 渲染上下文初始化失败，已自动切换至 2D 定量分析视图。');
    return null;
  }

  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '三维物理实验画布，支持鼠标拖拽或方向键旋转视角');
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);

  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, near, far);

  // 柔和实验台三点布光
  const hemi = new THREE.HemisphereLight(0xfffef8, 0xd4cfc0, 0.95);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.15);
  keyLight.position.set(7, 12, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 36;
  const d = 9;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
  fillLight.position.set(-8, 6, -6);
  scene.add(fillLight);

  const pose = {
    theta: defaultPose.theta,
    phi: clamp(defaultPose.phi, minPolar, maxPolar),
    radius: clamp(defaultPose.radius, minDistance, maxDistance),
    target: new THREE.Vector3(...(defaultPose.target ?? [0, 0.8, 0])),
  };
  let transition = null;

  function applyCamera() {
    const sinPhi = Math.sin(pose.phi);
    camera.position.set(
      pose.target.x + pose.radius * sinPhi * Math.sin(pose.theta),
      pose.target.y + pose.radius * Math.cos(pose.phi),
      pose.target.z + pose.radius * sinPhi * Math.cos(pose.theta),
    );
    camera.lookAt(pose.target);
  }
  applyCamera();

  function setPose(nextPose, animate = true) {
    const to = {
      theta: nextPose.theta ?? pose.theta,
      phi: clamp(nextPose.phi ?? pose.phi, minPolar, maxPolar),
      radius: clamp(nextPose.radius ?? pose.radius, minDistance, maxDistance),
      target: new THREE.Vector3(...(nextPose.target ?? [pose.target.x, pose.target.y, pose.target.z])),
    };
    if (!animate || prefersReducedMotion) {
      pose.theta = to.theta;
      pose.phi = to.phi;
      pose.radius = to.radius;
      pose.target.copy(to.target);
      transition = null;
      applyCamera();
      return;
    }
    transition = {
      from: { theta: pose.theta, phi: pose.phi, radius: pose.radius, target: pose.target.clone() },
      to,
      started: performance.now(),
      duration: 380,
    };
  }

  // 指针与双指触控轨道交互
  const activePointers = new Map();
  let lastPinchDist = null;
  let dragLast = null;

  const dom = renderer.domElement;
  const onPointerDown = (e) => {
    transition = null;
    dom.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      dragLast = { x: e.clientX, y: e.clientY };
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };
  const onPointerMove = (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1 && dragLast) {
      const dx = e.clientX - dragLast.x;
      const dy = e.clientY - dragLast.y;
      dragLast = { x: e.clientX, y: e.clientY };
      pose.theta -= dx * 0.0075;
      pose.phi = clamp(pose.phi - dy * 0.0065, minPolar, maxPolar);
      applyCamera();
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist && dist > 0) {
        const scale = lastPinchDist / dist;
        pose.radius = clamp(pose.radius * scale, minDistance, maxDistance);
        applyCamera();
      }
      lastPinchDist = dist;
    }
  };
  const onPointerUp = (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    if (activePointers.size === 1) {
      const [remain] = activePointers.values();
      dragLast = { x: remain.x, y: remain.y };
    } else {
      dragLast = null;
    }
  };
  const onWheel = (e) => {
    e.preventDefault();
    transition = null;
    const factor = e.deltaY > 0 ? 1.08 : 0.92;
    pose.radius = clamp(pose.radius * factor, minDistance, maxDistance);
    applyCamera();
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') { pose.theta -= 0.1; applyCamera(); }
    else if (e.key === 'ArrowRight') { pose.theta += 0.1; applyCamera(); }
    else if (e.key === 'ArrowUp') { pose.phi = clamp(pose.phi - 0.08, minPolar, maxPolar); applyCamera(); }
    else if (e.key === 'ArrowDown') { pose.phi = clamp(pose.phi + 0.08, minPolar, maxPolar); applyCamera(); }
    else if (e.key === '+' || e.key === '=') { pose.radius = clamp(pose.radius * 0.9, minDistance, maxDistance); applyCamera(); }
    else if (e.key === '-') { pose.radius = clamp(pose.radius * 1.1, minDistance, maxDistance); applyCamera(); }
    else if (e.key === 'r' || e.key === 'R') { setPose(defaultPose, true); }
  };

  dom.addEventListener('pointerdown', onPointerDown);
  dom.addEventListener('pointermove', onPointerMove);
  dom.addEventListener('pointerup', onPointerUp);
  dom.addEventListener('pointercancel', onPointerUp);
  dom.addEventListener('wheel', onWheel, { passive: false });
  dom.addEventListener('keydown', onKeyDown);

  function resize() {
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();
  window.addEventListener('resize', resize);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  function render() {
    if (transition) {
      const t = clamp((performance.now() - transition.started) / transition.duration, 0, 1);
      const ease = 1 - (1 - t) ** 3;
      pose.theta = lerp(transition.from.theta, transition.to.theta, ease);
      pose.phi = lerp(transition.from.phi, transition.to.phi, ease);
      pose.radius = lerp(transition.from.radius, transition.to.radius, ease);
      pose.target.lerpVectors(transition.from.target, transition.to.target, ease);
      applyCamera();
      if (t >= 1) transition = null;
    }
    renderer.render(scene, camera);
  }

  function dispose() {
    window.removeEventListener('resize', resize);
    ro?.disconnect();
    dom.removeEventListener('pointerdown', onPointerDown);
    dom.removeEventListener('pointermove', onPointerMove);
    dom.removeEventListener('pointerup', onPointerUp);
    dom.removeEventListener('pointercancel', onPointerUp);
    dom.removeEventListener('wheel', onWheel);
    dom.removeEventListener('keydown', onKeyDown);
    scene.traverse((obj) => {
      obj.geometry?.dispose?.();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
      else obj.material?.dispose?.();
    });
    renderer.dispose();
  }

  return {
    THREE,
    scene,
    camera,
    renderer,
    setPose,
    resetView: () => setPose(defaultPose, true),
    resize,
    render,
    dispose,
  };
}
