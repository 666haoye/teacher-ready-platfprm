function releaseResource(resource) {
  if (typeof resource?.dispose === 'function') resource.dispose();
  else if (typeof resource?.close === 'function') resource.close();
}

/** Shared, reference-counted resources. Each acquire call returns an independent lease. */
export class AssetManager {
  #entries = new Map();
  #disposed = false;

  acquire(key, loader) {
    if (this.#disposed) throw new Error('资源管理器已释放');
    let entry = this.#entries.get(key);
    if (!entry) {
      entry = { refs: 0, resource: null, disposed: false, promise: null };
      this.#entries.set(key, entry);
      entry.promise = Promise.resolve()
        .then(loader)
        .then((resource) => {
          entry.resource = resource;
          if (entry.disposed || entry.refs === 0 || this.#disposed) {
            releaseResource(resource);
            entry.resource = null;
          }
          return resource;
        })
        .catch((error) => {
          if (this.#entries.get(key) === entry) this.#entries.delete(key);
          throw error;
        });
    }

    entry.refs++;
    let released = false;
    return {
      ready: entry.promise,
      release: () => {
        if (released) return;
        released = true;
        entry.refs = Math.max(0, entry.refs - 1);
        if (entry.refs !== 0) return;
        entry.disposed = true;
        if (this.#entries.get(key) === entry) this.#entries.delete(key);
        if (entry.resource) {
          releaseResource(entry.resource);
          entry.resource = null;
        }
      },
    };
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const entry of this.#entries.values()) {
      entry.disposed = true;
      if (entry.resource) releaseResource(entry.resource);
      entry.resource = null;
      entry.refs = 0;
    }
    this.#entries.clear();
  }

  get size() {
    return this.#entries.size;
  }
}
