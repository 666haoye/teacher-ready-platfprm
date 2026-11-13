import * as THREE from 'three';

// 以包围球同时约束水平、竖直视野，兼容 4:3 白板和窄屏舞台。
export function fitView(camera, controls, bounds) {
  const center = bounds.getCenter(new THREE.Vector3());
  const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
  const vertical = THREE.MathUtils.degToRad(camera.fov / 2);
  const halfAngle = Math.min(vertical, Math.atan(Math.tan(vertical) * camera.aspect));
  // Portrait stages have less room around the scene for corner overlays.
  const margin = camera.aspect < 1 ? 1.25 : 1.12;
  const distance = radius * margin / Math.sin(halfAngle);
  const direction = camera.position.clone().sub(controls.target).normalize();
  if (!direction.lengthSq()) direction.set(0, 0, 1);
  controls.maxDistance = Math.max(40, distance * 2);
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.far = Math.max(camera.far, distance + radius * 2);
  camera.updateProjectionMatrix();
  camera.lookAt(center);
  controls.update();
}
