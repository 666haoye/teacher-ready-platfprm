const isDisposable = (value) => value && typeof value.dispose === 'function';

export class ResourceTracker {
  #resources = new Set();
  #disposed = false;

  track(resource) {
    if (!resource || typeof resource !== 'object') return resource;
    if (this.#disposed) {
      // 异步初始化晚到的整棵子树也必须释放，而非只尝试释放 Group。
      const late = new ResourceTracker();
      late.track(resource);
      late.dispose();
      return resource;
    }

    this.#resources.add(resource);
    if (resource.isObject3D) {
      resource.traverse((node) => {
        // InstancedMesh 自身还持有 instanceMatrix/instanceColor GPU 缓冲。
        if (node.isInstancedMesh) this.#resources.add(node);
        if (node.geometry) this.#resources.add(node.geometry);
        this.#trackMaterial(node.material);
      });
    }
    if (resource.isMaterial) this.#trackMaterial(resource);
    return resource;
  }

  #trackMaterial(material) {
    const materials = Array.isArray(material) ? material : [material];
    for (const item of materials) {
      if (!item) continue;
      this.#resources.add(item);
      for (const value of Object.values(item)) {
        if (value?.isTexture) this.#resources.add(value);
      }
      for (const uniform of Object.values(item.uniforms ?? {})) {
        const value = uniform?.value;
        if (value?.isTexture) this.#resources.add(value);
        if (Array.isArray(value)) value.filter((entry) => entry?.isTexture).forEach((texture) => this.#resources.add(texture));
      }
    }
  }

  #disposeOne(resource) {
    if (isDisposable(resource)) resource.dispose();
  }

  release(resource) {
    if (!this.#resources.delete(resource)) return;
    this.#disposeOne(resource);
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;

    for (const resource of this.#resources) {
      if (resource.isObject3D && resource.parent) resource.parent.remove(resource);
    }
    for (const resource of this.#resources) this.#disposeOne(resource);
    this.#resources.clear();
  }

  get size() {
    return this.#resources.size;
  }
}
