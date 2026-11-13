export function defaultsFor(definition) {
  return Object.fromEntries(definition.parameters.map(({ key, default: value }) => [key, value]));
}

/** 枚举参数的合法取值（models.json 里 options 允许写成原始值或 {value,label}） */
export function allowedValues(parameter) {
  return (parameter.options ?? []).map((option) => (option && typeof option === 'object' ? option.value : option));
}

export function validateParameters(definition, candidate) {
  const errors = [];
  const result = { ...defaultsFor(definition), ...candidate };
  for (const parameter of definition.parameters) {
    const value = result[parameter.key];
    if (parameter.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) errors.push(`${parameter.label} 必须是有效数字`);
      else if (parameter.min !== undefined && value < parameter.min) errors.push(`${parameter.label} 不能小于 ${parameter.min} ${parameter.unit}`);
      else if (parameter.max !== undefined && value > parameter.max) errors.push(`${parameter.label} 不能大于 ${parameter.max} ${parameter.unit}`);
    } else if (parameter.type === 'boolean' && typeof value !== 'boolean') errors.push(`${parameter.label} 必须选择开或关`);
    else if (parameter.type === 'enum' && !allowedValues(parameter).includes(value)) errors.push(`${parameter.label} 只能取 ${allowedValues(parameter).join(' / ')}`);
  }
  for (const key of Object.keys(candidate)) if (!definition.parameters.some((parameter) => parameter.key === key)) errors.push(`未知参数：${key}`);
  if (definition.id === 'inclined-plane' && result.kineticFriction > result.staticFriction) errors.push('动摩擦因数不能大于静摩擦因数');
  return { valid: errors.length === 0, errors, value: result };
}
