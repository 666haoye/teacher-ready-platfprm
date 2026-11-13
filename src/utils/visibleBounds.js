import * as THREE from 'three';

const versions = new WeakMap();
const instanceVersions = new WeakMap();
const box = new THREE.Box3();
const vertex = new THREE.Vector3();

/** 复用包围盒；动态缓冲变更时更新，隐藏对象不影响取景。 */
export function visibleBounds(root, target = new THREE.Box3()) {
  target.makeEmpty();
  root.updateWorldMatrix(true, true);
  root.traverseVisible(node => {
    const geometry = node.geometry;
    if (!geometry?.attributes.position) return;
    const position = geometry.attributes.position;
    const version = `${position.version}:${geometry.drawRange.start}:${geometry.drawRange.count}`;
    if (versions.get(geometry) !== version || !geometry.boundingBox) {
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      if (Number.isFinite(geometry.drawRange.count)) {
        // 轨迹池 reset 只重置 drawRange；未使用槽里的旧坐标不能参与取景。
        geometry.boundingBox.makeEmpty();
        const end = Math.min(geometry.drawRange.start + geometry.drawRange.count, geometry.index?.count ?? position.count);
        for (let i = geometry.drawRange.start; i < end; i++) {
          vertex.fromBufferAttribute(position, geometry.index ? geometry.index.getX(i) : i);
          geometry.boundingBox.expandByPoint(vertex);
        }
      }
      versions.set(geometry, version);
    }
    if (node.isInstancedMesh) {
      // 实例位置也会变化，与 geometry 的版本无关。
      const key = `${node.instanceMatrix.version}:${version}:${node.count}`;
      if (instanceVersions.get(node) !== key || !node.boundingBox) {
        node.computeBoundingBox();
        node.computeBoundingSphere();
        instanceVersions.set(node, key);
      }
      box.copy(node.boundingBox);
    } else box.copy(geometry.boundingBox);
    box.applyMatrix4(node.matrixWorld);
    target.union(box);
  });
  return target;
}
