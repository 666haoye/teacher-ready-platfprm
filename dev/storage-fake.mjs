export function createFakeStorage() {
  const objects = new Map();
  return {
    objects,
    async list(prefix = '') {
      return { items: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) };
    },
    async upload(key, data, { upsert = false } = {}) {
      if (!upsert && objects.has(key)) throw new Error(`object exists: ${key}`);
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
      if (bytes.byteLength > 10 * 1024 * 1024) throw new Error('object exceeds storage limit');
      objects.set(key, bytes.slice());
      return { key, bytes: bytes.byteLength };
    },
    async download(key) {
      const value = objects.get(key);
      if (!value) return new Response(null, { status: 404 });
      return new Response(value.slice(), { status: 200 });
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) {
        if (!objects.delete(key)) throw new Error(`object not found: ${key}`);
      }
      return { removed: list };
    },
  };
}
