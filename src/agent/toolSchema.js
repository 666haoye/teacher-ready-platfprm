/**
 * Agent 工具协议生成层（纯函数，不依赖 DOM / Three.js / Vite）
 *
 * 把 models.json 里的声明式模型定义，翻译成标准 JSON Schema 与
 * OpenAI Function Calling / LangChain Tool 的入参结构。
 * 浏览器侧（window.PhysicsLab）与构建脚本（scripts/export-agent-schema.mjs）
 * 共用同一份实现，保证"文档说的"与"运行时认的"永远一致。
 */

const DEFAULT_CHAPTER = (ref) => (ref ? `${ref.bookId} 第 ${ref.chapter} 章` : '');

function normalizeOption(option) {
  if (option && typeof option === 'object') {
    return { value: option.value, label: option.label ?? String(option.value), desc: option.desc ?? '' };
  }
  return { value: option, label: String(option), desc: '' };
}

/**
 * 单个参数的入参 schema。
 * 数值参数带 minimum / maximum / default，单位与步长用 x- 扩展键携带
 * （JSON Schema 允许未知关键字，普通校验器会忽略；不需要时可删掉）。
 */
export function parameterSchema(parameter) {
  const description = parameter.desc || parameter.label;
  const meta = {};
  if (parameter.unit) meta['x-unit'] = parameter.unit;

  if (parameter.type === 'number') {
    const schema = { type: 'number', description, ...meta };
    if (Number.isFinite(parameter.default)) schema.default = parameter.default;
    if (Number.isFinite(parameter.min)) schema.minimum = parameter.min;
    if (Number.isFinite(parameter.max)) schema.maximum = parameter.max;
    if (Number.isFinite(parameter.step)) schema['x-step'] = parameter.step;
    return schema;
  }

  if (parameter.type === 'boolean') {
    return { type: 'boolean', description, default: Boolean(parameter.default), ...meta };
  }

  const options = (parameter.options ?? []).map(normalizeOption);
  const valueType = options.length && typeof options[0].value === 'number' ? 'number' : 'string';
  const listed = options.map((option) => (option.desc
    ? `${option.label}=${JSON.stringify(option.value)}（${option.desc}）`
    : `${option.label}=${JSON.stringify(option.value)}`)).join('；');
  return {
    type: valueType,
    description: `${description} 可选值：${listed}。`,
    ...meta,
    enum: options.map((option) => option.value),
    default: parameter.default,
  };
}

/** 一个模型的全部参数 → JSON Schema 对象（可直接作为函数入参） */
export function parametersObjectSchema(definition, { description } = {}) {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `https://physics-sandbox.local/agent/models/${definition.id}.json`,
    title: `${definition.name} 参数`,
    description: description ?? definition.summary,
    type: 'object',
    additionalProperties: false,
    // 全部参数都可省略：省略即用默认值，模型不需要知道每一个旋钮
    required: [],
    properties: Object.fromEntries(definition.parameters.map((parameter) => [parameter.key, parameterSchema(parameter)])),
  };
}

/** 模型的"说明书"卡片：给 Agent 读的元信息（不含任何运行时对象） */
export function modelCard(definition, { chapterLabel = DEFAULT_CHAPTER } = {}) {
  return {
    id: definition.id,
    name: definition.name,
    book: chapterLabel(definition.curriculumRefs?.[0]),
    summary: definition.summary,
    tags: definition.tags ?? [],
    teaching: definition.teachingInteraction ?? '',
    assumptions: definition.assumptions ?? [],
    parameters: definition.parameters.map((parameter) => ({
      key: parameter.key,
      label: parameter.label,
      type: parameter.type,
      unit: parameter.unit ?? '',
      default: parameter.default,
      ...(parameter.type === 'number'
        ? { min: parameter.min, max: parameter.max, step: parameter.step }
        : {}),
      ...(parameter.type === 'enum'
        ? { options: (parameter.options ?? []).map(normalizeOption).map((option) => option.value) }
        : {}),
      desc: parameter.desc,
    })),
    presets: definition.presets.map((preset) => ({
      id: `${definition.id}/${preset.id}`,
      name: preset.name,
      parameters: preset.parameters,
    })),
    observables: definition.observables.map((observable) => ({
      key: observable.key,
      label: observable.label,
      unit: observable.unit ?? '',
      precision: observable.precision ?? 2,
    })),
    charts: (definition.charts ?? []).map((chart) => ({
      id: chart.id,
      title: chart.title,
      x: chart.x,
      series: chart.series,
    })),
    viewOptions: (definition.viewOptions ?? []).map((option) => ({ key: option.key, label: option.label })),
    parameterSchema: parametersObjectSchema(definition),
  };
}

/** 通用工具（与 window.PhysicsLab 的方法一一对应） */
function genericTools(definitions) {
  const modelIds = definitions.map((definition) => definition.id);
  const presets = definitions.flatMap((definition) => (definition.presets ?? [])
    .map((preset) => `${definition.id}/${preset.id}`));

  return [
    {
      type: 'function',
      function: {
        name: 'getModels',
        description: '列出沙盒中所有可演示的物理模型：id、名称、教材位置、参数定义（含类型、单位、范围、默认值与物理含义）、预设、观测量与图表。不确定模型 id 或参数名时先调用它；参数名必须逐字使用这里返回的 key。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            modelId: {
              type: 'string',
              description: '只返回这一个模型的详情。省略则返回全部模型（列表可能较长）。',
              enum: modelIds,
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'loadModel',
        description: '把指定模型载入 3D 场景并复位（模拟时间归零、曲线清空、参数回到默认值）。可选同时传 parameters 覆盖部分参数。返回当前状态快照（结构与 getCurrentState 相同），其中 modelId 应与入参一致，可据此校验是否加载成功。同一模型重复调用等价于复位。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['modelId'],
          properties: {
            modelId: { type: 'string', description: '模型 id，必须取自 getModels() 的返回值。', enum: modelIds },
            parameters: {
              type: 'object',
              description: '要覆盖的参数（键必须是该模型 parameters 里的 key）。省略则全部使用默认值。',
              additionalProperties: true,
            },
            autoPlay: { type: 'boolean', description: '加载后是否立即开始播放，默认 false（停在 0 时刻等待讲解）。' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'setParams',
        description: '在不更换模型的情况下修改若干参数并复位演示（时间归零、曲线清空）。只需传要改的键，未传的保持当前值。值必须是数字/布尔，不能是字符串；越界、类型错误或未知键都会抛出异常，异常信息里写明合法范围——请读取异常后修正再调用，不要盲目重试。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['parameters'],
          properties: {
            parameters: {
              type: 'object',
              description: '参数键值对，键取自 getModels() 中当前模型的 parameters。',
              additionalProperties: true,
            },
            autoPlay: { type: 'boolean', description: '应用参数后是否立即播放，默认 false。' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'control',
        description: '控制时间轴。play 开始/继续播放；pause 暂停；toggle 切换；step 单步前进 1/120 s；reset 回到 0 时刻（参数不变）；speed 设置倍速（value 取 0.25~2）。返回 { playing, simTime }。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['play', 'pause', 'toggle', 'step', 'reset', 'speed'], description: '要执行的动作。' },
            value: { type: 'number', description: '仅 action=speed 时使用：倍速，范围 0.25~2，默认 1。', minimum: 0.25, maximum: 2 },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'getCurrentState',
        description: '读取当前状态快照：modelId、playing、speed、simTime（s）、parameters、observables（原始数值，键与模型 observables 一致）、readout（与右侧"实时观测"面板逐行一致的已格式化文本）、charts（每张曲线已采样的点数）。',
        parameters: { type: 'object', additionalProperties: false, properties: {} },
      },
    },
    {
      type: 'function',
      function: {
        name: 'applyPreset',
        description: '套用模型内置的教学预设（一键进入某个经典情形，例如"恰好临界""完全非弹性碰撞"）。预设 id 形如 "模型id/预设id"，必须取自 getModels() 的 presets；若预设属于另一个模型，会先自动载入该模型再套用（因此也可以只调一次就完成"切模型 + 设参数"）。返回应用后的状态快照。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['preset'],
          properties: {
            preset: { type: 'string', description: '预设标识，格式为 "模型id/预设id"。', enum: presets },
            autoPlay: { type: 'boolean', description: '套用后是否立即播放，默认 false。' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'advance',
        description: '把模拟时间快进指定的"模拟秒数"（忽略真实帧率，逐帧推进物理并采样曲线），用于直接走到关键时刻，例如平抛落地 1.43 s、单摆一个周期。比"播放后等待"可靠得多。返回 { simTime, status }。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['seconds'],
          properties: {
            seconds: { type: 'number', description: '要推进的模拟秒数，必须为正。', minimum: 0.001, maximum: 60 },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'setViewOptions',
        description: '切换显示开关（力矢量箭头、频闪残影、标尺、辅助线等），只影响画面不影响物理。开关 key 取自 getModels() 的 viewOptions。',
        parameters: {
          type: 'object',
          additionalProperties: false,
          required: ['options'],
          properties: {
            options: { type: 'object', description: '开关键值对，值为布尔。', additionalProperties: true },
          },
        },
      },
    },
  ];
}

/** 每个模型一个"一步到位"的工具：宿主只允许一个函数调用时最稳 */
function modelTools(definitions) {
  return definitions.map((definition) => ({
    type: 'function',
    function: {
      name: `run_${definition.id}`,
      description: `一步完成：载入「${definition.name}」并按给定参数复位。${definition.summary} 未给出的参数一律使用默认值。`,
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ...Object.fromEntries(definition.parameters.map((parameter) => [parameter.key, parameterSchema(parameter)])),
          play: { type: 'boolean', description: '载入后是否立即播放，默认 false。' },
        },
      },
    },
  }));
}

/**
 * 生成完整的 Agent 工具包。
 * @param {Array} definitions 模型定义数组（通常来自 registry.definitions）
 * @param {{ statuses?: string[], generatedAt?: string, chapterLabel?: Function }} options
 */
export function buildToolCatalog(definitions, { statuses = ['ready'], generatedAt = null, chapterLabel = DEFAULT_CHAPTER } = {}) {
  const usable = definitions.filter((definition) => statuses.includes(definition.status) && definition.available !== false);
  return {
    schemaVersion: '1.0',
    protocol: 'physics-lab-agent/1',
    generatedAt,
    entry: 'window.PhysicsLab',
    conventions: {
      units: '全部为国际单位制（SI）：长度 m、质量 kg、时间 s、角度 度、力 N、能量 J、速度 m/s。',
      timeControl: '参数修改与 loadModel 都会把模拟时间归零；播放由 control 显式驱动，Agent 不应假设自动播放。',
      errors: '参数非法时抛异常，异常信息包含参数名、合法范围与当前值。',
    },
    tools: genericTools(usable),
    modelTools: modelTools(usable),
    models: usable.map((definition) => modelCard(definition, { chapterLabel })),
  };
}
