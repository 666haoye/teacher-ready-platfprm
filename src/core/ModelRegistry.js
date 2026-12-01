import Ajv from 'ajv/dist/2020.js';
import schema from '../data/models.schema.json';
import catalog from '../data/models.json';

const modules = import.meta.glob('../models/**/index.js');
const ajv = new Ajv({ allErrors: true, strict: false });
const validateCatalog = ajv.compile(schema);

function validateSemantics(model, moduleKeys, errors) {
  if (model.status !== 'planned' && !model.htmlPath && !moduleKeys.has(model.module)) {
    errors.push(`${model.name}：未找到模块 ${model.module}`);
  }

  const parameters = new Map(model.parameters.map((parameter) => [parameter.key, parameter]));
  for (const parameter of model.parameters) {
    if (parameter.type === 'number') {
      if (!Number.isFinite(parameter.default)) errors.push(`${model.name} / ${parameter.label}：默认值必须是有限数字`);
      if (parameter.min !== undefined && parameter.default < parameter.min) errors.push(`${model.name} / ${parameter.label}：默认值低于最小值`);
      if (parameter.max !== undefined && parameter.default > parameter.max) errors.push(`${model.name} / ${parameter.label}：默认值高于最大值`);
      if (parameter.min !== undefined && parameter.max !== undefined && parameter.min > parameter.max) errors.push(`${model.name} / ${parameter.label}：参数范围无效`);
    }
  }

  for (const preset of model.presets) {
    for (const [key, value] of Object.entries(preset.parameters)) {
      const parameter = parameters.get(key);
      if (!parameter) errors.push(`${model.name} / ${preset.name}：未知参数 ${key}`);
      else if (parameter.type === 'number' && (!Number.isFinite(value) || (parameter.min !== undefined && value < parameter.min) || (parameter.max !== undefined && value > parameter.max))) errors.push(`${model.name} / ${preset.name}：${key} 超出有效范围`);
    }
  }

  const observableKeys = new Set(model.observables.map((observable) => observable.key));
  for (const chart of model.charts) {
    if (!observableKeys.has(chart.x)) errors.push(`${model.name} / ${chart.title}：横轴 ${chart.x} 未声明`);
    for (const key of chart.series) if (!observableKeys.has(key)) errors.push(`${model.name} / ${chart.title}：曲线 ${key} 未声明`);
  }
}

export function createRegistry() {
  const errors = [];
  if (!validateCatalog(catalog)) {
    for (const error of validateCatalog.errors ?? []) errors.push(`${error.instancePath || '/'} ${error.message}`);
  }

  const ids = new Set();
  const moduleKeys = new Set(Object.keys(modules).map((path) => path.replace('../models/', '').replace('/index.js', '')));
  for (const model of catalog.models) {
    if (ids.has(model.id)) errors.push(`重复模型 ID：${model.id}`);
    ids.add(model.id);
    validateSemantics(model, moduleKeys, errors);
  }

  const definitions = catalog.models.map((model) => ({
    ...model,
    available: model.status !== 'planned' && (Boolean(model.htmlPath) || moduleKeys.has(model.module)),
  }));
  return { definitions, errors, load: (key) => {
    const loader = modules[`../models/${key}/index.js`];
    if (!loader) throw new Error(`模型模块不存在：${key}`);
    return loader();
  } };
}
