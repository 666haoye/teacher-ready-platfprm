import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages } from '../src/prep/sceneMessages.js';
import { SYSTEM_PROMPT } from '../src/ui/scenePrompt.js';
import { PrepTasks } from '../src/prep/PrepTasks.js';

const cases = [
  { name: '图片识别', questionText: '斜面上的小球', description: '' },
  { name: '纯文字', questionText: '', description: '两个小球碰撞' },
  { name: '图片和文字', questionText: '斜面上的小球', description: '显示速度方向' },
];
for (const input of cases) for (const dimension of ['2D', '3D']) {
  test(`${input.name} ${dimension} 进入生成消息并保留来源`, () => {
    const messages = buildMessages({ ...input, dimension, confirmed: true });
    assert.equal(messages[0].content, SYSTEM_PROMPT);
    const prompt = messages[1].content;
    assert.match(prompt, new RegExp(dimension));
    if (input.questionText) assert.match(prompt, /【题目原文】[\s\S]*斜面上的小球/);
    else assert.doesNotMatch(prompt, /【题目原文】/);
    if (input.description) assert.ok(prompt.includes(`【教师文字描述】（来源：教师直接输入）\n${input.description}`));
    else assert.doesNotMatch(prompt, /【教师文字描述】/);
  });
}
test('空输入和未选择维度不能生成', () => {
  assert.throws(() => buildMessages({ dimension: '2D', questionText: ' ', description: ' ' }));
  assert.throws(() => buildMessages({ description: '小球' }));
});
test('队列捕获独立的输入快照，不随后续编辑变化', () => {
  const tasks = new PrepTasks(() => {});
  tasks.drain = () => {};
  tasks.saveInBackground = () => {};
  const task = tasks.create({ confirmationValid: true, confirmationId: 'one', dimension: '2D', confirmed: { questionText: '识图', description: '文字' } });
  tasks.enqueue(task);
  task.confirmed.description = '新文字';
  assert.equal(task.attempts[0].confirmed.description, '文字');
  assert.equal(task.attempts[0].confirmed.questionText, '识图');
});
