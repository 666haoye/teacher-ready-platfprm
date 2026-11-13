/**
 * window.PhysicsLab —— 面向外部 Agent / 控制台的全局控制 API
 *
 * 设计原则：
 *   1) 单一真相源：所有调用都转交给 App 的既有方法（openModel / applyParameters /
 *      applyPreset / setSpeed / resetModel），因此 3D 场景、右侧面板、曲线图表
 *      天然保持同步，不存在"API 改了但 UI 没跟上"的第二条路径。
 *   2) 面向大模型：参数名逐字沿用 models.json 的 key，错误信息里直接写出合法范围，
 *      返回值是可以 JSON 序列化的纯数据（不含 Three.js 对象）。
 *   3) 同步优先：除 loadModel / applyPreset（要等模块动态 import）外全部同步返回，
 *      Agent 可以"调用 → 读快照 → 决定下一步"这样线性推理。
 */
import { allowedValues, defaultsFor, validateParameters } from '../utils/validation.js';
import { chapterLabel } from '../data/curriculum.js';
import { buildToolCatalog, modelCard, parametersObjectSchema } from './toolSchema.js';

export const PHYSICS_LAB_VERSION = '1.0.0';

const CONTROL_ACTIONS = ['play', 'pause', 'toggle', 'step', 'reset', 'speed'];
/** advance() 单次推进上限（模拟秒） */
const MAX_ADVANCE = 60;
/** 曲线采样频率：与真实播放时的 30 Hz 保持一致 */
const SAMPLE_INTERVAL = 1 / 30;

function labError(code, message) {
  const error = new Error(message);
  error.name = 'PhysicsLabError';
  error.code = code;
  return error;
}

/** 宽容处理 LLM 常见的"数字写成字符串"，其余类型错误照常报错 */
function coerceParameters(definition, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw labError('INVALID_ARGUMENT', `parameters 必须是对象，例如 { "speed": 12 }；收到 ${JSON.stringify(raw)}。`);
  }
  const output = {};
  for (const [key, value] of Object.entries(raw)) {
    const parameter = definition.parameters.find((item) => item.key === key);
    if (!parameter) {
      output[key] = value; // 交给 validateParameters 报"未知参数"
      continue;
    }
    if (parameter.type === 'number' && typeof value === 'string') {
      const parsed = Number(value.trim());
      output[key] = value.trim() !== '' && Number.isFinite(parsed) ? parsed : value;
    } else if (parameter.type === 'boolean' && typeof value === 'string') {
      const text = value.trim().toLowerCase();
      output[key] = text === 'true' ? true : text === 'false' ? false : value;
    } else {
      output[key] = value;
    }
  }
  return output;
}

/** 把参数的合法取值写成一句话，直接塞进异常信息给模型看 */
function describeParameters(definition, keys) {
  const available = definition.parameters.map((parameter) => parameter.key).join('、');
  return keys.map((key) => {
    const parameter = definition.parameters.find((item) => item.key === key);
    if (!parameter) return `"${key}" 不是该模型的参数（可用参数：${available}）`;
    if (parameter.type === 'number') {
      return `${parameter.key}（${parameter.label}）= 数字，${parameter.min}~${parameter.max}${parameter.unit ? ` ${parameter.unit}` : ''}，默认 ${parameter.default}`;
    }
    if (parameter.type === 'boolean') return `${parameter.key}（${parameter.label}）= true / false，默认 ${parameter.default}`;
    return `${parameter.key}（${parameter.label}）= ${allowedValues(parameter).join(' / ')}，默认 ${JSON.stringify(parameter.default)}`;
  }).join('；');
}

/**
 * 创建 API 实例（不挂 window，便于测试或嵌入到别的宿主）
 * @param {import('../app/App.js').App} app
 */
export function createPhysicsLab(app) {
  const readyDefinitions = () => app.registry.definitions.filter((definition) => definition.status === 'ready' && definition.available);

  const definitionOf = (modelId) => {
    if (typeof modelId !== 'string' || !modelId) {
      throw labError('INVALID_ARGUMENT', `modelId 必须是非空字符串，例如 "horizontal-projectile"；收到 ${JSON.stringify(modelId)}。`);
    }
    const definition = app.registry.definitions.find((item) => item.id === modelId);
    if (!definition) {
      throw labError('UNKNOWN_MODEL', `没有 id 为 "${modelId}" 的模型。当前可演示的模型：${readyDefinitions().map((item) => item.id).join('、')}。可调用 getModels() 查看完整参数说明。`);
    }
    if (definition.status !== 'ready' || !definition.available) {
      throw labError('MODEL_NOT_READY', `模型 "${modelId}"（${definition.name}）还不能演示（状态 ${definition.status}）。请从 getModels() 返回的列表里重新选择。`);
    }
    return definition;
  };

  const currentDefinition = () => {
    if (!app.activeDefinition || !app.activeModel) {
      throw labError('NO_ACTIVE_MODEL', '当前没有载入任何模型，请先调用 loadModel(modelId)。可演示的模型：' + readyDefinitions().map((item) => item.id).join('、'));
    }
    return app.activeDefinition;
  };

  /** 与面板逐行一致的观测量 + 曲线采样进度，用于验证"UI 是否真的同步了" */
  const maxPoints = (sampler) => (sampler ? Object.values(sampler.series).reduce((max, points) => Math.max(max, points.length), 0) : 0);

  const snapshot = () => {
    const definition = app.activeDefinition;
    const model = app.activeModel;
    const clock = app.engine?.clock;
    if (!definition || !model) {
      return {
        modelId: null,
        modelName: null,
        status: 'idle',
        playing: false,
        speed: clock?.speed ?? app.speed,
        simTime: 0,
        parameters: {},
        viewOptions: {},
        observables: {},
        readout: [],
        charts: [],
        hint: '当前没有载入模型，请先调用 loadModel(modelId)。',
      };
    }
    const state = model.getState() ?? {};
    const observables = {};
    for (const [key, value] of Object.entries(state)) {
      if (typeof value === 'number') observables[key] = value;
    }
    return {
      modelId: definition.id,
      modelName: definition.name,
      status: state.status ?? model.status,
      playing: Boolean(clock?.running),
      speed: clock?.speed ?? app.speed,
      simTime: Number((clock?.time ?? 0).toFixed(6)),
      parameters: { ...app.parameters },
      viewOptions: { ...app.viewOptions },
      observables,
      readout: app.observationRows(state).map((row) => ({
        key: row.key, label: row.label, value: row.value, display: row.display, unit: row.unit,
      })),
      charts: (definition.charts ?? []).map((spec, index) => ({
        id: spec.id,
        title: spec.title,
        points: maxPoints(app.chartPanel?.samplers[index]),
      })),
    };
  };

  const api = {
    version: PHYSICS_LAB_VERSION,

    // ── 元信息 ────────────────────────────────────────────────
    /**
     * 读取模型清单。不传参数返回全部可演示模型；传 modelId 返回单个。
     * 每个模型包含参数（含 desc/范围/默认值）、预设、观测量、图表与独立的入参 JSON Schema。
     */
    getModels(modelId) {
      if (modelId !== undefined && modelId !== null) return modelCard(definitionOf(modelId), { chapterLabel });
      return readyDefinitions().map((definition) => modelCard(definition, { chapterLabel }));
    },

    /** 单个模型的参数入参 JSON Schema（可直接作为函数入参使用） */
    getModelSchema(modelId) {
      return parametersObjectSchema(definitionOf(modelId));
    },

    /** 完整的工具包（与 public/agent-tools.json 同源），供宿主动态注册工具 */
    getToolCatalog() {
      return buildToolCatalog(app.registry.definitions, { chapterLabel });
    },

    // ── 载入与参数 ────────────────────────────────────────────
    /**
     * 载入模型并复位（时间归零、曲线清空、参数回默认），可顺带覆盖部分参数。
     * 重复载入同一模型等价于复位。
     */
    async loadModel(modelId, options = {}) {
      const definition = definitionOf(modelId);
      const { parameters, autoPlay = false } = options ?? {};
      if (app.activeDefinition?.id === modelId && app.activeModel) {
        app.engine?.clock.pause();
        app.applyParameters(defaultsFor(definition));
      } else {
        await app.openModel(modelId);
        if (app.activeDefinition?.id !== modelId || !app.activeModel) {
          throw labError('LOAD_FAILED', `载入模型 "${modelId}" 失败：模块未能就绪。请确认该模型的 index.js 存在。`);
        }
      }
      if (parameters && Object.keys(parameters).length) api.setParams(parameters);
      if (autoPlay) api.control('play');
      return snapshot();
    },

    /**
     * 修改若干参数并复位演示。只传要改的键，其余保持当前值。
     * 参数非法时抛异常，异常信息里带合法范围。
     */
    setParams(parameters, options = {}) {
      const definition = currentDefinition();
      const coerced = coerceParameters(definition, parameters);
      const candidate = { ...app.parameters, ...coerced };
      const result = validateParameters(definition, candidate);
      if (!result.valid) {
        throw labError('INVALID_PARAMETERS', `参数不合法：${result.errors.join('；')}。修正参考 → ${describeParameters(definition, Object.keys(coerced))}。`);
      }
      app.applyParameters(result.value);
      if (options?.autoPlay) api.control('play');
      return snapshot();
    },

    /** 套用内置教学预设；若预设属于别的模型，会先自动载入该模型 */
    async applyPreset(preset, options = {}) {
      if (typeof preset !== 'string' || !preset) {
        throw labError('INVALID_ARGUMENT', `preset 必须是 "模型id/预设id" 形式的字符串，例如 "compulsory-2-ch6-6/critical"；收到 ${JSON.stringify(preset)}。`);
      }
      const slash = preset.indexOf('/');
      const modelId = slash > 0 ? preset.slice(0, slash) : null;
      const presetId = slash > 0 ? preset.slice(slash + 1) : preset;
      if (modelId) {
        definitionOf(modelId);
        if (app.activeDefinition?.id !== modelId) await api.loadModel(modelId);
      }
      const definition = currentDefinition();
      const found = (definition.presets ?? []).find((item) => item.id === presetId);
      if (!found) {
        const list = (definition.presets ?? []).map((item) => `${definition.id}/${item.id}`).join('、');
        throw labError('UNKNOWN_PRESET', `模型 "${definition.id}" 没有 id 为 "${presetId}" 的预设。可用预设：${list || '（该模型没有预设）'}。`);
      }
      return api.setParams(found.parameters, { autoPlay: options?.autoPlay });
    },

    // ── 时间轴 ────────────────────────────────────────────────
    control(action, value) {
      const clock = app.engine?.clock;
      if (!clock) throw labError('NOT_READY', '演示引擎尚未初始化：请先调用 loadModel(modelId)。');
      if (typeof action !== 'string' || !CONTROL_ACTIONS.includes(action)) {
        throw labError('INVALID_ARGUMENT', `action 只能取 ${CONTROL_ACTIONS.join(' / ')}，收到 ${JSON.stringify(action)}。`);
      }
      if (action !== 'pause' && action !== 'speed') currentDefinition();
      switch (action) {
        case 'play': clock.play(); break;
        case 'pause': clock.pause(); break;
        case 'toggle': clock.toggle(); break;
        case 'step': clock.step(); app.renderObservations(); break;
        case 'reset': app.resetModel(); break;
        case 'speed': app.setSpeed(value ?? 1); break;
        default: break;
      }
      return {
        action,
        playing: Boolean(clock.running),
        speed: clock.speed,
        simTime: Number(clock.time.toFixed(6)),
      };
    },

    /**
     * 快进指定"模拟秒数"：逐固定步长积分，并按 30 Hz 采样曲线，
     * 与真实播放出来的曲线完全一致。播放到模型结束会自动停在该时刻。
     */
    advance(seconds) {
      const clock = app.engine?.clock;
      currentDefinition();
      if (!clock) throw labError('NOT_READY', '演示引擎尚未初始化：请先调用 loadModel(modelId)。');
      const span = Number(seconds);
      if (!Number.isFinite(span) || span <= 0) {
        throw labError('INVALID_ARGUMENT', `seconds 必须是正数（单位：模拟秒），收到 ${JSON.stringify(seconds)}。`);
      }
      let lastSample = -Infinity;
      clock.run(Math.min(span, MAX_ADVANCE), (time) => {
        if (time - lastSample >= SAMPLE_INTERVAL) {
          lastSample = time;
          app.renderObservations();
        }
      });
      app.renderObservations();
      app.chartPanel?.update(performance.now());
      return snapshot();
    },

    // ── 读取与显示 ────────────────────────────────────────────
    getCurrentState() {
      return snapshot();
    },

    /** 切换显示开关（只影响画面，不影响物理） */
    setViewOptions(options) {
      const definition = currentDefinition();
      const known = (definition.viewOptions ?? []).map((option) => option.key);
      const invalid = Object.keys(options ?? {}).filter((key) => !known.includes(key));
      if (invalid.length) {
        throw labError('INVALID_ARGUMENT', `未知的显示开关：${invalid.join('、')}。模型 "${definition.id}" 可用开关：${known.join('、') || '（无）'}。`);
      }
      app.applyViewOptions(options);
      return { viewOptions: { ...app.viewOptions } };
    },
  };

  return api;
}

/**
 * 挂载到 window 并广播 physicslab:ready 事件。
 * 宿主若在页面还没加载完时注入脚本，应先监听 ready 事件再开始调用。
 */
export function installPhysicsLab(app, { target = typeof window === 'undefined' ? null : window } = {}) {
  const api = createPhysicsLab(app);
  if (!target) return api;
  target.PhysicsLab = api;
  target.dispatchEvent(new CustomEvent('physicslab:ready', { detail: { version: PHYSICS_LAB_VERSION, api } }));
  return api;
}
