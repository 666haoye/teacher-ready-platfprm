import * as THREE from 'three';
import { ResourceTracker } from './ResourceTracker.js';
import { visibleBounds } from '../utils/visibleBounds.js';

export class BaseModel {
  constructor(context, definition) {
    this.context = context;
    this.definition = definition;
    this.root = new THREE.Group();
    this.root.name = `model:${definition.id}`;
    this.resources = new ResourceTracker();
    this.parameters = {};
    this.time = 0;
    this.status = 'created';
    this.disposed = false;
    this.abortController = null;
    this.viewEnvelope = new THREE.Box3();
    this.currentBounds = new THREE.Box3();
  }

  async init({ signal } = {}) {
    this.#assertActive();
    this.abortController = new AbortController();
    signal?.addEventListener('abort', () => this.abortController.abort(), { once: true });
    this.status = 'ready';
    this.context.scene.add(this.root);
  }

  update(_dt) {}

  reset(parameters = {}) {
    this.#assertActive();
    this.parameters = structuredClone(parameters);
    this.time = 0;
    this.status = 'ready';
    this.context.clock.reset();
    this.viewEnvelope.makeEmpty();
  }

  getState() {
    return Object.freeze({ t: this.time, status: this.status });
  }

  setViewOptions(_options) {}

  resize(_viewport) {}

  getViewBounds() {
    visibleBounds(this.root, this.currentBounds);
    if (this.viewBounds) this.currentBounds.union(this.viewBounds);
    if (!this.currentBounds.isEmpty() && !this.viewEnvelope.containsBox(this.currentBounds)) {
      // 向外预留空间，运动中只在越界时扩展，避免逐帧缩放抖动。
      this.viewEnvelope.union(this.currentBounds).expandByScalar(0.35);
      this.viewRevision = (this.viewRevision ?? 0) + 1;
    }
    return this.viewEnvelope;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.status = 'disposed';
    this.abortController?.abort();
    this.root.removeFromParent();
    this.resources.dispose();
    this.context.events.clearScope?.(this);
    this.root.clear();
  }

  #assertActive() {
    if (this.disposed) throw new Error(`模型 ${this.definition.id} 已释放`);
  }
}
