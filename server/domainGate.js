// 纯函数学科域闸门：决定长尾题视觉主题。
// 规则：仅电磁学（含电磁复合场）采用纯抽象学术蓝实验室风格；
// 运动学/力学采用黔山山水暖阳风土（guizhou-craft）；热力学、光学/近代物理及通用模型统一采用浮玉桥同款黔山暖阳宣纸实验台（guizhou-warm）。

const DOMAIN_RULES = [
  {
    domain: 'electromagnetism',
    label: '电磁学',
    allowGuizhouStyle: false,
    themeId: 'academic-blue',
    patterns: [
      /电场|磁场|电磁|磁感应|磁通量|磁感线|洛伦兹力|安培力|库仑力|静电力/u,
      /带电粒子|带电小球|电荷|质子|电子|离子|α粒子|比荷|点电荷|试探电荷/u,
      /楞次定律|法拉第|感应电动势|感应电流|切割磁感线|导体棒|金属棒|金属框|线框|螺线管|线圈/u,
      /电路|电阻|电容|电容器|电感|电感器|电源|电动势|内阻|欧姆定律|伏安|电表|多用电表|闭合电路/u,
      /交变电流|交流电|交流发电|中性面|变压器|匝数比|远距离输电/u,
      /霍尔效应|质谱仪|回旋加速器|速度选择器|偏转电场|加速电场|示波管|电磁炮/u,
    ],
  },
  {
    domain: 'thermodynamics',
    label: '热力学与分子动理论',
    allowGuizhouStyle: true,
    themeId: 'guizhou-warm',
    patterns: [
      /热力学|理想气体|等温|等压|等容|绝热|玻意耳|查理定律|盖-?吕萨克|克拉珀龙/u,
      /气缸|汽缸|活塞|密闭气体|封闭气体|气体压强|水银柱|u形管/u,
      /内能|热量|吸热|放热|热传递|分子动理论|分子势能|分子动能|布朗运动|油膜法|阿伏伽德罗/u,
      /热机|卡诺|熵增|比热容|物态变化|饱和汽/u,
    ],
  },
  {
    domain: 'optics_modern',
    label: '光学与近代物理',
    allowGuizhouStyle: true,
    themeId: 'guizhou-warm',
    patterns: [
      /折射率|折射定律|全反射|临界角|玻璃砖|三棱镜|凸透镜|凹透镜|光路|光线|入射角|折射角/u,
      /双缝干涉|单缝衍射|薄膜干涉|偏振|马吕斯|光程差|条纹间距|波长|光屏/u,
      /光电效应|截止频率|遏止电压|逸出功|光子|德布罗意|氢原子|能级|跃迁|玻尔/u,
      /原子核|核反应|核裂变|核聚变|衰变|半衰期|质量亏损|结合能/u,
    ],
  },
  {
    domain: 'kinematics_mechanics',
    label: '运动学与力学',
    allowGuizhouStyle: true,
    themeId: 'guizhou-craft',
    patterns: [
      /匀速|匀加速|匀减速|自由落体|竖直上抛|平抛|斜抛|抛体|直线运动|曲线运动|追及|相遇|刹车|小船渡河/u,
      /斜面|滑块|木块|物块|长木板|板块|传送带|小车|汽车|火车|弹簧|轻杆|轻绳|细线|滑轮|连接体/u,
      /圆周运动|拱桥|拱形桥|凸形桥|凹形桥|竖直圆|过山车|离心|向心力|向心加速度|圆锥摆|单摆|复摆|简谐/u,
      /牛顿|受力|重力|弹力|支持力|摩擦力|静摩擦|滑动摩擦|动摩擦|拉力|推力|合外力|平衡|超重|失重/u,
      /功与功率|动能定理|机械能|势能|动量|冲量|碰撞|完全弹性|完全非弹性|反冲|人船模型|爆炸/u,
      /万有引力|天体|卫星|变轨|双星|第一宇宙速度|开普勒|机械波|纵波|横波|驻波|多普勒/u,
    ],
  },
];

function collectMatches(text, patterns) {
  const hits = [];
  for (const re of patterns) {
    const match = text.match(re);
    if (match?.[0]) hits.push(match[0]);
  }
  return [...new Set(hits)];
}

/**
 * 纯函数学科域判定：
 * 优先级：电磁学（命中即用学术深蓝实验室风格） > 热力学 / 光学与近代物理（浮玉桥宣纸暖阳实验台） > 运动学与力学（黔山山水暖阳风土） > 通用默认（浮玉桥宣纸暖阳实验台）。
 */
export function classifyPhysicsDomain(questionText, { extraText = '', forcePureStyle = false } = {}) {
  const combined = `${String(questionText ?? '')}\n${String(extraText ?? '')}`.trim();
  if (!combined) {
    if (forcePureStyle) {
      return {
        domain: 'abstract_general',
        label: '纯抽象物理模型',
        allowGuizhouStyle: false,
        themeId: 'academic-blue',
        matchedSignals: [],
        reason: '题目文本为空且调用方显式要求学术蓝风格。',
      };
    }
    return {
      domain: 'abstract_general',
      label: '通用物理模型',
      allowGuizhouStyle: true,
      themeId: 'guizhou-warm',
      matchedSignals: [],
      reason: '题目文本为空，默认采用黔山暖阳宣纸实验台风格。',
    };
  }

  // 1. 最高优先级：电磁学（含电磁复合场），严格使用学术蓝实验室风格
  const emRule = DOMAIN_RULES.find((item) => item.domain === 'electromagnetism');
  const emHits = collectMatches(combined, emRule.patterns);
  if (emHits.length > 0) {
    return {
      domain: emRule.domain,
      label: emRule.label,
      allowGuizhouStyle: false,
      themeId: emRule.themeId,
      matchedSignals: emHits,
      reason: `识别为${emRule.label}（特征：${emHits.slice(0, 4).join('、')}），保持高对比纯抽象学术蓝实验室风格。`,
    };
  }

  // 2. 热力学 / 光学与近代物理：采用黔山暖阳宣纸实验台（暖色调、不堆砌亭台地标）
  for (const rule of DOMAIN_RULES) {
    if (rule.domain !== 'thermodynamics' && rule.domain !== 'optics_modern') continue;
    const hits = collectMatches(combined, rule.patterns);
    if (hits.length > 0) {
      if (forcePureStyle) {
        return {
          domain: rule.domain,
          label: rule.label,
          allowGuizhouStyle: false,
          themeId: 'academic-blue',
          matchedSignals: hits,
          reason: `识别为${rule.label}，但调用方显式要求学术蓝风格。`,
        };
      }
      return {
        domain: rule.domain,
        label: rule.label,
        allowGuizhouStyle: true,
        themeId: rule.themeId,
        matchedSignals: hits,
        reason: `识别为${rule.label}（特征：${hits.slice(0, 4).join('、')}），采用黔山暖阳宣纸实验台风格。`,
      };
    }
  }

  // 3. 运动学与力学：黔山山水暖阳风土
  const mechRule = DOMAIN_RULES.find((item) => item.domain === 'kinematics_mechanics');
  const mechHits = collectMatches(combined, mechRule.patterns);
  if (mechHits.length > 0) {
    if (forcePureStyle) {
      return {
        domain: mechRule.domain,
        label: mechRule.label,
        allowGuizhouStyle: false,
        themeId: 'academic-blue',
        matchedSignals: mechHits,
        reason: '识别为运动学与力学，但调用方显式要求纯净学术蓝风格。',
      };
    }
    return {
      domain: mechRule.domain,
      label: mechRule.label,
      allowGuizhouStyle: true,
      themeId: mechRule.themeId,
      matchedSignals: mechHits,
      reason: `识别为${mechRule.label}（特征：${mechHits.slice(0, 4).join('、')}），启用黔山山水暖阳风土范式（浮玉桥宣纸暖色调）。`,
    };
  }

  // 4. 通用兜底：非电磁学统一使用黔山暖阳宣纸实验台
  if (forcePureStyle) {
    return {
      domain: 'abstract_general',
      label: '通用抽象模型',
      allowGuizhouStyle: false,
      themeId: 'academic-blue',
      matchedSignals: [],
      reason: '未检测到特定学科特征，按调用方要求采用纯抽象学术蓝风格。',
    };
  }
  return {
    domain: 'abstract_general',
    label: '通用物理模型',
    allowGuizhouStyle: true,
    themeId: 'guizhou-warm',
    matchedSignals: [],
    reason: '非电磁学通用物理模型，默认采用黔山暖阳宣纸实验台风格。',
  };
}
