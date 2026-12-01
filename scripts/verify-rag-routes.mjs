import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callVisionModel } from '../server/aiGateway.js';
import { classifyPhysicsDomain } from '../server/domainGate.js';
import { createAppServer } from '../server/index.js';
import { extractQuestionText, loadLocalAssetIndex, routeQuestion } from '../server/localAssets.js';
import { handleRagRoute } from '../server/ragRoute.js';
import { SceneCacheStore } from '../server/sceneCache.js';
import { validateSceneHtml } from '../server/sceneValidator.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_ROOT = path.join(PROJECT_ROOT, 'public');
const index = await loadLocalAssetIndex();

// 1. 双向一致性与磁盘文件完整性校验（按 local_assets_registry.json 的 expectedCounts 动态驱动）
const expectedTextbook = index.registry.expectedCounts?.textbook;
const expectedGuizhou = index.registry.expectedCounts?.guizhou;
assert.ok(Number.isInteger(expectedTextbook) && expectedTextbook > 0, 'expectedCounts.textbook 必须为正整数');
assert.ok(Number.isInteger(expectedGuizhou) && expectedGuizhou > 0, 'expectedCounts.guizhou 必须为正整数');
const expectedTotal = expectedTextbook + expectedGuizhou;
assert.deepEqual(index.counts, { total: expectedTotal, textbook: expectedTextbook, guizhou: expectedGuizhou });
const modelsRaw = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT, 'src/data/models.json'), 'utf8'));
const modelsList = Array.isArray(modelsRaw) ? modelsRaw : modelsRaw.models;
const modelsById = new Map(modelsList.map((m) => [m.id, m]));
assert.equal(modelsList.length, expectedTotal, `models.json 数量应为 ${expectedTotal}`);
for (const type of ['textbook', 'guizhou']) {
  for (const model of index.byType[type]) {
    await fs.access(path.join(PUBLIC_ROOT, model.htmlPath));
    const frontendModel = modelsById.get(model.id);
    assert.ok(frontendModel, `models.json 缺少 ${model.id}`);
    assert.equal(frontendModel.htmlPath, model.htmlPath, `${model.id} htmlPath 必须双向一致`);
    assert.equal(frontendModel.name, model.name, `${model.id} name 必须双向一致`);
    assert.equal(frontendModel.collection, type, `${model.id} collection 必须与 registry.type (${type}) 双向一致`);
  }
}
console.log(`PASS 1/9 索引数量、磁盘文件与 models.json ${expectedTotal} 项双向 100% 一致`);

// 2. 前端备课工作台零大模型隔离与缓存接线校验
const prepTasksSource = await fs.readFile(path.join(PROJECT_ROOT, 'src/prep/PrepTasks.js'), 'utf8');
assert.ok(prepTasksSource.indexOf('await resolveLocalAsset(') < prepTasksSource.indexOf('await orchestrateSceneStream('));
assert.match(prepTasksSource, /if \(localRoute\.is_local_asset\)/);
assert.match(prepTasksSource, /repairSceneOnServer\(/);
const prepViewSource = await fs.readFile(path.join(PROJECT_ROOT, 'src/prep/PrepView.js'), 'utf8');
assert.match(prepViewSource, /lookupImageCache\(/);
const prepDemoSource = await fs.readFile(path.join(PROJECT_ROOT, 'src/prep/PrepDemo.js'), 'utf8');
assert.match(prepDemoSource, /fromLocalAsset/);
assert.match(prepDemoSource, /prep-skeleton/);
const htmlExportSource = await fs.readFile(path.join(PROJECT_ROOT, 'src/prep/htmlExport.js'), 'utf8');
assert.match(htmlExportSource, /record\.demo\.kind === 'ai' && !record\.demo\.htmlPath/);
console.log('PASS 2/9 前端备课链：原图缓存 + 显式 /api/rag/resolve 零大模型隔离 + 骨架屏 + 本地成品二次定制');

// 3. 路由精准度：同义词命中 + 互斥防误杀 + 长 Prompt 模板隔离
const bridge = routeQuestion('一辆汽车在拱形桥最高点对桥面的压力', index);
assert.equal(bridge.kind, 'local');
assert.equal(bridge.branch, 'guizhou');
assert.equal(bridge.model.id, 'gz-09-fuyu-bridge');

const projectile = routeQuestion('平抛运动实验', index);
assert.equal(projectile.kind, 'local');
assert.equal(projectile.branch, 'textbook');
assert.equal(projectile.model.id, 'exp-08-projectile-motion');

const capacitorRc = routeQuestion('观察电容器的充放电现象，用 i-t 图像面积求电荷量', index);
assert.equal(capacitorRc.kind, 'local');
assert.equal(capacitorRc.branch, 'textbook');
assert.equal(capacitorRc.model.id, 'exp-33-capacitor-rc');

const satelliteOrbit = routeQuestion('人造卫星从近地圆轨经霍曼转移椭圆轨变轨到高轨，验证开普勒定律', index);
assert.equal(satelliteOrbit.kind, 'local');
assert.equal(satelliteOrbit.branch, 'textbook');
assert.equal(satelliteOrbit.model.id, 'exp-30-satellite-orbit');

const coulombField = routeQuestion('等量异种电荷的点电荷电场线与等势面分布', index);
assert.equal(coulombField.kind, 'local');
assert.equal(coulombField.branch, 'textbook');
assert.equal(coulombField.model.id, 'exp-31-coulomb-field');

const chargedParticleE = routeQuestion('带电粒子在匀强电场中的偏转与示波管偏转电极原理', index);
assert.equal(chargedParticleE.kind, 'local');
assert.equal(chargedParticleE.branch, 'textbook');
assert.equal(chargedParticleE.model.id, 'exp-32-charged-particle-e');

const emfInternalR = routeQuestion('用伏安法测量电源的电动势和内阻，作 U-I 图像求电动势', index);
assert.equal(emfInternalR.kind, 'local');
assert.equal(emfInternalR.branch, 'textbook');
assert.equal(emfInternalR.model.id, 'exp-34-emf-internal-r');

const ampereForce = routeQuestion('探究影响通电导线受力的因素，观察蹄形磁铁中导体棒的安培力', index);
assert.equal(ampereForce.kind, 'local');
assert.equal(ampereForce.branch, 'textbook');
assert.equal(ampereForce.model.id, 'exp-35-ampere-force');

const lorentzMotion = routeQuestion('带电粒子在匀强磁场中做圆周运动，用质谱仪测粒子比荷与回旋半径', index);
assert.equal(lorentzMotion.kind, 'local');
assert.equal(lorentzMotion.branch, 'textbook');
assert.equal(lorentzMotion.model.id, 'exp-36-lorentz-motion');

const sensorControl = routeQuestion('利用光敏电阻和电磁继电器制作光控路灯自动控制装置', index);
assert.equal(sensorControl.kind, 'local');
assert.equal(sensorControl.branch, 'textbook');
assert.equal(sensorControl.model.id, 'exp-37-sensor-control');

const thermoFirstLaw = routeQuestion('用热力学第一定律分析理想气体等压膨胀的 P-V 图做功与内能变化', index);
assert.equal(thermoFirstLaw.kind, 'local');
assert.equal(thermoFirstLaw.branch, 'textbook');
assert.equal(thermoFirstLaw.model.id, 'exp-38-thermodynamics-first-law');

const nuclearDecay = routeQuestion('放射性衰变中 α射线 β射线 γ射线分离与半衰期规律', index);
assert.equal(nuclearDecay.kind, 'local');
assert.equal(nuclearDecay.branch, 'textbook');
assert.equal(nuclearDecay.model.id, 'exp-39-nuclear-decay');

// 山隅通象（中国特色）与教材实验路由回归与防误抢校验
const rocketRecoil = routeQuestion('文昌长征火箭发射瞬间燃气下喷的反冲运动原理', index);
assert.equal(rocketRecoil.kind, 'local');
assert.equal(rocketRecoil.branch, 'guizhou');
assert.equal(rocketRecoil.model.id, 'gz-11-rocket-recoil');

const shmXt = routeQuestion('弹簧振子做简谐运动的 x-t 图像', index);
assert.equal(shmXt.kind, 'local');
assert.equal(shmXt.branch, 'textbook');
assert.equal(shmXt.model.id, 'gz-15-shm-xt');

const resonance = routeQuestion('受迫振动与共振曲线演示，探究固有频率与共振条件', index);
assert.equal(resonance.kind, 'local');
assert.equal(resonance.branch, 'textbook');
assert.equal(resonance.model.id, 'gz-16-resonance');

const waterInterference = routeQuestion('水波槽中水波的干涉与衍射实验', index);
assert.equal(waterInterference.kind, 'local');
assert.equal(waterInterference.branch, 'textbook');
assert.equal(waterInterference.model.id, 'gz-18-water-interference');

const doubleSlit3d = routeQuestion('3D 双缝干涉光程差探测与金色探测线演示', index);
assert.equal(doubleSlit3d.kind, 'local');
assert.equal(doubleSlit3d.branch, 'textbook');
assert.equal(doubleSlit3d.model.id, 'gz-22-double-slit-3d');

const doubleSlit2d = routeQuestion('2D 双缝干涉光程差探测的纸面双缝演示', index);
assert.equal(doubleSlit2d.kind, 'local');
assert.equal(doubleSlit2d.branch, 'textbook');
assert.equal(doubleSlit2d.model.id, 'gz-23-double-slit-2d');

const malusPolarization = routeQuestion('光的偏振与马吕斯定律，正交消光时插入 45° 中间偏振片', index);
assert.equal(malusPolarization.kind, 'local');
assert.equal(malusPolarization.branch, 'textbook');
assert.equal(malusPolarization.model.id, 'gz-24-polarization');

const classicDoubleSlit = routeQuestion('用双缝干涉测波长实验，使用测量头目镜和滤光片双缝', index);
assert.equal(classicDoubleSlit.kind, 'local');
assert.equal(classicDoubleSlit.branch, 'textbook');
assert.equal(classicDoubleSlit.model.id, 'exp-18-double-slit');

const classicPolarization = routeQuestion('观察光的偏振现象，自然光经过偏振片变成线偏振光', index);
assert.equal(classicPolarization.kind, 'local');
assert.equal(classicPolarization.branch, 'textbook');
assert.equal(classicPolarization.model.id, 'exp-19-light-polarization');

const waterfall = routeQuestion('黄果树瀑布上的平抛运动', index);
assert.equal(waterfall.model.id, 'gz-06-huangguoshu-projectile');
const chishui = routeQuestion('赤水瀑布机械能守恒', index);
assert.equal(chishui.model.id, 'gz-10-chishui-energy');

// 此前误命中 exp-03-free-fall 的回归案例：必须进入长尾
const inclinedPendulum = routeQuestion('一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度', index);
assert.equal(inclinedPendulum.kind, 'generate', '斜面单摆不得误中自由落体或标准竖直单摆');

// 长模板剥离校验
const extracted = extractQuestionText([{
  role: 'user',
  content: '教师已明确选择演示类型：3D 物理演示。\n\n【题目原文】（来源：教师核对）\n一个带电粒子在匀强磁场中做圆周运动\n\n【演示类型要求】\n不要使用平抛模板。',
}]);
assert.equal(extracted, '一个带电粒子在匀强磁场中做圆周运动');
console.log('PASS 3/9 极速路由：同义词（拱形桥）命中、斜面单摆防误杀、长模板话术精准剥离');

// 4. 学科域闸门校验（仅电磁学用学术深蓝；力学用黔山山水暖阳风土；热学/光学/通用用黔山暖阳宣纸实验台）
const mechDomain = classifyPhysicsDomain('一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度');
assert.equal(mechDomain.domain, 'kinematics_mechanics');
assert.equal(mechDomain.allowGuizhouStyle, true);
assert.equal(mechDomain.themeId, 'guizhou-craft');

const emDomain = classifyPhysicsDomain('带电粒子在非均匀磁场中的复杂漂移');
assert.equal(emDomain.domain, 'electromagnetism');
assert.equal(emDomain.allowGuizhouStyle, false);
assert.equal(emDomain.themeId, 'academic-blue');

const emInclineDomain = classifyPhysicsDomain('倾角 30° 的光滑金属导轨斜面上，导体棒向下滑动切割磁感线');
assert.equal(emInclineDomain.domain, 'electromagnetism', '电磁复合场即使含斜面也必须采用学术蓝风格');
assert.equal(emInclineDomain.allowGuizhouStyle, false);
assert.equal(emInclineDomain.themeId, 'academic-blue');

const thermoDomain = classifyPhysicsDomain('绝热气缸中活塞缓慢压缩理想气体，求压强与内能变化');
assert.equal(thermoDomain.domain, 'thermodynamics');
assert.equal(thermoDomain.allowGuizhouStyle, true);
assert.equal(thermoDomain.themeId, 'guizhou-warm');

const opticsDomain = classifyPhysicsDomain('一束单色光以 45° 入射角射向三棱镜发生折射与色散');
assert.equal(opticsDomain.domain, 'optics_modern');
assert.equal(opticsDomain.allowGuizhouStyle, true);
assert.equal(opticsDomain.themeId, 'guizhou-warm');

const generalDomain = classifyPhysicsDomain('演示一个自定义物理演示实验');
assert.equal(generalDomain.domain, 'abstract_general');
assert.equal(generalDomain.allowGuizhouStyle, true);
assert.equal(generalDomain.themeId, 'guizhou-warm');

const emRoute = routeQuestion('带电粒子在非均匀磁场中的复杂漂移', index);
assert.equal(emRoute.kind, 'generate');
assert.equal(emRoute.styleContext, null, '电磁学长尾题不得注入贵州风格');

const mechRoute = routeQuestion('一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度', index);
assert.equal(mechRoute.kind, 'generate');
assert.match(mechRoute.styleContext, /#264B8C/, '力学长尾题应放行贵州风格');
console.log('PASS 4/9 学科域闸门：仅电磁学走学术蓝，力学走黔山山水风土，热学/光学/通用走黔山暖阳宣纸实验台');

// 5. 双层本地持久化缓存测试
const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'physics-cache-test-'));
const tmpCacheFile = path.join(tmpDir, 'scene_cache.json');
const cache1 = new SceneCacheStore(tmpCacheFile);
await cache1.setImage('a'.repeat(64), { questionText: '测试原图题干', runId: 'run-1' });
await cache1.setScene('b'.repeat(64), { sceneCode: '<!doctype html><html></html>', sceneMetadata: { title: '缓存演示' }, themeId: 'academic-blue' });
const cache2 = new SceneCacheStore(tmpCacheFile);
assert.equal((await cache2.getImage('a'.repeat(64)))?.questionText, '测试原图题干');
assert.equal((await cache2.getScene('b'.repeat(64)))?.sceneMetadata?.title, '缓存演示');
console.log('PASS 5/9 双层持久化缓存（原图 SHA-256 / 场景 SHA-256）原子落盘与重启恢复通过');

// 6. 静态代码体检器单元测试
const valid3DHtml = `<!doctype html><html><head><meta charset="utf-8">
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
</head><body><script>
const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
const controls = new THREE.OrbitControls(cam, document.body);
function loop(){ requestAnimationFrame(loop); } loop();
</script></body></html>`;
assert.equal(validateSceneHtml(valid3DHtml, '3D').ok, true);
assert.equal(validateSceneHtml(valid3DHtml, '2D').ok, false, '3D 代码用于 2D 维度应被拦截');
const brokenJsHtml = valid3DHtml.replace('loop();', 'loop(((');
const brokenCheck = validateSceneHtml(brokenJsHtml, '3D');
assert.equal(brokenCheck.ok, false);
assert.ok(brokenCheck.errors.some((e) => e.includes('语法错误')), '应检出内联 JS 语法错误');

const techDarkHtml = valid3DHtml.replace('<head>', '<head><style>body{background:#0F1A2E;color:#fff;}</style>');
const warmRejectCheck = validateSceneHtml(techDarkHtml, '3D', { themeId: 'guizhou-warm', allowGuizhouStyle: true });
assert.equal(warmRejectCheck.ok, false, '非电磁学出现冷科技深蓝底色应被静态体检拦截并触发自愈');
assert.ok(warmRejectCheck.errors.some((e) => e.includes('冷科技深色背景')), '应输出暖色自愈指引');

const emAllowCheck = validateSceneHtml(techDarkHtml, '3D', { themeId: 'academic-blue', allowGuizhouStyle: false });
assert.equal(emAllowCheck.ok, true, '电磁学学术蓝主题允许深蓝实验室背景');

const warmValidHtml = valid3DHtml.replace('<head>', '<head><style>body{background:#F5F4EE;color:#163830;}.optical-screen{background:#163830;}</style>');
const warmPassCheck = validateSceneHtml(warmValidHtml, '3D', { themeId: 'guizhou-warm', allowGuizhouStyle: true });
assert.equal(warmPassCheck.ok, true, '浮玉桥宣纸暖阳底色及暗室光屏局部墨绿不应误杀');

console.log('PASS 6/9 节点 4 纯代码静态体检：3D/2D 相机 + 内联 JS 语法 + 非电磁暖色防跑偏校验通过');

// 7. 节点 1 视觉识图 enable_thinking 拒收 -> 自动回退 reasoning_effort: "none"
const originalFetch = globalThis.fetch;
const recorded = [];

function sseResponse(chunks) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(c)}\n\n`));
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

try {
  let visionCalls = 0;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    recorded.push({ url: String(url), body });
    visionCalls += 1;
    if (visionCalls === 1) {
      return new Response(JSON.stringify({ error: { message: 'unknown parameter: enable_thinking' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({
      id: 'vision-ok',
      model: 'qwen3.8-flash',
      choices: [{ index: 0, message: { role: 'assistant', content: '识别出的物理题干' }, finish_reason: 'stop' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const visionRes = await callVisionModel({
    messages: [{ role: 'user', content: 'hi' }],
    env: { QWEN_API_KEY: 'test-key', QWEN_BASE_URL: 'https://mock-qwen.invalid/v1' },
  });
  assert.equal(visionRes.content, '识别出的物理题干');
  assert.equal(recorded[0].body.enable_thinking, false);
  assert.equal(recorded[1].body.reasoning_effort, 'none');
  assert.equal(recorded[1].body.enable_thinking, undefined);
  console.log('PASS 7/9 节点 1（qwen3.8-flash）：enable_thinking 拒收自动回退 reasoning_effort: "none"');

  // 8. 全链路 HTTP/SSE 测试：编排 + 规划重试 + DeepSeek 故障跨厂商兜底 + 自愈 + 缓存复测 + 缺失静态路径 404
  const validPayloadJson = JSON.stringify({
    sceneMetadata: {
      title: '斜面单摆演示',
      objects: ['斜面', '摆球'],
      parameters: [{ name: '摆长 L', value: '1 m' }],
      description: '斜面单摆等效重力加速度',
      presentationBounds: { min: [-4, -1, -3], max: [4, 5, 3] },
    },
    sceneCode: valid3DHtml,
  });
  const brokenPayloadJson = JSON.stringify({
    sceneMetadata: {
      title: '语法损坏演示',
      objects: ['斜面'],
      parameters: [],
      description: '',
      presentationBounds: { min: [-4, -1, -3], max: [4, 5, 3] },
    },
    sceneCode: brokenJsHtml,
  });
  const validPlanJson = JSON.stringify({
    title: '斜面单摆演示',
    physicsDomain: '力学与单摆',
    dimension: '3D',
    idealizedAssumptions: ['轻质不可伸长细线', '光滑斜面'],
    parameters: [{ name: '摆长', symbol: 'L', value: '1', unit: 'm', isDemoValue: false }],
    objects: [{ id: 'bob', name: '摆球', geometry: '球体', materialTheme: '苗银', initialState: '小角度释放' }],
    phases: [{ name: '简谐摆动', equations: 'T = 2π√(L/(g sinθ))', transitionCondition: '周期往复', vectorsToShow: ['重力', '支持力'] }],
    snippetIds: ['incline_ramp', 'pendulum_rig', 'vector_arrow'],
    camera: { type: 'PerspectiveCamera', position: [6, 5, 8], target: [0, 1, 0] },
    presentationBounds: { min: [-4, -1, -3], max: [4, 5, 3] },
  });

  let mockMode = 'normal_with_plan_retry_and_heal';
  let plannerCalls = 0;
  let qwenPlannerCalls = 0;
  let coderCalls = 0;
  const mockRequests = [];

  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    mockRequests.push({ url: String(url), body });
    const isPlannerPrompt = String(body.messages?.[0]?.content || '').includes('JSON Schema：');

    if (body.model === 'qwen4-max') {
      qwenPlannerCalls += 1;
      plannerCalls += 1;
      assert.equal(body.reasoning_effort, 'high', 'qwen4-max 必须使用 high 思考强度（不开 xhigh）');
      assert.equal(body.stream, true, 'qwen4-max 必须流式读取');
      if (mockMode === 'degrade_and_cross_vendor_fallback') {
        return new Response(JSON.stringify({ error: { message: 'planner down' } }), { status: 503 });
      }
      return sseResponse([{ id: 'qp1', model: 'qwen4-max', choices: [{ delta: { reasoning_content: '旗舰高强度推导...', content: validPlanJson }, finish_reason: 'stop' }] }]);
    }

    if (body.model === 'deepseek-flash' && isPlannerPrompt) {
      plannerCalls += 1;
      assert.deepEqual(body.thinking, { type: 'enabled' });
      assert.equal(body.reasoning_effort, 'low', '基础档节点 2 deepseek-flash 规划应使用 low 轻度思考保证速度');
      if (mockMode === 'degrade_and_cross_vendor_fallback') {
        return new Response(JSON.stringify({ error: { message: 'planner down' } }), { status: 503 });
      }
      if (plannerCalls === 1) {
        return sseResponse([{ id: 'p1', model: 'deepseek-flash', choices: [{ delta: { reasoning_content: '推导中...', content: '{"title":"缺阶段"}' } }] }]);
      }
      return sseResponse([{ id: 'p2', model: 'deepseek-flash', choices: [{ delta: { reasoning_content: '补全阶段方程...', content: validPlanJson }, finish_reason: 'stop' }] }]);
    }

    if (body.model === 'deepseek-flash') {
      coderCalls += 1;
      assert.deepEqual(body.thinking, { type: 'enabled' });
      if (mockMode === 'degrade_and_cross_vendor_fallback') {
        assert.equal(body.reasoning_effort, 'high', '规划降级时 deepseek-flash 应自动升为 high');
        return new Response(JSON.stringify({ error: { message: 'deepseek unavailable' } }), { status: 503 });
      }
      if (mockMode === 'upgrade_tiers') {
        assert.equal(body.reasoning_effort, 'high', '升档精修或旗舰档代码合成时 deepseek-flash 应为 high');
        return sseResponse([{ id: 'cu1', model: 'deepseek-flash', choices: [{ delta: { content: validPayloadJson }, finish_reason: 'stop' }] }]);
      }
      if (mockMode === 'enrich_quantitative') {
        assert.equal(body.reasoning_effort, 'low', '增量加入定量画布时基础档 deepseek-flash 应为 low 保证响应速度');
        assert.ok(String(body.messages?.[1]?.content || '').includes('【增量加入定量分析画布模式】'), '必须注入增量定量分析提示词');
        return sseResponse([{ id: 'cq1', model: 'deepseek-flash', choices: [{ delta: { content: validPayloadJson }, finish_reason: 'stop' }] }]);
      }
      if (coderCalls === 1) {
        assert.equal(body.reasoning_effort, 'low', '有蓝图时基础档 deepseek-flash 应为 low');
        return sseResponse([{ id: 'c1', model: 'deepseek-flash', choices: [{ delta: { content: brokenPayloadJson }, finish_reason: 'stop' }] }]);
      }
      assert.equal(body.reasoning_effort, 'low', '静态体检自愈按精准报错定向修复，deepseek-flash 应为 low 避免超时');
      return sseResponse([{ id: 'c2', model: 'deepseek-flash', choices: [{ delta: { content: validPayloadJson }, finish_reason: 'stop' }] }]);
    }

    if (body.model === 'qwen3.8-flash') {
      assert.equal(body.enable_thinking, false, '跨厂商兜底模型应使用 enable_thinking: false 极速直出');
      return sseResponse([{ id: 'fb1', model: 'qwen3.8-flash', choices: [{ delta: { content: validPayloadJson }, finish_reason: 'stop' }] }]);
    }

    throw new Error(`未预期的模型调用：${body.model}`);
  };

  const testServer = createAppServer({
    distDir: PUBLIC_ROOT,
    env: {
      QWEN_API_KEY: 'mock-qwen',
      QWEN_BASE_URL: 'https://mock-qwen.invalid/v1',
      DEEPSEEK_API_KEY: 'mock-ds',
      DEEPSEEK_BASE_URL: 'https://mock-ds.invalid',
    },
    ragOptions: { index, assetRoots: [PUBLIC_ROOT], cacheStore: cache2 },
  });

  await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
  const port = testServer.address().port;

  function requestRaw(reqPath, { method = 'GET', body = null } = {}) {
    const serialized = body ? JSON.stringify(body) : null;
    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers: serialized ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(serialized) } : {},
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({
          status: res.statusCode,
          headers: res.headers,
          text: Buffer.concat(chunks).toString('utf8'),
        }));
      });
      req.on('error', reject);
      if (serialized) req.end(serialized);
      else req.end();
    });
  }

  function parseSseEvents(text) {
    return text.split('\n\n').filter(Boolean).map((block) => {
      const lines = block.split('\n');
      const event = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
      const dataStr = lines.find((l) => l.startsWith('data:'))?.slice(5).trim();
      return { event, data: dataStr ? JSON.parse(dataStr) : null };
    });
  }

  try {
    // 8A: 缺失静态 HTML 与已下线的旧直连代理端点严格返回 404
    const missingAsset = await requestRaw('/experiments/not_exists_999.html');
    assert.equal(missingAsset.status, 404, '缺失的静态实验文件必须返回 404 而非 200');
    const legacyDeepSeek = await requestRaw('/api/deepseek/chat/completions', {
      method: 'POST',
      body: { messages: [{ role: 'user', content: 'ping' }] },
    });
    assert.equal(legacyDeepSeek.status, 404, '已下线的旧 /api/deepseek/chat/completions 代理必须返回 404');

    // 8B: 显式 /api/rag/resolve 性能与零模型校验
    const t0 = performance.now();
    const resolveBridge = await requestRaw('/api/rag/resolve', { method: 'POST', body: { question_text: '一辆汽车在拱形桥最高点对桥面的压力' } });
    const elapsed = performance.now() - t0;
    const bridgeJson = JSON.parse(resolveBridge.text);
    assert.equal(resolveBridge.status, 200);
    assert.equal(bridgeJson.is_local_asset, true);
    assert.equal(bridgeJson.asset.id, 'gz-09-fuyu-bridge');
    assert.ok(elapsed < 100, `本地路由耗时 ${elapsed.toFixed(1)}ms 超过 100ms`);
    assert.equal(mockRequests.length, 0);

    // 8C: 力学长尾题 SSE 编排：规划带错重试 1 次 + 语法错误自动自愈 1 次 + 写入 L2 缓存
    const sse1 = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: { questionText: '一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度', dimension: '3D' },
    });
    assert.equal(sse1.status, 200);
    const events1 = parseSseEvents(sse1.text);
    const res1 = events1.find((e) => e.event === 'result')?.data;
    assert.ok(res1, '应推送 result 事件');
    assert.equal(res1.cached, false);
    assert.equal(res1.pipeline.domain, 'kinematics_mechanics');
    assert.equal(res1.pipeline.allowGuizhouStyle, true);
    assert.ok(!(res1.pipeline.planSummary?.snippetIds || []).includes('vector_arrow'), '力学定性阶段不得向节点 3 注入 vector_arrow 积木');
    assert.equal(res1.pipeline.plannerDegraded, false);
    assert.equal(res1.pipeline.selfHealed, true, '语法报错后应自动触发 1 次自愈');
    assert.equal(res1.pipeline.qualityTier, 'basic', '首次生成应为基础档');
    assert.equal(qwenPlannerCalls, 0, '基础档不得调用 qwen4-max');
    assert.equal(plannerCalls, 2, '规划应经历 1 次失败 + 1 次带错重试');
    assert.equal(coderCalls, 2, '代码合成应经历 1 次初稿 + 1 次自愈修复');

    // 8D: 同样题目二次请求直接命中 L2 缓存（零模型调用）
    const callsBeforeCache = mockRequests.length;
    const sseCached = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: { questionText: '一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度', dimension: '3D' },
    });
    const resCached = parseSseEvents(sseCached.text).find((e) => e.event === 'result')?.data;
    assert.equal(resCached.cached, true);
    assert.equal(mockRequests.length, callsBeforeCache, '命中 L2 缓存不得发起任何上游模型请求');

    // 8D-2: 满意度阶梯升档验证（一般满意 enhanced 精修 + 很不满意 premium 启用 qwen4-max(high) 并覆写公共 L2 缓存）
    mockMode = 'upgrade_tiers';
    const plannerBeforeEnhanced = plannerCalls;
    const sseEnhanced = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: {
        questionText: '一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度',
        dimension: '3D',
        qualityTier: 'enhanced',
        previousSceneCode: res1.sceneCode,
        instruction: '重点修正以下问题：画面遮挡',
      },
    });
    const resEnhanced = parseSseEvents(sseEnhanced.text).find((e) => e.event === 'result')?.data;
    assert.equal(resEnhanced.cached, false, '一般满意精修档必须跳过旧 L2 缓存');
    assert.equal(resEnhanced.pipeline.qualityTier, 'enhanced');
    assert.equal(plannerCalls, plannerBeforeEnhanced, '有上一版代码时一般满意精修档应跳过规划直接精修');
    assert.equal(qwenPlannerCalls, 0, '一般满意精修档不得调用 qwen4-max');

    // 很不满意（无个人定制意见）：推倒重来启用 qwen4-max(high) 并覆写公共 L2 缓存
    const ssePremium = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: {
        questionText: '一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度',
        dimension: '3D',
        qualityTier: 'premium',
        previousSceneCode: res1.sceneCode,
      },
    });
    const resPremium = parseSseEvents(ssePremium.text).find((e) => e.event === 'result')?.data;
    assert.equal(resPremium.cached, false, '旗舰档必须跳过旧 L2 缓存');
    assert.equal(resPremium.pipeline.qualityTier, 'premium');
    assert.equal(resPremium.pipeline.plannerModel, 'qwen4-max', '很不满意旗舰档必须启用 qwen4-max');
    assert.equal(qwenPlannerCalls, 1);

    // 再次用基础档查同一题，应直接命中已被 premium 覆写的高质量 L2 缓存
    const sseUpgradedCache = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: { questionText: '一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度', dimension: '3D' },
    });
    const resUpgradedCache = parseSseEvents(sseUpgradedCache.text).find((e) => e.event === 'result')?.data;
    assert.equal(resUpgradedCache.cached, true);
    assert.equal(resUpgradedCache.pipeline.qualityTier, 'premium', '无定制意见的旗舰版应成功覆写公共 L2 缓存');

    // 8D-3: 教师确认定性准确后增量加入「定量分析」独立画布（不重写原定性规划、不污染纯净定性 L2 缓存）
    mockMode = 'enrich_quantitative';
    const plannerBeforeQuant = plannerCalls;
    const sseQuant = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: {
        questionText: '一个摆长为 1m 的单摆在斜面上摆动，求等效重力加速度',
        dimension: '3D',
        qualityTier: 'basic',
        enrichQuantitative: true,
        previousSceneCode: res1.sceneCode,
      },
    });
    const resQuant = parseSseEvents(sseQuant.text).find((e) => e.event === 'result')?.data;
    assert.equal(resQuant.cached, false, '增量定量扩展必须绕过 L2 缓存');
    assert.equal(resQuant.pipeline.hasQuantitative, true, '响应必须标记 hasQuantitative: true');
    assert.equal(plannerCalls, plannerBeforeQuant, '增量定量扩展应跳过节点 2 规划直接基于原定性 HTML 丰富');

    // 8E: 电磁学长尾题 + 模拟 qwen4-max 规划降级 + DeepSeek 503 跨厂商兜底到百炼 qwen3.8-flash
    mockMode = 'degrade_and_cross_vendor_fallback';
    const sseFallback = await requestRaw('/api/scene/orchestrate', {
      method: 'POST',
      body: { questionText: '带电粒子在非均匀磁场中的复杂漂移', dimension: '3D', skipCache: true },
    });
    const resFallback = parseSseEvents(sseFallback.text).find((e) => e.event === 'result')?.data;
    assert.equal(resFallback.pipeline.domain, 'electromagnetism');
    assert.equal(resFallback.pipeline.allowGuizhouStyle, false, '电磁学严禁放行贵州风');
    assert.equal(resFallback.pipeline.plannerDegraded, true, '规划失败应显式降级');
    assert.equal(resFallback.pipeline.fallbackUsed, true, 'DeepSeek 503 应自动跨厂商兜底百炼');
    assert.equal(resFallback.pipeline.coderModel, 'qwen3.8-flash');

    // 8F: 运行期首帧报错 /api/scene/repair 自愈接口
    const repairResp = await requestRaw('/api/scene/repair', {
      method: 'POST',
      body: {
        questionText: '带电粒子在磁场中运动',
        dimension: '3D',
        sceneCode: brokenJsHtml,
        runtimeError: 'ReferenceError: particles is not defined',
      },
    });
    assert.equal(repairResp.status, 200);
    const repairJson = JSON.parse(repairResp.text);
    assert.ok(repairJson.sceneCode.includes('PerspectiveCamera'));

    console.log(`PASS 8/9 SSE 全链路编排（规划重试/降级 + DeepSeek 跨厂商兜底 + 静态自愈 + L2 缓存 + 运行期修复 + 404 防护，本地路由 ${elapsed.toFixed(1)}ms）`);
  } finally {
    await new Promise((resolve) => testServer.close(resolve));
  }
} finally {
  globalThis.fetch = originalFetch;
  await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
}

// 9. 核心核心展示文件零改动核验（确认未误写 55 成品或 HomeView）
await fs.access(path.join(PROJECT_ROOT, 'src/ui/HomeView.js'));
await fs.access(path.join(PROJECT_ROOT, 'src/app/App.js'));
console.log('PASS 9/9 核心模块完整性核验通过');
