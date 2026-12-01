// Generated scenes opt in with their own Three.js instance and physical contact surface.
const collisionHelper = String.raw`<script>
window.speedMultiplier = 1;
// Report a real WebGL draw, not merely iframe load or canvas creation.
const reportScene = (type, detail) => window.parent.postMessage({ type, token: window.__physicsRenderToken, detail }, '*');
let webglUnavailable = false;
const originalGetContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function(type, ...args) {
  const context = originalGetContext.call(this, type, ...args);
  if (/^(webgl2?|experimental-webgl)$/.test(type)) {
    if (!context) webglUnavailable = true;
    else { webglUnavailable = false; reportScene('physics-scene-context', type); }
  }
  if (context && /^(webgl2?|experimental-webgl)$/.test(type) && !context.__physicsDrawObserved) {
    context.__physicsDrawObserved = true;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = context[name];
      if (typeof original !== 'function') continue;
      context[name] = function(...drawArgs) {
        const result = original.apply(this, drawArgs);
        if (!window.__physicsDrawReported) { window.__physicsDrawReported = true; window.parent.postMessage({ type: 'physics-scene-drawn', token: window.__physicsRenderToken }, '*'); }
        return result;
      };
    }
  }
  return context;
};
window.addEventListener('error', function(event) {
  if (window.__physicsDrawReported) return;
  if (event.target instanceof HTMLScriptElement && event.target.src) {
    reportScene('physics-scene-error', { kind: 'dependency', message: '场景脚本依赖加载失败：' + event.target.src.split('?')[0] });
  } else if (event.target === window) {
    reportScene('physics-scene-error', { kind: webglUnavailable ? 'webgl' : 'runtime', message: webglUnavailable ? 'WebGL 初始化失败，请检查浏览器图形支持。' : (event.message || '场景脚本执行出错') });
  }
}, true);
window.addEventListener('unhandledrejection', function(event) {
  if (!window.__physicsDrawReported) reportScene('physics-scene-error', { kind: 'runtime', message: String(event.reason?.message || event.reason || '场景异步执行出错').slice(0, 300) });
});
document.addEventListener('DOMContentLoaded', function() { reportScene('physics-scene-ready'); });
// Only remove leaked raw Markdown/code-fence leaf text; never delete layout containers, canvas hosts, or readout cards.
function cleanSceneText() {
  if (!document.body) return;
  const leakedMarkdown = (text) => /\x60{3}|<\/?(?:html|script|body|div)\b|(?:^|\s)#{1,6}\s+\S|\*\*[^*]+\*\*/i.test(text);
  const candidates = document.body.querySelectorAll('p,article,section,pre,code,div,span');
  for (const element of candidates) {
    if (element.id || element.childElementCount > 0) continue;
    if (element.closest('button,select,option,label,aside,nav,header,footer,table')) continue;
    const text = (element.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && leakedMarkdown(text)) element.remove();
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (!parent || parent.closest('script,style,button,select,option,label')) continue;
    const text = (node.textContent || '').trim();
    if (text && leakedMarkdown(text)) node.textContent = '';
  }
}
new MutationObserver(cleanSceneText).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
document.addEventListener('DOMContentLoaded', cleanSceneText);
window.addEventListener('message', function(event) {
  if (event.source === window.parent && event.data?.type === 'physics-scene-ping' && event.data.token === window.__physicsRenderToken) {
    reportScene('physics-scene-loaded');
    if (window.__physicsDrawReported) reportScene('physics-scene-drawn');
    if (webglUnavailable) reportScene('physics-scene-webgl-unavailable');
  }
  if (event.source !== window.parent || event.data?.type !== 'physics-scene-speed') return;
  const speed = event.data.value;
  if (typeof speed === 'number' && Number.isFinite(speed) && speed >= 0.25 && speed <= 2) window.speedMultiplier = speed;
});
let cameraController = null;
let disposeCameraController = null;
// Fit the eight corners in the current viewing direction. A bounding sphere can
// make long, narrow trajectories unnecessarily small on classroom displays.
function cameraFit(THREE, camera, bounds, direction) {
  const valid = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (!THREE || !camera?.isPerspectiveCamera || !valid(bounds?.min) || !valid(bounds?.max) ||
      bounds.min.some((v, i) => v >= bounds.max[i]) || !Number.isFinite(camera.aspect) || camera.aspect <= 0) return null;
  const vertical = THREE.MathUtils.degToRad((camera.getEffectiveFOV ? camera.getEffectiveFOV() : camera.fov) / 2);
  const tanV = Math.tan(vertical), tanH = tanV * camera.aspect;
  if (!Number.isFinite(tanV) || tanV <= 0 || !Number.isFinite(tanH) || tanH <= 0) return null;
  const center = new THREE.Vector3(...bounds.min).add(new THREE.Vector3(...bounds.max)).multiplyScalar(0.5);
  const view = direction ? direction.clone() : camera.position.clone().sub(center);
  if (view.lengthSq() < 1e-10) view.set(0, 0, 1);
  view.normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, view);
  if (right.lengthSq() < 1e-10) right.crossVectors(new THREE.Vector3(0, 0, 1), view);
  if (right.lengthSq() < 1e-10) right.crossVectors(new THREE.Vector3(1, 0, 0), view);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(view, right).normalize();
  const padding = camera.aspect < 1 ? 1.25 : 1.12;
  let distance = 0, depth = 0;
  for (const x of [bounds.min[0], bounds.max[0]]) for (const y of [bounds.min[1], bounds.max[1]]) for (const z of [bounds.min[2], bounds.max[2]]) {
    const corner = new THREE.Vector3(x, y, z).sub(center);
    const along = corner.dot(view);
    depth = Math.max(depth, Math.abs(along));
    distance = Math.max(distance, along + padding * Math.max(Math.abs(corner.dot(right)) / tanH, Math.abs(corner.dot(up)) / tanV));
  }
  distance = Math.max(distance, depth + 0.01);
  if (!Number.isFinite(distance)) return null;
  return { center, view, distance, depth };
}
window.addEventListener('message', function(event) {
  if (event.source === window.parent && event.data?.type === 'physics-scene-camera') cameraController?.setMode(event.data.value);
});
window.PhysicsSceneHelpers = Object.freeze({
  // Horizontal, axis-aligned top surface; a sphere is supported while its
  // lowest point projects onto the rectangle. All coordinates are world-space.
  isOnSupport({ surface, position, radius, tolerance = 1e-7 }) {
    const finite = Number.isFinite;
    if (!surface || !position || ![surface.minX, surface.maxX, surface.minZ, surface.maxZ,
      surface.height, position.x, position.y, position.z, radius, tolerance].every(finite) ||
      surface.minX >= surface.maxX || surface.minZ >= surface.maxZ || radius <= 0 || tolerance < 0) {
      throw new RangeError('Invalid horizontal support surface, position, radius or tolerance');
    }
    return position.x >= surface.minX && position.x <= surface.maxX &&
      position.z >= surface.minZ && position.z <= surface.maxZ &&
      Math.abs(position.y - (surface.height + radius)) <= tolerance;
  },
  // Constant horizontal velocity during this support segment. On exit, return
  // the edge position and unused time; the caller advances the airborne phase.
  advanceOnSupport({ surface, position, velocity, radius, dt, tolerance = 1e-7 }) {
    if (!velocity || ![velocity.x, velocity.y, velocity.z, dt].every(Number.isFinite) || dt < 0 || velocity.y !== 0) {
      throw new RangeError('Support advance requires finite velocity, zero vertical velocity and nonnegative dt');
    }
    const onSurface = window.PhysicsSceneHelpers.isOnSupport({ surface, position, radius, tolerance });
    const pos = { x: position.x, y: position.y, z: position.z };
    const vel = { x: velocity.x, y: velocity.y, z: velocity.z };
    if (!onSurface) return { supported: false, position: pos, velocity: vel, elapsed: 0, remaining: dt, exitTime: 0 };
    let crossing = Infinity;
    if (vel.x > 0) crossing = Math.min(crossing, (surface.maxX - pos.x) / vel.x);
    if (vel.x < 0) crossing = Math.min(crossing, (surface.minX - pos.x) / vel.x);
    if (vel.z > 0) crossing = Math.min(crossing, (surface.maxZ - pos.z) / vel.z);
    if (vel.z < 0) crossing = Math.min(crossing, (surface.minZ - pos.z) / vel.z);
    const exited = crossing <= dt;
    const elapsed = exited ? Math.max(0, crossing) : dt;
    pos.x += vel.x * elapsed;
    pos.z += vel.z * elapsed;
    return { supported: !exited, position: pos, velocity: vel, elapsed,
      remaining: dt - elapsed, exitTime: exited ? elapsed : null };
  },
  // New scenes register their existing objects; animation and OrbitControls stay scene-owned.
  registerScene({ THREE, scene, camera, controls, movingObject, bounds, follow, firstPerson, followOffset, initialMode }) {
    if (!scene?.isScene) return null;
    const options = { bounds, follow: follow === false ? null : movingObject, followOffset, initialMode: initialMode || 'overview' };
    if (firstPerson?.object?.isObject3D && Array.isArray(firstPerson.offset) && Array.isArray(firstPerson.direction) &&
        firstPerson.offset.length === 3 && firstPerson.direction.length === 3 &&
        firstPerson.offset.every(Number.isFinite) && firstPerson.direction.every(Number.isFinite) &&
        firstPerson.direction.some((value) => value !== 0)) options.firstPersonView = firstPerson;
    return window.PhysicsSceneHelpers.createCameraController(THREE, camera, controls, options);
  },
  // Legacy scenes may still call update(); the public manager owns updates.
  createCameraController(THREE, camera, controls, options) {
    if (!THREE || !camera || !controls?.target || typeof controls.update !== 'function' || !cameraFit(THREE, camera, options?.bounds)) return null;
    disposeCameraController?.();
    controls.enabled = true; controls.enableRotate = true; controls.enableZoom = true; controls.enablePan = true;
    const modes = ['overview'];
    if (options.follow?.isObject3D) modes.push('follow');
    if (options.firstPerson?.isObject3D || options.firstPersonView) modes.push('firstPerson');
    let mode = 'overview', transition = null, lastAnchor = null, userInteracting = false, disposed = false, lastControlUpdate = performance.now();
    const firstPersonObject = options.firstPersonView?.object || options.firstPerson;
    const point = new THREE.Vector3();
    const getAnchor = (object) => object.getWorldPosition(new THREE.Vector3());
    const setMode = (next, instant = false) => {
      if (!modes.includes(next)) return;
      const fromPosition = camera.position.clone(), fromTarget = controls.target.clone();
      let target, position;
      if (next === 'overview') {
        const fit = cameraFit(THREE, camera, options.bounds, new THREE.Vector3(0, 0.92, 0.4));
        if (!fit) return;
        target = fit.center;
        position = target.clone().addScaledVector(fit.view, fit.distance);
        camera.near = Math.max(0.001, (fit.distance - fit.depth) / 10);
        camera.far = Math.max(camera.near + 1, fit.distance + fit.depth * 2);
        camera.updateProjectionMatrix();
      } else {
        const object = next === 'follow' ? options.follow : firstPersonObject;
        target = getAnchor(object);
        const offset = next === 'follow' ? (options.followOffset || [4, 3, 6]) : (options.firstPersonView?.offset || options.firstPersonOffset || [0, 1, 0]);
        const offsetVector = new THREE.Vector3(...offset);
        if (next === 'firstPerson' && options.firstPersonView) offsetVector.applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion()));
        position = target.clone().add(offsetVector);
        if (next === 'firstPerson') {
          if (options.firstPersonView) point.set(...options.firstPersonView.direction).applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion())).normalize();
          else object.getWorldDirection(point);
          target = position.clone().add(point.lengthSq() ? point : new THREE.Vector3(0, 0, -1));
        }
      }
      mode = next;
      lastAnchor = next === 'overview' ? null : getAnchor(next === 'follow' ? options.follow : firstPersonObject);
      if (instant) {
        camera.position.copy(position);
        controls.target.copy(target);
        controls.update();
        transition = null;
      } else transition = { start: performance.now(), fromPosition, fromTarget, position, target };
      window.parent.postMessage({ type: 'physics-scene-camera-mode', token: window.__physicsRenderToken, value: mode }, '*');
    };
    const updateCamera = () => {
      if (mode !== 'overview' && lastAnchor) {
        const anchor = getAnchor(mode === 'follow' ? options.follow : firstPersonObject);
        const delta = anchor.clone().sub(lastAnchor);
        if (!userInteracting) {
          if (transition) { transition.position.add(delta); transition.target.add(delta); }
          else { camera.position.add(delta); controls.target.add(delta); }
        }
        lastAnchor.copy(anchor);
      }
      if (transition) {
        const t = Math.min(1, (performance.now() - transition.start) / 600);
        const smooth = t * t * (3 - 2 * t);
        camera.position.lerpVectors(transition.fromPosition, transition.position, smooth);
        controls.target.lerpVectors(transition.fromTarget, transition.target, smooth);
        if (t === 1) transition = null;
      }
    };
    const originalUpdate = controls.update;
    function managedUpdate(...args) {
      lastControlUpdate = performance.now();
      updateCamera();
      return originalUpdate.apply(this, args);
    }
    const onStart = () => { userInteracting = true; transition = null; };
    const onEnd = () => { userInteracting = false; };
    controls.update = managedUpdate;
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    // Fallback only when a scene stops updating controls (for example, while paused).
    let frame;
    const tick = () => {
      if (disposed) return;
      if ((transition || mode !== 'overview') && performance.now() - lastControlUpdate > 80) controls.update();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    disposeCameraController = () => {
      disposed = true; cancelAnimationFrame(frame);
      controls.removeEventListener('start', onStart); controls.removeEventListener('end', onEnd);
      if (controls.update === managedUpdate) controls.update = originalUpdate;
    };
    cameraController = { setMode, update() {} };
    window.parent.postMessage({ type: 'physics-scene-camera-modes', token: window.__physicsRenderToken, modes }, '*');
    if (options.initialMode && modes.includes(options.initialMode)) setMode(options.initialMode, true);
    return cameraController;
  },
  keepAbovePlane(THREE, object, planeY) {
    if (!object || !Number.isFinite(planeY)) return false;
    object.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty() || !Number.isFinite(bounds.min.y) || bounds.min.y >= planeY) return false;
    const position = object.getWorldPosition(new THREE.Vector3());
    position.y += planeY - bounds.min.y;
    if (object.parent) object.parent.worldToLocal(position);
    object.position.copy(position);
    object.updateWorldMatrix(true, true);
    return true;
  },
  // bounds is { min: [x,y,z], max: [x,y,z] }; call again after resize or range changes.
  fitCameraToBounds(THREE, camera, bounds, controls) {
    if (!THREE || !camera?.position) return false;
    // Some generated scenes pass OrbitControls before bounds; accept both orders.
    if (bounds?.target && Array.isArray(controls?.min) && Array.isArray(controls?.max)) {
      [bounds, controls] = [controls, bounds];
    }
    const fit = cameraFit(THREE, camera, bounds, controls?.target ? camera.position.clone().sub(controls.target) : null);
    if (!fit) return false;
    camera.position.copy(fit.center).addScaledVector(fit.view, fit.distance);
    camera.near = Math.max(0.001, (fit.distance - fit.depth) / 10);
    camera.far = Math.max(camera.near + 1, fit.distance + fit.depth * 2);
    camera.lookAt(fit.center);
    camera.updateProjectionMatrix();
    if (controls?.target) {
      controls.target.copy(fit.center);
      controls.maxDistance = Math.max(controls.maxDistance || 0, fit.distance * 2);
      controls.update();
    }
    return true;
  }
});
</script>`;

export function prepareGeneratedHtml(html, token = "") {
  const helper = collisionHelper.replace("window.speedMultiplier = 1;", `window.__physicsRenderToken = ${JSON.stringify(token)};\nwindow.speedMultiplier = 1;`);
  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(?:\s[^>]*)?>/i, (head) => head + helper);
  }
  if (/<!doctype\s+html[^>]*>/i.test(html)) {
    return html.replace(/<!doctype\s+html[^>]*>/i, (doctype) => doctype + helper);
  }
  return helper + html;
}
