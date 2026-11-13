export class EventBus {
  #listeners = new Map();
  #scopes = new Map();

  on(type, listener, scope) {
    if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
    this.#listeners.get(type).add(listener);
    if (scope) {
      if (!this.#scopes.has(scope)) this.#scopes.set(scope, new Set());
      this.#scopes.get(scope).add({ type, listener });
    }
    return () => this.off(type, listener, scope);
  }

  off(type, listener, scope) {
    this.#listeners.get(type)?.delete(listener);
    if (scope) {
      const registrations = this.#scopes.get(scope);
      for (const registration of registrations ?? []) {
        if (registration.type === type && registration.listener === listener) registrations.delete(registration);
      }
    }
  }

  emit(type, detail) {
    for (const listener of this.#listeners.get(type) ?? []) listener(detail);
  }

  clearScope(scope) {
    for (const { type, listener } of this.#scopes.get(scope) ?? []) this.#listeners.get(type)?.delete(listener);
    this.#scopes.delete(scope);
  }

  clear() {
    this.#listeners.clear();
    this.#scopes.clear();
  }
}
