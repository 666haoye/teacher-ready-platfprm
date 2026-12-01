// <define:process.env>
var define_process_env_default = {};

// server/local_assets_registry.json
var local_assets_registry_default = {
  schemaVersion: "1.0",
  routingOrder: [
    "guizhou",
    "textbook"
  ],
  expectedCounts: {
    textbook: 45,
    guizhou: 20
  },
  models: [
    {
      id: "exp-01-ticker-vt",
      type: "textbook",
      name: "探究小车速度随时间变化的规律",
      htmlPath: "/experiments/exp_01_ticker_vt.html",
      keywords: [
        "打点计时器",
        "纸带测速",
        "速度随时间变化",
        "匀变速直线运动",
        "逐差法",
        "v-t图像",
        "vt图像",
        "加速度是图线斜率"
      ]
    },
    {
      id: "exp-02-avg-inst-speed",
      type: "textbook",
      name: "用纸带求平均速度与瞬时速度",
      htmlPath: "/experiments/exp_02_avg_inst_speed.html",
      keywords: [
        "平均速度",
        "瞬时速度",
        "极短时间",
        "极限思想",
        "割线逼近切线",
        "纸带求速度"
      ]
    },
    {
      id: "exp-03-free-fall",
      type: "textbook",
      name: "探究自由落体运动规律",
      htmlPath: "/experiments/exp_03_free_fall.html",
      keywords: [
        "自由落体",
        "下落规律",
        "自由落体加速度",
        "真空管",
        "不同质量小球",
        "初速度为零下落"
      ],
      excludeKeywords: [
        "单摆",
        "摆长",
        "等效重力加速度",
        "斜面",
        "平抛",
        "斜抛",
        "上抛",
        "圆周",
        "卫星",
        "拱桥",
        "拱形桥"
      ]
    },
    {
      id: "exp-04-hooke-law",
      type: "textbook",
      name: "探究弹簧弹力与形变量关系",
      htmlPath: "/experiments/exp_04_hooke_law.html",
      keywords: [
        "胡克定律",
        "弹簧弹力",
        "劲度系数",
        "弹性限度",
        "弹力与形变量",
        "f=kx"
      ]
    },
    {
      id: "exp-05-force-composition",
      type: "textbook",
      name: "探究互成角度的力的合成",
      htmlPath: "/experiments/exp_05_force_composition.html",
      keywords: [
        "力的合成",
        "平行四边形定则",
        "合力与分力",
        "互成角度",
        "等效替代",
        "矢量合成"
      ]
    },
    {
      id: "exp-06-newton-second",
      type: "textbook",
      name: "探究加速度与力、质量关系",
      htmlPath: "/experiments/exp_06_newton_second.html",
      keywords: [
        "牛顿第二定律",
        "加速度与力",
        "加速度与质量",
        "控制变量法",
        "平衡摩擦力",
        "a=f/m",
        "a-f图像"
      ]
    },
    {
      id: "exp-07-newton-third",
      type: "textbook",
      name: "探究作用力与反作用力",
      htmlPath: "/experiments/exp_07_newton_third.html",
      keywords: [
        "牛顿第三定律",
        "作用力与反作用力",
        "等大反向",
        "同时产生同时消失",
        "弹簧测力计互拉"
      ]
    },
    {
      id: "exp-08-projectile-motion",
      type: "textbook",
      name: "探究平抛运动特点",
      htmlPath: "/experiments/exp_08_projectile_motion.html",
      keywords: [
        "平抛运动",
        "平抛实验",
        "水平匀速",
        "竖直自由落体",
        "平抛竖落仪",
        "两分运动独立",
        "运动的合成与分解"
      ]
    },
    {
      id: "exp-09-centripetal-force",
      type: "textbook",
      name: "探究向心力大小表达式",
      htmlPath: "/experiments/exp_09_centripetal_force.html",
      keywords: [
        "向心力",
        "向心力公式",
        "向心加速度",
        "mv²/r",
        "mω²r",
        "手摇向心力演示器"
      ],
      excludeKeywords: [
        "带电粒子",
        "磁场",
        "洛伦兹力",
        "拱桥",
        "拱形桥",
        "凸形桥",
        "卫星",
        "天体",
        "双星"
      ]
    },
    {
      id: "exp-10-work-velocity",
      type: "textbook",
      name: "探究功与速度变化关系",
      htmlPath: "/experiments/exp_10_work_velocity.html",
      keywords: [
        "功与速度",
        "功和速度",
        "倍增法",
        "橡皮筋小车",
        "w-v图像",
        "w-v²",
        "合外力做功"
      ]
    },
    {
      id: "exp-11-mechanical-energy",
      type: "textbook",
      name: "验证机械能守恒定律",
      htmlPath: "/experiments/exp_11_mechanical_energy.html",
      keywords: [
        "机械能守恒",
        "验证机械能",
        "重锤纸带",
        "mgh=½mv²",
        "势能减少量",
        "动能增加量"
      ]
    },
    {
      id: "exp-12-momentum-conservation",
      type: "textbook",
      name: "验证动量守恒定律",
      htmlPath: "/experiments/exp_12_momentum_conservation.html",
      keywords: [
        "动量守恒",
        "碰撞实验",
        "斜槽轨道",
        "等高平抛",
        "动量矢量",
        "验证动量"
      ]
    },
    {
      id: "exp-13-pendulum-g",
      type: "textbook",
      name: "用单摆测重力加速度",
      htmlPath: "/experiments/exp_13_pendulum_g.html",
      keywords: [
        "单摆测重力加速度",
        "单摆测g",
        "累积法测周期",
        "t²-l图像",
        "光电门测周期",
        "用单摆测重力加速度"
      ],
      excludeKeywords: [
        "斜面",
        "等效重力加速度",
        "磁场",
        "电场",
        "摆车"
      ]
    },
    {
      id: "exp-14-pendulum-period",
      type: "textbook",
      name: "探究单摆周期与摆长关系",
      htmlPath: "/experiments/exp_14_pendulum_period.html",
      keywords: [
        "单摆周期与摆长",
        "单摆等时性",
        "周期与振幅",
        "周期与质量",
        "双单摆",
        "t²∝l"
      ],
      excludeKeywords: [
        "斜面",
        "等效重力加速度",
        "磁场",
        "电场"
      ]
    },
    {
      id: "exp-15-wave-interference",
      type: "textbook",
      name: "观察波的干涉与衍射",
      htmlPath: "/experiments/exp_15_wave_interference.html",
      keywords: [
        "波的干涉与衍射",
        "稳定干涉",
        "明显衍射",
        "波程差",
        "加强减弱条件",
        "发波水槽"
      ]
    },
    {
      id: "exp-16-refraction-pins",
      type: "textbook",
      name: "测定玻璃折射率",
      htmlPath: "/experiments/exp_16_refraction_pins.html",
      keywords: [
        "玻璃折射率",
        "插针法",
        "折射定律",
        "斯涅耳定律",
        "平行玻璃砖",
        "入射角折射角"
      ]
    },
    {
      id: "exp-17-total-reflection",
      type: "textbook",
      name: "探究全反射临界角",
      htmlPath: "/experiments/exp_17_total_reflection.html",
      keywords: [
        "全反射",
        "临界角",
        "半圆形玻璃砖",
        "光疏与光密",
        "sinc=1/n",
        "斯涅耳窗"
      ]
    },
    {
      id: "exp-18-double-slit",
      type: "textbook",
      name: "用双缝干涉测波长",
      htmlPath: "/experiments/exp_18_double_slit.html",
      keywords: [
        "双缝干涉测波长",
        "双缝测波长",
        "条纹间距",
        "滤光片双缝",
        "螺旋测微",
        "δx=lλ/d",
        "测量头目镜"
      ]
    },
    {
      id: "exp-19-light-polarization",
      type: "textbook",
      name: "观察光的偏振",
      htmlPath: "/experiments/exp_19_light_polarization.html",
      keywords: [
        "光的偏振",
        "偏振现象",
        "偏振片",
        "自然光",
        "线偏振光",
        "光是横波"
      ]
    },
    {
      id: "exp-20-lenz-law",
      type: "textbook",
      name: "探究感应电流方向（楞次定律）",
      htmlPath: "/experiments/exp_20_lenz_law.html",
      keywords: [
        "楞次定律",
        "感应电流方向",
        "来拒去留",
        "增反减同",
        "磁铁插入螺线管",
        "阻碍磁通量变化"
      ]
    },
    {
      id: "exp-21-em-induction",
      type: "textbook",
      name: "探究电磁感应产生条件",
      htmlPath: "/experiments/exp_21_em_induction.html",
      keywords: [
        "电磁感应产生条件",
        "磁通量变化",
        "切割磁感线",
        "闭合回路",
        "感应电流产生条件",
        "e=blv"
      ]
    },
    {
      id: "exp-22-ac-generator",
      type: "textbook",
      name: "观察交变电流的产生",
      htmlPath: "/experiments/exp_22_ac_generator.html",
      keywords: [
        "交变电流产生",
        "交流发电机",
        "中性面",
        "峰值与有效值",
        "正弦交变电流",
        "e=nbsω"
      ]
    },
    {
      id: "exp-23-metal-resistivity",
      type: "textbook",
      name: "测量金属电阻率",
      htmlPath: "/experiments/exp_23_metal_resistivity.html",
      keywords: [
        "金属电阻率",
        "伏安法测电阻",
        "螺旋测微器",
        "电阻定律",
        "ρ=rs/l",
        "测量电阻率"
      ]
    },
    {
      id: "exp-24-multimeter",
      type: "textbook",
      name: "练习使用多用电表",
      htmlPath: "/experiments/exp_24_multimeter.html",
      keywords: [
        "多用电表",
        "万用表",
        "欧姆表",
        "中值电阻",
        "欧姆调零",
        "换挡调零"
      ]
    },
    {
      id: "exp-25-transformer",
      type: "textbook",
      name: "探究变压器电压与匝数关系",
      htmlPath: "/experiments/exp_25_transformer.html",
      keywords: [
        "变压器",
        "匝数比",
        "理想变压器",
        "互感",
        "交流变压",
        "u1/u2=n1/n2"
      ]
    },
    {
      id: "exp-26-oil-film",
      type: "textbook",
      name: "用油膜法估测分子大小",
      htmlPath: "/experiments/exp_26_oil_film.html",
      keywords: [
        "油膜法",
        "分子大小",
        "油酸酒精",
        "单分子油膜",
        "数格子",
        "d=v/s"
      ]
    },
    {
      id: "exp-27-boyle-law",
      type: "textbook",
      name: "探究气体等温变化规律",
      htmlPath: "/experiments/exp_27_boyle_law.html",
      keywords: [
        "玻意耳定律",
        "等温变化",
        "pv=c",
        "p-1/v图像",
        "注射器气体",
        "气体等温"
      ]
    },
    {
      id: "exp-28-brownian-motion",
      type: "textbook",
      name: "观察布朗运动",
      htmlPath: "/experiments/exp_28_brownian_motion.html",
      keywords: [
        "布朗运动",
        "花粉微粒",
        "无规则热运动",
        "显微镜微粒",
        "微粒运动",
        "不是分子运动"
      ]
    },
    {
      id: "exp-29-photoelectric-effect",
      type: "textbook",
      name: "观察光电效应",
      htmlPath: "/experiments/exp_29_photoelectric_effect.html",
      keywords: [
        "光电效应",
        "截止频率",
        "遏止电压",
        "爱因斯坦方程",
        "光电子",
        "最大初动能"
      ]
    },
    {
      id: "exp-33-capacitor-rc",
      type: "textbook",
      name: "观察电容器的充、放电现象",
      htmlPath: "/experiments/exp_33_capacitor_rc.html",
      keywords: [
        "电容器充放电",
        "观察电容器",
        "充电电流",
        "放电电流",
        "时间常数",
        "rc电路",
        "i-t图像面积"
      ],
      excludeKeywords: [
        "lc振荡",
        "电磁振荡",
        "交流电",
        "容抗"
      ]
    },
    {
      id: "exp-30-satellite-orbit",
      type: "textbook",
      name: "卫星变轨与开普勒定律",
      htmlPath: "/experiments/exp_30_satellite_orbit.html",
      keywords: [
        "卫星变轨",
        "霍曼转移",
        "开普勒定律",
        "人造卫星",
        "近地点远地点",
        "万有引力与宇宙航行",
        "第一宇宙速度"
      ],
      excludeKeywords: [
        "双星",
        "拉格朗日",
        "黑洞",
        "同步卫星赤道平面外"
      ]
    },
    {
      id: "exp-31-coulomb-field",
      type: "textbook",
      name: "点电荷电场线与等势面",
      htmlPath: "/experiments/exp_31_coulomb_field.html",
      keywords: [
        "点电荷电场",
        "电场线",
        "等势面",
        "库仑定律",
        "等量异种电荷",
        "等量同种电荷",
        "电场叠加"
      ],
      excludeKeywords: [
        "平行板",
        "匀强电场",
        "示波管",
        "三点电荷平衡"
      ]
    },
    {
      id: "exp-32-charged-particle-e",
      type: "textbook",
      name: "带电粒子在匀强电场中的偏转",
      htmlPath: "/experiments/exp_32_charged_particle_e.html",
      keywords: [
        "带电粒子在匀强电场",
        "电场偏转",
        "示波管",
        "偏转电极",
        "平行板偏转",
        "类平抛偏转"
      ],
      excludeKeywords: [
        "交变电场",
        "等效重力场",
        "磁场",
        "复合场"
      ]
    },
    {
      id: "exp-34-emf-internal-r",
      type: "textbook",
      name: "测量电源的电动势和内阻",
      htmlPath: "/experiments/exp_34_emf_internal_r.html",
      keywords: [
        "测量电源的电动势和内阻",
        "测电动势和内阻",
        "闭合电路欧姆定律",
        "路端电压",
        "电源内阻",
        "u-i图像求电动势"
      ],
      excludeKeywords: [
        "多用电表",
        "金属电阻率",
        "电容器"
      ]
    },
    {
      id: "exp-35-ampere-force",
      type: "textbook",
      name: "探究影响通电导线受力的因素",
      htmlPath: "/experiments/exp_35_ampere_force.html",
      keywords: [
        "安培力",
        "通电导线受力",
        "通电导体棒",
        "蹄形磁铁",
        "左手定则",
        "bil"
      ],
      excludeKeywords: [
        "切割磁感线",
        "双杆",
        "斜面导轨",
        "感应电流"
      ]
    },
    {
      id: "exp-36-lorentz-motion",
      type: "textbook",
      name: "带电粒子在匀强磁场中的圆周运动",
      htmlPath: "/experiments/exp_36_lorentz_motion.html",
      keywords: [
        "洛伦兹力",
        "匀强磁场圆周运动",
        "带电粒子在匀强磁场",
        "质谱仪",
        "回旋半径",
        "比荷"
      ],
      excludeKeywords: [
        "非均匀磁场",
        "复杂漂移",
        "复合场",
        "电磁场",
        "斜抛",
        "导轨"
      ]
    },
    {
      id: "exp-37-sensor-control",
      type: "textbook",
      name: "利用传感器制作自动控制装置",
      htmlPath: "/experiments/exp_37_sensor_control.html",
      keywords: [
        "传感器",
        "光敏电阻",
        "热敏电阻",
        "光控路灯",
        "温控开关",
        "自动控制装置",
        "电磁继电器"
      ],
      excludeKeywords: [
        "力传感器",
        "霍尔传感器",
        "超声波"
      ]
    },
    {
      id: "exp-38-thermodynamics-first-law",
      type: "textbook",
      name: "热力学第一定律与气体 P-V 循环",
      htmlPath: "/experiments/exp_38_thermodynamics_first_law.html",
      keywords: [
        "热力学第一定律",
        "p-v图",
        "pv图循环",
        "气体做功",
        "内能变化",
        "等压膨胀",
        "等容升温"
      ],
      excludeKeywords: [
        "绝热气缸中活塞缓慢压缩",
        "求压强与内能变化",
        "油膜法",
        "布朗运动",
        "玻意耳"
      ]
    },
    {
      id: "exp-39-nuclear-decay",
      type: "textbook",
      name: "放射性衰变与半衰期",
      htmlPath: "/experiments/exp_39_nuclear_decay.html",
      keywords: [
        "放射性衰变",
        "半衰期",
        "α射线",
        "β射线",
        "γ射线",
        "原子核衰变",
        "核素衰变"
      ],
      excludeKeywords: [
        "核裂变",
        "核聚变",
        "质量亏损",
        "光电效应",
        "氢原子能级"
      ]
    },
    {
      id: "gz-01-bridge-chase",
      type: "guizhou",
      name: "花江大桥上的追及相遇",
      htmlPath: "/experiments/gz_01_bridge_chase.html",
      sceneKeywords: [
        "花江大桥",
        "花江峡谷",
        "桥上追及",
        "两车追及",
        "长直桥面"
      ],
      keywords: [
        "追及相遇",
        "相对运动",
        "恰好不相撞",
        "v-t图像",
        "同速时刻"
      ]
    },
    {
      id: "gz-02-diaojiaolou-balance",
      type: "guizhou",
      name: "吊脚楼斜撑上的动态平衡",
      htmlPath: "/experiments/gz_02_diaojiaolou_balance.html",
      sceneKeywords: [
        "吊脚楼",
        "木楼斜撑",
        "檐下斜撑",
        "动态平衡"
      ],
      keywords: [
        "共点力平衡",
        "三力平衡",
        "矢量三角形",
        "正交分解"
      ]
    },
    {
      id: "gz-03-terrace-slider",
      type: "guizhou",
      name: "梯田斜坡上的滑块",
      htmlPath: "/experiments/gz_03_terrace_slider.html",
      sceneKeywords: [
        "梯田",
        "田埂",
        "山坡滑块",
        "斜坡滑块"
      ],
      keywords: [
        "斜面受力",
        "静摩擦",
        "滑动摩擦",
        "临界角",
        "tanθ=μ"
      ]
    },
    {
      id: "gz-04-mushroom-block",
      type: "guizhou",
      name: "梵净山蘑菇石上的板块模型",
      htmlPath: "/experiments/gz_04_mushroom_block.html",
      sceneKeywords: [
        "梵净山",
        "蘑菇石",
        "叠石板块"
      ],
      keywords: [
        "板块模型",
        "滑块木板",
        "摩擦力突变",
        "相对滑动",
        "共速临界"
      ]
    },
    {
      id: "gz-05-incline-belt",
      type: "guizhou",
      name: "筑城广场上的倾斜传送带",
      htmlPath: "/experiments/gz_05_incline_belt.html",
      sceneKeywords: [
        "筑城广场",
        "贵阳筑城广场",
        "倾斜传送带"
      ],
      keywords: [
        "传送带模型",
        "滑动摩擦力方向",
        "共速临界",
        "物块相对带面"
      ]
    },
    {
      id: "gz-06-huangguoshu-projectile",
      type: "guizhou",
      name: "黄果树瀑布上的平抛与斜抛",
      htmlPath: "/experiments/gz_06_huangguoshu_projectile.html",
      sceneKeywords: [
        "黄果树",
        "黄果树瀑布",
        "瀑布",
        "崖口水流",
        "瀑布边缘"
      ],
      keywords: [
        "平抛运动",
        "斜抛运动",
        "射程",
        "初速度与高度",
        "运动的合成与分解",
        "水滴轨迹"
      ]
    },
    {
      id: "gz-07-wuyang-boat",
      type: "guizhou",
      name: "镇远舞阳河上的小船渡河",
      htmlPath: "/experiments/gz_07_wuyang_boat.html",
      sceneKeywords: [
        "舞阳河",
        "镇远",
        "小船渡河",
        "渡河问题"
      ],
      keywords: [
        "最短时间渡河",
        "最短位移渡河",
        "船头方向",
        "水速船速",
        "分运动独立"
      ]
    },
    {
      id: "gz-08-dong-waterwheel",
      type: "guizhou",
      name: "侗寨水车上的圆周运动",
      htmlPath: "/experiments/gz_08_dong_waterwheel.html",
      sceneKeywords: [
        "侗寨",
        "水车",
        "风雨桥",
        "溪流水车"
      ],
      keywords: [
        "圆周运动",
        "线速度",
        "角速度",
        "向心加速度",
        "周期与转速"
      ]
    },
    {
      id: "gz-09-fuyu-bridge",
      type: "guizhou",
      name: "浮玉桥上的失重实验",
      htmlPath: "/experiments/gz_09_fuyu_bridge.html",
      sceneKeywords: [
        "甲秀楼",
        "浮玉桥",
        "拱桥",
        "拱形桥",
        "过拱桥",
        "凸形桥",
        "凸桥",
        "桥顶"
      ],
      keywords: [
        "小车过桥",
        "汽车过桥",
        "桥顶失重",
        "对桥面的压力",
        "超重与失重",
        "支持力",
        "临界飞离速度",
        "n=mg−mv²/r"
      ]
    },
    {
      id: "gz-10-chishui-energy",
      type: "guizhou",
      name: "赤水丹霞瀑布的机械能守恒",
      htmlPath: "/experiments/gz_10_chishui_energy.html",
      sceneKeywords: [
        "赤水",
        "丹霞",
        "丹霞瀑布",
        "瀑布",
        "十丈洞"
      ],
      keywords: [
        "机械能守恒",
        "动能与重力势能",
        "参考平面",
        "守恒条件",
        "瀑布落差"
      ],
      styleProfile: {
        batikColors: [
          {
            name: "靛蓝",
            hex: "#264B8C"
          },
          {
            name: "丹霞赭",
            hex: "#A84F39"
          },
          {
            name: "蜡白",
            hex: "#F2ECE7"
          }
        ],
        pattern: "靛蓝冰纹与丹霞赭色点缀"
      }
    },
    {
      id: "gz-11-rocket-recoil",
      type: "guizhou",
      name: "文昌长征火箭的反冲与动量守恒",
      htmlPath: "/experiments/gz_11_rocket_recoil.html",
      sceneKeywords: [
        "长征火箭",
        "火箭发射",
        "文昌发射",
        "喷气反冲"
      ],
      keywords: [
        "反冲运动",
        "火箭原理",
        "动量守恒",
        "燃气下喷",
        "系统总动量"
      ]
    },
    {
      id: "gz-12-cunchao-momentum",
      type: "guizhou",
      name: "村超绿茵场上的动量与抛体",
      htmlPath: "/experiments/gz_12_cunchao_momentum.html",
      sceneKeywords: [
        "村超",
        "贵州村超",
        "绿茵场",
        "足球场"
      ],
      keywords: [
        "足球碰撞",
        "动量传递",
        "抛体运动",
        "能量转化",
        "踢球瞬间"
      ]
    },
    {
      id: "gz-13-boat-person",
      type: "guizhou",
      name: "黔地湖畔的人船模型",
      htmlPath: "/experiments/gz_13_boat_person.html",
      sceneKeywords: [
        "人船模型",
        "湖边游客",
        "人与船",
        "船上迈步"
      ],
      keywords: [
        "平均动量守恒",
        "位移与质量成反比",
        "水平方向动量",
        "船向后退"
      ]
    },
    {
      id: "gz-14-silver-pendulum",
      type: "guizhou",
      name: "苗寨银饰上的单摆周期",
      htmlPath: "/experiments/gz_14_silver_pendulum.html",
      sceneKeywords: [
        "苗寨",
        "银饰",
        "银球",
        "花丝银",
        "银摆"
      ],
      keywords: [
        "单摆周期",
        "等效摆长",
        "周期与质量无关",
        "t²-l图像",
        "测重力加速度"
      ],
      styleProfile: {
        silverMaterial: {
          name: "苗银花丝",
          baseColor: "#DCE0DF",
          highlightColor: "#F8F4EA",
          shadowColor: "#556579",
          metalness: 0.92,
          roughness: 0.22,
          accentColor: "#BC853E"
        }
      }
    },
    {
      id: "gz-15-shm-xt",
      type: "textbook",
      name: "简谐运动与 x-t 图像",
      htmlPath: "/experiments/gz_15_shm_xt.html",
      keywords: [
        "简谐运动",
        "弹簧振子",
        "x-t图像",
        "xt图像",
        "位移时间图像",
        "振幅周期频率",
        "回复力"
      ]
    },
    {
      id: "gz-16-resonance",
      type: "textbook",
      name: "受迫振动与共振曲线",
      htmlPath: "/experiments/gz_16_resonance.html",
      keywords: [
        "受迫振动",
        "共振曲线",
        "共振条件",
        "驱动摆",
        "固有频率",
        "f驱=f固",
        "振幅频率曲线",
        "从动摆"
      ]
    },
    {
      id: "gz-17-wanfenglin-wave",
      type: "guizhou",
      name: "兴义万峰林里的机械波",
      htmlPath: "/experiments/gz_17_wanfenglin_wave.html",
      sceneKeywords: [
        "万峰林",
        "兴义",
        "山脊波动"
      ],
      keywords: [
        "机械波",
        "横波与纵波",
        "波速波长频率",
        "质点不随波迁移"
      ]
    },
    {
      id: "gz-18-water-interference",
      type: "textbook",
      name: "水波的干涉与衍射",
      htmlPath: "/experiments/gz_18_water_interference.html",
      keywords: [
        "水波槽",
        "水波干涉",
        "水波衍射",
        "相干水波",
        "水波的干涉与衍射"
      ]
    },
    {
      id: "gz-19-lusheng-standing",
      type: "guizhou",
      name: "芦笙管里的空气柱驻波",
      htmlPath: "/experiments/gz_19_lusheng_standing.html",
      sceneKeywords: [
        "芦笙",
        "侗族芦笙",
        "空气柱驻波",
        "笙管"
      ],
      keywords: [
        "驻波",
        "波节波腹",
        "空气柱共振",
        "音调与管长"
      ]
    },
    {
      id: "gz-20-doppler-train",
      type: "guizhou",
      name: "复兴号高铁鸣笛的多普勒效应",
      htmlPath: "/experiments/gz_20_doppler_train.html",
      sceneKeywords: [
        "复兴号",
        "高铁鸣笛",
        "贵阳北站",
        "站台多普勒"
      ],
      keywords: [
        "多普勒效应",
        "接收频率",
        "相对运动",
        "波源频率不变",
        "音调变化"
      ]
    },
    {
      id: "gz-21-xiaoqikong-reflection",
      type: "guizhou",
      name: "小七孔碧潭的光全反射",
      htmlPath: "/experiments/gz_21_xiaoqikong_reflection.html",
      sceneKeywords: [
        "小七孔",
        "荔波",
        "碧潭",
        "水下光源"
      ],
      keywords: [
        "全反射",
        "临界角",
        "光疏光密",
        "水到空气",
        "折射定律"
      ],
      styleProfile: {
        batikColors: [
          {
            name: "潭青",
            hex: "#185D52"
          },
          {
            name: "靛蓝",
            hex: "#264B8C"
          },
          {
            name: "蜡白",
            hex: "#FCFEFD"
          }
        ],
        pattern: "潭青与靛蓝双色冰纹"
      }
    },
    {
      id: "gz-22-double-slit-3d",
      type: "textbook",
      name: "光的双缝干涉（3D 光程差探测）",
      htmlPath: "/experiments/gz_22_double_slit_3d.html",
      keywords: [
        "3d光程差",
        "光程差探测",
        "金色探测线",
        "三维双缝",
        "3d双缝干涉"
      ]
    },
    {
      id: "gz-23-double-slit-2d",
      type: "textbook",
      name: "光的双缝干涉（2D 光程差探测）",
      htmlPath: "/experiments/gz_23_double_slit_2d.html",
      keywords: [
        "2d光程差",
        "纸面双缝",
        "二维双缝",
        "平面探测线",
        "2d双缝干涉"
      ]
    },
    {
      id: "gz-24-polarization",
      type: "textbook",
      name: "光的偏振与马吕斯定律",
      htmlPath: "/experiments/gz_24_polarization.html",
      keywords: [
        "马吕斯定律",
        "正交消光",
        "45°中间偏振片",
        "插入中间偏振片",
        "偏振片变亮",
        "起偏器检偏器",
        "光强平方衰减"
      ]
    },
    {
      id: "gz-25-wujiang-ac",
      type: "guizhou",
      name: "乌江电站里的交变电流",
      htmlPath: "/experiments/gz_25_wujiang_ac.html",
      sceneKeywords: [
        "乌江",
        "乌江电站",
        "西电东送",
        "梯级水电站"
      ],
      keywords: [
        "正弦交变电流",
        "峰值有效值",
        "中性面",
        "交流发电机",
        "e=nbsω"
      ]
    },
    {
      id: "gz-26-fast-focus",
      type: "guizhou",
      name: "FAST 天眼上的波的会聚",
      htmlPath: "/experiments/gz_26_fast_focus.html",
      sceneKeywords: [
        "fast",
        "天眼",
        "大窝凼",
        "平塘",
        "射电望远镜",
        "抛物面反射"
      ],
      keywords: [
        "波的反射",
        "波会聚",
        "焦点",
        "口径增益",
        "电磁波应用"
      ]
    }
  ]
};

// server/domainGate.js
var DOMAIN_RULES = [
  {
    domain: "electromagnetism",
    label: "电磁学",
    allowGuizhouStyle: false,
    themeId: "academic-blue",
    patterns: [
      /电场|磁场|电磁|磁感应|磁通量|磁感线|洛伦兹力|安培力|库仑力|静电力/u,
      /带电粒子|带电小球|电荷|质子|电子|离子|α粒子|比荷|点电荷|试探电荷/u,
      /楞次定律|法拉第|感应电动势|感应电流|切割磁感线|导体棒|金属棒|金属框|线框|螺线管|线圈/u,
      /电路|电阻|电容|电容器|电感|电感器|电源|电动势|内阻|欧姆定律|伏安|电表|多用电表|闭合电路/u,
      /交变电流|交流电|交流发电|中性面|变压器|匝数比|远距离输电/u,
      /霍尔效应|质谱仪|回旋加速器|速度选择器|偏转电场|加速电场|示波管|电磁炮/u
    ]
  },
  {
    domain: "thermodynamics",
    label: "热力学与分子动理论",
    allowGuizhouStyle: true,
    themeId: "guizhou-warm",
    patterns: [
      /热力学|理想气体|等温|等压|等容|绝热|玻意耳|查理定律|盖-?吕萨克|克拉珀龙/u,
      /气缸|汽缸|活塞|密闭气体|封闭气体|气体压强|水银柱|u形管/u,
      /内能|热量|吸热|放热|热传递|分子动理论|分子势能|分子动能|布朗运动|油膜法|阿伏伽德罗/u,
      /热机|卡诺|熵增|比热容|物态变化|饱和汽/u
    ]
  },
  {
    domain: "optics_modern",
    label: "光学与近代物理",
    allowGuizhouStyle: true,
    themeId: "guizhou-warm",
    patterns: [
      /折射率|折射定律|全反射|临界角|玻璃砖|三棱镜|凸透镜|凹透镜|光路|光线|入射角|折射角/u,
      /双缝干涉|单缝衍射|薄膜干涉|偏振|马吕斯|光程差|条纹间距|波长|光屏/u,
      /光电效应|截止频率|遏止电压|逸出功|光子|德布罗意|氢原子|能级|跃迁|玻尔/u,
      /原子核|核反应|核裂变|核聚变|衰变|半衰期|质量亏损|结合能/u
    ]
  },
  {
    domain: "kinematics_mechanics",
    label: "运动学与力学",
    allowGuizhouStyle: true,
    themeId: "guizhou-craft",
    patterns: [
      /匀速|匀加速|匀减速|自由落体|竖直上抛|平抛|斜抛|抛体|直线运动|曲线运动|追及|相遇|刹车|小船渡河/u,
      /斜面|滑块|木块|物块|长木板|板块|传送带|小车|汽车|火车|弹簧|轻杆|轻绳|细线|滑轮|连接体/u,
      /圆周运动|拱桥|拱形桥|凸形桥|凹形桥|竖直圆|过山车|离心|向心力|向心加速度|圆锥摆|单摆|复摆|简谐/u,
      /牛顿|受力|重力|弹力|支持力|摩擦力|静摩擦|滑动摩擦|动摩擦|拉力|推力|合外力|平衡|超重|失重/u,
      /功与功率|动能定理|机械能|势能|动量|冲量|碰撞|完全弹性|完全非弹性|反冲|人船模型|爆炸/u,
      /万有引力|天体|卫星|变轨|双星|第一宇宙速度|开普勒|机械波|纵波|横波|驻波|多普勒/u
    ]
  }
];
function collectMatches(text, patterns) {
  const hits = [];
  for (const re of patterns) {
    const match = text.match(re);
    if (match?.[0]) hits.push(match[0]);
  }
  return [...new Set(hits)];
}
function classifyPhysicsDomain(questionText, { extraText = "", forcePureStyle = false } = {}) {
  const combined = `${String(questionText ?? "")}
${String(extraText ?? "")}`.trim();
  if (!combined) {
    if (forcePureStyle) {
      return {
        domain: "abstract_general",
        label: "纯抽象物理模型",
        allowGuizhouStyle: false,
        themeId: "academic-blue",
        matchedSignals: [],
        reason: "题目文本为空且调用方显式要求学术蓝风格。"
      };
    }
    return {
      domain: "abstract_general",
      label: "通用物理模型",
      allowGuizhouStyle: true,
      themeId: "guizhou-warm",
      matchedSignals: [],
      reason: "题目文本为空，默认采用黔山暖阳宣纸实验台风格。"
    };
  }
  const emRule = DOMAIN_RULES.find((item) => item.domain === "electromagnetism");
  const emHits = collectMatches(combined, emRule.patterns);
  if (emHits.length > 0) {
    return {
      domain: emRule.domain,
      label: emRule.label,
      allowGuizhouStyle: false,
      themeId: emRule.themeId,
      matchedSignals: emHits,
      reason: `识别为${emRule.label}（特征：${emHits.slice(0, 4).join("、")}），保持高对比纯抽象学术蓝实验室风格。`
    };
  }
  for (const rule of DOMAIN_RULES) {
    if (rule.domain !== "thermodynamics" && rule.domain !== "optics_modern") continue;
    const hits = collectMatches(combined, rule.patterns);
    if (hits.length > 0) {
      if (forcePureStyle) {
        return {
          domain: rule.domain,
          label: rule.label,
          allowGuizhouStyle: false,
          themeId: "academic-blue",
          matchedSignals: hits,
          reason: `识别为${rule.label}，但调用方显式要求学术蓝风格。`
        };
      }
      return {
        domain: rule.domain,
        label: rule.label,
        allowGuizhouStyle: true,
        themeId: rule.themeId,
        matchedSignals: hits,
        reason: `识别为${rule.label}（特征：${hits.slice(0, 4).join("、")}），采用黔山暖阳宣纸实验台风格。`
      };
    }
  }
  const mechRule = DOMAIN_RULES.find((item) => item.domain === "kinematics_mechanics");
  const mechHits = collectMatches(combined, mechRule.patterns);
  if (mechHits.length > 0) {
    if (forcePureStyle) {
      return {
        domain: mechRule.domain,
        label: mechRule.label,
        allowGuizhouStyle: false,
        themeId: "academic-blue",
        matchedSignals: mechHits,
        reason: "识别为运动学与力学，但调用方显式要求纯净学术蓝风格。"
      };
    }
    return {
      domain: mechRule.domain,
      label: mechRule.label,
      allowGuizhouStyle: true,
      themeId: mechRule.themeId,
      matchedSignals: mechHits,
      reason: `识别为${mechRule.label}（特征：${mechHits.slice(0, 4).join("、")}），启用黔山山水暖阳风土范式（浮玉桥宣纸暖色调）。`
    };
  }
  if (forcePureStyle) {
    return {
      domain: "abstract_general",
      label: "通用抽象模型",
      allowGuizhouStyle: false,
      themeId: "academic-blue",
      matchedSignals: [],
      reason: "未检测到特定学科特征，按调用方要求采用纯抽象学术蓝风格。"
    };
  }
  return {
    domain: "abstract_general",
    label: "通用物理模型",
    allowGuizhouStyle: true,
    themeId: "guizhou-warm",
    matchedSignals: [],
    reason: "非电磁学通用物理模型，默认采用黔山暖阳宣纸实验台风格。"
  };
}

// server/localAssets.js
var ASSET_TYPES = ["guizhou", "textbook"];
var STYLE_MARKER = "[贵州风格约束]";
var normalize = (value) => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
var unique = (values) => [...new Set(values)];
function validateTerms(model, field, required = false) {
  const terms = model[field] ?? [];
  if (!Array.isArray(terms) || terms.some((term) => typeof term !== "string" || !term.trim())) {
    throw new Error(`${model.id} 的 ${field} 必须是非空字符串数组`);
  }
  if (required && terms.length === 0) throw new Error(`${model.id} 缺少 ${field}`);
  const normalized = terms.map(normalize);
  if (normalized.some((term) => term.length < 2)) throw new Error(`${model.id} 的 ${field} 含有过短关键词`);
  return unique(terms);
}
function addTerms(index, term, model) {
  const key = normalize(term);
  if (!index.has(key)) index.set(key, /* @__PURE__ */ new Set());
  index.get(key).add(model);
}
function createLocalAssetIndex(registry) {
  if (!registry || !Array.isArray(registry.models)) throw new Error("资产清单格式无效");
  if (JSON.stringify(registry.routingOrder) !== JSON.stringify(ASSET_TYPES)) {
    throw new Error(`路由顺序必须是 ${ASSET_TYPES.join(" → ")}`);
  }
  const byType = { guizhou: [], textbook: [] };
  const byId = /* @__PURE__ */ new Map();
  const htmlPaths = /* @__PURE__ */ new Set();
  const keywordIndex = { guizhou: /* @__PURE__ */ new Map(), textbook: /* @__PURE__ */ new Map() };
  const sceneKeywordIndex = /* @__PURE__ */ new Map();
  for (const model of registry.models) {
    if (!ASSET_TYPES.includes(model.type)) throw new Error(`${model.id} 的 type 无效`);
    if (!model.id || !model.name || typeof model.htmlPath !== "string") throw new Error("资产条目缺少 id、name 或 htmlPath");
    if (!/^\/experiments\/[a-z0-9_-]+\.html$/i.test(model.htmlPath)) throw new Error(`${model.id} 的 htmlPath 无效`);
    if (byId.has(model.id)) throw new Error(`重复模型 ID：${model.id}`);
    if (htmlPaths.has(model.htmlPath)) throw new Error(`重复模型路径：${model.htmlPath}`);
    const entry = {
      ...model,
      keywords: validateTerms(model, "keywords", true),
      sceneKeywords: validateTerms(model, "sceneKeywords", model.type === "guizhou"),
      excludeKeywords: validateTerms(model, "excludeKeywords", false)
    };
    byId.set(entry.id, entry);
    htmlPaths.add(entry.htmlPath);
    byType[entry.type].push(entry);
    for (const term of entry.keywords) addTerms(keywordIndex[entry.type], term, entry);
    if (entry.type === "guizhou") {
      for (const term of entry.sceneKeywords) addTerms(sceneKeywordIndex, term, entry);
    }
  }
  let expectedTotal = 0;
  let hasAllExpected = true;
  for (const type of ASSET_TYPES) {
    const expected = registry.expectedCounts?.[type];
    if (expected === void 0) {
      hasAllExpected = false;
      continue;
    }
    if (!Number.isInteger(expected) || expected < 0) {
      throw new Error(`expectedCounts.${type} 必须是非负整数，实际为 ${expected}`);
    }
    if (byType[type].length !== expected) {
      throw new Error(`${type} 模型数量应为 ${expected}，实际为 ${byType[type].length}`);
    }
    expectedTotal += expected;
  }
  if (hasAllExpected && registry.models.length !== expectedTotal) {
    throw new Error(`本地资产总数应为 ${expectedTotal}，实际为 ${registry.models.length}`);
  }
  const styleProfiles = byType.guizhou.filter((model) => model.styleProfile && (model.styleProfile.batikColors || model.styleProfile.silverMaterial)).map((model) => ({ sourceModelId: model.id, sourceModelName: model.name, ...model.styleProfile }));
  if (styleProfiles.length === 0) throw new Error("贵州特色库缺少蜡染或银饰风格参数");
  return {
    registry,
    byType,
    byId,
    keywordIndex,
    sceneKeywordIndex,
    styleProfiles,
    counts: { total: registry.models.length, textbook: byType.textbook.length, guizhou: byType.guizhou.length }
  };
}
async function loadLocalAssetIndex() {
  return createLocalAssetIndex(local_assets_registry_default);
}
function hitTerms(text, index) {
  const terms = [];
  for (const [normalizedTerm, models] of index) {
    if (models.size > 0 && text.includes(normalizedTerm)) terms.push(normalizedTerm);
  }
  return unique(terms);
}
function scoreTerms(terms) {
  return terms.reduce((score, term) => score + Math.min(term.length, 12), 0);
}
function publicModel(model) {
  return { id: model.id, type: model.type, name: model.name, htmlPath: model.htmlPath };
}
function isExcludedByTerms(normalizedText, model) {
  if (!Array.isArray(model.excludeKeywords) || model.excludeKeywords.length === 0) return false;
  return model.excludeKeywords.some((term) => {
    const key = normalize(term);
    return key && normalizedText.includes(key);
  });
}
function matchBranch(questionText, index, type) {
  const text = normalize(questionText);
  if (!text) return null;
  const sceneTerms = type === "guizhou" ? hitTerms(text, index.sceneKeywordIndex) : [];
  if (type === "guizhou" && sceneTerms.length === 0) return null;
  const candidates = /* @__PURE__ */ new Set();
  for (const term of sceneTerms) {
    for (const model of index.sceneKeywordIndex.get(term)) candidates.add(model);
  }
  for (const term of hitTerms(text, index.keywordIndex[type])) {
    for (const model of index.keywordIndex[type].get(term)) candidates.add(model);
  }
  let best = null;
  for (const model of candidates) {
    if (isExcludedByTerms(text, model)) continue;
    const keywordTerms = model.keywords.map(normalize).filter((term) => text.includes(term));
    const modelSceneTerms = type === "guizhou" ? model.sceneKeywords.map(normalize).filter((term) => text.includes(term)) : [];
    if (type === "guizhou" && modelSceneTerms.length === 0) continue;
    if (type === "textbook" && keywordTerms.length === 0) continue;
    const name = normalize(model.name);
    const exactNameBonus = name && text.includes(name) ? 30 : 0;
    const score = scoreTerms(keywordTerms) + scoreTerms(modelSceneTerms) * 3 + exactNameBonus;
    const matchedTerms = unique([...modelSceneTerms, ...keywordTerms]);
    if (!best || score > best.score || score === best.score && model.id.localeCompare(best.model.id) < 0) {
      best = { model, score, matchedTerms };
    }
  }
  return best;
}
function buildGuizhouStylePrompt(index) {
  const styles = JSON.stringify(index.styleProfiles);
  return `${STYLE_MARKER} 以下参数提取自本地贵州特色模型库（仅用于运动学与力学题）。生成本次长尾题演示时，可在背景、构件或轨迹中克制运用蜡染靛蓝、丹霞赭、潭青或苗银材质，遵循“实景引入→物理抽象→定量验证”教学范式；绝不得为了风格改变题目中的物体、物理规律、数值和运动阶段，不堆砌地标。
贵州风格参数：${styles}`;
}
function routeQuestion(questionText, index) {
  for (const type of index.registry.routingOrder) {
    const match = matchBranch(questionText, index, type);
    if (match) {
      return {
        kind: "local",
        branch: type,
        model: publicModel(match.model),
        score: match.score,
        matchedTerms: match.matchedTerms,
        domainInfo: null,
        styleContext: null
      };
    }
  }
  const domainInfo = classifyPhysicsDomain(questionText);
  return {
    kind: "generate",
    branch: "long_tail",
    model: null,
    score: 0,
    matchedTerms: [],
    domainInfo,
    styleContext: domainInfo.allowGuizhouStyle ? buildGuizhouStylePrompt(index) : null
  };
}

// server/aiGateway.js
var DEFAULT_QWEN_BASE = "https://dashscope.aliyuncs.com/compatible-mode/v1";
var DEFAULT_DEEPSEEK_BASE = "https://api.deepseek.com";
var DEFAULT_TIMEOUTS = {
  vision: 6e4,
  planner: 1e5,
  coder: 18e4,
  coderFallback: 15e4
};
var JOB_STREAM_IDLE_MS = 3e4;
var JOB_FALLBACK_RESERVE_MS = 35e3;
var JOB_RESULT_RESERVE_MS = 5e3;
function resolveStreamIdleMs(env, deadlineAt, explicit) {
  if (explicit != null) return explicit;
  if (!deadlineAt) return 0;
  const configured = Number(env.JOB_STREAM_IDLE_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : JOB_STREAM_IDLE_MS;
}
var GatewayError = class extends Error {
  constructor(message, {
    code = "GATEWAY_ERROR",
    status = 0,
    provider = "unknown",
    model = "",
    retryable = false,
    retryAfter = null,
    detail = ""
  } = {}) {
    super(message);
    this.name = "GatewayError";
    this.code = code;
    this.status = status;
    this.provider = provider;
    this.model = model;
    this.retryable = retryable;
    this.retryAfter = retryAfter;
    this.detail = detail;
  }
};
function resolveProviderConfig(env = define_process_env_default) {
  const qwenKey = env.QWEN_API_KEY || env.DASHSCOPE_API_KEY || "";
  const qwenBase = (env.QWEN_BASE_URL || DEFAULT_QWEN_BASE).replace(/\/+$/, "");
  const deepseekKey = env.DEEPSEEK_API_KEY || "";
  const deepseekBase = (env.DEEPSEEK_BASE_URL || DEFAULT_DEEPSEEK_BASE).replace(/\/+$/, "");
  const flashModel = env.QWEN_MODEL_ID || "qwen3.8-flash";
  const plannerEffort = ["low", "high", "xhigh"].includes(env.QWEN_PLANNER_REASONING_EFFORT) ? env.QWEN_PLANNER_REASONING_EFFORT : "high";
  const coderEffort = ["low", "high"].includes(env.DEEPSEEK_REASONING_EFFORT) ? env.DEEPSEEK_REASONING_EFFORT : "low";
  return {
    qwen: {
      key: qwenKey,
      base: qwenBase,
      visionModel: env.QWEN_VISION_MODEL_ID || flashModel,
      plannerModel: env.QWEN_PLANNER_MODEL_ID || flashModel,
      premiumPlannerModel: env.QWEN_PREMIUM_PLANNER_MODEL_ID || "qwen4-max",
      plannerEffort,
      fallbackCoderModel: env.CODER_FALLBACK_MODEL_ID || flashModel
    },
    deepseek: {
      key: deepseekKey,
      base: deepseekBase,
      coderModel: env.DEEPSEEK_MODEL_ID || "deepseek-flash",
      coderEffort
    }
  };
}
function createTimedSignal(timeoutMs, externalSignal, streamIdleMs) {
  const controller = new AbortController();
  let timedOut = false;
  let streamStalled = false;
  let idleTimer;
  const onAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else externalSignal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = timeoutMs > 0 ? setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`上游请求超过 ${Math.round(timeoutMs / 1e3)} 秒未返回`));
  }, timeoutMs) : null;
  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    isStreamStalled: () => streamStalled,
    markStreamProgress() {
      if (!(streamIdleMs > 0) || controller.signal.aborted) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        streamStalled = true;
        controller.abort(new Error("上游流式响应长时间无输出"));
      }, streamIdleMs);
    },
    cleanup: () => {
      if (timer) clearTimeout(timer);
      clearTimeout(idleTimer);
      if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
    }
  };
}
function extractErrorDetail(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    const msg = parsed?.error?.message || parsed?.message || parsed?.error || "";
    return String(msg || rawText).slice(0, 400);
  } catch {
    return String(rawText || "").slice(0, 400);
  }
}
function isRetryableStatus(status) {
  return status === 408 || status === 429 || status >= 500 && status <= 599;
}
async function consumeChatStream(response, { onReasoningDelta, onContentDelta } = {}) {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    const json3 = JSON.parse(text);
    const choice = json3?.choices?.[0];
    return {
      content: String(choice?.message?.content ?? ""),
      reasoning: String(choice?.message?.reasoning_content ?? ""),
      model: json3?.model ?? null,
      id: json3?.id ?? null,
      usage: json3?.usage ?? null,
      finishReason: choice?.finish_reason ?? null
    };
  }
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let content = "";
  let reasoning = "";
  let model = null;
  let id = null;
  let usage = null;
  let finishReason = null;
  const processLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return;
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    if (chunk.id && !id) id = chunk.id;
    if (chunk.model && !model) model = chunk.model;
    if (chunk.usage) usage = chunk.usage;
    const choice = chunk.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || choice.message || {};
    if (typeof delta.reasoning_content === "string" && delta.reasoning_content) {
      reasoning += delta.reasoning_content;
      onReasoningDelta?.(delta.reasoning_content, reasoning.length);
    }
    if (typeof delta.content === "string" && delta.content) {
      content += delta.content;
      onContentDelta?.(delta.content, content.length);
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex;
    while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      processLine(line);
    }
  }
  if (buffer.trim()) processLine(buffer);
  return { content, reasoning, model, id, usage, finishReason };
}
async function callOpenAiCompatible({
  provider,
  baseUrl,
  apiKey,
  payload,
  timeoutMs,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta
}) {
  if (!apiKey) {
    throw new GatewayError(`缺少 ${provider} API 密钥`, {
      code: "MISSING_API_KEY",
      status: 401,
      provider,
      model: payload.model,
      retryable: false
    });
  }
  const startedAt = performance.now();
  const timed = createTimedSignal(timeoutMs, signal, streamIdleMs);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: timed.signal
    });
    if (!response.ok) {
      const rawError = await response.text().catch(() => "");
      const detail = extractErrorDetail(rawError);
      throw new GatewayError(
        `${provider}(${payload.model}) 返回 HTTP ${response.status}${detail ? `：${detail}` : ""}`,
        {
          code: response.status === 401 ? "AUTH_ERROR" : response.status === 429 ? "RATE_LIMIT" : "UPSTREAM_HTTP",
          status: response.status,
          provider,
          model: payload.model,
          retryable: isRetryableStatus(response.status),
          retryAfter: response.headers.get("retry-after"),
          detail
        }
      );
    }
    const contentType = response.headers.get("content-type") || "";
    if (payload.stream && contentType.includes("text/event-stream")) {
      timed.markStreamProgress();
      const streamed = await consumeChatStream(response, {
        onReasoningDelta(delta, length) {
          timed.markStreamProgress();
          onReasoningDelta?.(delta, length);
        },
        onContentDelta(delta, length) {
          timed.markStreamProgress();
          onContentDelta?.(delta, length);
        }
      });
      return {
        ...streamed,
        model: streamed.model || payload.model,
        requestedModel: payload.model,
        provider,
        httpStatus: response.status,
        elapsedMs: Math.round(performance.now() - startedAt)
      };
    }
    const rawText = await response.text();
    let json3;
    try {
      json3 = JSON.parse(rawText);
    } catch {
      throw new GatewayError(`${provider}(${payload.model}) 返回了非 JSON 响应`, {
        code: "INVALID_JSON",
        status: response.status,
        provider,
        model: payload.model,
        retryable: true,
        detail: rawText.slice(0, 300)
      });
    }
    const choice = json3?.choices?.[0];
    const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
    const reasoning = typeof choice?.message?.reasoning_content === "string" ? choice.message.reasoning_content : "";
    if (reasoning) onReasoningDelta?.(reasoning, reasoning.length);
    if (content) onContentDelta?.(content, content.length);
    return {
      content,
      reasoning,
      model: json3?.model || payload.model,
      requestedModel: payload.model,
      provider,
      id: json3?.id ?? null,
      usage: json3?.usage ?? null,
      finishReason: choice?.finish_reason ?? null,
      httpStatus: response.status,
      elapsedMs: Math.round(performance.now() - startedAt),
      raw: json3
    };
  } catch (error) {
    if (error instanceof GatewayError) throw error;
    if (signal?.aborted) {
      const abortErr = new Error("请求已取消");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (timed.isStreamStalled()) {
      throw new GatewayError(`${provider}(${payload.model}) 流式输出超过 ${Math.round(streamIdleMs / 1e3)} 秒无进展`, {
        code: "UPSTREAM_STREAM_STALLED",
        status: 504,
        provider,
        model: payload.model,
        retryable: true
      });
    }
    if (timed.isTimedOut()) {
      throw new GatewayError(`${provider}(${payload.model}) 请求超时（>${Math.round(timeoutMs / 1e3)}s）`, {
        code: "UPSTREAM_TIMEOUT",
        status: 504,
        provider,
        model: payload.model,
        retryable: true
      });
    }
    throw new GatewayError(`${provider}(${payload.model}) 网络请求异常：${error.message}`, {
      code: "NETWORK_ERROR",
      status: 502,
      provider,
      model: payload.model,
      retryable: true,
      detail: error.message
    });
  } finally {
    timed.cleanup();
  }
}
async function callPlannerModel({
  messages,
  env = define_process_env_default,
  provider = "deepseek",
  reasoningEffort,
  timeoutMs = DEFAULT_TIMEOUTS.planner,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta
}) {
  const idleMs = streamIdleMs ?? 0;
  const allCfg = resolveProviderConfig(env);
  if (provider === "deepseek") {
    const ds = allCfg.deepseek;
    const effort2 = ["low", "high"].includes(reasoningEffort) ? reasoningEffort : "high";
    const maxTokens2 = Number(env.DEEPSEEK_PLANNER_MAX_TOKENS) || 16384;
    return callOpenAiCompatible({
      provider: "deepseek-planner",
      baseUrl: ds.base,
      apiKey: ds.key,
      payload: {
        model: ds.coderModel,
        messages,
        thinking: { type: "enabled" },
        reasoning_effort: effort2,
        temperature: 0.15,
        max_tokens: maxTokens2,
        stream: true
      },
      timeoutMs,
      streamIdleMs: idleMs,
      signal,
      onReasoningDelta,
      onContentDelta
    });
  }
  const cfg = allCfg.qwen;
  const isPremium = provider === "qwen-premium";
  const model = isPremium ? cfg.premiumPlannerModel : cfg.plannerModel;
  const effort = ["low", "high", "xhigh"].includes(reasoningEffort) ? reasoningEffort : cfg.plannerEffort;
  const maxTokens = Number(env.QWEN_PLANNER_MAX_TOKENS) || 32768;
  return callOpenAiCompatible({
    provider: isPremium ? "qwen-planner-premium" : "qwen-planner",
    baseUrl: cfg.base,
    apiKey: cfg.key,
    payload: {
      model,
      messages,
      reasoning_effort: effort,
      temperature: 0.15,
      max_tokens: maxTokens,
      stream: true
    },
    timeoutMs,
    streamIdleMs: idleMs,
    signal,
    onReasoningDelta,
    onContentDelta
  });
}
async function callCoderModel({
  messages,
  env = define_process_env_default,
  highEffort = false,
  timeoutMs = DEFAULT_TIMEOUTS.coder,
  fallbackTimeoutMs = DEFAULT_TIMEOUTS.coderFallback,
  deadlineAt,
  stepBudgetMs = 0,
  preferFallback = false,
  streamIdleMs,
  signal,
  onReasoningDelta,
  onContentDelta,
  onFallback
}) {
  const config = resolveProviderConfig(env);
  const ds = config.deepseek;
  const qwen = config.qwen;
  const effort = highEffort ? "high" : ds.coderEffort;
  const idleMs = resolveStreamIdleMs(env, deadlineAt, streamIdleMs);
  const reserveMs = stepBudgetMs > 0 ? Math.min(JOB_FALLBACK_RESERVE_MS, Math.floor(stepBudgetMs * 0.3)) : JOB_FALLBACK_RESERVE_MS;
  const resultDeadline = deadlineAt ? deadlineAt - JOB_RESULT_RESERVE_MS : Infinity;
  const primaryDeadline = resultDeadline - (qwen.key && !preferFallback ? reserveMs : 0);
  const dsMaxTokens = Number(env.DEEPSEEK_MAX_TOKENS) || 32768;
  const attemptDeepSeek = (attemptTimeoutMs) => callOpenAiCompatible({
    provider: "deepseek-coder",
    baseUrl: ds.base,
    apiKey: ds.key,
    payload: {
      model: ds.coderModel,
      messages,
      temperature: 0.2,
      max_tokens: dsMaxTokens,
      thinking: { type: "enabled" },
      reasoning_effort: effort,
      stream: true
    },
    timeoutMs: attemptTimeoutMs,
    streamIdleMs: idleMs,
    signal,
    onReasoningDelta,
    onContentDelta
  });
  let lastError = null;
  if (preferFallback) {
    lastError = new GatewayError("接力续跑：跳过主模型，直接使用备用模型", {
      code: "STEP_RESUME_FALLBACK",
      status: 503,
      provider: "deepseek-coder",
      model: ds.coderModel,
      retryable: true
    });
  } else if (ds.key) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      signal?.throwIfAborted();
      const remaining = primaryDeadline - Date.now();
      if (remaining <= 0) {
        lastError ??= new GatewayError("演示任务剩余时间不足，无法启动 DeepSeek 代码生成", {
          code: "CODER_DEADLINE",
          status: 504,
          retryable: true
        });
        break;
      }
      try {
        const result = await attemptDeepSeek(deadlineAt && !(timeoutMs > 0) ? remaining : Math.min(timeoutMs, remaining));
        if (!result.content || !result.content.trim()) {
          throw new GatewayError(
            `deepseek-coder(${ds.coderModel}) 返回空内容（finish_reason=${result.finishReason || "unknown"}，reasoningLen=${result.reasoning?.length || 0}）`,
            {
              code: result.finishReason === "length" ? "OUTPUT_TRUNCATED" : "EMPTY_CONTENT",
              status: 502,
              provider: "deepseek-coder",
              model: ds.coderModel,
              retryable: true
            }
          );
        }
        return { ...result, fallbackUsed: false, fallbackReason: null };
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        lastError = error;
        const canRetry = attempt === 1 && error instanceof GatewayError && error.retryable && (!qwen.key || error.code !== "UPSTREAM_STREAM_STALLED") && primaryDeadline - Date.now() > idleMs;
        if (!canRetry) break;
        console.warn(`[ai-gateway][coder] DeepSeek 第 1 次调用失败（${error.code}），准备重试 1 次`);
      }
    }
  } else {
    lastError = new GatewayError("未配置 DEEPSEEK_API_KEY", {
      code: "MISSING_API_KEY",
      status: 401,
      provider: "deepseek-coder",
      model: ds.coderModel
    });
  }
  const shouldFallback = Boolean(qwen.key) && (!ds.key || !(lastError instanceof GatewayError) || lastError.retryable || lastError.status === 401 || lastError.status === 402 || lastError.status === 404);
  if (!shouldFallback) throw lastError;
  signal?.throwIfAborted();
  const fallbackRemaining = resultDeadline - Date.now();
  if (fallbackRemaining <= 0) {
    throw new GatewayError("演示任务已到达代码生成时限", {
      code: "CODER_DEADLINE",
      status: 504
    });
  }
  const fallbackReason = lastError?.message || "DeepSeek 不可用";
  console.warn(`[ai-gateway][coder] DeepSeek 故障（${fallbackReason}），已自动跨厂商兜底至百炼 ${qwen.fallbackCoderModel}`);
  onFallback?.({
    fromModel: ds.coderModel,
    toModel: qwen.fallbackCoderModel,
    reason: fallbackReason
  });
  const qwenTimeout = deadlineAt && !(fallbackTimeoutMs > 0) ? fallbackRemaining : Math.min(fallbackTimeoutMs, fallbackRemaining);
  const baseFallbackPayload = {
    model: qwen.fallbackCoderModel,
    messages,
    temperature: 0.2,
    max_tokens: 32768,
    stream: true
  };
  let fallbackResult;
  try {
    fallbackResult = await callOpenAiCompatible({
      provider: "qwen-coder-fallback",
      baseUrl: qwen.base,
      apiKey: qwen.key,
      payload: { ...baseFallbackPayload, enable_thinking: false },
      timeoutMs: qwenTimeout,
      streamIdleMs: idleMs,
      signal,
      onReasoningDelta,
      onContentDelta
    });
  } catch (error) {
    const rejectedEnableThinking = error instanceof GatewayError && (error.status === 400 || error.status === 422) && /enable_thinking/i.test(`${error.detail} ${error.message}`);
    if (!rejectedEnableThinking) throw error;
    console.warn('[ai-gateway][coder-fallback] 上游拒收 enable_thinking，自动回退 reasoning_effort: "none"');
    fallbackResult = await callOpenAiCompatible({
      provider: "qwen-coder-fallback",
      baseUrl: qwen.base,
      apiKey: qwen.key,
      payload: { ...baseFallbackPayload, reasoning_effort: "none" },
      timeoutMs: qwenTimeout,
      streamIdleMs: idleMs,
      signal,
      onReasoningDelta,
      onContentDelta
    });
  }
  return {
    ...fallbackResult,
    fallbackUsed: true,
    fallbackReason
  };
}

// server/quizPromptSpec.js
var CUSTOM_QUIZ_GUIDELINES = "";
var QUIZ_QUESTION_TYPES = {
  single: { id: "single", label: "单选题", defaultScore: 4, hasOptions: true },
  multiple: { id: "multiple", label: "多选题", defaultScore: 6, hasOptions: true },
  fill: { id: "fill", label: "填空题", defaultScore: 4, hasOptions: false },
  experiment: { id: "experiment", label: "实验题", defaultScore: 8, hasOptions: false },
  calculation: { id: "calculation", label: "计算题", defaultScore: 12, hasOptions: false }
};
var QUIZ_DIFFICULTIES = {
  basic: {
    id: "basic",
    label: "基础巩固",
    guidance: "侧重基本概念、公式直接应用与单一物理过程，计算量适中，适合新课随堂检测与课后巩固。"
  },
  standard: {
    id: "standard",
    label: "同步提高",
    guidance: "结合典型生活或实验情境，考查物理规律的综合运用与图像/临界分析，适合单元测验与同步拔高。"
  },
  gaokao: {
    id: "gaokao",
    label: "高考压轴",
    guidance: "对标新高考全国卷与省级联考压轴难度，强调多过程衔接、临界极值、动力学与能量/动量综合或复合场分析，设问层次分明。"
  }
};
var MAX_TOTAL_QUESTIONS = 6;
var MAX_TOPIC_LENGTH = 2e3;
var MAX_REFERENCE_LENGTH = 4e3;
function normalizeQuizRequest(body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("请求体必须为 JSON 对象");
  }
  const topic = String(body.topic ?? "").trim().slice(0, MAX_TOPIC_LENGTH);
  const referenceText = String(body.referenceText ?? "").trim().slice(0, MAX_REFERENCE_LENGTH);
  const bookLabel = String(body.bookLabel ?? "").trim().slice(0, 80);
  const chapterLabel = String(body.chapterLabel ?? "").trim().slice(0, 120);
  const extraRequirements = String(body.extraRequirements ?? "").trim().slice(0, 1e3);
  const customGuidelines = String(body.customGuidelines ?? "").trim().slice(0, 4e3);
  if (!topic && !referenceText && !chapterLabel) {
    throw new Error("请至少填写知识点/出题要求、选择教材章节，或上传参考题图片");
  }
  const difficultyKey = Object.hasOwn(QUIZ_DIFFICULTIES, body.difficulty) ? body.difficulty : "standard";
  const rawCounts = body.counts && typeof body.counts === "object" ? body.counts : {};
  const counts = {};
  let totalQuestions = 0;
  for (const typeId of Object.keys(QUIZ_QUESTION_TYPES)) {
    const raw = Number(rawCounts[typeId] ?? 0);
    const n = Number.isFinite(raw) ? Math.max(0, Math.min(10, Math.floor(raw))) : 0;
    if (n > 0) {
      counts[typeId] = n;
      totalQuestions += n;
    }
  }
  if (totalQuestions === 0) {
    throw new Error("请至少选择 1 道题目");
  }
  if (totalQuestions > MAX_TOTAL_QUESTIONS) {
    throw new Error(`单次最多生成 ${MAX_TOTAL_QUESTIONS} 道题，当前选择了 ${totalQuestions} 道，请适当减少`);
  }
  return {
    mode: referenceText ? "variant" : "topic",
    topic,
    referenceText,
    bookLabel,
    chapterLabel,
    extraRequirements,
    customGuidelines,
    difficulty: difficultyKey,
    counts,
    totalQuestions
  };
}
function buildQuizMessages(spec, env = define_process_env_default) {
  const difficultyMeta = QUIZ_DIFFICULTIES[spec.difficulty];
  const activeGuidelines = [
    CUSTOM_QUIZ_GUIDELINES,
    String(env?.QUIZ_CUSTOM_GUIDELINES ?? "").trim(),
    spec.customGuidelines
  ].filter(Boolean).join("\n\n");
  const systemPrompt = [
    "你是一位资深中国高中物理命题专家与特级教研员，熟悉人教版（2019）高中物理教材与新高考物理命题规范。",
    "你的任务是根据教师给定的知识点、教材范围、题型数量、难度定位（以及可选的参考原题），命制一套物理科学性严谨、数据自洽、解析清晰的高中物理试题。",
    "",
    "【命题硬性规范】",
    "1. 物理严谨与数据自洽：所有已知量必须使用标准 SI 国际单位制（m、s、kg、N、J、W、V、A、Ω、T 等），默认重力加速度 g = 10 m/s²（若取 9.8 m/s² 须在题干明确注明）；务必选用经典整洁的整数或简单小数参数（如 sin37°=0.6、cos37°=0.8、速度/加速度为整数），避免构造需要解复杂二次方程或无理数的冷门数值，严禁出现自相矛盾或算错答案的情况。",
    "2. 题型规范：",
    "   - 单选题（single）：必须提供 4 个选项（A、B、C、D），且有且仅有 1 个正确答案；干扰项须对应真实常见错误。",
    '   - 多选题（multiple）：必须提供 4 个选项（A、B、C、D），正确答案包含 2~3 个选项（如 "AC" 或 "BD"）。',
    '   - 填空题（fill）：题干中用 "______" 标明空位，答案按空顺序清晰列出。',
    "   - 实验题（experiment）：围绕高中物理实验原理、器材选择、读数、数据处理或误差分析设问（含 2~3 个小问）。",
    "   - 计算题（calculation）：物理过程清晰，包含 (1)(2) 或 (1)(2)(3) 分层设问，解析中必须给出完整列式、代入过程、最终数值与单位。",
    "3. 公式与符号可读性：使用清晰的纯文本与常见 Unicode 物理符号（如 v₀、v²、a、θ、μ、Δx、√2、×10⁻³、m/s²、°），不要输出无法直接阅读的生僻 LaTeX 宏命令。",
    "4. 举一反三变式规范（若提供了参考原题）：",
    "   - 严禁照抄原题的题干、数字和选项；",
    "   - 必须保留原题的核心物理模型与主干考点，通过更换物理情境、调整已知/未知方向、改变临界条件或数值，命制高质量同类型变式题。",
    "5. 先推导后给答案、零草稿泄漏与篇幅精炼铁律（极重要）：",
    '   - 每道题必须严格按字段顺序先输出 "analysis"（按采分点列出关键方程、代入计算与最终结果），再输出 "answer"（直接从 analysis 最终结论提取，确保 answer 与 analysis 100% 一致，绝不矛盾）；',
    "   - 严禁在任何字段中输出自我纠错、草稿验算过程、修改题干痕迹或元语言（例如“修正思考”“自我纠错”“刚才草稿有误”“我在 stem 中设为”“基于修正后”“见解析（”等）；正文使用简洁纯文本，尽量不要堆砌 Markdown 星号；",
    "   - 篇幅精炼控制（保证快速出卷与清晰排版）：选择/填空题解析控制在 80~150 字；实验/计算题解析按高考阅卷采分点精炼在 180~320 字内（直接给标准阅卷步骤与结果，不写多余试算）；commonMistakes 限 1 句话（≤40 字）。",
    activeGuidelines ? `
【专项出题依据与命题细则（最高优先级，必须严格遵守）】
${activeGuidelines}` : "",
    "",
    "【严格输出格式（只输出纯 JSON，禁止 Markdown 代码块围栏之外的任何解释文字）】",
    "必须返回合法的 JSON 对象，每道题必须严格先写 analysis 再写 answer，结构如下：",
    "{",
    '  "title": "试卷标题（如：高一物理 · 抛体运动同步提高检测卷）",',
    '  "subtitle": "副标题（简述考查范围与适用场景）",',
    '  "difficultyLabel": "基础巩固 | 同步提高 | 高考压轴",',
    '  "suggestedMinutes": 25,',
    '  "totalScore": 40,',
    '  "questions": [',
    "    {",
    '      "index": 1,',
    '      "type": "single | multiple | fill | experiment | calculation",',
    '      "score": 4,',
    '      "stem": "完整题干（填空用 ______，计算/实验分小问可用换行）",',
    '      "options": ["A. 选项内容", "B. 选项内容", "C. 选项内容", "D. 选项内容"],',
    '      "analysis": "先写完整分步解析（列出关键物理规律、方程、代入计算及最终带单位结果）",',
    '      "answer": "直接与上方 analysis 最终结论 100% 一致的标准答案（单选如 B，多选如 AC，填空/实验/计算给出明确结果）",',
    '      "knowledgePoints": ["考点1", "考点2"],',
    '      "commonMistakes": "学生常见易错点与避坑提示（1~2句话）"',
    "    }",
    "  ]",
    "}",
    "注意：非选择题（fill / experiment / calculation）的 options 字段必须为空数组 []。questions 数组长度和各题型数量必须与教师要求严格一致。"
  ].filter(Boolean).join("\n");
  const countDesc = Object.entries(spec.counts).map(([typeId, n]) => `${QUIZ_QUESTION_TYPES[typeId].label} ${n} 道（每题建议 ${QUIZ_QUESTION_TYPES[typeId].defaultScore} 分）`).join("、");
  const userLines = [
    `【出题模式】${spec.mode === "variant" ? "基于参考原题命制「举一反三」同类型变式题" : "按知识点/章节定向命制新题"}`,
    spec.bookLabel || spec.chapterLabel ? `【教材范围】${[spec.bookLabel, spec.chapterLabel].filter(Boolean).join(" · ")}` : "",
    spec.topic ? `【知识点与出题要求】
${spec.topic}` : "",
    spec.referenceText ? `【参考原题内容（请命制同考点、换情境与数值的变式题，严禁照抄）】
${spec.referenceText}` : "",
    `【难度定位】${difficultyMeta.label}——${difficultyMeta.guidance}`,
    `【题型与数量（共 ${spec.totalQuestions} 道，必须严格匹配）】${countDesc}`,
    spec.extraRequirements ? `【补充要求】${spec.extraRequirements}` : "",
    "请直接输出严格合法的 JSON 对象，不要包含额外说明。"
  ].filter(Boolean).join("\n\n");
  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userLines }
  ];
}

// server/quizGenerator.js
function extractJsonObject(rawText) {
  const text = String(rawText ?? "").trim();
  if (!text) throw new Error("模型返回内容为空");
  const stripped = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const tryParse = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  };
  let parsed = tryParse(stripped);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = stripped.slice(firstBrace, lastBrace + 1);
    parsed = tryParse(slice) || tryParse(slice.replace(/,\s*([}\]])/g, "$1"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  }
  throw new Error("模型输出不是合法的 JSON 试卷结构");
}
var LEAKED_DRAFT_RE = /(自我纠错|此处修正思考|修正思考|刚才草稿|草稿里写的|之前的草稿|草稿答案有误|现修正为标准解析|重新核对草稿|我在\s*stem|基于.*修正后|此处提供通用公式|见解析（)/;
function validateAndNormalizeQuiz(rawQuiz, spec) {
  if (!rawQuiz || typeof rawQuiz !== "object") {
    throw new Error("试卷根节点不是对象");
  }
  const rawQuestions = Array.isArray(rawQuiz.questions) ? rawQuiz.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error("试卷未包含任何题目");
  }
  const questions = rawQuestions.map((item, idx) => {
    if (!item || typeof item !== "object") {
      throw new Error(`第 ${idx + 1} 题格式无效`);
    }
    const rawType = String(item.type ?? "").trim().toLowerCase();
    const type = Object.hasOwn(QUIZ_QUESTION_TYPES, rawType) ? rawType : "single";
    const typeMeta = QUIZ_QUESTION_TYPES[type];
    const stem = String(item.stem ?? "").trim();
    if (!stem) {
      throw new Error(`第 ${idx + 1} 题缺少题干`);
    }
    let options = [];
    if (typeMeta.hasOptions) {
      options = Array.isArray(item.options) ? item.options.map((opt) => String(opt ?? "").trim()).filter(Boolean) : [];
      if (options.length < 2) {
        throw new Error(`第 ${idx + 1} 题（${typeMeta.label}）缺少完整选项`);
      }
    }
    const answer = String(item.answer ?? "").trim();
    if (!answer) {
      throw new Error(`第 ${idx + 1} 题缺少标准答案`);
    }
    const analysis = String(item.analysis ?? "").trim() || "请结合相关物理规律逐步推导求解。";
    if (LEAKED_DRAFT_RE.test(analysis) || LEAKED_DRAFT_RE.test(answer)) {
      throw new Error(`第 ${idx + 1} 题包含草稿自我纠错文字，必须输出干净、自洽的正式解析与答案`);
    }
    const knowledgePoints = Array.isArray(item.knowledgePoints) ? item.knowledgePoints.map((k) => String(k ?? "").trim()).filter(Boolean).slice(0, 6) : [];
    const commonMistakes = String(item.commonMistakes ?? "").trim();
    const parsedScore = Number(item.score);
    const score = Number.isFinite(parsedScore) && parsedScore > 0 ? Math.round(parsedScore) : typeMeta.defaultScore;
    return {
      index: idx + 1,
      type,
      typeLabel: typeMeta.label,
      score,
      stem,
      options,
      answer,
      analysis,
      knowledgePoints,
      commonMistakes
    };
  });
  const totalScore = questions.reduce((sum, q) => sum + q.score, 0);
  const diffMeta = QUIZ_DIFFICULTIES[spec.difficulty];
  const parsedMinutes = Number(rawQuiz.suggestedMinutes);
  const suggestedMinutes = Number.isFinite(parsedMinutes) && parsedMinutes >= 5 && parsedMinutes <= 180 ? Math.round(parsedMinutes) : Math.max(10, Math.min(90, questions.length * 5));
  const title = String(rawQuiz.title ?? "").trim() || `高中物理 · ${spec.chapterLabel || spec.topic.slice(0, 18) || "专题"}训练卷`;
  const subtitle = String(rawQuiz.subtitle ?? "").trim() || `${diffMeta.label} · 共 ${questions.length} 题 · 满分 ${totalScore} 分`;
  return {
    title,
    subtitle,
    difficulty: spec.difficulty,
    difficultyLabel: diffMeta.label,
    mode: spec.mode,
    suggestedMinutes,
    totalScore,
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    questions
  };
}
async function generateQuiz(rawBody, { env = define_process_env_default, signal } = {}) {
  const spec = normalizeQuizRequest(rawBody);
  const startedAt = performance.now();
  const baseMessages = buildQuizMessages(spec, env);
  const overallDeadlineAt = Date.now() + 55e3;
  let lastParseError = null;
  let lastRawContent = "";
  let lastResult = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    if (overallDeadlineAt - Date.now() < 8e3) break;
    const messages = attempt === 1 ? baseMessages : [
      ...baseMessages,
      { role: "assistant", content: lastRawContent.slice(0, 6e3) },
      {
        role: "user",
        content: `你上一次返回的 JSON 校验失败（原因：${lastParseError.message}）。请严格按 system 中的 JSON 格式重新输出完整、合法的纯 JSON 试卷对象（每题先写 analysis 推导再写一致的 answer，严禁包含任何草稿自纠文字），不要附加任何解释或 Markdown 围栏。`
      }
    ];
    const remainingMs = overallDeadlineAt - Date.now();
    const callResult = await callCoderModel({
      messages,
      env,
      highEffort: false,
      timeoutMs: Math.max(1e4, remainingMs),
      signal
    });
    lastResult = callResult;
    lastRawContent = callResult.content || "";
    try {
      const parsed = extractJsonObject(lastRawContent);
      const quiz = validateAndNormalizeQuiz(parsed, spec);
      const elapsedMs = Math.round(performance.now() - startedAt);
      console.log(
        `[quiz] 生成成功 mode=${spec.mode} diff=${spec.difficulty} count=${quiz.questions.length} model=${callResult.model || "unknown"} fallback=${Boolean(callResult.fallbackUsed)} elapsed=${elapsedMs}ms`
      );
      return {
        quiz,
        meta: {
          model: callResult.model || null,
          fallbackUsed: Boolean(callResult.fallbackUsed),
          fallbackReason: callResult.fallbackReason || null,
          attempts: attempt,
          elapsedMs
        }
      };
    } catch (error) {
      lastParseError = error;
      console.warn(`[quiz] 第 ${attempt} 次 JSON 校验失败：${error.message}`);
    }
  }
  throw new GatewayError(`试题格式化失败：${lastParseError?.message || "模型未返回合法 JSON"}`, {
    code: "QUIZ_PARSE_ERROR",
    status: 502,
    provider: "quiz-generator",
    model: lastResult?.model || ""
  });
}

// server/rag2_style_library.json
var rag2_style_library_default = {
  schemaVersion: "1.1",
  derivedFrom: [
    "public/experiments/gz_09_fuyu_bridge.html",
    "public/experiments/gz_06_huangguoshu_projectile.html",
    "public/experiments/gz_10_chishui_energy.html",
    "public/experiments/gz_14_silver_pendulum.html",
    "public/experiments/gz_21_xiaoqikong_reflection.html"
  ],
  themes: {
    "guizhou-craft": {
      id: "guizhou-craft",
      name: "黔山山水 · 暖阳风土",
      applicableDomains: ["kinematics_mechanics"],
      pedagogyPattern: "浮玉桥宣纸暖阳基调 → 物理抽象（质点/轻线/参考系）→ 定量验证",
      palette: {
        paperBg: "#F5F4EE",
        cardSurface: "#FFFEFA",
        borderColor: "#E2E5DB",
        textPrimary: "#163830",
        textMuted: "#536860",
        canvasBg: "#EEF1E8",
        skyTop: "#A4C7BC",
        skyHorizon: "#E8DBB6",
        waterMist: "#629187",
        pineGreen: "#205749",
        pineHover: "#173F35",
        warmGold: "#B48049",
        warmGoldBg: "#F5ECDA",
        indigoBatik: "#264B8C",
        deepIndigo: "#1A2B4C",
        batikGold: "#BC853E",
        danxiaOchre: "#B75236",
        danxiaBg: "#F9EEE7",
        poolTeal: "#087E72",
        poolTealBg: "#EDF5EF",
        timberBrown: "#8B5A2B",
        waxWhite: "#F2ECE7",
        sunLight: "#FFF1D6",
        hemiSky: "#D9E8DE",
        hemiGround: "#C8B898"
      },
      materials: {
        miaoSilver: {
          name: "苗银花丝金属",
          color: "#DCE0DF",
          highlightColor: "#F8F4EA",
          metalness: 0.92,
          roughness: 0.22,
          accentColor: "#BC853E",
          useFor: ["摆球", "金属小球", "滑轮轴", "链条与标尺刻度"]
        },
        timberWood: {
          name: "黔山原木",
          color: "#8B5A2B",
          metalness: 0.05,
          roughness: 0.72,
          useFor: ["斜面底座", "长木板", "滑块木块", "支撑立柱"]
        },
        batikIndigo: {
          name: "苗疆蜡染靛蓝",
          color: "#264B8C",
          metalness: 0.12,
          roughness: 0.55,
          useFor: ["主运动物体标识", "轨道边界", "运动轨迹线"]
        },
        danxiaStone: {
          name: "丹霞青石",
          color: "#B75236",
          metalness: 0.08,
          roughness: 0.82,
          useFor: ["拱桥桥墩", "崖壁边缘", "固定挡板"]
        }
      },
      vectorColors: {
        normalOrSupport: "#087E72",
        gravity: "#B75236",
        velocity: "#264B8C",
        accelerationOrNet: "#BC853E",
        friction: "#8B5A2B"
      },
      restraintRules: [
        "严格遵循浮玉桥暖阳宣纸色系：页面背景 #F5F4EE、卡片 #FFFEFA、边框 #E2E5DB、主文字 #163830、主按钮 #205749、辅助暖金 #B48049 与丹霞赭 #B75236。",
        "严禁使用深黑、深蓝或霓虹发光的冷科技风背景（如 #0F1A2E、#0B1220、#38BDF8 霓虹描边）。",
        "物理规律、临界条件与数值正确性高于一切视觉装饰，不得堆砌与题意无关的建筑地标。",
        "保持温润柔和的暖阳光照与晨雾渐变天空，确保运动物体与参考系高对比清晰可读。"
      ]
    },
    "guizhou-warm": {
      id: "guizhou-warm",
      name: "黔山暖阳 · 宣纸实验台",
      applicableDomains: ["thermodynamics", "optics_modern", "abstract_general"],
      pedagogyPattern: "浮玉桥宣纸暖阳实验台 → 清晰物理现象可视化 → 实时读数与方程验证",
      palette: {
        paperBg: "#F5F4EE",
        cardSurface: "#FFFEFA",
        borderColor: "#E2E5DB",
        textPrimary: "#163830",
        textMuted: "#536860",
        canvasBg: "#F1EFE6",
        skyTop: "#C8DDD4",
        skyHorizon: "#EFE4C8",
        pineGreen: "#205749",
        pineHover: "#173F35",
        warmGold: "#B48049",
        warmGoldBg: "#F5ECDA",
        danxiaOchre: "#B75236",
        danxiaBg: "#F9EEE7",
        poolTeal: "#087E72",
        poolTealBg: "#EDF5EF",
        timberBrown: "#8B5A2B",
        darkOpticalScreen: "#163830",
        sunLight: "#FFF2DA"
      },
      materials: {
        warmBrass: {
          name: "温润黄铜与金属件",
          color: "#C79A5B",
          metalness: 0.72,
          roughness: 0.3,
          useFor: ["实验支架", "阀门", "光学标尺", "金属活塞"]
        },
        clearGlass: {
          name: "洁净实验玻璃",
          color: "#DCECE6",
          opacity: 0.34,
          useFor: ["气缸壁", "玻璃砖", "三棱镜", "凸透镜"]
        }
      },
      vectorColors: {
        primaryMetric: "#087E72",
        secondaryMetric: "#B75236",
        lightRay: "#B48049",
        highlight: "#205749"
      },
      restraintRules: [
        "整体页面、顶栏、卡片、滑块与按钮必须严格采用浮玉桥宣纸暖阳配色（#F5F4EE 底、#FFFEFA 卡片、#205749 松绿主按钮、#163830 墨绿主文字、#B48049 暖金与 #B75236 丹霞赭点缀）。",
        "严禁使用深蓝/纯黑科技风或赛博霓虹风格！",
        "当前非力学学科，严禁堆砌与题意无关的贵州建筑、亭台楼阁或苗银装饰，保持洁净温润的物理实验台。",
        "仅在双缝干涉、光谱、暗室光路等必须暗底衬托亮纹的场景中，允许光屏/暗箱内部局部使用深黛墨绿 #163830，外层页面与控制区仍必须保持宣纸暖底 #F5F4EE。"
      ]
    },
    "academic-blue": {
      id: "academic-blue",
      name: "电磁学 · 纯抽象学术蓝",
      applicableDomains: ["electromagnetism"],
      pedagogyPattern: "洁净实验台 → 电场/磁场矢量与粒子轨迹可视化 → 精确方程与实时读数",
      palette: {
        canvasBg: "#0F1A2E",
        lightSurface: "#F1F5FC",
        primaryBlue: "#1E3A73",
        deepNavy: "#162647",
        gridLine: "#29467A",
        cyanAccent: "#38BDF8",
        amberAccent: "#F59E0B"
      },
      materials: {
        conductor: {
          name: "金属导体",
          color: "#CBD5E1",
          metalness: 0.82,
          roughness: 0.25,
          useFor: ["导体棒", "导轨", "电极板"]
        },
        fieldVolume: {
          name: "半透明场域",
          color: "#38BDF8",
          opacity: 0.14,
          useFor: ["匀强磁场区", "匀强电场区"]
        }
      },
      vectorColors: {
        electricField: "#F59E0B",
        magneticField: "#38BDF8",
        velocity: "#22C55E",
        force: "#EF4444",
        current: "#A855F7"
      },
      restraintRules: [
        "严禁注入任何贵州风土、蜡染、银饰或地标元素。",
        "保持高对比学术实验室配色，突出场线方向、电荷极性、粒子轨迹与电路状态变化。",
        "UI 控件仅保留开始/暂停/重置与核心实时读数，严禁大段解释文字。"
      ]
    }
  }
};

// functions/src/sceneCache.js
async function computeSha256(input) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(input ?? "")));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function buildSceneCacheKey({
  questionText = "",
  description = "",
  dimension = "3D",
  instruction = "",
  forcePureStyle = false
} = {}) {
  const normalize2 = (value) => String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
  return computeSha256(JSON.stringify({
    v: 3,
    q: normalize2(questionText),
    d: normalize2(description),
    dim: String(dimension || "3D").toUpperCase(),
    mod: normalize2(instruction),
    pure: Boolean(forcePureStyle)
  }));
}
async function readJson(storage, objectPath) {
  try {
    const response = await storage.download(objectPath);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}
async function writeJson(storage, objectPath, value) {
  await storage.upload(objectPath, JSON.stringify(value), {
    contentType: "application/json; charset=utf-8",
    upsert: true
  });
}
function createSceneCacheStore(storage) {
  return {
    async getImage(hash) {
      const key = String(hash ?? "").trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key)) return null;
      return readJson(storage, `scene-cache/images/${key}.json`);
    },
    async setImage(hash, record) {
      const key = String(hash ?? "").trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key) || !record?.questionText) return false;
      await writeJson(storage, `scene-cache/images/${key}.json`, {
        questionText: String(record.questionText),
        runId: record.runId ?? null,
        model: record.model ?? "qwen3.8-flash",
        cachedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return true;
    },
    async getScene(hash) {
      const key = String(hash ?? "").trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key)) return null;
      return readJson(storage, `scene-cache/scenes/${key}.json`);
    },
    async setScene(hash, record) {
      const key = String(hash ?? "").trim().toLowerCase();
      if (!/^[a-f0-9]{16,128}$/.test(key) || !record?.sceneCode) return false;
      await writeJson(storage, `scene-cache/scenes/${key}.json`, {
        sceneCode: String(record.sceneCode),
        sceneMetadata: record.sceneMetadata ?? null,
        qualityTier: record.qualityTier || "basic",
        domain: record.domain ?? null,
        themeId: record.themeId ?? null,
        plannerModel: record.plannerModel ?? null,
        coderModel: record.coderModel ?? null,
        degraded: Boolean(record.degraded),
        fallbackUsed: Boolean(record.fallbackUsed),
        planSummary: record.planSummary ?? null,
        cachedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return true;
    }
  };
}
function getDefaultSceneCache() {
  throw new Error("Scene cache storage is not configured");
}

// server/sceneValidator.js
var ALLOWED_THREE_SRC = /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/(?:build\/three\.min\.js|examples\/js\/controls\/OrbitControls\.js)$/i;
var FORBIDDEN_RUNTIME_RE = /\b(?:fetch|importScripts|WebSocket|EventSource|XMLHttpRequest)\s*\(|\bimport\s*\(|@import\b|url\s*\(\s*['"]?(?:https?:|\/\/)/i;
var FORBIDDEN_PROJECT_RE = /\b(?:startPhysicsPrepModel|PhysicsLab|prep-model-runtime)\b|(?:^|[/"'])src\/models\//m;
var TECH_DARK_HEX_RE = /(?:#|0x)(?:0f1a2e|0b1220|0a1128|0f172a|0d1117|111827|162647|020617|08111f|0c1426)\b/gi;
var TECH_DARK_BODY_BG_RE = /(?:html|body|:root)\s*\{[^}]*background(?:-color)?\s*:\s*(?:#000(?:000)?\b|#0[0-9a-f]{5}\b|#1[0-2][0-9a-f]{4}\b|rgb\(\s*(?:[0-9]|1[0-9]|2[0-5])\s*,\s*(?:[0-9]|1[0-9]|2[0-5])\s*,\s*(?:[0-9]|[1-4][0-9])\s*\))/i;
var TECH_DARK_THREE_BG_RE = /(?:scene\.background\s*=\s*new\s+THREE\.Color|setClearColor)\s*\(\s*(?:0x0[0-9a-f]{5}|0x1[0-2][0-9a-f]{4}|['"]#0[0-9a-f]{5}['"]|['"]#000(?:000)?['"])\s*[,)]/i;
function isVector3(value) {
  return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === "number" && Number.isFinite(n));
}
function hasFullHtmlWrapper(code) {
  return /^\s*(?:<!doctype\s+html\b|<html\b)/i.test(code) && /<\/html\s*>\s*$/i.test(code);
}
function parseRawScenePayload(rawContent) {
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    return { ok: false, error: "模型返回内容为空" };
  }
  let clean = rawContent.trim();
  clean = clean.replace(/^```(?:json|html)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  if (/^<!doctype\s+html\b|^<html\b/i.test(clean)) {
    if (!hasFullHtmlWrapper(clean)) {
      return { ok: false, error: "返回 HTML 不完整（缺少 </html> 闭合标签）" };
    }
    return {
      ok: true,
      sceneMetadata: {
        title: "物理交互演示",
        objects: ["物理对象"],
        parameters: [],
        description: "",
        presentationBounds: { min: [-6, -2, -4], max: [6, 6, 4] }
      },
      sceneCode: clean,
      legacyHtmlOnly: true
    };
  }
  let jsonText = clean;
  if (!jsonText.startsWith("{")) {
    const start = jsonText.indexOf("{");
    const end = jsonText.lastIndexOf("}");
    if (start !== -1 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    return { ok: false, error: `生成结果不是合法 JSON（${error.message}）` };
  }
  const metadata = parsed?.sceneMetadata;
  const sceneCode = parsed?.sceneCode;
  if (!metadata || typeof metadata !== "object" || typeof sceneCode !== "string") {
    return { ok: false, error: "JSON 缺少 sceneMetadata 或 sceneCode 字符串字段" };
  }
  const bounds = metadata.presentationBounds;
  const safeBounds = bounds && isVector3(bounds.min) && isVector3(bounds.max) && bounds.min.every((v, i) => v < bounds.max[i]) ? bounds : { min: [-6, -2, -4], max: [6, 6, 4] };
  const normalizedMetadata = {
    title: typeof metadata.title === "string" && metadata.title.trim() ? metadata.title.trim().slice(0, 20) : "物理交互演示",
    objects: Array.isArray(metadata.objects) && metadata.objects.every((v) => typeof v === "string") && metadata.objects.length ? metadata.objects.slice(0, 12) : ["主要物理对象"],
    parameters: Array.isArray(metadata.parameters) ? metadata.parameters.filter((item) => item && typeof item.name === "string" && item.value !== void 0).map((item) => ({ name: String(item.name), value: String(item.value) })) : [],
    description: typeof metadata.description === "string" ? metadata.description.trim().slice(0, 30) : "",
    presentationBounds: safeBounds
  };
  return {
    ok: true,
    sceneMetadata: normalizedMetadata,
    sceneCode: sceneCode.trim(),
    legacyHtmlOnly: false
  };
}
function validateSceneHtml(sceneCode, dimension = "3D", options = {}) {
  const errors = [];
  const warnings = [];
  const code = String(sceneCode ?? "");
  if (!hasFullHtmlWrapper(code)) {
    errors.push("sceneCode 不是完整 HTML 文档（需包含 <!doctype html> / <html> ... </html>）");
  }
  if (!/<script[\s>]/i.test(code)) {
    errors.push("sceneCode 缺少 <script> 执行脚本");
  }
  if (/<script[^>]+type\s*=\s*['"]?module['"]?/i.test(code)) {
    errors.push('禁止使用 <script type="module">，必须使用普通 <script> 引入 Three.js r128');
  }
  if (/<(?:link[^>]+href=|iframe\b|object\b|embed\b)/i.test(code)) {
    errors.push("禁止包含 <link href>、<iframe>、<object> 或 <embed> 外部资源标签");
  }
  if (FORBIDDEN_PROJECT_RE.test(code)) {
    errors.push("禁止引用项目内部沙盒或 src/models/ 模块");
  }
  const scriptTagRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let hasThreeMin = false;
  let hasOrbitControls = false;
  let inlineScriptIndex = 0;
  let match;
  while ((match = scriptTagRe.exec(code)) !== null) {
    const attrs = match[1] || "";
    const body = match[2] || "";
    const srcMatch = attrs.match(/\bsrc\s*=\s*['"]([^'"]+)['"]/i);
    if (srcMatch) {
      const src = srcMatch[1].trim();
      if (!ALLOWED_THREE_SRC.test(src)) {
        errors.push(`外部脚本不受支持（无法离线导出）：${src}`);
      } else {
        if (/three\.min\.js$/i.test(src)) hasThreeMin = true;
        if (/OrbitControls\.js$/i.test(src)) hasOrbitControls = true;
      }
      continue;
    }
    inlineScriptIndex += 1;
    if (FORBIDDEN_RUNTIME_RE.test(body)) {
      errors.push(`第 ${inlineScriptIndex} 段内联脚本含运行时网络请求（fetch/import/XHR/@import），无法离线导出`);
    }
    if (body.trim()) {
      try {
        new Function(body);
      } catch (syntaxError) {
        errors.push(`第 ${inlineScriptIndex} 段内联 JS 存在语法错误：${syntaxError.message}`);
      }
    }
  }
  if (!hasThreeMin) {
    errors.push("缺少 Three.js r128 依赖脚本：https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js");
  }
  if (!hasOrbitControls && dimension === "3D") {
    warnings.push("建议引入 OrbitControls.js 以支持 3D 旋转缩放");
  }
  const hasOrtho = /\bOrthographicCamera\b/.test(code);
  const hasPersp = /\bPerspectiveCamera\b/.test(code);
  const hasOrbitRef = /\bOrbitControls\b/.test(code);
  const hasRotateDisabled = /enableRotate\s*=\s*false/.test(code);
  if (dimension === "2D") {
    if (!hasOrtho || hasPersp) {
      errors.push("教师选择了 2D 演示，必须仅使用 THREE.OrthographicCamera，不得出现 PerspectiveCamera");
    }
    if (!hasRotateDisabled) {
      errors.push("2D 演示必须显式设置 controls.enableRotate = false 防止误旋转");
    }
  } else {
    if (!hasPersp || hasOrtho) {
      errors.push("教师选择了 3D 演示，必须仅使用 THREE.PerspectiveCamera，不得混用 OrthographicCamera");
    }
    if (!hasOrbitRef) {
      errors.push("3D 演示必须使用 THREE.OrbitControls 支持旋转、缩放和平移");
    }
  }
  if (!/\brequestAnimationFrame\b/.test(code)) {
    warnings.push("未检测到 requestAnimationFrame 动画循环");
  }
  if (/(?::|=)\s*(?:NaN|Infinity)\b/.test(code)) {
    errors.push("代码中出现非法字面量 NaN 或 Infinity");
  }
  const enforceWarmTheme = options?.themeId === "guizhou-craft" || options?.themeId === "guizhou-warm" || options?.allowGuizhouStyle === true && options?.themeId !== "academic-blue";
  if (enforceWarmTheme) {
    const techHexHits = [...new Set((code.match(TECH_DARK_HEX_RE) || []).map((v) => v.toLowerCase()))];
    const hasDarkBodyBg = TECH_DARK_BODY_BG_RE.test(code);
    const hasDarkThreeBg = TECH_DARK_THREE_BG_RE.test(code);
    if (techHexHits.length > 0 || hasDarkBodyBg || hasDarkThreeBg) {
      const reasons = [];
      if (techHexHits.length > 0) reasons.push(`冷科技深色色号 ${techHexHits.slice(0, 4).join(" / ")}`);
      if (hasDarkBodyBg) reasons.push("页面 body/:root 深黑或深蓝背景");
      if (hasDarkThreeBg) reasons.push("Three.js 深黑或深蓝画布背景");
      errors.push(
        `当前为非电磁学科（浮玉桥黔山宣纸暖阳风），检测到冷科技深色背景（${reasons.join("、")}）。请将页面底色改为 #F5F4EE、卡片改为 #FFFEFA、边框 #E2E5DB、主文字 #163830、主按钮 #205749，3D/2D 画布底色改为浅暖色（#EEF1E8 或 #A4C7BC → #E8DBB6 晨雾暖阳渐变）。`
      );
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    metrics: {
      bytes: new TextEncoder().encode(code).length,
      lines: code.split("\n").length,
      inlineScripts: inlineScriptIndex
    }
  };
}
function validateScenePayload(rawContent, dimension = "3D", options = {}) {
  const parsed = parseRawScenePayload(rawContent);
  if (!parsed.ok) {
    return {
      ok: false,
      errors: [parsed.error],
      warnings: [],
      sceneMetadata: null,
      sceneCode: null
    };
  }
  const check = validateSceneHtml(parsed.sceneCode, dimension, options);
  return {
    ...check,
    sceneMetadata: parsed.sceneMetadata,
    sceneCode: parsed.sceneCode,
    legacyHtmlOnly: parsed.legacyHtmlOnly
  };
}

// server/snippets/catalog.js
var SNIPPET_CATALOG = Object.freeze([
  {
    id: "incline_ramp",
    name: "可调倾角斜面底座",
    domains: ["kinematics_mechanics"],
    useWhen: "题目包含固定斜面、斜坡、滑道、倾角 θ"
  },
  {
    id: "slider_block",
    name: "滑块 / 木块 / 长木板构件",
    domains: ["kinematics_mechanics"],
    useWhen: "题目包含滑块、木块、小物块、长木板、板块模型或桌面支撑面"
  },
  {
    id: "spring_coil",
    name: "连续伸缩螺旋弹簧",
    domains: ["kinematics_mechanics"],
    useWhen: "题目包含轻质弹簧、压缩/拉伸弹簧、弹簧振子或弹性势能"
  },
  {
    id: "conveyor_belt",
    name: "传送带与动态带面纹路",
    domains: ["kinematics_mechanics"],
    useWhen: "题目包含水平或倾斜传送带、皮带轮传动"
  },
  {
    id: "pendulum_rig",
    name: "支架、轻线/轻杆与摆球",
    domains: ["kinematics_mechanics"],
    useWhen: "题目包含单摆、圆锥摆、竖直面绳球/杆球圆周运动"
  },
  {
    id: "arc_track",
    name: "圆弧 / 拱桥轨道",
    domains: ["kinematics_mechanics"],
    useWhen: "题目包含拱桥、凹形桥、光滑圆弧轨道、竖直圆轨道"
  },
  {
    id: "em_field_zone",
    name: "匀强电磁场区域与轨迹线",
    domains: ["electromagnetism"],
    useWhen: "题目包含匀强磁场、匀强电场、带电粒子偏转、导体棒切割磁感线"
  },
  {
    id: "gas_cylinder",
    name: "气缸、活塞与分子微粒盒",
    domains: ["thermodynamics"],
    useWhen: "题目包含气缸活塞、密闭理想气体等温/等压/等容/绝热变化"
  },
  {
    id: "vector_arrow",
    name: "受力 / 速度 / 加速度矢量箭头工具",
    domains: ["kinematics_mechanics", "electromagnetism", "thermodynamics", "optics_modern", "abstract_general"],
    useWhen: "需要动态展示速度、加速度、重力、支持力、摩擦力、洛伦兹力等矢量"
  }
]);
var SNIPPET_CODE = {
  incline_ramp: `// [积木 incline_ramp] 创建倾角 thetaRad、底长 baseLen 的直角斜面，斜边上表面经过原点 (0,0,0) 至 (baseLen, baseLen*tan, 0)
function createInclineRamp(THREE, { baseLen = 8, thetaRad = Math.PI / 6, depth = 3, color = 0x8b5a2b } = {}) {
  const height = baseLen * Math.tan(thetaRad);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0); shape.lineTo(baseLen, 0); shape.lineTo(baseLen, height); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.translate(0, 0, -depth / 2);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.06 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, baseLen, height, thetaRad, slopeLength: baseLen / Math.cos(thetaRad) };
}`,
  slider_block: `// [积木 slider_block] 创建物块并带边框线，方便区分滑块与木板
function createBlock(THREE, { w = 1.0, h = 0.6, d = 0.8, color = 0x264b8c, metalness = 0.15, roughness = 0.5 } = {}) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(w, h, d);
  const mat = new THREE.MeshStandardMaterial({ color, metalness, roughness });
  const box = new THREE.Mesh(geo, mat);
  box.castShadow = true; box.receiveShadow = true;
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  group.add(box, edge);
  return group;
}`,
  spring_coil: `// [积木 spring_coil] 连续伸缩螺旋弹簧：每帧调用 update(startVec3, endVec3) 保证两端严密贴合，绝不跳回原长
function createSpringCoil(THREE, { coils = 10, radius = 0.22, color = 0xdce0df } = {}) {
  const segments = coils * 16;
  const positions = new Float32Array((segments + 1) * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
  const dir = new THREE.Vector3(), up = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  line.updateEndpoints = (start, end) => {
    dir.subVectors(end, start);
    const len = Math.max(dir.length(), 0.05);
    const axis = dir.clone().divideScalar(len);
    up.set(Math.abs(axis.y) < 0.9 ? 0 : 1, Math.abs(axis.y) < 0.9 ? 1 : 0, 0);
    u.crossVectors(axis, up).normalize();
    v.crossVectors(axis, u).normalize();
    const pos = geo.attributes.position.array;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = t * coils * Math.PI * 2;
      const r = (i === 0 || i === segments) ? 0 : radius;
      const cx = start.x + dir.x * t + (u.x * Math.cos(angle) + v.x * Math.sin(angle)) * r;
      const cy = start.y + dir.y * t + (u.y * Math.cos(angle) + v.y * Math.sin(angle)) * r;
      const cz = start.z + dir.z * t + (u.z * Math.cos(angle) + v.z * Math.sin(angle)) * r;
      pos[i * 3] = cx; pos[i * 3 + 1] = cy; pos[i * 3 + 2] = cz;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return line;
}`,
  conveyor_belt: `// [积木 conveyor_belt] 传送带框架与条纹皮带，每帧调用 advanceBelt(vBelt * dt)
function createConveyorBelt(THREE, { length = 8, width = 1.8, radius = 0.35, color = 0x205749 } = {}) {
  const group = new THREE.Group();
  const belt = new THREE.Mesh(new THREE.BoxGeometry(length, radius * 2, width), new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));
  const rollerGeo = new THREE.CylinderGeometry(radius, radius, width * 1.04, 24);
  rollerGeo.rotateX(Math.PI / 2);
  const rollerMat = new THREE.MeshStandardMaterial({ color: 0xdce0df, metalness: 0.85, roughness: 0.25 });
  const r1 = new THREE.Mesh(rollerGeo, rollerMat); r1.position.x = -length / 2;
  const r2 = new THREE.Mesh(rollerGeo, rollerMat); r2.position.x = length / 2;
  group.add(belt, r1, r2);
  const cleats = [];
  const count = Math.max(6, Math.round(length * 1.2));
  for (let i = 0; i < count; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, width * 0.96), new THREE.MeshStandardMaterial({ color: 0xbc853e }));
    c.position.y = radius + 0.02;
    group.add(c); cleats.push(c);
  }
  let phase = 0;
  group.advanceBelt = (ds) => {
    phase = ((phase + ds) % length + length) % length;
    r1.rotation.z -= ds / radius; r2.rotation.z -= ds / radius;
    for (let i = 0; i < cleats.length; i++) {
      const offset = ((phase + (i / cleats.length) * length) % length) - length / 2;
      cleats[i].position.x = offset;
    }
  };
  group.advanceBelt(0);
  return group;
}`,
  pendulum_rig: `// [积木 pendulum_rig] 摆架 + 轻线 + 摆球（默认苗银材质，可根据主题覆盖）
function createPendulumRig(THREE, { pivotY = 4.2, bobRadius = 0.28, bobColor = 0xdce0df, metalness = 0.92, roughness = 0.22 } = {}) {
  const group = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.24), new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.72 }));
  bar.position.y = pivotY + 0.07;
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, pivotY, 0), new THREE.Vector3(0, pivotY - 2, 0)]);
  const cord = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x264b8c }));
  const bob = new THREE.Mesh(new THREE.SphereGeometry(bobRadius, 28, 28), new THREE.MeshStandardMaterial({ color: bobColor, metalness, roughness }));
  group.add(bar, cord, bob);
  group.setBobPosition = (x, y, z = 0) => {
    bob.position.set(x, y, z);
    const p = lineGeo.attributes.position.array;
    p[3] = x; p[4] = y; p[5] = z;
    lineGeo.attributes.position.needsUpdate = true;
  };
  return group;
}`,
  arc_track: `// [积木 arc_track] 圆弧/拱桥轨道：圆心 (cx, cy, 0)，半径 R，起止角 [startAngle, endAngle]
function createArcTrack(THREE, { cx = 0, cy = 0, radius = 4, startAngle = 0, endAngle = Math.PI, segments = 48, tubeRadius = 0.14, color = 0xa84f39 } = {}) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / segments);
    pts.push(new THREE.Vector3(cx + radius * Math.cos(a), cy + radius * Math.sin(a), 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, tubeRadius, 12, false), new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.1 }));
  return { mesh, pts };
}`,
  em_field_zone: `// [积木 em_field_zone] 半透明电磁场边界框 + 场向标线（学术蓝纯净风）
function createEmFieldZone(THREE, { width = 8, height = 6, depth = 4, color = 0x38bdf8, opacity = 0.12 } = {}) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(width, height, depth);
  const box = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65 }));
  group.add(box, edges);
  return group;
}`,
  gas_cylinder: `// [积木 gas_cylinder] 半透明气缸 + 可移动金属活塞
function createGasCylinder(THREE, { radius = 1.2, height = 4.2, color = 0x38bdf8 } = {}) {
  const group = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 32, 1, true), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  wall.position.y = height / 2;
  const bottom = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.12, 32), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 }));
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.22, 32), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }));
  group.add(wall, bottom, piston);
  group.setPistonY = (y) => { piston.position.y = Math.max(0.2, Math.min(height - 0.15, y)); };
  group.setPistonY(height * 0.55);
  return group;
}`,
  vector_arrow: `// [积木 vector_arrow] 安全矢量箭头更新器（零向量自动隐藏，绝不产生 NaN）
function updateSafeArrow(THREE, arrow, origin, vec, scale = 0.35) {
  const mag = vec.length();
  if (!Number.isFinite(mag) || mag < 1e-4) { arrow.visible = false; return; }
  arrow.visible = true;
  arrow.position.copy(origin);
  arrow.setDirection(vec.clone().divideScalar(mag));
  const len = Math.min(4.5, Math.max(0.35, mag * scale));
  arrow.setLength(len, Math.min(0.32, len * 0.28), Math.min(0.18, len * 0.18));
}`
};
function getCatalogSummary({ allowVectorArrow = true } = {}) {
  return SNIPPET_CATALOG.filter((item) => allowVectorArrow || item.id !== "vector_arrow").map((item) => `- ${item.id}（${item.name}）：${item.useWhen}`).join("\n");
}
function selectSnippetsForCoder(requestedIds = [], domain = "abstract_general", { allowVectorArrow = true } = {}) {
  const validIds = new Set(SNIPPET_CATALOG.map((item) => item.id));
  const picked = [];
  for (const id of requestedIds || []) {
    if (typeof id === "string" && validIds.has(id) && !picked.includes(id)) {
      if (!allowVectorArrow && id === "vector_arrow") continue;
      picked.push(id);
    }
  }
  if (allowVectorArrow && !picked.includes("vector_arrow")) picked.push("vector_arrow");
  if (picked.length <= 1 && domain === "electromagnetism" && !picked.includes("em_field_zone")) picked.unshift("em_field_zone");
  if (picked.length <= 1 && domain === "thermodynamics" && !picked.includes("gas_cylinder")) picked.unshift("gas_cylinder");
  return picked.slice(0, 5).map((id) => ({
    id,
    code: SNIPPET_CODE[id]
  }));
}

// server/ragOrchestrator.js
async function loadStyleLibrary() {
  return rag2_style_library_default;
}
function extractJsonObject2(rawText) {
  const clean = String(rawText ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start === -1 || end <= start) {
    throw new Error("未找到合法的 JSON 对象边界");
  }
  return JSON.parse(clean.slice(start, end + 1));
}
function validatePhysicsPlan(plan) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return { ok: false, errors: ["规划输出必须是 JSON 对象"] };
  }
  if (typeof plan.title !== "string" || !plan.title.trim()) errors.push("缺少 title 字符串");
  if (!Array.isArray(plan.objects) || plan.objects.length === 0) errors.push("objects 必须是非空数组");
  if (!Array.isArray(plan.phases) || plan.phases.length === 0) {
    errors.push("phases 必须包含至少 1 个物理运动/演化阶段");
  } else {
    plan.phases.forEach((phase, idx) => {
      if (!phase || typeof phase.name !== "string" || !phase.name.trim()) {
        errors.push(`phases[${idx}] 缺少阶段名称 name`);
      }
      if (!phase || typeof phase.equations !== "string" && !Array.isArray(phase.equations)) {
        errors.push(`phases[${idx}] 缺少核心方程 equations`);
      }
    });
  }
  const bounds = plan.presentationBounds;
  const validVec = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n));
  if (!bounds || !validVec(bounds.min) || !validVec(bounds.max) || bounds.min.some((v, i) => v >= bounds.max[i])) {
    errors.push("presentationBounds 必须是有限三维数组且满足 min < max");
  }
  return { ok: errors.length === 0, errors };
}
function buildPlannerMessages({ questionText, description, structured, dimension, instruction, domainInfo, theme }) {
  const isMechanics = domainInfo.domain === "kinematics_mechanics";
  const catalog = getCatalogSummary({ allowVectorArrow: !isMechanics });
  const systemPrompt = [
    "你是资深高中物理教研专家与 3D 交互场景架构师。你的唯一职责是做最严谨的物理推导、运动分阶段拆解与 3D/2D 结构蓝图规划。",
    "【最高红线】",
    "1. 物理规律、受力分析、守恒定律、临界条件、阶段衔接必须 100% 符合人教版高中物理标准，绝不编造题目没有的条件。",
    "2. 明确每个阶段的微分/代数运动方程、切换临界条件、无冲量状态衔接规则（如离边条件看球心投影、弹簧端点随物体连续伸缩、不可跳变重置）。",
    isMechanics ? "3. 【力学/运动学定性情景铁律】默认 3D/2D 情景画布只做纯净「定性现象演示」，严禁规划挂在运动物体上的受力箭头（ArrowHelper）、速度/加速度矢量或浮动文字标签；受力与定量描述留待教师确认定性无误后在独立定量画布展现。" : "3. 场景元素需围绕当前学科核心物理现象清晰表达，避免无关文字遮挡物理主体。",
    domainInfo.allowGuizhouStyle ? theme.id === "guizhou-craft" ? `4. 视觉主题为【${theme.name}（浮玉桥宣纸暖阳风）】：遵循「${theme.pedagogyPattern}」，页面底色 ${theme.palette.paperBg}、卡片 ${theme.palette.cardSurface}、松绿主色 ${theme.palette.pineGreen}、墨绿主字 ${theme.palette.textPrimary}、丹霞赭 ${theme.palette.danxiaOchre}、暖金 ${theme.palette.warmGold}，画布天光渐变 ${theme.palette.skyTop} → ${theme.palette.skyHorizon}；可克制选用原木 ${theme.palette.timberBrown}、苗银（metalness 0.92 / roughness 0.22）等材质，严禁使用深蓝/纯黑科技风背景，严禁堆砌无关地标或改变任何物理参数。` : `4. 视觉主题为【${theme.name}（浮玉桥宣纸暖阳风 · 纯净实验台）】：整体页面、顶栏、卡片、按钮与 3D/2D 场景严格采用浮玉桥暖阳宣纸色系（页面底 ${theme.palette.paperBg}、卡片 ${theme.palette.cardSurface}、松绿主色 ${theme.palette.pineGreen}、墨绿主字 ${theme.palette.textPrimary}、暖金 ${theme.palette.warmGold}、丹霞赭 ${theme.palette.danxiaOchre}），严禁使用深蓝/纯黑科技风或霓虹风格！同时当前属于${domainInfo.label}，严禁堆砌无关亭台楼阁或贵州地标。` : `4. 视觉主题为【${theme.name}（电磁学实验室）】：当前属于${domainInfo.label}，严禁引入任何贵州风土、蜡染、银饰或地标元素！保持纯净高对比学术深蓝实验室风格（${JSON.stringify(theme.palette)}）。`,
    "5. 必须严格输出单个标准 JSON 对象，不得包含 Markdown 代码围栏或额外说明文字。",
    "",
    "JSON Schema：",
    "{",
    '  "title": "不超过18字的场景标题",',
    '  "physicsDomain": "力学/电磁学/热力学等具体知识点",',
    '  "dimension": "2D 或 3D",',
    '  "idealizedAssumptions": ["理想化假设1", "理想化假设2"],',
    '  "parameters": [{"name": "参数名", "symbol": "符号", "value": "数值或示意值", "unit": "单位", "isDemoValue": false}],',
    '  "objects": [{"id": "obj1", "name": "物体名", "geometry": "几何形状与尺寸", "materialTheme": "对应主题材质与色号", "initialState": "初始位置与速度"}],',
    '  "phases": [{"name": "阶段名", "equations": "核心运动/场方程", "transitionCondition": "切换到下一阶段的精确临界条件", "qualitativeVisual": "该阶段在纯净情景画布中肉眼可见的运动现象"}],',
    '  "snippetIds": ["从下方积木目录中挑选 1~4 个最匹配的 ID"],',
    '  "camera": {"type": "OrthographicCamera 或 PerspectiveCamera", "position": [x,y,z], "target": [x,y,z]},',
    '  "presentationBounds": {"min": [x,y,z], "max": [x,y,z]}',
    "}",
    "",
    "可选物理构件积木目录（仅填 ID）：",
    catalog
  ].join("\n");
  const userParts = [
    `演示维度要求：严格 ${dimension}（${dimension === "2D" ? "必须使用 OrthographicCamera 且 enableRotate = false" : "必须使用 PerspectiveCamera 与 OrbitControls"}）`
  ];
  if (questionText) userParts.push(`【题目原文】
${questionText}`);
  if (description && description !== questionText) userParts.push(`【教师补充描述】
${description}`);
  if (instruction) userParts.push(`【教师定制修改要求】
${instruction}`);
  if (structured) userParts.push(`【规则抽取辅助信息（unknown 不得擅自捏造）】
${JSON.stringify(structured)}`);
  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userParts.join("\n\n") }
  ];
}
function buildCoderMessages({
  questionText,
  description,
  structured,
  dimension,
  instruction,
  previousSceneCode,
  previousHistory,
  domainInfo,
  theme,
  plan,
  snippets,
  enrichQuantitative = false
}) {
  const is2D = dimension === "2D";
  const styleBlock = domainInfo.allowGuizhouStyle ? theme.id === "guizhou-craft" ? `【视觉美学 · ${theme.name}（浮玉桥宣纸暖阳风 · 必须严格遵循）】
- 教学范式：${theme.pedagogyPattern}
- 页面与 UI 暖色令牌（直接写入 :root CSS 变量）：
  * 页面宣纸底色 background: ${theme.palette.paperBg}；卡片/顶栏/控制条纸白底 ${theme.palette.cardSurface}；柔和边框 1px solid ${theme.palette.borderColor}；圆角 14px~16px
  * 主文字墨绿 ${theme.palette.textPrimary}；次要说明文字灰绿 ${theme.palette.textMuted}；主按钮松绿背景 ${theme.palette.pineGreen}（悬停 ${theme.palette.pineHover}，白字 #FFFEFA）；次级按钮 #FFFEFA 底 + #DCE4D9 边框
  * 标题字体优先衬线宋体（'Noto Serif CJK SC', 'Songti SC', SimSun, serif）；数据高亮色块：青碧 ${theme.palette.poolTeal}（淡底 ${theme.palette.poolTealBg}）、丹霞赭 ${theme.palette.danxiaOchre}（淡底 ${theme.palette.danxiaBg}）、暖金 ${theme.palette.warmGold}（淡底 ${theme.palette.warmGoldBg}）
- 3D/2D 画布暖阳氛围：
  * 画布背景使用晨雾暖阳浅色渐变（如 CSS background: linear-gradient(${theme.palette.skyTop}, ${theme.palette.skyHorizon} 62%, ${theme.palette.canvasBg})，或 Three.js 暖米白/浅青雾底色 0xEEF1E8 / 0xE8DBB6 + 柔和暖日光 DirectionalLight(${theme.palette.sunLight}) + HemisphereLight(${theme.palette.hemiSky}, ${theme.palette.hemiGround})）
  * 【严禁科技风】绝对禁止深蓝/纯黑科技感背景（如 #0F1A2E、#0B1220、#000000）、霓虹青发光边框或赛博网格！
- 材质参数：苗银金属（color: 0xdce0df, metalness: 0.92, roughness: 0.22），原木（${theme.palette.timberBrown}），丹霞青石（${theme.palette.danxiaOchre}），矢量对比色（仅用于独立定量受力分析图：支持力 ${theme.palette.poolTeal}，重力 ${theme.palette.danxiaOchre}，速度 ${theme.palette.indigoBatik}，合力 ${theme.palette.batikGold}）
- 严禁堆砌与题意无关的亭台地标，以物理清晰和教学正确为绝对优先。` : `【视觉美学 · ${theme.name}（浮玉桥宣纸暖阳风 · 纯净实验台 · 必须严格遵循）】
- 教学范式：${theme.pedagogyPattern}
- 页面与 UI 暖色令牌（直接写入 :root CSS 变量）：
  * 页面宣纸底色 background: ${theme.palette.paperBg}；卡片/顶栏/控制条纸白底 ${theme.palette.cardSurface}；柔和边框 1px solid ${theme.palette.borderColor}；圆角 14px~16px
  * 主文字墨绿 ${theme.palette.textPrimary}；次要说明文字灰绿 ${theme.palette.textMuted}；主按钮松绿背景 ${theme.palette.pineGreen}（悬停 ${theme.palette.pineHover}，白字 #FFFEFA）；次级按钮 #FFFEFA 底 + #DCE4D9 边框
  * 标题字体优先衬线宋体（'Noto Serif CJK SC', 'Songti SC', SimSun, serif）；数据高亮色块：青碧 ${theme.palette.poolTeal}（淡底 ${theme.palette.poolTealBg}）、丹霞赭 ${theme.palette.danxiaOchre}（淡底 ${theme.palette.danxiaBg}）、暖金 ${theme.palette.warmGold}（淡底 ${theme.palette.warmGoldBg}）
- 3D/2D 画布暖阳氛围：
  * 画布采用温润明亮的宣纸暖米色或浅晨雾暖阳渐变（${theme.palette.canvasBg} / ${theme.palette.skyTop} → ${theme.palette.skyHorizon}）与柔和暖日光（${theme.palette.sunLight}）。
  * 【严禁科技风】绝对禁止深蓝/纯黑科技感背景（如 #0F1A2E、#0B1220）或霓虹发光样式！
  * 【暗室光学局部兜底】仅在双缝干涉、光谱、暗室光路等必须深底衬托亮纹的场景中，允许光屏/暗盒局部内部采用深黛墨绿 ${theme.palette.darkOpticalScreen} 衬托亮纹，但外层页面、顶栏、卡片与底部控制条仍必须保持宣纸暖底 ${theme.palette.paperBg}。
- 当前学科为 ${domainInfo.label}，严禁加入与题意无关的亭台楼阁、苗银、蜡染或建筑地标装饰，保持洁净温润的物理实验台。` : `【视觉美学 · ${theme.name}（零贵州风土）】
- 当前学科为 ${domainInfo.label}，严禁加入任何贵州风土、苗银、蜡染、建筑地标等装饰元素！
- 推荐色卡：学术深蓝背景 ${theme.palette.canvasBg}，主蓝 ${theme.palette.primaryBlue}，网格线 ${theme.palette.gridLine}，高亮青 ${theme.palette.cyanAccent}，电场/高亮琥珀 ${theme.palette.amberAccent}，矢量色（仅用于独立定量受力分析图：速度 #22C55E，受力 #EF4444，磁场 #38BDF8）。`;
  const isMechanics = domainInfo.domain === "kinematics_mechanics";
  const qualitativeOrQuantRule = enrichQuantitative ? `4. 【定量分析双画布增量扩展铁律（极重要）】：
   - 必须在**完整保留原定性 HTML 的 3D/2D 物理情景、物体模型与运动方程**的基础上做增量丰富，严禁破坏原有流畅动画！
   - 【绝对禁止】仍严禁在原定性情景的运动物体上叠加受力箭头（ArrowHelper）、速度/加速度矢量或浮动标注！原定性情景画布必须保持纯净！
   - 【必须新增切换 UI】在顶栏或底栏显著位置增加一键切换按钮：「定性情景」 / 「定量分析（受力与运动）」（默认显示「定性情景」，点击即可在两个独立画布间平滑切换，且切换时不得重置仿真时钟）。
   - 【独立定量分析画布】切入「定量分析」后，全区域展示独立、清晰、不遮挡实物的定量分析视图（Flex/Grid 分区），包含：
     (a) 独立质点受力分析图画布（2D Canvas 或 SVG FBD）：将研究对象抽象为质点（圆点/小方块），随仿真时钟实时动态绘制各分力/合力矢量箭头（如 mg、F_N、f、T 等）及正交分解虚线与规范符号；
     (b) 机械运动定量描述与实时数据区：实时同步当前时刻的位移、速率、加速度、支持力/拉力数值、当前物理阶段与核心公式推导，以及一条简洁的实时运动或受力变化曲线（2D Canvas 绘图）；
   - 两个画布共享同一套物理状态与底部横排播放/暂停/重置/倍速控制条（所有按钮横向排列、white-space:nowrap，禁止竖排挤压）。` : isMechanics ? `4. 【力学/运动学定性情景纯净铁律与防遮挡分区（极重要）】：
   - 本阶段仅构建纯净的「定性情景演示」画布！**绝对禁止**在运动物体上直接绘制受力箭头（严禁在 3D 物体上挂 THREE.ArrowHelper）、速度/加速度矢量箭头或浮动文字标注！物体与装置只需以干净、直观的物理形态呈现真实运动过程。
   - 不在本阶段堆砌复杂的受力分析图或大段定量公式侧边栏（定量分析将在教师确认定性准确后再按需扩展到独立画布）；页面仅保留三区严格 Flex 分区：极简顶栏（标题 + 计时） + 满宽纯净 3D/2D 情景画布 + 底部横排控制条（播放/暂停、重置、0.5×/1×/2×、视角复位）。
   - 严禁将任何卡片或按钮用 "position:absolute/fixed" 悬浮盖住画布主体；所有控制按钮必须横向排列（"display:flex; flex-wrap:wrap; align-items:center; gap:8px"）且文字 "white-space:nowrap"。
   - 监听画布容器尺寸变化（window resize 与 ResizeObserver），按容器真实宽高更新 renderer 与 camera，保证所有主要物理对象完整居中在画布视野内。` : `4. 【页面分区与防遮挡铁律（极重要）】：
   - 整个 HTML 页面必须采用严格的 Flex/Grid 分区布局，将「3D/2D 渲染画布」「读数卡片」「底部横排控制条」物理隔离，严禁悬浮遮挡画布主体。
   - 所有控制按钮必须横向排列（"display:flex; flex-wrap:wrap; align-items:center; gap:8px"）且文字 "white-space:nowrap"。
   - 监听画布容器尺寸变化（window resize 与 ResizeObserver），按容器真实宽高更新 renderer 与 camera，保证所有主要物理对象完整居中在画布视野内。`;
  const systemPrompt = `你是精通高中物理与 Three.js r128 的前端工程大师。根据题目与物理蓝图，生成可直接运行且支持离线导出的完整单文件 HTML 演示。

【工程硬契约（违反任意一条会导致体检失败）】
1. 仅输出可被 JSON.parse 直接解析的标准 JSON，禁止任何 Markdown 围栏、前言或解释：
   {"sceneMetadata":{"title":"<=20字","objects":["主要物体"],"parameters":[{"name":"参数","value":"值"}],"description":"<=30字","presentationBounds":{"min":[x,y,z],"max":[x,y,z]}},"sceneCode":"<!doctype html>...</html>"}
2. sceneCode 必须严格按顺序使用普通 <script> 引入且仅允许这两个外部地址（不得使用 type="module"、<link href>、fetch、import()、@import、iframe）：
   <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"><\/script>
   <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"><\/script>
3. 相机与维度铁律（${dimension}）：
   ${is2D ? "- 必须且仅使用 THREE.OrthographicCamera（代码中严禁出现 PerspectiveCamera 字样），建立正视/侧视平面视角，并显式设置 controls.enableRotate = false（保留缩放与平移）。presentationBounds 的 z 轴必须满足 min < max（如 -1 到 1）。" : "- 必须且仅使用 THREE.PerspectiveCamera（代码中严禁出现 OrthographicCamera 字样）与 THREE.OrbitControls，允许旋转、缩放、平移。"}
${qualitativeOrQuantRule}
5. 动画与物理精度：
   - 仅保留一条 requestAnimationFrame 循环；每帧按 dt * (window.speedMultiplier || 1) 推进，dt 上限 clamp 到 0.05s，复杂过程用子步积分防穿透。
   - 信息栏与控制条文字保持简短清晰（严禁放长篇大论或题目原文）。
   - 弹簧两端必须每帧跟随物体连续伸缩；支撑面离边看球心投影；无冲量状态切换继承上一阶段位置与速度。
   - 若 window.PhysicsSceneHelpers 存在，优先调用 fitCameraToBounds / registerScene，但不存在时也能独立正常运行。
   - 绝不能产生 NaN / Infinity；若 WebGL 或 THREE 加载失败，在页面显示友好错误提示。
   - 严禁在外层使用静默吞错的 try/catch（若捕获初始化异常，处理提示后必须重新 throw 抛出，让宿主沙盒能第一时间拿到准确错误并自动修复）。

${styleBlock}`;
  const userSections = [];
  if (questionText) userSections.push(`【题目原文】
${questionText}`);
  if (description && description !== questionText) userSections.push(`【教师补充描述】
${description}`);
  if (plan) {
    userSections.push(`【节点 2 物理内核与 3D 规划蓝图（请严格按其中的分阶段方程、临界条件与参数落实）】
${JSON.stringify(plan, null, 2)}`);
  } else if (structured) {
    userSections.push(`【结构化辅助信息（规划已降级，请直接严谨推导物理过程）】
${JSON.stringify(structured)}`);
  }
  if (snippets.length > 0 && !enrichQuantitative) {
    userSections.push(`【可复用物理构件参考积木（按需采用并融入单文件内联 script）】
${snippets.map((s) => s.code).join("\n\n")}`);
  }
  if (enrichQuantitative && previousSceneCode) {
    userSections.push([
      "【增量加入定量分析画布模式】",
      "教师已确认下方定性情景演示准确无误，现在请求在保持原定性情景纯净（物体上绝不画箭头）的前提下，增量新增「定性情景 / 定量分析」一键切换按钮及独立「定量分析」画布（含实时 2D 质点受力分析图 + 机械运动定量描述与实时曲线），并与原定性情景共享仿真时钟。",
      instruction ? `【教师补充要求】${instruction}` : "",
      `【已确认准确的定性演示 HTML 代码】
${previousSceneCode}`
    ].filter(Boolean).join("\n"));
  } else if (instruction) {
    if (previousSceneCode) {
      userSections.push(`【增量修改模式】请优先基于下方既有代码保留未修改的物理与交互，落实本次教师意见：
【此前修改历史】${JSON.stringify(previousHistory || [])}
【本次教师意见】${instruction}
【当前场景代码】
${previousSceneCode}`);
    } else {
      userSections.push(`【教师二次定制要求（已绕过本地成品整页，请重新合成满足该定制要求的专属演示）】
${instruction}`);
    }
  }
  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userSections.join("\n\n") }
  ];
}
function buildRepairMessages({ questionText, description, dimension, sceneCode, sceneMetadata, errors }) {
  return [
    {
      role: "system",
      content: `你是 Three.js r128 与高中物理代码修复专家。下面这份单文件 HTML 物理演示在体检或首帧运行时报错。
请你只针对报错列表做最小精准修复，保留原有物理逻辑、数值、画面与交互，修复所有语法、依赖、相机维度与运行时缺陷，同时确保定性情景物体上不叠加受力/运动箭头、控制条横排不遮挡物理主体，且禁止静默吞错的 try/catch。
严格返回标准 JSON（禁止 Markdown 围栏与额外文字）：
{"sceneMetadata":${JSON.stringify(sceneMetadata || { title: "物理交互演示", objects: ["物理对象"], parameters: [], description: "", presentationBounds: { min: [-6, -2, -4], max: [6, 6, 4] } })},"sceneCode":"完整修复后的 <!doctype html>...</html>"}`
    },
    {
      role: "user",
      content: [
        `目标维度：${dimension}`,
        questionText ? `题目：${questionText}` : "",
        description && description !== questionText ? `补充描述：${description}` : "",
        `【必须修复的错误列表】
${errors.map((e, i) => `${i + 1}. ${e}`).join("\n")}`,
        `【待修复 HTML 代码】
${sceneCode}`
      ].filter(Boolean).join("\n\n")
    }
  ];
}
function normalizeSceneParams(params = {}) {
  const questionText = String(params.questionText ?? "").trim();
  const description = String(params.description ?? "").trim();
  const dimension = params.dimension === "2D" ? "2D" : "3D";
  const instruction = String(params.instruction ?? "").trim();
  const qualityTier = ["basic", "enhanced", "premium"].includes(params.qualityTier) ? params.qualityTier : "basic";
  const enrichQuantitative = Boolean(params.enrichQuantitative);
  const isUpgrade = qualityTier !== "basic";
  const isModification = Boolean(params.isModification || instruction || params.previousSceneCode || enrichQuantitative);
  return {
    questionText,
    description,
    primaryText: questionText || description,
    dimension,
    instruction,
    qualityTier,
    enrichQuantitative,
    isUpgrade,
    isModification,
    bypassCache: Boolean(params.bypassCache || params.skipCache || isUpgrade || enrichQuantitative),
    skipLocalAsset: Boolean(params.skipLocalAsset || isModification || isUpgrade),
    forcePureStyle: Boolean(params.forcePureStyle),
    structured: params.structured,
    effectivePreviousCode: qualityTier === "premium" ? null : params.previousSceneCode || null,
    previousHistory: qualityTier === "premium" ? [] : params.previousHistory || []
  };
}
function planSummaryOf(plan, snippetIds, fallbackDomain = "") {
  if (!plan) return null;
  return {
    title: plan.title,
    physicsDomain: plan.physicsDomain || fallbackDomain,
    phaseCount: plan.phases.length,
    phases: plan.phases.map((p) => p.name).slice(0, 6),
    idealizedAssumptions: plan.idealizedAssumptions || [],
    snippetIds
  };
}
function buildFinalPayload({
  checkpoint,
  validated,
  snippetIds,
  coderModel,
  coderUsage,
  fallbackUsed,
  fallbackReason,
  selfHealed
}) {
  const { params, cacheKey, domainInfo, theme, plannerProvider, plannerModel, plannerUsage, plannerDegraded, plannerDegradeReason, plan, startedAt } = checkpoint;
  const planSummary = planSummaryOf(plan, snippetIds, domainInfo.label);
  return {
    is_local_asset: false,
    cached: false,
    cacheKey,
    sceneCode: validated.sceneCode,
    sceneMetadata: validated.sceneMetadata,
    pipeline: {
      route: "orchestrated",
      qualityTier: params.qualityTier,
      hasQuantitative: params.enrichQuantitative,
      plannerProvider,
      domain: domainInfo.domain,
      domainLabel: domainInfo.label,
      allowGuizhouStyle: domainInfo.allowGuizhouStyle,
      themeId: theme.id,
      themeName: theme.name,
      plannerModel,
      plannerDegraded,
      plannerDegradeReason,
      coderModel,
      fallbackUsed,
      fallbackReason,
      selfHealed,
      warnings: validated.warnings,
      planSummary,
      usage: {
        planner: plannerUsage,
        coder: coderUsage
      },
      elapsedMs: Math.round(Date.now() - startedAt)
    }
  };
}
async function persistSceneCache(store, { checkpoint, validated, snippetIds, coderModel, fallbackUsed }) {
  const { params, domainInfo, theme, plannerModel, plannerDegraded } = checkpoint;
  const shouldWriteCache = !params.enrichQuantitative && !params.instruction && (!params.effectivePreviousCode || params.isUpgrade);
  if (!shouldWriteCache) return;
  const publicCacheKey = await buildSceneCacheKey({
    questionText: params.questionText,
    description: params.description,
    dimension: params.dimension,
    instruction: "",
    forcePureStyle: params.forcePureStyle
  });
  await store.setScene(publicCacheKey, {
    sceneCode: validated.sceneCode,
    sceneMetadata: validated.sceneMetadata,
    qualityTier: params.qualityTier,
    domain: domainInfo.domain,
    themeId: theme.id,
    plannerModel,
    coderModel,
    degraded: plannerDegraded,
    fallbackUsed,
    planSummary: planSummaryOf(checkpoint.plan, snippetIds, domainInfo.label)
  });
}
async function runPlanStage(rawParams, {
  env = define_process_env_default,
  index = null,
  cacheStore = null,
  onEvent = () => {
  },
  signal,
  deadlineAt,
  streamIdleMs = 25e3
} = {}) {
  const startedAt = Date.now();
  const params = normalizeSceneParams(rawParams);
  const {
    questionText,
    description,
    primaryText,
    dimension,
    instruction,
    qualityTier,
    enrichQuantitative,
    bypassCache,
    skipLocalAsset,
    forcePureStyle
  } = params;
  if (!primaryText) {
    throw new Error("缺少题目文本或物理情境描述");
  }
  const store = cacheStore ?? getDefaultSceneCache();
  const cacheKey = await buildSceneCacheKey({
    questionText,
    description,
    dimension,
    instruction,
    forcePureStyle
  });
  if (!bypassCache && !params.effectivePreviousCode) {
    onEvent("stage", { stage: "cache_check", label: "正在检索本地历史缓存…", qualityTier });
    const cached = await store.getScene(cacheKey);
    if (cached?.sceneCode) {
      const payload = {
        is_local_asset: false,
        cached: true,
        cacheKey,
        sceneCode: cached.sceneCode,
        sceneMetadata: cached.sceneMetadata,
        pipeline: {
          route: "cache",
          qualityTier: cached.qualityTier || "basic",
          domain: cached.domain,
          themeId: cached.themeId,
          plannerModel: cached.plannerModel,
          coderModel: cached.coderModel,
          plannerDegraded: Boolean(cached.degraded),
          fallbackUsed: Boolean(cached.fallbackUsed),
          selfHealed: false,
          planSummary: cached.planSummary,
          elapsedMs: Math.round(Date.now() - startedAt)
        }
      };
      onEvent("result", payload);
      return { done: true, result: payload };
    }
  }
  if (!skipLocalAsset) {
    onEvent("stage", { stage: "local_route", label: "正在检索本地精品物理模型库…" });
    const assetIndex = index ?? await loadLocalAssetIndex();
    const route = routeQuestion(primaryText, assetIndex);
    if (route.kind === "local") {
      const payload = {
        is_local_asset: true,
        cached: false,
        route: route.branch,
        asset: { ...route.model, html_url: route.model.htmlPath },
        matched_terms: route.matchedTerms,
        score: route.score,
        pipeline: {
          route: route.branch,
          modelId: route.model.id,
          elapsedMs: Math.round(Date.now() - startedAt)
        }
      };
      onEvent("result", payload);
      return { done: true, result: payload };
    }
  }
  const domainInfo = classifyPhysicsDomain(questionText, {
    extraText: `${description}
${instruction}`,
    forcePureStyle
  });
  const styleLib = await loadStyleLibrary();
  const theme = styleLib.themes[domainInfo.themeId] || styleLib.themes["guizhou-warm"];
  onEvent("stage", {
    stage: "domain_gate",
    label: `学科判定：${domainInfo.label} · 启用${theme.name}`,
    domain: domainInfo.domain,
    domainLabel: domainInfo.label,
    allowGuizhouStyle: domainInfo.allowGuizhouStyle,
    themeId: theme.id,
    themeName: theme.name
  });
  let plan = null;
  let plannerModel = null;
  let plannerUsage = null;
  let plannerDegraded = false;
  let plannerDegradeReason = null;
  const skipPlannerForRefine = (qualityTier === "enhanced" || enrichQuantitative) && Boolean(params.effectivePreviousCode);
  const plannerProvider = qualityTier === "premium" ? "qwen-premium" : "deepseek";
  const plannerEffort = qualityTier === "basic" ? "low" : "high";
  if (skipPlannerForRefine) {
    onEvent("stage", {
      stage: "planned",
      qualityTier,
      enrichQuantitative,
      label: enrichQuantitative ? "保留已确认的定性情景，等待进入「定量分析」独立画布增量生成…" : "一般满意精修档：保留当前场景结构，等待进入高强度定向精修…"
    });
  } else {
    onEvent("stage", {
      stage: "planning",
      qualityTier,
      plannerProvider,
      label: qualityTier === "premium" ? "正在使用高参数模型 qwen4-max（高强度思考）重新推导物理蓝图，可能会耗费更多时间，请稍等…" : plannerEffort === "high" ? "物理规划引擎 deepseek-flash（高强度思考）正在推导方程与 3D 结构蓝图…" : "基础极速档：deepseek-flash 正在快速推导物理方程与 3D 蓝图…"
    });
    const plannerBaseMessages = buildPlannerMessages({
      questionText,
      description,
      structured: params.structured,
      dimension,
      instruction,
      domainInfo,
      theme
    });
    let lastPlanErrors = [];
    let lastPlanRaw = "";
    const plannerDeadline = deadlineAt ? Math.min(deadlineAt, Date.now() + 1e5) : Infinity;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const remaining = plannerDeadline - Date.now();
      if (remaining <= 0) break;
      try {
        const messages = attempt === 1 ? plannerBaseMessages : [
          ...plannerBaseMessages,
          { role: "assistant", content: lastPlanRaw.slice(0, 3e3) || "{}" },
          {
            role: "user",
            content: `上一次规划 JSON 未通过校验，请立即修正并仅输出合法 JSON：
${lastPlanErrors.map((e, i) => `${i + 1}. ${e}`).join("\n")}`
          }
        ];
        let lastEmitAt = 0;
        const planRes = await callPlannerModel({
          messages,
          env,
          provider: plannerProvider,
          reasoningEffort: plannerEffort,
          timeoutMs: Number.isFinite(remaining) ? remaining : void 0,
          streamIdleMs: Number.isFinite(remaining) ? streamIdleMs : void 0,
          signal,
          onReasoningDelta: (_chunk, totalLen) => {
            const now = Date.now();
            if (now - lastEmitAt > 600) {
              lastEmitAt = now;
              onEvent("progress", {
                stage: "planning",
                qualityTier,
                thinkingChars: totalLen,
                attempt,
                label: qualityTier === "premium" ? `高参数模型 qwen4-max 深度思考中（已思考 ${totalLen} 字，耗时稍长请耐心等待）…` : `物理规划推导中（已思考 ${totalLen} 字）…`
              });
            }
          }
        });
        plannerModel = planRes.model;
        plannerUsage = planRes.usage;
        lastPlanRaw = planRes.content || "";
        console.log(`[orchestrator][planner] tier=${qualityTier} provider=${plannerProvider} attempt=${attempt} model=${plannerModel} elapsed=${planRes.elapsedMs}ms finish=${planRes.finishReason} reasoning=${planRes.reasoning?.length || 0} content=${lastPlanRaw.length}`);
        if (!lastPlanRaw.trim()) {
          throw new Error(`规划模型返回空内容（finish_reason=${planRes.finishReason || "unknown"}，reasoningChars=${planRes.reasoning?.length || 0}）`);
        }
        const candidate = extractJsonObject2(lastPlanRaw);
        const check = validatePhysicsPlan(candidate);
        if (check.ok) {
          plan = candidate;
          break;
        }
        lastPlanErrors = check.errors;
        console.warn(`[orchestrator][planner] 第 ${attempt} 次蓝图校验未通过：${check.errors.join("；")}`);
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        lastPlanErrors = [error.message || "规划模型异常"];
        console.warn(`[orchestrator][planner] 第 ${attempt} 次规划失败：${error.message}`);
        if (error?.status === 401 || error?.code === "UPSTREAM_TIMEOUT" || error?.code === "MISSING_API_KEY" || error?.code === "UPSTREAM_STREAM_STALLED") {
          break;
        }
      }
    }
    if (!plan) {
      plannerDegraded = true;
      plannerDegradeReason = lastPlanErrors.join("；") || "物理规划超时或格式异常";
      onEvent("stage", {
        stage: "planning_degraded",
        qualityTier,
        label: "规划阶段已自动降级，切换高思考强度直出代码…",
        reason: plannerDegradeReason
      });
    } else {
      onEvent("stage", {
        stage: "planned",
        qualityTier,
        label: `物理蓝图就绪：${plan.phases.length} 个物理阶段 · ${plan.objects.length} 个构件`,
        planSummary: {
          title: plan.title,
          physicsDomain: plan.physicsDomain || domainInfo.label,
          phaseCount: plan.phases.length,
          phases: plan.phases.map((p) => p.name).slice(0, 6),
          snippetIds: plan.snippetIds || []
        }
      });
    }
  }
  return {
    done: false,
    checkpoint: {
      params,
      cacheKey,
      domainInfo,
      theme,
      plannerProvider,
      plannerModel,
      plannerUsage,
      plannerDegraded,
      plannerDegradeReason,
      plan,
      startedAt
    }
  };
}
async function runCodeStage(checkpoint, {
  env = define_process_env_default,
  cacheStore = null,
  onEvent = () => {
  },
  signal,
  deadlineAt,
  stepBudgetMs = 0,
  preferFallback = false
} = {}) {
  const { params, domainInfo, theme, plan, plannerDegraded } = checkpoint;
  const {
    questionText,
    description,
    dimension,
    instruction,
    qualityTier,
    enrichQuantitative,
    structured,
    effectivePreviousCode,
    previousHistory
  } = params;
  const coderHighEffort = plannerDegraded || qualityTier === "enhanced" || qualityTier === "premium";
  const allowVectorArrow = !(domainInfo.domain === "kinematics_mechanics" && !enrichQuantitative);
  const snippets = selectSnippetsForCoder(plan?.snippetIds || [], domainInfo.domain, { allowVectorArrow });
  const snippetIds = snippets.map((s) => s.id);
  const coderMessages = buildCoderMessages({
    questionText,
    description,
    structured,
    dimension,
    instruction,
    previousSceneCode: effectivePreviousCode,
    previousHistory,
    domainInfo,
    theme,
    plan,
    snippets,
    enrichQuantitative
  });
  onEvent("stage", {
    stage: "coding",
    qualityTier,
    enrichQuantitative,
    label: enrichQuantitative ? "正在基于当前定性情景增量生成「定量分析」画布（质点受力图 + 运动曲线 + 切换按钮）…" : coderHighEffort ? "代码引擎 deepseek-flash（高强度思考模式）正在精修构建交互场景，请稍候…" : "代码引擎 deepseek-flash 正在按物理蓝图合成纯净定性场景…",
    highEffort: coderHighEffort,
    snippetIds
  });
  let lastCodeEmitAt = 0;
  let newlineCount = 0;
  let fallbackNotice = null;
  const coderRes = await callCoderModel({
    messages: coderMessages,
    env,
    highEffort: coderHighEffort,
    deadlineAt,
    stepBudgetMs,
    preferFallback,
    signal,
    onFallback: (info) => {
      newlineCount = 0;
      lastCodeEmitAt = 0;
      fallbackNotice = info;
      onEvent("stage", {
        stage: "coder_fallback",
        label: `DeepSeek 响应异常，已自动切换百炼 ${info.toModel} 极速兜底合成…`,
        ...info
      });
    },
    onContentDelta: (chunk, totalChars) => {
      for (let i = 0; i < chunk.length; i += 1) {
        if (chunk.charCodeAt(i) === 10) newlineCount += 1;
      }
      const now = Date.now();
      if (now - lastCodeEmitAt > 350) {
        lastCodeEmitAt = now;
        onEvent("progress", {
          stage: "coding",
          chars: totalChars,
          lines: Math.max(1, newlineCount),
          label: `正在合成场景代码（已输出 ${totalChars} 字符 / 约 ${Math.max(1, newlineCount)} 行）…`
        });
      }
    }
  });
  onEvent("stage", { stage: "validating", label: "正在执行静态代码与物理契约体检…" });
  const validated = validateScenePayload(coderRes.content, dimension, {
    themeId: checkpoint.theme?.id,
    allowGuizhouStyle: checkpoint.domainInfo?.allowGuizhouStyle
  });
  const fallbackUsed = Boolean(coderRes.fallbackUsed);
  const fallbackReason = fallbackNotice?.reason || coderRes.fallbackReason || null;
  if (!validated.ok) {
    return {
      done: false,
      needsHeal: true,
      healCheckpoint: {
        ...checkpoint,
        snippetIds,
        draftSceneCode: validated.sceneCode || coderRes.content || "",
        draftSceneMetadata: validated.sceneMetadata,
        validationErrors: validated.errors,
        coderModel: coderRes.model,
        coderUsage: coderRes.usage,
        fallbackUsed,
        fallbackReason
      }
    };
  }
  const store = cacheStore ?? getDefaultSceneCache();
  await persistSceneCache(store, {
    checkpoint,
    validated,
    snippetIds,
    coderModel: coderRes.model,
    fallbackUsed
  });
  const result = buildFinalPayload({
    checkpoint,
    validated,
    snippetIds,
    coderModel: coderRes.model,
    coderUsage: coderRes.usage,
    fallbackUsed,
    fallbackReason,
    selfHealed: false
  });
  onEvent("result", result);
  return { done: true, result };
}
async function runHealStage(healCheckpoint, {
  env = define_process_env_default,
  cacheStore = null,
  onEvent = () => {
  },
  signal,
  deadlineAt,
  stepBudgetMs = 0,
  preferFallback = false
} = {}) {
  const { params, draftSceneCode, draftSceneMetadata, validationErrors } = healCheckpoint;
  const { questionText, description, dimension } = params;
  const checkpoint = { ...healCheckpoint };
  const snippetIds = healCheckpoint.snippetIds || [];
  onEvent("stage", {
    stage: "self_healing",
    label: `检测到 ${validationErrors.length} 项代码契约问题，正在自动定点自愈…`,
    errors: validationErrors
  });
  const repairMessages = buildRepairMessages({
    questionText,
    description,
    dimension,
    sceneCode: draftSceneCode,
    sceneMetadata: draftSceneMetadata,
    errors: validationErrors
  });
  let fallbackNotice = null;
  const repairRes = await callCoderModel({
    messages: repairMessages,
    env,
    highEffort: false,
    deadlineAt,
    stepBudgetMs,
    preferFallback,
    signal,
    onFallback: (info) => {
      fallbackNotice = info;
      onEvent("stage", {
        stage: "coder_fallback",
        label: `自愈修复切换百炼 ${info.toModel} 兜底…`,
        ...info
      });
    }
  });
  const fallbackUsed = Boolean(healCheckpoint.fallbackUsed || repairRes.fallbackUsed);
  const fallbackReason = fallbackNotice?.reason || healCheckpoint.fallbackReason || repairRes.fallbackReason || null;
  const rechecked = validateScenePayload(repairRes.content, dimension, {
    themeId: checkpoint.theme?.id,
    allowGuizhouStyle: checkpoint.domainInfo?.allowGuizhouStyle
  });
  if (!rechecked.ok) {
    throw new Error(`场景代码体检与自愈均未通过：${rechecked.errors.join("；")}`);
  }
  const store = cacheStore ?? getDefaultSceneCache();
  await persistSceneCache(store, {
    checkpoint,
    validated: rechecked,
    snippetIds,
    coderModel: repairRes.model,
    fallbackUsed
  });
  const result = buildFinalPayload({
    checkpoint,
    validated: rechecked,
    snippetIds,
    coderModel: repairRes.model,
    coderUsage: repairRes.usage,
    fallbackUsed,
    fallbackReason,
    selfHealed: true
  });
  onEvent("result", result);
  return { done: true, result };
}
async function orchestrateScene(params, {
  env = define_process_env_default,
  index = null,
  cacheStore = null,
  onEvent = () => {
  },
  signal,
  deadlineAt
} = {}) {
  const planOutcome = await runPlanStage(params, {
    env,
    index,
    cacheStore,
    onEvent,
    signal,
    deadlineAt
  });
  if (planOutcome.done) return planOutcome.result;
  const codeOutcome = await runCodeStage(planOutcome.checkpoint, {
    env,
    cacheStore,
    onEvent,
    signal,
    deadlineAt
  });
  if (codeOutcome.done) return codeOutcome.result;
  const healOutcome = await runHealStage(codeOutcome.healCheckpoint, {
    env,
    cacheStore,
    onEvent,
    signal,
    deadlineAt
  });
  return healOutcome.result;
}
async function repairSceneRuntime({
  questionText = "",
  description = "",
  dimension = "3D",
  sceneCode = "",
  sceneMetadata = null,
  runtimeError = ""
}, { env = define_process_env_default, signal } = {}) {
  const startedAt = performance.now();
  if (!sceneCode || !runtimeError) {
    throw new Error("缺少待修复的 sceneCode 或 runtimeError");
  }
  const messages = buildRepairMessages({
    questionText,
    description,
    dimension: dimension === "2D" ? "2D" : "3D",
    sceneCode,
    sceneMetadata,
    errors: [`浏览器沙盒首帧运行报错：${String(runtimeError).slice(0, 400)}`]
  });
  const res = await callCoderModel({
    messages,
    env,
    highEffort: true,
    signal
  });
  const validated = validateScenePayload(res.content, dimension === "2D" ? "2D" : "3D");
  if (!validated.ok) {
    throw new Error(`运行时自愈后的代码未通过体检：${validated.errors.join("；")}`);
  }
  return {
    sceneCode: validated.sceneCode,
    sceneMetadata: validated.sceneMetadata,
    repairMeta: {
      model: res.model,
      fallbackUsed: res.fallbackUsed,
      elapsedMs: Math.round(performance.now() - startedAt)
    }
  };
}

// functions/src/mobileUpload.js
var TTL_MS = 10 * 60 * 1e3;
var MAX_IMAGE_BYTES = 10 * 1024 * 1024;
var MAX_HTML_BYTES = 64 * 1024 * 1024;
var STORAGE_CHUNK_BYTES = 8 * 1024 * 1024;
var MAX_SESSIONS = 20;
function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function readJson2(storage, objectPath) {
  try {
    const response = await storage.download(objectPath);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
async function writeJson2(storage, objectPath, value) {
  await storage.upload(objectPath, JSON.stringify(value), {
    contentType: "application/json; charset=utf-8",
    upsert: true
  });
}
async function removeObject(storage, objectPath) {
  try {
    await storage.remove([objectPath]);
  } catch {
  }
}
async function destroySession(storage, session) {
  await Promise.all([
    removeObject(storage, `mobile-sessions/${session.id}.json`),
    removeObject(storage, `mobile-tokens/pc/${session.pcTokenHash}.json`),
    removeObject(storage, `mobile-tokens/mobile/${session.mobileTokenHash}.json`),
    ...(session.images || []).flatMap((item) => uploadObjectPaths(session, item).map((objectPath) => removeObject(storage, objectPath)))
  ]);
}
async function loadAuthorizedSession(storage, request) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { error: json(410, { error: "上传会话已过期或结束，请在电脑端重新生成二维码" }) };
  const tokenHash = await hashToken(token);
  let index = await readJson2(storage, `mobile-tokens/pc/${tokenHash}.json`);
  let role = "pc";
  if (!index?.sessionId) {
    index = await readJson2(storage, `mobile-tokens/mobile/${tokenHash}.json`);
    role = "mobile";
  }
  if (!index?.sessionId) return { error: json(410, { error: "上传会话已过期或结束，请在电脑端重新生成二维码" }) };
  const session = await readJson2(storage, `mobile-sessions/${index.sessionId}.json`);
  if (!session || session.id !== index.sessionId || session.expiresAt <= Date.now()) {
    if (session) await destroySession(storage, session);
    return { error: json(410, { error: "上传会话已过期或结束，请在电脑端重新生成二维码" }) };
  }
  return { session, role };
}
function publicState(session) {
  return {
    state: session.state,
    kind: session.kind,
    expiresAt: session.expiresAt,
    images: (session.images || []).map((item) => item.id),
    count: (session.received || []).length
  };
}
function uploadObjectPaths(session, item) {
  if (Array.isArray(item.parts)) {
    return item.parts.map((index) => `mobile-uploads/${session.id}/${item.id}/part-${String(index).padStart(3, "0")}`);
  }
  return [`mobile-uploads/${session.id}/${item.id}`];
}
function createChunkedResponse(storage, session, item) {
  let partIndex = 0;
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        if (partIndex >= item.parts.length) {
          controller.close();
          return;
        }
        const part = item.parts[partIndex++];
        const response = await storage.download(`mobile-uploads/${session.id}/${item.id}/part-${String(part).padStart(3, "0")}`);
        if (!response.ok || !response.body) throw new Error("stored chunk missing");
        const reader = response.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
        } finally {
          reader.releaseLock();
        }
      } catch {
        controller.error(new Error("stored chunk missing"));
      }
    },
    cancel() {
      partIndex = item.parts.length;
    }
  }), {
    status: 200,
    headers: {
      "Content-Type": item.type,
      "Content-Disposition": "attachment",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
function imageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}
async function readLimitedBody(request, limit, tooLargeMessage) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        const error = new Error(tooLargeMessage);
        error.status = 413;
        throw error;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
async function countSessions(storage) {
  try {
    const result = await storage.list("mobile-sessions/");
    const items = result?.items || result?.objects || result?.files || [];
    return items.filter((item) => String(item.key || item.path || item.name || "").endsWith(".json")).length;
  } catch {
    return 0;
  }
}
function createMobileUploadHandler(storage, env = {}) {
  return async function handleMobileUpload(request, url) {
    if (url.pathname === "/api/mobile-upload/sessions" && request.method === "POST") {
      if (await countSessions(storage) >= MAX_SESSIONS) {
        return json(503, { error: "当前上传会话较多，请稍后重试" });
      }
      const id = newToken();
      const pcToken = newToken();
      const mobileToken = newToken();
      const session2 = {
        id,
        pcTokenHash: await hashToken(pcToken),
        mobileTokenHash: await hashToken(mobileToken),
        expiresAt: Date.now() + TTL_MS,
        state: "waiting",
        kind: url.searchParams.get("kind") === "html" ? "html" : "image",
        images: [],
        received: [],
        uploading: false,
        ended: false
      };
      await Promise.all([
        writeJson2(storage, `mobile-sessions/${session2.id}.json`, session2),
        writeJson2(storage, `mobile-tokens/pc/${session2.pcTokenHash}.json`, { sessionId: id, role: "pc" }),
        writeJson2(storage, `mobile-tokens/mobile/${session2.mobileTokenHash}.json`, { sessionId: id, role: "mobile" })
      ]);
      return json(201, {
        sessionId: id,
        pcToken,
        mobileToken,
        expiresAt: session2.expiresAt,
        addresses: [],
        baseUrl: env.MOBILE_UPLOAD_BASE_URL || ""
      });
    }
    if (!url.pathname.startsWith("/api/mobile-upload/")) return null;
    const access = await loadAuthorizedSession(storage, request);
    if (access.error) return access.error;
    const { session, role } = access;
    const route = url.pathname.slice("/api/mobile-upload/".length);
    if (role === "pc" && route === "session" && request.method === "GET") {
      return json(200, publicState(session));
    }
    if (role === "pc" && route === "session" && request.method === "DELETE") {
      await destroySession(storage, session);
      return json(200, { ok: true });
    }
    if (role === "pc" && route === "image" && request.method === "GET") {
      const id = url.searchParams.get("id") || "";
      const item = (session.images || []).find((entry) => entry.id === id);
      if (!item) return json(404, { error: "文件不存在或已被接收" });
      if (Array.isArray(item.parts)) return createChunkedResponse(storage, session, item);
      try {
        const response = await storage.download(`mobile-uploads/${session.id}/${id}`);
        if (!response.ok) return json(404, { error: "文件不存在或已被接收" });
        return new Response(response.body, {
          status: 200,
          headers: {
            "Content-Type": item.type,
            "Content-Disposition": "attachment",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
          }
        });
      } catch {
        return json(404, { error: "文件不存在或已被接收" });
      }
    }
    if (role === "pc" && route === "image" && request.method === "DELETE") {
      const id = url.searchParams.get("id") || "";
      const item = (session.images || []).find((entry) => entry.id === id);
      session.images = (session.images || []).filter((entry) => entry.id !== id);
      await Promise.all([
        writeJson2(storage, `mobile-sessions/${session.id}.json`, session),
        ...item ? uploadObjectPaths(session, item).map((objectPath) => removeObject(storage, objectPath)) : []
      ]);
      return json(200, { ok: true });
    }
    if (role === "mobile" && route === "connect" && request.method === "POST") {
      if (session.state === "waiting") session.state = "connected";
      await writeJson2(storage, `mobile-sessions/${session.id}.json`, session);
      return json(200, publicState(session));
    }
    if (role === "mobile" && route === "finish" && request.method === "POST") {
      session.ended = true;
      session.state = "finished";
      await writeJson2(storage, `mobile-sessions/${session.id}.json`, session);
      return json(200, { ok: true });
    }
    if (role === "mobile" && route === "image" && request.method === "POST") {
      if (session.ended) return json(410, { error: "本次上传已结束，请重新扫码" });
      const uploadId = request.headers.get("X-Upload-Id") || "";
      if (!/^[a-f0-9-]{36}$/i.test(uploadId)) return json(400, { error: "上传标识无效" });
      if ((session.received || []).includes(uploadId)) {
        return json(200, { ok: true, duplicate: true, count: session.received.length });
      }
      if (session.uploading) return json(409, { error: "另一张图片正在上传，请稍后重试" });
      if ((session.received || []).length >= 100 || (session.images || []).length >= (session.kind === "html" ? 1 : 10)) {
        return json(429, { error: "待接收文件过多，请等待电脑处理" });
      }
      const limit = session.kind === "html" ? MAX_HTML_BYTES : MAX_IMAGE_BYTES;
      const tooLargeMessage = session.kind === "html" ? "HTML 文件不能超过 64 MB" : "图片不能超过 10 MB";
      const declaredLength = Number(request.headers.get("Content-Length"));
      if (Number.isFinite(declaredLength) && declaredLength > limit) return json(413, { error: tooLargeMessage });
      session.uploading = true;
      session.state = "uploading";
      await writeJson2(storage, `mobile-sessions/${session.id}.json`, session);
      let sessionInvalidated = false;
      let uploadCompleted = false;
      let uploadedPaths = [];
      try {
        const bytes = await readLimitedBody(request, limit, tooLargeMessage);
        const latest = await readJson2(storage, `mobile-sessions/${session.id}.json`);
        if (!latest || latest.expiresAt <= Date.now()) {
          sessionInvalidated = true;
          if (latest) await destroySession(storage, latest);
          return json(410, { error: "上传会话已失效" });
        }
        let type;
        if (session.kind === "html") {
          const prefix = new TextDecoder().decode(bytes.subarray(0, 2048)).replace(/^\uFEFF/, "");
          const valid = /^\s*(?:<!doctype\s+html\b[^>]*>\s*)?<html\b/i.test(prefix) && !bytes.includes(0);
          if (!valid) return json(415, { error: "请选择有效的 HTML 文件" });
          type = "text/html; charset=utf-8";
        } else {
          type = imageType(bytes);
          if (!type) return json(415, { error: "请选择 JPEG、PNG 或 WebP 图片" });
        }
        let imageRecord = { id: uploadId, type, bytes: bytes.byteLength };
        if (bytes.byteLength > STORAGE_CHUNK_BYTES) {
          const parts = [];
          for (let offset = 0, index = 0; offset < bytes.byteLength; offset += STORAGE_CHUNK_BYTES, index += 1) {
            const objectPath = `mobile-uploads/${session.id}/${uploadId}/part-${String(index).padStart(3, "0")}`;
            await storage.upload(objectPath, bytes.subarray(offset, Math.min(offset + STORAGE_CHUNK_BYTES, bytes.byteLength)), {
              contentType: "application/octet-stream",
              upsert: false
            });
            uploadedPaths.push(objectPath);
            parts.push(index);
          }
          imageRecord.parts = parts;
        } else {
          const objectPath = `mobile-uploads/${session.id}/${uploadId}`;
          await storage.upload(objectPath, bytes, { contentType: type, upsert: false });
          uploadedPaths.push(objectPath);
        }
        latest.images = [...latest.images || [], imageRecord];
        latest.received = [.../* @__PURE__ */ new Set([...latest.received || [], uploadId])];
        latest.state = latest.ended ? "finished" : "connected";
        latest.uploading = false;
        await writeJson2(storage, `mobile-sessions/${session.id}.json`, latest);
        uploadCompleted = true;
        return json(200, { ok: true, count: latest.received.length });
      } catch (error) {
        await Promise.all(uploadedPaths.map((objectPath) => removeObject(storage, objectPath)));
        return json(error.status || 400, { error: error.message || "上传失败，请重试" });
      } finally {
        if (!sessionInvalidated && !uploadCompleted) {
          session.uploading = false;
          session.state = session.ended ? "finished" : "connected";
          await writeJson2(storage, `mobile-sessions/${session.id}.json`, session);
        }
      }
    }
    return json(404, { error: "请求无效" });
  };
}

// functions/src/sceneJobs.js
var JOB_TTL_MS = 15 * 60 * 1e3;
var HEARTBEAT_MS = 5e3;
var STALE_MS = 35e3;
var MAX_EVENTS = 2e3;
var DEFAULT_BUDGETS = { planning: 5e4, coding: 11e4, healing: 9e4 };
var ACTIVE_STATES = /* @__PURE__ */ new Set(["planning", "coding", "healing"]);
var TERMINAL_STATES = /* @__PURE__ */ new Set(["done", "error"]);
var STAGE_LABELS = {
  planning: "物理规划",
  coding: "代码生成",
  healing: "自愈修复"
};
async function readJob(storage, id) {
  try {
    const response = await storage.download(`scene-jobs/${id}.json`);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
async function writeJob(storage, job) {
  await storage.upload(`scene-jobs/${job.id}.json`, JSON.stringify(job), {
    contentType: "application/json; charset=utf-8",
    upsert: true
  });
}
function summarize(job) {
  return {
    id: job.id,
    state: job.state,
    currentStage: job.currentStage || job.state,
    stepAttempt: job.stepAttempt || 0,
    stageStartedAt: job.stageStartedAt || job.createdAt,
    lastHeartbeatAt: job.lastHeartbeatAt || job.updatedAt,
    updatedAt: job.updatedAt,
    expiresAt: job.expiresAt,
    events: job.events || [],
    result: job.state === "done" ? job.result : null,
    error: job.state === "error" ? job.error : null
  };
}
function timeoutError(stage) {
  return {
    message: `生成任务在「${STAGE_LABELS[stage] || stage}」阶段超过单棒时限，请重试。`,
    code: "ORCHESTRATE_JOB_TIMEOUT",
    httpStatus: 504,
    retryAfter: null
  };
}
function createSceneJobManager(storage, runners, { budgets = {} } = {}) {
  const limits = { ...DEFAULT_BUDGETS, ...budgets };
  const launch = (job, stage, runner, payload, { preferFallback = false } = {}) => {
    const startedAt = Date.now();
    job.state = stage;
    job.currentStage = stage;
    job.stageStartedAt = startedAt;
    job.lastHeartbeatAt = startedAt;
    job.updatedAt = startedAt;
    job.error = null;
    let nextIndex = job.events?.length ? job.events[job.events.length - 1].index + 1 : 0;
    let flushing = false;
    let dirty = false;
    let lastFlushAt = 0;
    let pendingWrite;
    const flush = () => {
      dirty = true;
      if (flushing) return pendingWrite;
      flushing = true;
      pendingWrite = (async () => {
        try {
          do {
            dirty = false;
            try {
              await writeJob(storage, job);
              lastFlushAt = job.updatedAt;
            } catch (error) {
              console.warn(`[scene-jobs] 保存任务 ${job.id} 失败：${error.message}`);
            }
          } while (dirty);
        } finally {
          flushing = false;
        }
      })();
      return pendingWrite;
    };
    const pushEvent = (event, data) => {
      if (!job.events) job.events = [];
      if (job.events.length >= MAX_EVENTS) return;
      job.events.push({ index: nextIndex++, event, data: event === "result" ? null : data, at: Date.now() });
      if (event !== "progress" || Date.now() - lastFlushAt > 1e3) void flush();
    };
    const budget = limits[stage] || 11e4;
    const controller = new AbortController();
    const stageTimer = setTimeout(() => {
      controller.abort(new Error(`单棒超过 ${Math.round(budget / 1e3)} 秒`));
    }, budget);
    const signal = controller.signal;
    const heartbeat = setInterval(() => {
      job.lastHeartbeatAt = Date.now();
      job.updatedAt = Date.now();
      void flush();
    }, HEARTBEAT_MS);
    const promise = (async () => {
      await flush();
      try {
        const outcome = await runner(payload, {
          onEvent: pushEvent,
          signal,
          deadlineAt: startedAt + budget,
          stepBudgetMs: budget,
          preferFallback
        });
        if (stage === "planning") {
          if (outcome?.done) {
            job.state = "done";
            job.currentStage = "done";
            job.result = outcome.result;
            job.checkpoint = null;
            job.healCheckpoint = null;
          } else if (outcome?.checkpoint) {
            job.state = "planned";
            job.currentStage = "planned";
            job.checkpoint = outcome.checkpoint;
          } else {
            throw new Error("规划阶段未返回可接力的中间态");
          }
        } else if (stage === "coding") {
          if (outcome?.done) {
            job.state = "done";
            job.currentStage = "done";
            job.result = outcome.result;
            job.checkpoint = null;
            job.healCheckpoint = null;
          } else if (outcome?.needsHeal) {
            job.state = "needs_heal";
            job.currentStage = "needs_heal";
            job.healCheckpoint = outcome.healCheckpoint;
          } else {
            throw new Error("代码阶段未返回可接力的中间态");
          }
        } else {
          if (!outcome?.done) throw new Error("自愈阶段未返回最终结果");
          job.state = "done";
          job.currentStage = "done";
          job.result = outcome.result;
          job.checkpoint = null;
          job.healCheckpoint = null;
        }
      } catch (error) {
        job.state = "error";
        job.error = signal.aborted ? timeoutError(stage) : {
          message: String(error?.message || error),
          code: error?.code || "ORCHESTRATE_ERROR",
          httpStatus: error?.status || 500,
          retryAfter: error?.retryAfter || null
        };
      } finally {
        clearInterval(heartbeat);
        clearTimeout(stageTimer);
        job.updatedAt = Date.now();
        job.lastHeartbeatAt = job.updatedAt;
        await flush();
      }
    })();
    globalThis.EdgeRuntime?.waitUntil?.(promise);
    return promise;
  };
  return {
    async create(payload) {
      const id = crypto.randomUUID();
      const now = Date.now();
      const job = {
        id,
        state: "planning",
        currentStage: "planning",
        stepAttempt: 0,
        stageStartedAt: now,
        lastHeartbeatAt: now,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + JOB_TTL_MS,
        events: [],
        input: payload,
        checkpoint: null,
        healCheckpoint: null,
        result: null,
        error: null
      };
      await writeJob(storage, job);
      launch(job, "planning", runners.plan, payload);
      return summarize(job);
    },
    async advance(id) {
      if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
      const job = await readJob(storage, id);
      if (!job) return null;
      if (job.expiresAt <= Date.now()) {
        try {
          await storage.remove([`scene-jobs/${id}.json`]);
        } catch {
        }
        return null;
      }
      if (TERMINAL_STATES.has(job.state)) return summarize(job);
      const stale = Date.now() - (job.lastHeartbeatAt || job.updatedAt || 0);
      if (ACTIVE_STATES.has(job.state)) {
        if (stale < STALE_MS) return { ...summarize(job), alreadyRunning: true };
        if ((job.stepAttempt || 0) >= 2) {
          job.state = "error";
          job.error = timeoutError(job.currentStage || job.state);
          job.updatedAt = Date.now();
          await writeJob(storage, job);
          return summarize(job);
        }
        job.stepAttempt = (job.stepAttempt || 0) + 1;
        const stage = job.currentStage === "healing" ? "healing" : job.currentStage === "coding" ? "coding" : "planning";
        const payload = stage === "planning" ? job.input : stage === "coding" ? job.checkpoint : job.healCheckpoint;
        if (!payload) {
          job.state = "error";
          job.error = {
            message: "任务中间态缺失，无法续跑，请重试。",
            code: "ORCHESTRATE_CHECKPOINT_MISSING",
            httpStatus: 500,
            retryAfter: null
          };
          job.updatedAt = Date.now();
          await writeJob(storage, job);
          return summarize(job);
        }
        const runner = stage === "planning" ? runners.plan : stage === "coding" ? runners.code : runners.heal;
        await writeJob(storage, job);
        launch(job, stage, runner, payload, { preferFallback: stage !== "planning" });
        return summarize(job);
      }
      if (job.state === "planned" || job.state === "needs_heal") {
        const stage = job.state === "planned" ? "coding" : "healing";
        const payload = stage === "coding" ? job.checkpoint : job.healCheckpoint;
        if (!payload) {
          job.state = "error";
          job.error = {
            message: "任务中间态缺失，无法进入下一阶段，请重试。",
            code: "ORCHESTRATE_CHECKPOINT_MISSING",
            httpStatus: 500,
            retryAfter: null
          };
          job.updatedAt = Date.now();
          await writeJob(storage, job);
          return summarize(job);
        }
        job.stepAttempt = (job.stepAttempt || 0) + 1;
        await writeJob(storage, job);
        launch(job, stage, stage === "coding" ? runners.code : runners.heal, payload);
        return summarize(job);
      }
      return summarize(job);
    },
    async get(id, after = 0) {
      if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
      const job = await readJob(storage, id);
      if (!job) return null;
      if (job.expiresAt <= Date.now()) {
        try {
          await storage.remove([`scene-jobs/${id}.json`]);
        } catch {
        }
        return null;
      }
      const summary = summarize(job);
      summary.events = (job.events || []).filter((item) => item.index >= after);
      return summary;
    }
  };
}

// functions/src/handler.js
var JSON_LIMIT = 8 * 1024 * 1024;
var QWEN_TIMEOUT_MS = 18e4;
function json2(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}
async function readJson3(request) {
  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > JSON_LIMIT) throw new Error("请求体过大");
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > JSON_LIMIT) throw new Error("请求体过大");
  const body = JSON.parse(text);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("请求体必须是 JSON 对象");
  return body;
}
function firstEnv(env, names, fallback = "") {
  return names.map((name) => env[name]).find(Boolean) || fallback;
}
async function proxyQwen(request, url, env) {
  const token = firstEnv(env, ["QWEN_API_KEY", "DASHSCOPE_API_KEY"]);
  if (!token) return json2(401, { error: "missing token: QWEN_API_KEY" });
  let body;
  try {
    body = await readJson3(request);
  } catch {
    return json2(400, { error: "invalid JSON request" });
  }
  const model = firstEnv(env, ["QWEN_VISION_MODEL_ID", "QWEN_MODEL_ID"], "qwen3.8-flash");
  const base = String(env.QWEN_BASE_URL || "https://dashscope.aliyuncs.com/compatible-mode/v1").replace(/\/+$/, "");
  const payload = { ...body, model };
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, QWEN_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  request.signal.addEventListener("abort", onAbort, { once: true });
  const forward = (outbound) => fetch(`${base}/chat/completions${url.search}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(outbound),
    signal: controller.signal
  });
  try {
    let upstream = await forward(payload);
    if ((upstream.status === 400 || upstream.status === 422) && Object.hasOwn(payload, "enable_thinking")) {
      const errorText = await upstream.text().catch(() => "");
      if (/enable_thinking/i.test(errorText)) {
        const fallback = { ...payload, reasoning_effort: payload.enable_thinking === false ? "none" : "low" };
        delete fallback.enable_thinking;
        upstream = await forward(fallback);
      } else {
        return new Response(errorText, { status: upstream.status, headers: { "Content-Type": upstream.headers.get("content-type") || "application/json" } });
      }
    }
    const headers = {};
    for (const name of ["content-type", "retry-after"]) {
      const value = upstream.headers.get(name);
      if (value) headers[name] = value;
    }
    if (payload.stream && upstream.ok && upstream.body && String(headers["content-type"] || "").includes("text/event-stream")) {
      headers["Cache-Control"] = "no-cache, no-transform";
      headers["X-Accel-Buffering"] = "no";
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers });
  } catch (error) {
    if (timedOut) return json2(504, { error: `upstream timeout after ${Math.round(QWEN_TIMEOUT_MS / 1e3)}s` });
    if (controller.signal.aborted) return new Response(null, { status: 499 });
    return json2(502, { error: "识图上游请求失败" });
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", onAbort);
  }
}
function orchestrationResponse(promiseFactory, request) {
  const encoder = new TextEncoder();
  let controller;
  let heartbeat;
  const stopHeartbeat = () => {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
  };
  const stream = new ReadableStream({
    start(streamController) {
      controller = streamController;
      const send = (event, data) => streamController.enqueue(encoder.encode(`event: ${event}
data: ${JSON.stringify(data)}

`));
      heartbeat = setInterval(() => {
        try {
          streamController.enqueue(encoder.encode(": heartbeat\n\n"));
        } catch {
          stopHeartbeat();
        }
      }, 1e4);
      const onAbort = () => {
        stopHeartbeat();
        try {
          streamController.close();
        } catch {
        }
      };
      request.signal.addEventListener("abort", onAbort, { once: true });
      promiseFactory(send, request.signal).catch((error) => {
        if (!request.signal.aborted) {
          send("error", {
            message: String(error?.message || error),
            code: error?.code || "ORCHESTRATE_ERROR",
            httpStatus: error?.status || 500,
            retryAfter: error?.retryAfter || null
          });
        }
      }).finally(() => {
        stopHeartbeat();
        request.signal.removeEventListener("abort", onAbort);
        try {
          streamController.close();
        } catch {
        }
      });
    },
    cancel() {
      stopHeartbeat();
      controller?.close();
    }
  });
  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no"
    }
  });
}
function createHandler(storage, env = {}) {
  const cacheStore = createSceneCacheStore(storage);
  const mobileUpload = createMobileUploadHandler(storage, env);
  let indexPromise = null;
  const getIndex = () => indexPromise ??= loadLocalAssetIndex();
  const stageRunners = {
    plan: async (payload, ctx) => runPlanStage(payload, {
      env,
      index: await getIndex(),
      cacheStore,
      onEvent: ctx.onEvent,
      signal: ctx.signal,
      deadlineAt: ctx.deadlineAt
    }),
    code: async (checkpoint, ctx) => runCodeStage(checkpoint, {
      env,
      cacheStore,
      onEvent: ctx.onEvent,
      signal: ctx.signal,
      deadlineAt: ctx.deadlineAt,
      stepBudgetMs: ctx.stepBudgetMs,
      preferFallback: ctx.preferFallback
    }),
    heal: async (healCheckpoint, ctx) => runHealStage(healCheckpoint, {
      env,
      cacheStore,
      onEvent: ctx.onEvent,
      signal: ctx.signal,
      deadlineAt: ctx.deadlineAt,
      stepBudgetMs: ctx.stepBudgetMs,
      preferFallback: ctx.preferFallback
    })
  };
  const sceneJobs = createSceneJobManager(storage, stageRunners);
  return async function handler(request) {
    const url = new URL(request.url);
    const apiIndex = url.pathname.indexOf("/api/");
    if (apiIndex > 0) {
      url.pathname = url.pathname.slice(apiIndex);
    } else if (url.pathname !== "/health" && url.pathname.endsWith("/health")) {
      url.pathname = "/health";
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { Allow: "GET,POST,DELETE,OPTIONS" } });
    }
    if (url.pathname === "/health") return json2(200, { ok: true });
    if (url.pathname.startsWith("/api/mobile-upload/")) {
      const response = await mobileUpload(request, url);
      if (response) return response;
    }
    if (url.pathname === "/api/qwen/chat/completions") {
      if (request.method !== "POST") return json2(405, { error: "method not allowed" });
      return proxyQwen(request, url, env);
    }
    if (url.pathname === "/api/rag/resolve") {
      if (request.method !== "POST") return json2(405, { error: "method not allowed" });
      let body;
      try {
        body = await readJson3(request);
      } catch {
        return json2(400, { error: "invalid JSON request" });
      }
      const questionText = String(body.question_text ?? body.questionText ?? "").trim();
      if (!questionText) return json2(400, { error: "missing question_text" });
      const isModification = Array.isArray(body.messages) && body.messages.some((message) => message?.role === "user" && typeof message.content === "string" && message.content.includes("【当前场景代码】"));
      const route = isModification ? routeQuestion("", await getIndex()) : routeQuestion(questionText, await getIndex());
      if (route.kind === "local") {
        return json2(200, {
          is_local_asset: true,
          route: route.branch,
          asset: { ...route.model, html_url: route.model.htmlPath },
          matched_terms: route.matchedTerms,
          score: route.score,
          domain: null,
          allow_guizhou_style: false
        }, { "X-RAG-Route": route.branch, "X-RAG-Model": route.model.id });
      }
      const domainInfo = route.domainInfo;
      return json2(200, {
        is_local_asset: false,
        route: "long_tail",
        asset: null,
        matched_terms: [],
        domain: domainInfo?.domain ?? "abstract_general",
        domain_label: domainInfo?.label ?? "通用抽象模型",
        allow_guizhou_style: Boolean(domainInfo?.allowGuizhouStyle),
        theme_id: domainInfo?.themeId ?? "academic-blue",
        style_context: route.styleContext
      }, {
        "X-RAG-Route": "long_tail",
        "X-RAG-Style": domainInfo?.allowGuizhouStyle ? "guizhou-batik-silver" : "academic-blue"
      });
    }
    if (url.pathname === "/api/scene/jobs" || url.pathname === "/api/scene/jobs/step") {
      if (request.method === "POST") {
        const wantsStep = url.pathname === "/api/scene/jobs/step" || url.searchParams.get("action") === "step";
        if (wantsStep) {
          const id = url.searchParams.get("id") || "";
          const job = await sceneJobs.advance(id);
          if (!job) return json2(404, { error: "生成任务不存在或已过期" });
          const settled = job.state === "done" || job.state === "error";
          return json2(settled ? 200 : 202, {
            jobId: job.id,
            state: job.state,
            currentStage: job.currentStage,
            alreadyRunning: Boolean(job.alreadyRunning),
            pollAfterMs: 1e3
          });
        }
        let body;
        try {
          body = await readJson3(request);
        } catch {
          return json2(400, { error: "invalid JSON request" });
        }
        try {
          const job = await sceneJobs.create(body);
          return json2(202, { jobId: job.id, state: job.state, pollAfterMs: 1e3 });
        } catch {
          return json2(503, { error: "暂时无法创建生成任务，请重试。" });
        }
      }
      if (request.method === "GET") {
        const id = url.searchParams.get("id") || "";
        const after = Math.max(0, Number(url.searchParams.get("after")) || 0);
        const job = await sceneJobs.get(id, after);
        if (!job) return json2(404, { error: "生成任务不存在或已过期" });
        return json2(200, job);
      }
      return json2(405, { error: "method not allowed" });
    }
    if (url.pathname === "/api/scene/orchestrate") {
      if (request.method !== "POST") return json2(405, { error: "method not allowed" });
      let body;
      try {
        body = await readJson3(request);
      } catch {
        return json2(400, { error: "invalid JSON request" });
      }
      return orchestrationResponse(async (onEvent, signal) => {
        await orchestrateScene(body, { env, index: await getIndex(), cacheStore, signal, onEvent });
      }, request);
    }
    if (url.pathname === "/api/scene/repair") {
      if (request.method !== "POST") return json2(405, { error: "method not allowed" });
      let body;
      try {
        body = await readJson3(request);
      } catch {
        return json2(400, { error: "invalid JSON request" });
      }
      try {
        return json2(200, await repairSceneRuntime(body, { env, signal: request.signal }));
      } catch (error) {
        return json2(error?.status >= 400 && error?.status < 600 ? error.status : 500, {
          error: String(error?.message || error),
          code: error?.code || "REPAIR_ERROR"
        });
      }
    }
    if (url.pathname === "/api/quiz/generate") {
      if (request.method !== "POST") return json2(405, { error: "method not allowed" });
      let body;
      try {
        body = await readJson3(request);
      } catch {
        return json2(400, { error: "请求体不是有效的 JSON" });
      }
      try {
        return json2(200, await generateQuiz(body, { env, signal: request.signal }));
      } catch (error) {
        if (error?.name === "AbortError") return new Response(null, { status: 499 });
        const status = error?.status >= 400 && error?.status < 600 ? error.status : 400;
        return json2(status, {
          error: String(error?.message || error),
          code: error?.code || "QUIZ_INVALID_INPUT",
          retryAfter: error?.retryAfter ?? null
        });
      }
    }
    if (url.pathname === "/api/cache/lookup" || url.pathname === "/api/cache/store") {
      if (request.method !== "POST") return json2(405, { error: "method not allowed" });
      let body;
      try {
        body = await readJson3(request);
      } catch {
        return json2(400, { error: "invalid JSON request" });
      }
      const kind = body.kind === "image" ? "image" : body.kind === "scene" ? "scene" : null;
      if (!kind) return json2(400, { error: 'kind must be "image" or "scene"' });
      if (url.pathname.endsWith("/lookup")) {
        if (kind === "image") {
          const entry2 = await cacheStore.getImage(body.hash);
          return json2(200, { hit: Boolean(entry2), kind, entry: entry2 }, { "X-Cache-Hit": entry2 ? "image" : "miss" });
        }
        const hash2 = body.hash || await buildSceneCacheKey(body);
        const entry = await cacheStore.getScene(hash2);
        return json2(200, { hit: Boolean(entry), kind, hash: hash2, entry }, { "X-Cache-Hit": entry ? "scene" : "miss" });
      }
      if (kind === "image") {
        const stored2 = await cacheStore.setImage(body.hash, body.entry);
        return json2(stored2 ? 200 : 400, { stored: stored2, kind });
      }
      const hash = body.hash || await buildSceneCacheKey(body);
      const stored = await cacheStore.setScene(hash, body.entry);
      return json2(stored ? 200 : 400, { stored, kind, hash });
    }
    return json2(404, { error: "not found" });
  };
}
export {
  createHandler
};
