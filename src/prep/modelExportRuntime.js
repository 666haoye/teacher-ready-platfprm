import { Engine } from '../core/Engine.js';
import { createRegistry } from '../core/ModelRegistry.js';
import { validateParameters } from '../utils/validation.js';

// Bundled for standalone HTML exports using the same registry and engine as the app.
window.startPhysicsPrepModel = async function startPhysicsPrepModel(selection) {
  const status = document.querySelector('#model-status');
  try {
    const registry = createRegistry();
    const definition = registry.definitions.find(item => item.id === selection.modelId && item.available);
    if (!definition) throw new Error('此模型在导出运行库中不可用。');
    const engine = new Engine(document.querySelector('#model-stage'), registry);
    const model = await engine.models.select(selection.modelId);
    if (!model) throw new Error('模型未能初始化。');
    engine.setView(definition.camera);
    model.reset(selection.parameters);
    model.setViewOptions(selection.viewOptions);
    const parameters = { ...selection.parameters };
    const options = { ...selection.viewOptions };
    const settings = document.querySelector('#model-settings');
    for (const parameter of definition.parameters) {
      const label = document.createElement('label');
      label.textContent = `${parameter.label}${parameter.unit ? ` (${parameter.unit})` : ''} `;
      const input = document.createElement(parameter.type === 'enum' ? 'select' : 'input');
      if (parameter.type === 'boolean') { input.type = 'checkbox'; input.checked = Boolean(parameters[parameter.key]); }
      else if (parameter.type === 'enum') {
        for (const raw of parameter.options || []) {
          const item = raw && typeof raw === 'object' ? raw : { value: raw, label: String(raw) };
          input.add(new Option(item.label, String(item.value)));
        }
        input.value = String(parameters[parameter.key]);
      } else {
        input.type = 'number'; input.value = parameters[parameter.key];
        if (parameter.min !== undefined) input.min = parameter.min;
        if (parameter.max !== undefined) input.max = parameter.max;
        input.step = parameter.step ?? 'any';
      }
      input.onchange = () => {
        const previous = parameters[parameter.key];
        let value = parameter.type === 'boolean' ? input.checked : parameter.type === 'number' ? Number(input.value) : input.value;
        if (parameter.type === 'enum') {
          const match = (parameter.options || []).map(item => item && typeof item === 'object' ? item.value : item).find(item => String(item) === input.value);
          value = match;
        }
        const candidate = { ...parameters, [parameter.key]: value };
        const result = validateParameters(definition, candidate);
        if (!result.valid) { status.textContent = `参数无效：${result.errors.join('；')}`; input.value = String(previous); return; }
        Object.assign(parameters, result.value || candidate); model.reset(parameters); model.setViewOptions(options);
        status.textContent = '参数已更新，演示已重置。';
      };
      label.append(input); settings.append(label);
    }
    for (const option of definition.viewOptions || []) {
      const label = document.createElement('label'); const input = document.createElement('input');
      input.type = 'checkbox'; input.checked = Boolean(options[option.key]);
      input.onchange = () => { options[option.key] = input.checked; model.setViewOptions(options); };
      label.append(input, document.createTextNode(option.label)); settings.append(label);
    }
    engine.clock.setSpeed(selection.speed);
    document.querySelector('#model-play').onclick = () => engine.clock.play();
    document.querySelector('#model-pause').onclick = () => engine.clock.pause();
    document.querySelector('#model-reset').onclick = () => { model.reset(parameters); model.setViewOptions(options); };
    const speed = document.querySelector('#model-speed');
    speed.value = String(selection.speed);
    speed.onchange = () => engine.clock.setSpeed(speed.value);
    status.textContent = '拖动旋转视角，滚轮缩放。';
  } catch (error) {
    status.textContent = `模型无法运行：${error.message || error}`;
  }
};
