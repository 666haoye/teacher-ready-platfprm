export function validateStandaloneScene(sceneCode) {
  // 备课的 AI 路径生成独立场景，不允许调用已有模型沙盒或导出运行库。
  const template = document.createElement('template');
  template.innerHTML = sceneCode;
  const doc = template.content;
  if (doc.querySelector('iframe, object, embed, script[type="module"]') ||
      [...doc.querySelectorAll('script[src]')].some(script =>
        !/^https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.128\.0\/(?:build\/three\.min\.js|examples\/js\/controls\/OrbitControls\.js)$/i.test(script.getAttribute('src'))) ||
      /\b(?:startPhysicsPrepModel|PhysicsLab|prep-model-runtime)\b|(?:^|[/"'])src\/models\//m.test(sceneCode)) {
    throw new Error('AI 场景引用了现有沙盒或外部模型模块，请生成独立场景。');
  }
}
