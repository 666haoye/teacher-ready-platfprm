import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  formatNumber,
  formatSci,
  linearRegression,
  linspace,
  trapezoidIntegral,
} from './math.js';

test('linearRegression: 精确线性数据 R²=1，斜率与截距零误差', () => {
  const pts = [0, 1, 2, 3, 4].map((x) => ({ x, y: 1.5 - 0.8 * x }));
  const fit = linearRegression(pts);
  assert.equal(fit.valid, true);
  assert.ok(Math.abs(fit.slope - (-0.8)) < 1e-12);
  assert.ok(Math.abs(fit.intercept - 1.5) < 1e-12);
  assert.ok(Math.abs(fit.r2 - 1) < 1e-12);
});

test('trapezoidIntegral: 积分 ∫0^2 (3x) dx = 6', () => {
  const xs = linspace(0, 2, 201);
  const pts = xs.map((x) => ({ x, y: 3 * x }));
  const area = trapezoidIntegral(pts);
  assert.ok(Math.abs(area - 6) < 1e-6);
});

test('clamp 与 format 工具处理边界值与 NaN', () => {
  assert.equal(clamp(NaN, 1, 5), 1);
  assert.equal(clamp(10, 1, 5), 5);
  assert.equal(formatNumber(-1e-9, 2), '0.00');
  assert.equal(formatNumber(NaN, 2), '—');
  assert.equal(formatSci(3.5e-5, 2), '3.50×10^-5');
});
