/**
 * 学科领域：模型库的一级分类，与教材册解耦。
 *
 * 教材归属（`curriculumRefs`）回答「这节课在哪一章讲」，
 * 领域回答「这个模型属于物理学的哪一支」——模型库按后者组织，
 * 因为教师找演示时想的往往是「我要讲圆周运动」，而不是「这是必修二第 6 章」。
 */
export const DOMAINS = [
  {
    id: 'mechanics',
    name: '力学',
    blurb: '运动学 · 力与运动 · 圆周与万有引力 · 能量与动量 · 振动与波',
    accent: '#0f766e',
    tint: '#e8f5f2',
  },
  {
    id: 'thermodynamics',
    name: '热力学',
    blurb: '分子动理论 · 气体实验定律 · 内能与热机',
    accent: '#c2410c',
    tint: '#fdf0e8',
  },
  {
    id: 'optics',
    name: '光学',
    blurb: '折射与全反射 · 干涉与衍射 · 光电效应',
    accent: '#7c3aed',
    tint: '#f2ecfd',
  },
  {
    id: 'electromagnetism',
    name: '电学',
    blurb: '静电场 · 恒定电流 · 磁场 · 电磁感应',
    accent: '#2563eb',
    tint: '#eaf1ff',
  },
];

/** 模块目录前缀 → 领域；新领域只需在此登记，模型侧无需改配置 */
const MODULE_DOMAIN = {
  kinematics: 'mechanics',
  dynamics: 'mechanics',
  'circular-motion': 'mechanics',
  gravitation: 'mechanics',
  energy: 'mechanics',
  momentum: 'mechanics',
  oscillations: 'mechanics',
  waves: 'mechanics',
  thermodynamics: 'thermodynamics',
  thermal: 'thermodynamics',
  optics: 'optics',
  'geometric-optics': 'optics',
  'wave-optics': 'optics',
  electromagnetism: 'electromagnetism',
  electrostatics: 'electromagnetism',
  circuits: 'electromagnetism',
  magnetism: 'electromagnetism',
  induction: 'electromagnetism',
};

const DOMAIN_INDEX = new Map(DOMAINS.map((domain) => [domain.id, domain]));

/** 模型的领域：模型自带 `domain` 优先，其次按 module 前缀推断，兜底力学 */
export function domainOf(model) {
  if (model?.domain) return model.domain;
  const prefix = String(model?.module ?? '').split('/')[0];
  return MODULE_DOMAIN[prefix] ?? 'mechanics';
}

export function domainMeta(domainId) {
  return DOMAIN_INDEX.get(domainId) ?? DOMAINS[0];
}
