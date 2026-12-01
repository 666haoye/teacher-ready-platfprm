import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COULOMB_K,
  DEFAULT_PARAMS,
  MICRO_C,
  buildCharges,
  evaluateFieldAt,
  generateEquipotentialContours2D,
  generateFieldLines2D,
  sampleProfile1D,
} from './physics.js';

test('典型值验算：等量异种 q1=+2μC 与 q2=-2μC 相距 2m，中点 E=3.595×10^4 N/C 且中垂线 φ=0', () => {
  const charges = buildCharges(DEFAULT_PARAMS); // dipole, +2μC, -2μC, d=2m
  const mid = evaluateFieldAt(charges, 0, 0, 0);

  const expectedE = (2 * COULOMB_K * (2 * MICRO_C)) / (1 * 1);
  assert.ok(Math.abs(expectedE - 3.595e4) < 5, `理论值应约为 3.595×10^4 N/C，实际 ${expectedE}`);
  assert.ok(Math.abs(mid.eMag - expectedE) < 1e-6, `中点合场强精度不符：${mid.eMag}`);
  assert.ok(Math.abs(mid.ex - expectedE) < 1e-6, '中点合场强应沿 +x 指向负电荷');
  assert.equal(mid.ey, 0);
  assert.equal(mid.phi, 0);

  // 中垂线 x = 0 上不同 y 值电势均严格为 0，且竖直分量 Ey = 0
  for (const y of [-2.0, -1.0, -0.5, 0.5, 1.0, 1.8]) {
    const pt = evaluateFieldAt(charges, 0, y, 0);
    assert.ok(Math.abs(pt.phi) < 1e-9, `中垂线 (0, ${y}) 处电势应为 0，实际 ${pt.phi}`);
    assert.ok(Math.abs(pt.ey) < 1e-9, `中垂线 (0, ${y}) 处场强竖直分量应为 0`);
    assert.ok(pt.ex > 0, `中垂线 (0, ${y}) 处场强水平分量应指向 +x`);
  }
});

test('临界/极限情形：等量同种电荷连线中点合场强严格为 0，电势不为 0', () => {
  const chargesPos = buildCharges({ preset: 'same', q1Uc: 2.0, q2Uc: 2.0, distanceM: 2.0 });
  const midPos = evaluateFieldAt(chargesPos, 0, 0, 0);

  assert.equal(midPos.eMag, 0, `等量同种中点场强应严格为 0，实际 ${midPos.eMag}`);
  assert.equal(midPos.ex, 0);
  assert.equal(midPos.ey, 0);
  const expectedPhi = (2 * COULOMB_K * (2 * MICRO_C)) / 1.0;
  assert.ok(midPos.phi > 3.5e4 && Math.abs(midPos.phi - expectedPhi) < 1e-6, `中点电势应不为 0，实际 ${midPos.phi}`);

  // 等量负同种电荷同理
  const chargesNeg = buildCharges({ preset: 'same', q1Uc: -3.0, q2Uc: -3.0, distanceM: 2.4 });
  const midNeg = evaluateFieldAt(chargesNeg, 0, 0, 0);
  assert.equal(midNeg.eMag, 0);
  assert.ok(midNeg.phi < -4e4);
});

test('单电荷平方反比律与边界奇点防 NaN 兜底', () => {
  const single = buildCharges({ preset: 'single', q1Uc: 2.0 });
  const f1 = evaluateFieldAt(single, 1.0, 0, 0);
  const f2 = evaluateFieldAt(single, 2.0, 0, 0);
  assert.ok(Math.abs(f1.eMag / f2.eMag - 4.0) < 1e-9, '单电荷场强应严格遵循 1/r²');
  assert.ok(Math.abs(f1.phi / f2.phi - 2.0) < 1e-9, '单电荷电势应严格遵循 1/r');

  // 探针恰好与电荷中心重合时，不得产生 NaN / Infinity
  const singular = evaluateFieldAt(single, 0, 0, 0);
  assert.equal(singular.nearCharge, true);
  assert.ok(Number.isFinite(singular.eMag) && Number.isFinite(singular.phi));
});

test('电场线追踪、等势线轮廓与一维剖面采样无 NaN 且几何有效', () => {
  const dipole = buildCharges(DEFAULT_PARAMS);
  const lines = generateFieldLines2D(dipole);
  assert.ok(lines.length >= 10, '等量异种应生成足够数量的 2D 电场线');
  for (const line of lines) {
    assert.ok(line.points.length >= 3);
    for (const p of line.points) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    }
  }

  const contours = generateEquipotentialContours2D(dipole);
  const zeroLevel = contours.find((c) => c.levelV === 0);
  assert.ok(zeroLevel && zeroLevel.polylines.length >= 1, '等量异种应存在 φ=0 等势线');

  const profile = sampleProfile1D(dipole, 'mid_perp', 0, 60);
  assert.equal(profile.phiPoints.length, 61);
  for (const pt of profile.phiPoints) {
    assert.ok(Math.abs(pt.y) < 1e-9, '等量异种中垂线剖面电势应恒为 0');
  }
});
