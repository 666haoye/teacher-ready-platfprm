export class ModelManager {
  constructor({ registry, context, clock, onChange, onError }) {
    this.registry = registry;
    this.context = context;
    this.clock = clock;
    this.onChange = onChange;
    this.onError = onError;
    this.current = null;
    this.requestId = 0;
    this.abortController = null;
  }

  async select(id) {
    const definition = this.registry.definitions.find((model) => model.id === id);
    if (!definition) throw new Error(`模型未登记：${id}`);
    if (definition.status === 'planned') throw new Error(`${definition.name} 尚未进入开发阶段`);
    if (!definition.available) throw new Error(`${definition.name} 的模型模块暂不可用`);

    const requestId = ++this.requestId;
    this.clock.pause();
    this.abortController?.abort();
    this.current?.dispose();
    this.current = null;
    this.onChange?.({ phase: 'loading', definition });

    const abortController = new AbortController();
    this.abortController = abortController;

    try {
      const module = await this.registry.load(definition.module);
      if (requestId !== this.requestId) return;
      const ModelClass = module.default;
      if (typeof ModelClass !== 'function') throw new Error(`模型 ${definition.name} 没有默认导出类`);
      const model = new ModelClass({ ...this.context, clock: this.clock }, definition);
      this.current = model;
      await model.init({ signal: abortController.signal });
      if (requestId !== this.requestId) {
        model.dispose();
        if (this.current === model) this.current = null;
        return;
      }

      const parameters = Object.fromEntries(definition.parameters.map(({ key, default: value }) => [key, value]));
      model.reset(parameters);
      this.onChange?.({ phase: 'ready', definition, model });
      return model;
    } catch (error) {
      if (requestId !== this.requestId) return;
      this.current?.dispose();
      this.current = null;
      this.onError?.(error, definition);
      throw error;
    }
  }

  dispose() {
    this.requestId++;
    this.abortController?.abort();
    this.clock.pause();
    this.current?.dispose();
    this.current = null;
  }
}
