import {
  BOOK_ORDER, bookLabel, bookShortLabel, chapterTitle, primaryBookId,
} from '../data/curriculum.js';
import {
  CULTURAL_REGIONS, DOMAINS, domainMeta, domainOf, isGuizhouModel, regionMeta, regionOf,
} from '../data/domains.js';
import { groupByBookAndChapter } from './catalogTree.js';
import { coverOf } from '../data/covers.js';
import { ModelExportDialog } from './ModelExportDialog.js';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

/**
 * 模型视觉标识：配色与图标是「界面语言」，不是物理配置，
 * 因此放在视图层而不是 models.json。新增模型未登记时自动回退到调色板。
 */
const VISUALS = {
  'horizontal-projectile': { accent: '#2563eb', tint: '#eaf1ff', icon: 'projectile' },
  'inclined-plane': { accent: '#0f766e', tint: '#e4f3ef', icon: 'incline' },
  'spring-oscillator': { accent: '#7c3aed', tint: '#f0ebff', icon: 'spring' },
  'selective-1-ch2-3': { accent: '#c2751a', tint: '#fdf2e0', icon: 'pendulum' },
  'selective-1-ch1-1': { accent: '#db3a5c', tint: '#fdebf0', icon: 'collision' },
  'block-on-board': { accent: '#9a5b32', tint: '#f9f0e8', icon: 'board' },
  'compulsory-1-ch4-7': { accent: '#15803d', tint: '#e9f6ec', icon: 'belt' },
  'compulsory-2-ch6-3': { accent: '#4338ca', tint: '#ecebfe', icon: 'cone' },
  'compulsory-2-ch6-6': { accent: '#1d6fa5', tint: '#e8f2fa', icon: 'bridge' },
  'compulsory-2-ch7-1': { accent: '#c2410c', tint: '#fdefe6', icon: 'orbit' },
  'compulsory-2-ch8-6': { accent: '#4d7c0f', tint: '#f1f7e5', icon: 'airtrack' },
  'selective-1-ch1-5': { accent: '#be123c', tint: '#fde9ee', icon: 'rocket' },
  'compulsory-2-ch5-4': { accent: '#1d4ed8', tint: '#e8eefc', icon: 'oblique' },
  'compulsory-2-ch6-5': { accent: '#7c2d12', tint: '#fceee8', icon: 'train' },
  'compulsory-1-ch2-2': { accent: '#0e7490', tint: '#e6f5f9', icon: 'tube' },
  'compulsory-1-ch3-2': { accent: '#b45309', tint: '#fdf3e3', icon: 'friction' },
  'compulsory-1-ch4-5': { accent: '#4338ca', tint: '#ecebfe', icon: 'elevator' },
  'selective-1-ch1-3': { accent: '#be185d', tint: '#fce8f1', icon: 'restitution' },
  'selective-1-ch2-6': { accent: '#6d28d9', tint: '#f1eafd', icon: 'damped' },
  'selective-1-ch2-8': { accent: '#c2410c', tint: '#fdefe6', icon: 'resonance' },
  'selective-1-ch3-1': { accent: '#0369a1', tint: '#e7f3fa', icon: 'stringwave' },
  'selective-1-ch3-5': { accent: '#15803d', tint: '#e9f6ec', icon: 'doppler' },
  'compulsory-3-ch9-2': { accent: '#b91c1c', tint: '#fdecec', icon: 'coulomb' },
  'compulsory-3-ch10-5': { accent: '#1d4ed8', tint: '#e8eefc', icon: 'capacitor' },
  'compulsory-3-ch12-2': { accent: '#0f766e', tint: '#e8f5f2', icon: 'circuit' },
  'selective-2-ch1-3': { accent: '#4338ca', tint: '#ecebfe', icon: 'lorentz' },
  'selective-2-ch2-1': { accent: '#c2410c', tint: '#fdefe6', icon: 'induction' },
  'selective-2-ch3-1': { accent: '#7c3aed', tint: '#f1eafd', icon: 'acgen' },
  'selective-3-ch1-1': { accent: '#0369a1', tint: '#e7f3fa', icon: 'molecule' },
  'selective-3-ch2-2': { accent: '#c2410c', tint: '#fdf0e8', icon: 'gaslaw' },
  'selective-3-ch3-2': { accent: '#b45309', tint: '#fdf3e3', icon: 'firstlaw' },
  'selective-3-ch4-2': { accent: '#7c3aed', tint: '#f2ecfd', icon: 'photoelectric' },
  'selective-1-ch4-1': { accent: '#0891b2', tint: '#e6f7fb', icon: 'refraction' },
  'selective-1-ch4-3': { accent: '#15803d', tint: '#e9f6ec', icon: 'doubleslit' },
  'exp-30-satellite-orbit': { accent: '#c2410c', tint: '#fdefe6', icon: 'orbit' },
  'exp-31-coulomb-field': { accent: '#b91c1c', tint: '#fdecec', icon: 'coulomb' },
  'exp-32-charged-particle-e': { accent: '#2563eb', tint: '#eaf1ff', icon: 'capacitor' },
  'exp-33-capacitor-rc': { accent: '#1d4ed8', tint: '#e8eefc', icon: 'capacitor' },
  'exp-34-emf-internal-r': { accent: '#0f766e', tint: '#e8f5f2', icon: 'circuit' },
  'exp-35-ampere-force': { accent: '#c2410c', tint: '#fdefe6', icon: 'induction' },
  'exp-36-lorentz-motion': { accent: '#4338ca', tint: '#ecebfe', icon: 'lorentz' },
  'exp-37-sensor-control': { accent: '#0f766e', tint: '#e4f3ef', icon: 'circuit' },
  'exp-38-thermodynamics-first-law': { accent: '#b45309', tint: '#fdf3e3', icon: 'firstlaw' },
  'exp-39-nuclear-decay': { accent: '#7c3aed', tint: '#f2ecfd', icon: 'photoelectric' },
  'gz-11-rocket-recoil': { accent: '#be123c', tint: '#fde9ee', icon: 'rocket' },
  'gz-15-shm-xt': { accent: '#7c3aed', tint: '#f0ebff', icon: 'spring' },
  'gz-16-resonance': { accent: '#c2410c', tint: '#fdefe6', icon: 'resonance' },
  'gz-18-water-interference': { accent: '#0369a1', tint: '#e7f3fa', icon: 'stringwave' },
  'gz-22-double-slit-3d': { accent: '#15803d', tint: '#e9f6ec', icon: 'doubleslit' },
  'gz-23-double-slit-2d': { accent: '#0891b2', tint: '#e6f7fb', icon: 'doubleslit' },
  'gz-24-polarization': { accent: '#7c3aed', tint: '#f2ecfd', icon: 'photoelectric' },
};

const FALLBACK_PALETTE = [
  { accent: '#2563eb', tint: '#eaf1ff' },
  { accent: '#0f766e', tint: '#e4f3ef' },
  { accent: '#7c3aed', tint: '#f0ebff' },
  { accent: '#c2751a', tint: '#fdf2e0' },
];

/**
 * 贵州特色题型库的视觉标识：配色取自贵州山水与非遗材质规范
 * （松绿 / 靛蓝 / 蜡染金 / 喀斯特青 / 原木棕 / 青瓦灰），图标复用学科图形。
 */
const GZ_PALETTE = {
  pine: { accent: '#205749', tint: '#e7f0ec' },
  indigo: { accent: '#1a2b4c', tint: '#e8ecf4' },
  gold: { accent: '#bc853e', tint: '#f7efe2' },
  teal: { accent: '#009688', tint: '#e2f3f1' },
  wood: { accent: '#8b5a2b', tint: '#f4ece2' },
  slate: { accent: '#455a64', tint: '#e9eef0' },
};
const GUIZHOU_VISUALS = {
  'gz-01-bridge-chase': { ...GZ_PALETTE.indigo, icon: 'train' },
  'gz-02-diaojiaolou-balance': { ...GZ_PALETTE.wood, icon: 'incline' },
  'gz-03-terrace-slider': { ...GZ_PALETTE.pine, icon: 'friction' },
  'gz-04-mushroom-block': { ...GZ_PALETTE.wood, icon: 'board' },
  'gz-05-incline-belt': { ...GZ_PALETTE.slate, icon: 'belt' },
  'gz-06-huangguoshu-projectile': { ...GZ_PALETTE.teal, icon: 'oblique' },
  'gz-07-wuyang-boat': { ...GZ_PALETTE.indigo, icon: 'projectile' },
  'gz-08-dong-waterwheel': { ...GZ_PALETTE.pine, icon: 'cone' },
  'gz-09-fuyu-bridge': { ...GZ_PALETTE.slate, icon: 'bridge' },
  'gz-10-chishui-energy': { ...GZ_PALETTE.teal, icon: 'airtrack' },
  'gz-12-cunchao-momentum': { ...GZ_PALETTE.pine, icon: 'collision' },
  'gz-13-boat-person': { ...GZ_PALETTE.indigo, icon: 'restitution' },
  'gz-14-silver-pendulum': { ...GZ_PALETTE.gold, icon: 'pendulum' },
  'gz-17-wanfenglin-wave': { ...GZ_PALETTE.pine, icon: 'stringwave' },
  'gz-19-lusheng-standing': { ...GZ_PALETTE.gold, icon: 'stringwave' },
  'gz-20-doppler-train': { ...GZ_PALETTE.slate, icon: 'doppler' },
  'gz-21-xiaoqikong-reflection': { ...GZ_PALETTE.teal, icon: 'refraction' },
  'gz-25-wujiang-ac': { ...GZ_PALETTE.teal, icon: 'acgen' },
  'gz-26-fast-focus': { ...GZ_PALETTE.slate, icon: 'doppler' },
};

/** 教材封面语言：册序号、主色、一句话定位 */
const BOOK_META = {
  'compulsory-1': { numeral: '①', accent: '#0f766e', tint: '#e8f5f2', blurb: '运动的描述 · 相互作用 · 牛顿运动定律' },
  'compulsory-2': { numeral: '②', accent: '#2563eb', tint: '#eaf1ff', blurb: '抛体运动 · 圆周运动 · 万有引力 · 机械能' },
  'compulsory-3': { numeral: '③', accent: '#b91c1c', tint: '#fdecec', blurb: '静电场 · 恒定电流 · 电磁感应初步' },
  'selective-1': { numeral: '④', accent: '#7c3aed', tint: '#f1ecfd', blurb: '动量守恒 · 机械振动 · 机械波 · 光' },
  'selective-2': { numeral: '⑤', accent: '#c2410c', tint: '#fdf0e8', blurb: '安培力与洛伦兹力 · 电磁感应 · 交变电流' },
  'selective-3': { numeral: '⑥', accent: '#0f766e', tint: '#e8f5f2', blurb: '分子动理论 · 气体与热力学 · 原子与核' },
};

const ICONS = {
  projectile: '<path d="M2.6 6h5.2" stroke-dasharray="2 2" opacity=".55"/><path d="M3 6c6.4 0 8.9 11.6 18 11.6"/><circle cx="3" cy="6" r="1.9" fill="currentColor" stroke="none"/><circle cx="21" cy="17.6" r="1.5" fill="currentColor" stroke="none"/><path d="M8.4 6v6.2" stroke-dasharray="2 2" opacity=".35"/>',
  incline: '<path d="M2.6 19.2h18.8L2.6 5.2z"/><path d="M8.1 12.3l3.2-2.3 2.1 3-3.2 2.3z" fill="currentColor" stroke="none" opacity=".85"/>',
  spring: '<path d="M2.4 12h2.6l1.8-4.4 2.6 8.8 2.6-8.8 2.6 8.8 1.8-4.4h2.6"/><circle cx="20.6" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  pendulum: '<path d="M12.2 4.4 7.6 15.6"/><circle cx="12.2" cy="4.4" r="1.3" fill="currentColor" stroke="none"/><circle cx="7.6" cy="15.6" r="2.7" fill="currentColor" stroke="none"/><path d="M5.4 17.9a7.8 7.8 0 0 1 11.8-6.6" stroke-dasharray="2 2" opacity=".45"/>',
  collision: '<circle cx="7.1" cy="12" r="3.5"/><circle cx="16.9" cy="12" r="3.5"/><path d="M12 8.2v7.6M8.9 9.8 12 8.2l3.1 1.6M8.9 14.2 12 15.8l3.1-1.6" opacity=".55"/>',
  board: '<rect x="2.6" y="14.2" width="18.8" height="2.8" rx=".9"/><rect x="5.6" y="8.2" width="5.6" height="5.4" rx="1"/><path d="M13.2 11h5M16.4 9.2 18.6 11l-2.2 1.8" opacity=".7"/>',
  belt: '<rect x="2.4" y="9.2" width="19.2" height="2.4" rx="1.2"/><circle cx="5.6" cy="16" r="2.6"/><circle cx="18.4" cy="16" r="2.6"/><path d="M9.6 5.6h5.2M13 3.8l2 1.8-2 1.8" opacity=".7"/>',
  cone: '<path d="M12 3.8 5.4 17.6M12 3.8l6.6 13.8"/><ellipse cx="12" cy="17.6" rx="6.6" ry="2.4" stroke-dasharray="2 2" opacity=".6"/><path d="M12 3.8v4.4" opacity=".5"/><circle cx="8.6" cy="17.6" r="1.6" fill="currentColor" stroke="none"/>',
  bridge: '<path d="M2.4 18.4h19.2"/><path d="M4 18.4a8 8 0 0 1 16 0"/><rect x="10.1" y="8.6" width="3.8" height="2.6" rx=".8" fill="currentColor" stroke="none"/><path d="M12 11.2v7.2" stroke-dasharray="2 2" opacity=".35"/>',
  orbit: '<ellipse cx="12" cy="12" rx="8.8" ry="5" transform="rotate(-8 12 12)"/><circle cx="6.4" cy="11.2" r="2.1" fill="currentColor" stroke="none"/><circle cx="18.2" cy="13.4" r="1.2" fill="currentColor" stroke="none"/><path d="M6.4 11.2 18.2 13.4" stroke-dasharray="2 2" opacity=".45"/>',
  airtrack: '<path d="M2.4 18.6 21.6 10.4"/><rect x="6.1" y="12.1" width="3.6" height="2.6" rx=".8" transform="rotate(-23 7.9 13.4)" fill="currentColor" stroke="none"/><path d="M13.4 19v-2.4M17.1 19v-4.4M20.8 19v-6.4" opacity=".7"/>',
  rocket: '<path d="M12 2.9c2.6 2.3 3.7 5.6 3.7 8.8v4.6H8.3v-4.6C8.3 8.5 9.4 5.2 12 2.9z"/><path d="M8.3 16.3 6.2 19.4v1.9M15.7 16.3l2.1 3.1v1.9"/><path d="M10.7 19.4c.4 1.3.8 2 1.3 2.6.5-.6.9-1.3 1.3-2.6" opacity=".55"/>',
  oblique: '<path d="M3 19.5h18"/><path d="M3.4 19.5c5.5.2 8.6-9.4 17.2-13.9"/><circle cx="3.4" cy="19.5" r="1.5" fill="currentColor" stroke="none"/><circle cx="20.6" cy="5.4" r="1.5" fill="currentColor" stroke="none"/><path d="M8.5 12.4c2.6-1.6 5.4-3.6 7.9-6.2" stroke-dasharray="2 2" opacity=".4"/><path d="M3.4 19.5 8 13.9" stroke-dasharray="2 2" opacity=".3"/>',
  train: '<path d="M2.6 17.6h18.8"/><path d="M2.6 17.6c0-4.6 4.2-8.4 9.4-8.4s9.4 3.8 9.4 8.4"/><path d="M6.6 13.4h10.8v3.4H6.6z" fill="currentColor" stroke="none" opacity=".85"/><circle cx="9" cy="17.9" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="17.9" r=".9" fill="currentColor" stroke="none"/>',
  tube: '<path d="M8.4 3.4v3.2M15.6 3.4v3.2"/><path d="M8.4 6.6h7.2v13.8H8.4z"/><path d="M8.4 6.6c0-1 .6-1.6 1.6-1.6h4c1 0 1.6.6 1.6 1.6" opacity=".5"/><circle cx="10.6" cy="12" r="1.3" fill="currentColor" stroke="none"/><path d="M13.8 15.6c0 1.6-1.8 1.6-1.8 3.2" opacity=".7"/><path d="M10.6 13.3v3.4M13.8 15.6l-1.4 1.4" opacity=".45"/>',
  friction: '<path d="M2.6 17.8h18.8"/><rect x="7.4" y="12.6" width="5.4" height="4.4" rx="1"/><path d="M2.6 14.8h4.2M12.8 14.8h4.4"/><path d="M13.6 11.4 17 8.6" opacity=".6"/><path d="M6 12.6 3.4 10" opacity=".6"/><path d="M4.6 15.8h11" stroke-dasharray="2 2" opacity=".4"/>',
  elevator: '<rect x="6.6" y="3.4" width="10.8" height="17.2" rx="1.2"/><path d="M6.6 8.4h10.8M6.6 15.6h10.8" opacity=".45"/><rect x="9.4" y="10.2" width="5.2" height="3.6" rx=".6" fill="currentColor" stroke="none" opacity=".85"/><path d="M12 3.4v-1.2M9 22h6" opacity=".5"/>',
  restitution: '<circle cx="7.4" cy="12" r="3.2"/><circle cx="16.6" cy="12" r="3.2"/><path d="M10.6 12h2.8" stroke-dasharray="1.6 1.6"/><path d="M4.2 12H2.4M19.8 12h1.8" opacity=".6"/><path d="M7.4 8.4 5 6.4M16.6 8.4 19 6.4" opacity=".45"/>',
  damped: '<path d="M2.4 12h2.4l1.6-4 2.4 8 2.4-8 2.4 8 1.6-4h2.4"/><path d="M6 12c2.6 0 4.4-1.4 5.4-3.4 1 2 2.8 3.4 5.4 3.4" opacity=".35"/><path d="M2.4 17.6h19.2" stroke-dasharray="2 2" opacity=".45"/>',
  resonance: '<path d="M12 3.2v3.4"/><path d="M6.4 6.6 9.4 8.6M17.6 6.6 14.6 8.6"/><circle cx="6.4" cy="6.6" r="1.7" fill="currentColor" stroke="none"/><circle cx="17.6" cy="6.6" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="9.2" r="2.6" fill="currentColor" stroke="none"/><path d="M9.4 11.8c0 3.4 1.2 5.6 2.6 7.4 1.4-1.8 2.6-4 2.6-7.4" opacity=".5"/>',
  stringwave: '<path d="M2.4 9.6c3-4.4 5.4-4.4 8.4 0 3 4.4 5.4 4.4 8.4 0" /><path d="M2.4 15.2c3-4.4 5.4-4.4 8.4 0 3 4.4 5.4 4.4 8.4 0" opacity=".35"/><circle cx="6.6" cy="9.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.6" cy="9.6" r="1.1" fill="currentColor" stroke="none"/>',
  doppler: '<circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="4.6" opacity=".75"/><circle cx="12" cy="12" r="7.2" opacity=".5"/><circle cx="12" cy="12" r="9.6" opacity=".28"/><path d="M19.6 12h1.8" opacity=".6"/>',
  coulomb: '<circle cx="6.2" cy="12" r="2.9"/><circle cx="17.8" cy="12" r="2.9"/><path d="M9.6 12h1.4M13 12h1.4" opacity=".55"/><path d="M9.7 10.3 11.4 12l-1.7 1.7M14.3 10.3 12.6 12l1.7 1.7" opacity=".7"/>',
  capacitor: '<path d="M3.6 7.4h16.8M3.6 16.6h16.8"/><path d="M12 2.8v4.6" opacity=".6"/><path d="M12 16.6v4.6" stroke-dasharray="2 2" opacity=".45"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  circuit: '<rect x="3.6" y="6" width="16.8" height="12" rx="2.2"/><path d="M7.8 9.4v5.2M9.8 10.6v2.8" opacity=".7"/><circle cx="14.4" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  lorentz: '<circle cx="12" cy="12" r="6.6" stroke-dasharray="2.6 2.2"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><path d="M12 5.4v2.4M12 16.2v2.4M5.4 12h2.4M16.2 12h2.4" opacity=".45"/><path d="M15.2 8.8l2-2" opacity=".8"/>',
  induction: '<path d="M3.2 8.6h17.6M3.2 15.4h17.6"/><path d="M11.4 5.8v12.4"/><path d="M14 12h4.6" opacity=".6"/><path d="M16.8 9.8 19 12l-2.2 2.2" opacity=".75"/>',
  acgen: '<path d="M2.8 12c2.3 0 2.3-6 4.6-6s2.3 12 4.6 12 2.3-6 4.6-6 2.3 6 4.6 6" opacity=".9"/><path d="M2.8 12h18.4" stroke-dasharray="2 2" opacity=".3"/>',
  gaslaw: '<rect x="6.6" y="3.4" width="10.8" height="17.2" rx="2"/><path d="M6.6 14.2h10.8"/><path d="M12 3.4V1.6" opacity=".55"/><path d="M9.4 17.2h5.2" opacity=".5"/>',
  molecule: '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="2"/><circle cx="8" cy="8.6" r="1.25"/><circle cx="15.2" cy="7.4" r="1.25"/><circle cx="10.6" cy="14.4" r="1.25"/><circle cx="16.6" cy="15.6" r="1.25" fill="currentColor" stroke="none"/>',
  firstlaw: '<rect x="7" y="3.4" width="10" height="13.4" rx="2"/><path d="M7 12.6h10"/><path d="M12 16.8v2" opacity=".6"/><path d="M9.2 20.6c.9-1.8 1.8-1.8 2.8 0 .9-1.8 1.8-1.8 2.8 0" opacity=".75"/>',
  refraction: '<path d="M2.6 12.4h18.8" opacity=".7"/><path d="M9.4 5.4 12 12.4l3.2 6.2"/><path d="M12 5.4v14" stroke-dasharray="2 2" opacity=".45"/><path d="M9.4 5.4 12 12.4l2.4-4.6" opacity=".55"/>',
  doubleslit: '<path d="M8 3v4.2M8 10v4.2M8 17.2V21" /><path d="M2.8 12h5.2" opacity=".5"/><path d="M8 12h8.2" opacity=".4"/><path d="M18.4 3.4v17.2"/><path d="M20.6 6.2v11.6" stroke-dasharray="2 2" opacity=".55"/>',
  photoelectric: '<path d="M2.6 12h5.2"/><path d="M6.2 9.6 8.2 12l-2 2.4" opacity=".8"/><path d="M10.4 3.6v16.8"/><circle cx="14.6" cy="8.6" r="1.25" fill="currentColor" stroke="none"/><circle cx="18.2" cy="13.4" r="1.25" fill="currentColor" stroke="none"/>',
};

const FALLBACK_ICON = '<circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v15M4.5 12h15" opacity=".45"/>';

const ICON_SEARCH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.4"/><path d="m16 16 4 4"/></svg>';

/** 模型库入口图标：四格代表四个学科领域 */
const ICON_LIBRARY = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.4" y="3.4" width="7" height="7" rx="1.6"/><rect x="13.6" y="3.4" width="7" height="7" rx="1.6"/><rect x="3.4" y="13.6" width="7" height="7" rx="1.6"/><rect x="13.6" y="13.6" width="7" height="7" rx="1.6"/></svg>';

/** 贵州特色题型库入口图标：万峰林山脊 + 水面 */
const ICON_GUIZHOU = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 18.6 7.8 9l3.1 5.1L13.9 8l7.5 10.6"/><path d="M2.2 21.2h19.6"/><circle cx="17.6" cy="5.4" r="1.9"/><path d="M5.4 18.6c1.7-1 3.4-1 5.1 0" opacity=".5"/></svg>';

/** 贵州库 hero 背景：层叠喀斯特峰林剪影 */
const GZ_MOTIF = '<svg viewBox="0 0 600 200" preserveAspectRatio="xMidYMax slice" fill="none" aria-hidden="true"><path d="M0 200V150l60-58 42 40 50-72 58 66 46-40 64 62 52-46 60 52 48-34 60 44V200Z" fill="#205749" opacity=".16"/><path d="M0 200V168l78-46 52 34 64-52 70 48 60-34 78 46 66-30 72 40 60-26V200Z" fill="#1a2b4c" opacity=".14"/><path d="M0 200v-18l90-26 70 22 86-30 92 26 84-22 96 26 82-18V200Z" fill="#009688" opacity=".12"/></svg>';

function iconSvg(name) {
  return `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? FALLBACK_ICON}</svg>`;
}

/** 教材顺序 → 章号 → 名称，保证排序与教学进度一致 */
function sortForPlaza(models) {
  const bookRank = (model) => {
    const index = BOOK_ORDER.indexOf(primaryBookId(model));
    return index < 0 ? BOOK_ORDER.length : index;
  };
  return [...models].sort((a, b) => (
    bookRank(a) - bookRank(b)
    || (a.curriculumRefs[0]?.chapter ?? 0) - (b.curriculumRefs[0]?.chapter ?? 0)
    || a.name.localeCompare(b.name, 'zh-Hans-CN')
  ));
}

/**
 * 首页：两个入口——「教材」（按人教版三册归章）与「模型库」（按学科领域归类）。
 *
 * 纯视图：只负责渲染与筛选，点击后把模型 id 交给 App 处理路由。
 * 与沙盒视图同级挂载，由 App 控制 `.is-active` 完成过渡。
 */
export class HomeView {
  constructor(container, { definitions, onOpen, onEnter, onOpenPrep, onOpenQuiz }) {
    this.container = container;
    this.onOpen = onOpen;
    this.onEnter = onEnter;
    this.onOpenPrep = onOpenPrep;
    this.onOpenQuiz = onOpenQuiz;
    this.models = sortForPlaza(definitions.filter((model) => model.status !== 'planned' && model.available));
    this.exportDialog = new ModelExportDialog(this.models);
    this.pane = 'overview'; // overview | library | guizhou
    this.bookId = null; // 仅在教材页有效
    this.domain = 'mechanics'; // 模型库选中的领域
    this.gzRegion = 'guizhou'; // 山隅通象地域分类：world | china | guizhou
    this.gzBook = 'all'; // 山隅通象教材筛选
    this.gzSearch = '';
    this.overviewSearch = '';
    this.search = '';
    this.visualIndex = new Map();
    this.models.forEach((model, index) => {
      this.visualIndex.set(model.id, GUIZHOU_VISUALS[model.id] ?? VISUALS[model.id] ?? FALLBACK_PALETTE[index % FALLBACK_PALETTE.length]);
    });
    this.render();
    this.bind();
  }

  /** 供导出等场景取用模型主色，避免视觉常量散落到其它模块 */
  accentFor(id) {
    return this.visualIndex.get(id)?.accent ?? '#0f766e';
  }

  /** 返回首页时回到总览，而不是停在上次打开的某一册 / 模型库 */
  reset() {
    if (this.pane === 'overview' && !this.bookId && !this.search && !this.overviewSearch) return;
    this.pane = 'overview';
    this.bookId = null;
    this.search = '';
    this.overviewSearch = '';
    this.gzRegion = 'guizhou';
    this.gzBook = 'all';
    this.gzSearch = '';
    this.render();
  }

  /** 教材实验池（与贵州特色题型库互斥，按四大学科领域浏览） */
  #textbookPool() {
    return this.models.filter((model) => !isGuizhouModel(model));
  }

  /** 某领域下的教材实验数 */
  #countOf(domainId) {
    return this.#textbookPool().filter((model) => domainOf(model) === domainId).length;
  }

  // ─────────────────────────────────────────────────────────────
  // 渲染
  // ─────────────────────────────────────────────────────────────
  render() {
    if (this.pane === 'library') {
      this.container.innerHTML = this.#libraryPage();
      window.scrollTo({ top: 0 });
      return;
    }
    if (this.pane === 'guizhou') {
      this.container.innerHTML = this.#guizhouPage();
      window.scrollTo({ top: 0 });
      return;
    }
    this.container.innerHTML = this.bookId ? this.#bookPage(this.bookId) : this.#overviewPage();
    window.scrollTo({ top: 0 });
  }

  #topBar() {
    return `
      <header class="home-top">
        <div class="home-brand">
          <span class="brand-mark">P</span>
          <span class="home-brand-text"><strong>物理沙盒</strong><small>高中物理 · 3D 演示</small></span>
        </div>
        <div class="home-top-right">
          <button class="home-prep" data-open-prep type="button" aria-label="打开教师备课工作台">教师备课</button>
          <button class="home-quiz-btn" data-open-quiz type="button" aria-label="打开 AI 出题工作台">✦ AI 出题</button>
          <span class="home-pill"><span class="live-dot"></span>${this.models.length} 个模型可用</span>
          <span class="home-version">v0.3</span>
        </div>
      </header>`;
  }

  #overviewPage() {
    const domainSummary = DOMAINS
      .map((domain) => `<span class="entry-domain" style="--entry-accent:${domain.accent};--entry-tint:${domain.tint}"><i>${escapeHtml(domain.name)}</i><b>${this.#countOf(domain.id)}</b></span>`)
      .join('');
    const textbookModels = this.#textbookPool();
    const gzModels = this.#gzPool();
    const gzBooks = new Set(gzModels.map((model) => primaryBookId(model))).size;

    return `
      <div class="home-page">
        ${this.#topBar()}

        <section class="home-lead">
          <h1>人教版（2019）高中物理 · 可交互演示</h1>
          <p>按教材进入，模型按所属章节归位；也可以直接搜索已有模型，未收录时一键去备课工作台 AI 构建。</p>
          <div class="home-lead-tools">
            <label class="search-box home-overview-search">
              ${ICON_SEARCH}
              <input id="overview-search" type="search" value="${escapeHtml(this.overviewSearch)}" placeholder="搜索已有模型（如：拱桥、单摆、斜面、黄果树、电磁感应…）" autocomplete="off" aria-label="搜索已有物理模型" />
              <button type="button" class="overview-search-clear" data-overview-clear aria-label="清空搜索" ${this.overviewSearch ? '' : 'hidden'}>×</button>
            </label>
            <button class="home-export-models-btn" type="button" data-open-export-models>⬇ 导出模型库 HTML</button>
          </div>
          <div id="overview-search-results" class="overview-search-results" aria-live="polite">${this.#overviewSearchResults()}</div>
        </section>

        <section class="home-section" aria-label="教材">
          <div class="home-section-head">
            <div>
              <h2>教材</h2>
              <p>${BOOK_ORDER.length} 册共 ${this.models.length} 个模型 · ${this.#chapterCount()} 个章节</p>
            </div>
          </div>
          <div class="book-cards">${this.#bookCards()}</div>
        </section>

        <section class="home-section" aria-label="模型库">
          <div class="home-section-head">
            <div>
              <h2>模型库</h2>
              <p>不按教材、按学科领域浏览——力学、热力学、光学、电学。</p>
            </div>
          </div>
          <button class="library-entry" data-open-library>
            <span class="library-entry-mark" aria-hidden="true">${ICON_LIBRARY}</span>
            <span class="library-entry-copy">
              <span class="library-entry-name">进入教材实验</span>
              <span class="library-entry-desc">${DOMAINS.length} 个学科领域 · ${textbookModels.length} 个教材实验</span>
            </span>
            <span class="entry-domains">${domainSummary}</span>
            <span class="library-entry-go" aria-hidden="true">→</span>
          </button>
          <button class="library-entry is-guizhou" data-open-guizhou type="button">
            <span class="library-entry-mark gz-mark" aria-hidden="true">${ICON_GUIZHOU}</span>
            <span class="library-entry-copy">
              <span class="library-entry-name">山隅通象</span>
              <span class="library-entry-desc">${gzModels.length} 个风土情境 · 贵州 / 中国 / 世界特色</span>
            </span>
            <span class="entry-domains gz-spots">
              <span class="gz-spot">黄果树瀑布</span><span class="gz-spot">文昌火箭</span><span class="gz-spot">苗寨银饰</span><span class="gz-spot">FAST 天眼</span>
            </span>
            <span class="library-entry-go" aria-hidden="true">→</span>
          </button>
        </section>

        <footer class="home-footer">
          <span>物理沙盒 · 为高中物理课堂而设计</span>
          <button class="gewu-replay" type="button" data-replay-intro>重播「格物」开场</button>
          <span>SI 单位制 · 解析解优先 · 可离线部署</span>
        </footer>
      </div>`;
  }

  // ─────────────────────────────────────────────────────────────
  // 模型库（按学科领域）
  // ─────────────────────────────────────────────────────────────
  #libraryPage() {
    const meta = domainMeta(this.domain);
    return `
      <div class="home-page">
        ${this.#topBar()}

        <nav class="home-crumb">
          <button class="crumb-back" data-pane-back>← 首页</button>
          <span class="crumb-separator">/</span>
          <strong>教材实验</strong>
        </nav>

        <section class="home-lead">
          <h1>教材实验</h1>
          <p>按学科领域划分，覆盖力学、热力学、光学与电学四大分支（共 ${this.#textbookPool().length} 个教材实验），点击任意领域即可检索与演示。</p>
        </section>

        <div class="domain-bar" role="tablist" aria-label="学科领域">
          ${DOMAINS.map((domain) => {
            const count = this.#countOf(domain.id);
            const active = domain.id === this.domain;
            return `
              <button class="domain-chip ${active ? 'is-active' : ''} ${count ? '' : 'is-empty'}"
                      role="tab" aria-selected="${active}" data-domain="${domain.id}"
                      style="--domain-accent:${domain.accent};--domain-tint:${domain.tint}">
                <span class="domain-chip-name">${escapeHtml(domain.name)}</span>
                <span class="domain-chip-count">${count || '—'}</span>
              </button>`;
          }).join('')}
        </div>

        <div class="library-toolbar">
          <span class="library-domain-note" style="--domain-accent:${meta.accent}">
            <b>${escapeHtml(meta.name)}</b>· ${escapeHtml(meta.blurb)}
          </span>
          <label class="search-box home-search">
            ${ICON_SEARCH}
            <input id="home-search" type="search" placeholder="在${escapeHtml(meta.name)}中搜索" autocomplete="off" aria-label="搜索模型" />
          </label>
        </div>

        <div class="library-body" id="library-body">${this.#domainBody()}</div>

        <footer class="home-footer">
          <span>物理沙盒 · 为高中物理课堂而设计</span>
          <span>SI 单位制 · 解析解优先 · 可离线部署</span>
        </footer>
      </div>`;
  }

  #domainBody() {
    const domain = domainMeta(this.domain);
    const pool = this.#textbookPool().filter((model) => domainOf(model) === this.domain);

    if (!pool.length) {
      return `
        <div class="domain-empty">
          <span class="domain-empty-mark" aria-hidden="true">◌</span>
          <strong>${escapeHtml(domain.name)}模型开发中</strong>
          <small class="domain-empty-hint">该领域暂无可用模型，请切换到力学 / 电学 / 热力学 / 光学查看已交付的演示。</small>
        </div>`;
    }

    const keyword = this.search;
    const visible = keyword
      ? pool.filter((model) => [
        model.name, model.summary, ...(model.tags ?? []),
        chapterTitle(model.curriculumRefs[0]?.bookId, model.curriculumRefs[0]?.chapter),
      ].join(' ').toLocaleLowerCase().includes(keyword))
      : pool;

    if (!visible.length) {
      return `<p class="home-empty">没有匹配「${escapeHtml(this.search)}」的${escapeHtml(domain.name)}模型。</p>`;
    }

    return `<div class="chapter-grid">${visible.map((model) => this.#tile(model)).join('')}</div>`;
  }

  // ─────────────────────────────────────────────────────────────
  // 山隅通象（按世界特色 / 中国特色 / 贵州特色归类的风土人文物理情境库）
  // ─────────────────────────────────────────────────────────────
  #gzPool() {
    return this.models.filter((model) => isGuizhouModel(model));
  }

  #gzRegionPool(regionId = this.gzRegion) {
    return this.#gzPool().filter((model) => regionOf(model) === regionId);
  }

  #guizhouPage() {
    const allPool = this.#gzPool();
    const pool = this.#gzRegionPool(this.gzRegion);
    const activeRegion = regionMeta(this.gzRegion);
    const chapterKeys = new Set(allPool.map((model) => `${model.curriculumRefs[0]?.bookId}-${model.curriculumRefs[0]?.chapter}`));
    const allBookCount = new Set(allPool.map((model) => primaryBookId(model))).size;
    const bookCounts = BOOK_ORDER
      .map((bookId) => [bookId, pool.filter((model) => primaryBookId(model) === bookId).length])
      .filter(([, count]) => count);

    const regionOrder = ['world', 'china', 'guizhou'];
    const regionTabs = regionOrder.map((rid) => {
      const meta = regionMeta(rid);
      const count = this.#gzRegionPool(rid).length;
      const active = rid === this.gzRegion;
      const subText = rid === 'guizhou'
        ? '山水非遗 · 黔地实景'
        : rid === 'china'
          ? '大国重器 · 华夏风物'
          : '全球地标 · 自然奇观';
      return `
        <button class="gz-region-tab ${active ? 'is-active' : ''}" type="button"
                role="tab" aria-selected="${active}" data-gz-region="${rid}"
                style="--reg-accent:${meta.accent};--reg-tint:${meta.tint}">
          <span class="gz-region-copy">
            <span class="gz-region-name">${escapeHtml(meta.name)}</span>
            <span class="gz-region-sub">${subText}</span>
          </span>
          <span class="gz-region-count">${count > 0 ? `${count} 个` : '筹备中'}</span>
        </button>`;
    }).join('');

    const chips = [
      `<button class="gz-book-chip ${this.gzBook === 'all' ? 'is-active' : ''}" data-gz-book="all" role="tab" aria-selected="${this.gzBook === 'all'}"><span>全部</span><b>${pool.length}</b></button>`,
      ...bookCounts.map(([bookId, count]) => `
        <button class="gz-book-chip ${this.gzBook === bookId ? 'is-active' : ''}" data-gz-book="${bookId}" role="tab" aria-selected="${this.gzBook === bookId}" style="--gz-accent:${BOOK_META[bookId]?.accent ?? '#205749'}">
          <span>${escapeHtml(bookShortLabel(bookId))}</span><b>${count}</b>
        </button>`),
    ].join('');

    return `
      <div class="home-page">
        ${this.#topBar()}

        <nav class="home-crumb">
          <button class="crumb-back" data-gz-back>← 首页</button>
          <span class="crumb-separator">/</span>
          <strong>山隅通象</strong>
        </nav>

        <section class="gz-hero">
          <div class="gz-hero-motif" aria-hidden="true">${GZ_MOTIF}</div>
          <div class="gz-hero-copy">
            <span class="gz-kicker">山隅通象 · 一题一景</span>
            <h1>山隅通象</h1>
            <p>${escapeHtml(activeRegion.blurb)}</p>
            <span class="gz-hero-meta">共 ${allPool.length} 个风土情境 · ${chapterKeys.size} 个章节 · 覆盖 ${allBookCount} 册教材</span>
          </div>
          <div class="gz-hero-stats">
            <span class="hero-stat"><b>${allPool.length}</b><small>风土情境</small></span>
            <span class="hero-stat-sep" aria-hidden="true"></span>
            <span class="hero-stat"><b>${CULTURAL_REGIONS.length}</b><small>地域版块</small></span>
            <span class="hero-stat-sep" aria-hidden="true"></span>
            <span class="hero-stat"><b>${allBookCount}</b><small>教材册</small></span>
          </div>
        </section>

        <div class="gz-region-bar" role="tablist" aria-label="地域特色分类">${regionTabs}</div>

        ${pool.length > 0 ? `
        <div class="gz-toolbar">
          <div class="gz-book-bar" role="tablist" aria-label="教材筛选">${chips}</div>
          <label class="search-box home-search">
            ${ICON_SEARCH}
            <input id="gz-search" type="search" placeholder="在${escapeHtml(activeRegion.name)}中搜索情境或知识点" autocomplete="off" aria-label="搜索风土情境模型" value="${escapeHtml(this.gzSearch)}" />
          </label>
        </div>` : ''}

        <div class="gz-body" id="gz-body">${this.#gzBody()}</div>

        <footer class="home-footer">
          <span>物理沙盒 · 为高中物理课堂而设计</span>
          <span>SI 单位制 · 解析解优先 · 可离线部署</span>
        </footer>
      </div>`;
  }

  #gzBody() {
    const pool = this.#gzRegionPool(this.gzRegion);
    const activeRegion = regionMeta(this.gzRegion);

    if (!pool.length) {
      const gzCount = this.#gzRegionPool('guizhou').length;
      const cnCount = this.#gzRegionPool('china').length;
      return `
        <div class="gz-region-empty" style="--reg-accent:${activeRegion.accent};--reg-tint:${activeRegion.tint}">
          <span class="gz-region-empty-badge">${escapeHtml(activeRegion.name)} · 建设中</span>
          <h3>${escapeHtml(activeRegion.name)}情境库正在筹备</h3>
          <p>${escapeHtml(activeRegion.blurb)} 后续将陆续上线更多精选 3D 实景与 2D 精确物理分析互动模型，敬请期待。</p>
          <div class="gz-region-empty-actions">
            ${gzCount > 0 ? `<button type="button" class="gz-region-empty-btn" data-gz-region="guizhou">浏览贵州特色（${gzCount}）</button>` : ''}
            ${cnCount > 0 ? `<button type="button" class="gz-region-empty-btn" data-gz-region="china">浏览中国特色（${cnCount}）</button>` : ''}
          </div>
        </div>`;
    }

    const keyword = this.gzSearch;
    const match = (model) => !keyword || [
      model.name, model.summary, ...(model.tags ?? []),
      chapterTitle(model.curriculumRefs[0]?.bookId, model.curriculumRefs[0]?.chapter),
    ].join(' ').toLocaleLowerCase().includes(keyword);
    const books = this.gzBook === 'all' ? BOOK_ORDER : [this.gzBook];
    let html = '';
    let any = false;

    for (const bookId of books) {
      const models = pool.filter((model) => primaryBookId(model) === bookId && match(model));
      if (!models.length) continue;
      any = true;
      const sections = groupByBookAndChapter(models, bookId).map(([chapter, items]) => `
        <section class="chapter-section">
          <header class="chapter-head">
            <span class="chapter-index">第 ${chapter} 章</span>
            <h2>${escapeHtml(chapterTitle(bookId, chapter))}</h2>
            <span class="chapter-count">${items.length} 个情境</span>
          </header>
          <div class="chapter-grid">${items.map((model) => this.#tile(model)).join('')}</div>
        </section>`).join('');

      if (this.gzBook === 'all') {
        html += `
          <section class="gz-book-group">
            <header class="gz-book-head">
              <span class="gz-book-dot" style="--gz-accent:${BOOK_META[bookId]?.accent ?? activeRegion.accent}" aria-hidden="true"></span>
              <h2>${escapeHtml(bookLabel(bookId))}</h2>
              <span class="gz-book-count">${models.length} 个情境</span>
            </header>
            <div class="book-sections">${sections}</div>
          </section>`;
      } else {
        html += `<div class="book-sections">${sections}</div>`;
      }
    }

    if (!any) return `<p class="home-empty">没有匹配「${escapeHtml(this.gzSearch)}」的${escapeHtml(activeRegion.name)}情境模型。</p>`;
    return html;
  }

  #chapterCount() {
    const keys = new Set();
    for (const model of this.models) {
      const ref = model.curriculumRefs[0];
      if (ref) keys.add(`${ref.bookId}-${ref.chapter}`);
    }
    return keys.size;
  }

  #bookCards() {
    return BOOK_ORDER.map((bookId) => {
      const models = this.models.filter((model) => primaryBookId(model) === bookId);
      if (!models.length) return '';
      const meta = BOOK_META[bookId] ?? FALLBACK_PALETTE[0];
      const chapters = groupByBookAndChapter(models, bookId);
      const totalChapters = new Set(models.map((model) => model.curriculumRefs[0]?.chapter)).size;
      const rows = chapters.map(([chapter, items]) => `
        <span class="book-chapter-line">
          <i>${chapter}</i>
          <span>${escapeHtml(chapterTitle(bookId, chapter))}</span>
          <b>${items.length}</b>
        </span>`).join('');

      return `
        <button class="book-card" data-book-open="${bookId}" style="--book-accent:${meta.accent};--book-tint:${meta.tint}">
          <span class="book-card-head">
            <span class="book-cover">
              <img src="${coverOf(bookId)}" alt="${escapeHtml(bookLabel(bookId))}封面" loading="lazy" decoding="async" />
              <span class="book-cover-badge">${meta.numeral}</span>
            </span>
            <span class="book-card-titles">
              <span class="book-card-name">${escapeHtml(bookLabel(bookId))}</span>
              <span class="book-card-blurb">${escapeHtml(meta.blurb)}</span>
            </span>
            <span class="book-card-go" aria-hidden="true">→</span>
          </span>
          <span class="book-card-meta">${totalChapters} 个章节 · ${models.length} 个模型</span>
          <span class="book-chapter-list">${rows}</span>
        </button>`;
    }).join('');
  }

  #bookPage(bookId) {
    const models = this.models.filter((model) => primaryBookId(model) === bookId);
    const meta = BOOK_META[bookId] ?? FALLBACK_PALETTE[0];
    const chapters = groupByBookAndChapter(models, bookId);

    const body = chapters.map(([chapter, items]) => `
      <section class="chapter-section">
        <header class="chapter-head">
          <span class="chapter-index">第 ${chapter} 章</span>
          <h2>${escapeHtml(chapterTitle(bookId, chapter))}</h2>
          <span class="chapter-count">${items.length} 个模型</span>
        </header>
        <div class="chapter-grid">${items.map((model) => this.#tile(model)).join('')}</div>
      </section>`).join('');

    return `
      <div class="home-page">
        ${this.#topBar()}

        <nav class="home-crumb">
          <button class="crumb-back" data-book-back>← 全部教材</button>
          <span class="crumb-separator">/</span>
          <strong>${escapeHtml(bookLabel(bookId))}</strong>
        </nav>

        <section class="book-hero" style="--book-accent:${meta.accent};--book-tint:${meta.tint}">
          <span class="book-hero-cover">
            <img src="${coverOf(bookId)}" alt="${escapeHtml(bookLabel(bookId))}封面" decoding="async" />
          </span>
          <div class="book-hero-copy">
            <h1>${escapeHtml(bookLabel(bookId))}</h1>
            <p>${escapeHtml(meta.blurb)}</p>
            <span class="book-hero-meta">${chapters.length} 个章节 · ${models.length} 个模型</span>
          </div>
          <div class="book-hero-stats">
            <span class="hero-stat"><b>${chapters.length}</b><small>章节</small></span>
            <span class="hero-stat-sep" aria-hidden="true"></span>
            <span class="hero-stat"><b>${models.length}</b><small>模型</small></span>
            <span class="hero-stat-sep" aria-hidden="true"></span>
            <span class="hero-stat"><b>${models.reduce((sum, model) => sum + (model.charts?.length ?? 0), 0)}</b><small>实时曲线</small></span>
          </div>
        </section>

        <div class="book-sections">${body || '<p class="home-empty">这一册还没有可用模型。</p>'}</div>

        <footer class="home-footer">
          <span>物理沙盒 · 为高中物理课堂而设计</span>
          <span>SI 单位制 · 解析解优先 · 可离线部署</span>
        </footer>
      </div>`;
  }

  #overviewSearchResults() {
    const raw = this.overviewSearch.trim();
    const term = raw.toLocaleLowerCase();
    if (!term) return '';
    const matches = this.models.filter((model) => {
      const refs = (model.curriculumRefs ?? [])
        .map((ref) => `${bookLabel(ref.bookId)} ${bookShortLabel(ref.bookId)} ${chapterTitle(ref.bookId, ref.chapter)}`)
        .join(' ');
      const haystack = [model.name, model.summary, ...(model.tags ?? []), refs]
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(term);
    });
    if (!matches.length) {
      return `
        <div class="overview-search-empty">
          <div class="overview-empty-copy">
            <strong>模型库中暂未收录「${escapeHtml(raw)}」相关演示</strong>
            <p>可以直接前往教师备课工作台，由 AI 物理演示引擎为你现场生成可交互演示。</p>
          </div>
          <button type="button" class="overview-ai-cta" data-open-prep-query>去教师备课工作台 AI 构建 →</button>
        </div>`;
    }
    const shown = matches.slice(0, 12);
    const moreHint = matches.length > shown.length ? `（已展示前 ${shown.length} 个，可继续输入关键词缩小范围）` : '';
    return `
      <div class="overview-search-bar">
        <span>找到 <b>${matches.length}</b> 个匹配模型${moreHint}</span>
        <button type="button" class="overview-ai-link" data-open-prep-query>没找到想要的？用「${escapeHtml(raw)}」去 AI 构建 →</button>
      </div>
      <div class="model-grid">${shown.map((model) => this.#tile(model)).join('')}</div>`;
  }

  #tile(model) {
    const visual = this.visualIndex.get(model.id);
    return `
      <button class="model-tile" data-model-id="${escapeHtml(model.id)}" style="--tile-accent:${visual.accent};--tile-tint:${visual.tint}">
        <span class="tile-top">
          <span class="tile-icon">${iconSvg(visual.icon)}</span>
          <span class="tile-charts">${(model.charts ?? []).length ? `∿ ${model.charts.length} 条曲线` : '矢量演示'}</span>
        </span>
        <span class="tile-name">${escapeHtml(model.name)}</span>
        <span class="tile-desc">${escapeHtml(model.summary)}</span>
        <span class="tile-foot">
          <span class="tile-tags">${(model.tags ?? []).slice(0, 2).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</span>
          <span class="tile-open">打开演示 <i aria-hidden="true">→</i></span>
        </span>
      </button>`;
  }

  // ─────────────────────────────────────────────────────────────
  // 交互
  // ─────────────────────────────────────────────────────────────
  bind() {
    this.container.addEventListener('click', (event) => {
      if (event.target.closest('[data-open-export-models]')) {
        this.exportDialog.show();
        return;
      }
      if (event.target.closest('[data-overview-clear]')) {
        this.overviewSearch = '';
        const input = this.container.querySelector('#overview-search');
        if (input) { input.value = ''; input.focus(); }
        const clearBtn = this.container.querySelector('[data-overview-clear]');
        if (clearBtn) clearBtn.hidden = true;
        const box = this.container.querySelector('#overview-search-results');
        if (box) box.innerHTML = '';
        return;
      }
      if (event.target.closest('[data-open-prep-query]')) {
        this.onOpenPrep?.(this.overviewSearch.trim());
        return;
      }
      if (event.target.closest('[data-open-prep]')) {
        this.onOpenPrep?.();
        return;
      }
      if (event.target.closest('[data-open-quiz]')) {
        this.onOpenQuiz?.();
        return;
      }
      const open = event.target.closest('[data-book-open]');
      if (open) {
        this.bookId = open.dataset.bookOpen;
        this.pane = 'overview';
        this.render();
        return;
      }
      if (event.target.closest('[data-book-back]')) {
        this.bookId = null;
        this.render();
        return;
      }
      if (event.target.closest('[data-open-library]')) {
        this.pane = 'library';
        this.bookId = null;
        this.search = '';
        this.render();
        return;
      }
      if (event.target.closest('[data-open-guizhou]')) {
        this.pane = 'guizhou';
        this.bookId = null;
        this.gzRegion = 'guizhou';
        this.gzBook = 'all';
        this.gzSearch = '';
        this.render();
        return;
      }
      const gzRegionBtn = event.target.closest('[data-gz-region]');
      if (gzRegionBtn) {
        const nextRegion = gzRegionBtn.dataset.gzRegion;
        if (nextRegion === this.gzRegion) return;
        this.gzRegion = nextRegion;
        this.gzBook = 'all';
        this.gzSearch = '';
        this.render();
        return;
      }
      if (event.target.closest('[data-gz-back]')) {
        this.pane = 'overview';
        this.gzSearch = '';
        this.render();
        return;
      }
      const gzChip = event.target.closest('[data-gz-book]');
      if (gzChip) {
        if (gzChip.dataset.gzBook === this.gzBook) return;
        this.gzBook = gzChip.dataset.gzBook;
        this.render();
        return;
      }
      if (event.target.closest('[data-pane-back]')) {
        this.pane = 'overview';
        this.search = '';
        this.render();
        return;
      }
      const chip = event.target.closest('[data-domain]');
      if (chip) {
        if (chip.dataset.domain === this.domain) return;
        this.domain = chip.dataset.domain;
        this.search = '';
        this.render();
        return;
      }
      const enter = event.target.closest('[data-home-enter]');
      if (enter?.dataset.homeEnter) {
        this.onEnter?.(enter.dataset.homeEnter);
        return;
      }
      const tile = event.target.closest('[data-model-id]');
      if (tile) this.onOpen?.(tile.dataset.modelId);
    });

    this.container.addEventListener('input', (event) => {
      if (event.target.id === 'overview-search') {
        this.overviewSearch = event.target.value;
        const clearBtn = this.container.querySelector('[data-overview-clear]');
        if (clearBtn) clearBtn.hidden = !this.overviewSearch;
        const box = this.container.querySelector('#overview-search-results');
        if (box) box.innerHTML = this.#overviewSearchResults();
        return;
      }
      if (event.target.id === 'gz-search') {
        this.gzSearch = event.target.value.trim().toLocaleLowerCase();
        const body = this.container.querySelector('#gz-body');
        if (body) body.innerHTML = this.#gzBody();
        return;
      }
      if (event.target.id !== 'home-search') return;
      this.search = event.target.value.trim().toLocaleLowerCase();
      // 只重绘结果区，输入框保持焦点
      const body = this.container.querySelector('#library-body');
      if (body) body.innerHTML = this.#domainBody();
    });

    this.container.addEventListener('keydown', (event) => {
      if (event.target.id === 'overview-search' && event.key === 'Escape' && this.overviewSearch) {
        this.overviewSearch = '';
        event.target.value = '';
        const clearBtn = this.container.querySelector('[data-overview-clear]');
        if (clearBtn) clearBtn.hidden = true;
        const box = this.container.querySelector('#overview-search-results');
        if (box) box.innerHTML = '';
      }
    });
  }
}
