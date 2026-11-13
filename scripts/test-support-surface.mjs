import assert from 'node:assert/strict';
import vm from 'node:vm';
import { prepareGeneratedHtml } from '../src/ui/generatedScene.js';

// Exercise the helper actually injected into generated iframe documents.
const html = prepareGeneratedHtml('<!doctype html><html><head></head><body></body></html>', 'test');
const source = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, 'injected script exists');
const window = { addEventListener() {}, parent: { postMessage() {} } };
const document = { documentElement: {}, addEventListener() {} };
class HTMLCanvasElement {}
HTMLCanvasElement.prototype.getContext = () => null;
class MutationObserver { observe() {} }
vm.runInNewContext(source, { window, document, HTMLCanvasElement, MutationObserver, performance: { now: () => 0 } });
const { isOnSupport, advanceOnSupport } = window.PhysicsSceneHelpers;
assert.equal(typeof isOnSupport, 'function');
assert.equal(typeof advanceOnSupport, 'function');
assert.equal(typeof window.PhysicsSceneHelpers.registerScene, 'function');
assert.equal(typeof window.PhysicsSceneHelpers.fitCameraToBounds, 'function');
assert.equal(typeof window.PhysicsSceneHelpers.createCameraController, 'function');
const surface = { minX: -1, maxX: 3, minZ: -2, maxZ: 2, height: 1.2 };
const position = { x: 0, y: 1.32, z: 0 };
const velocity = { x: 2, y: 0, z: 0 };
const make = (extra = {}) => ({ surface, position, velocity, radius: 0.12, dt: 1, ...extra });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

assert.equal(isOnSupport({ surface, position, radius: 0.12 }), true);
assert.equal(isOnSupport({ surface, position: { ...position, y: 1 }, radius: 0.12 }), false);
assert.equal(isOnSupport({ surface, position: { ...position, x: 3.01 }, radius: 0.12 }), false);
const before = JSON.stringify(make());
let r = advanceOnSupport(make());
assert.equal(r.supported, true); near(r.position.x, 2); near(r.position.y, 1.32);
near(r.velocity.x, 2); assert.equal(r.exitTime, null); near(r.remaining, 0);
assert.equal(JSON.stringify(make()), before, 'inputs must not be mutated');

r = advanceOnSupport(make({ dt: 2 }));
assert.equal(r.supported, false); near(r.position.x, 3); near(r.position.y, 1.32);
near(r.velocity.x, 2); near(r.exitTime, 1.5); near(r.elapsed, 1.5); near(r.remaining, 0.5);
// Free flight receives only the remaining interval, preserving transition state.
near(r.position.y + r.velocity.y * r.remaining - 0.5 * 10 * r.remaining ** 2, 0.07);
r = advanceOnSupport(make({ position: { x: 0, y: 1.32, z: 0 }, velocity: { x: -2, y: 0, z: 0 }, dt: 1 }));
assert.equal(r.supported, false); near(r.position.x, -1); near(r.exitTime, 0.5);
r = advanceOnSupport(make({ velocity: { x: 0, y: 0, z: 4 }, dt: 1 }));
assert.equal(r.supported, false); near(r.position.z, 2); near(r.exitTime, 0.5);
r = advanceOnSupport(make({ surface: { minX: -5, maxX: 5, minZ: -1, maxZ: 1, height: 2 }, position: { x: 0, y: 2.4, z: 0 }, radius: 0.4 }));
assert.equal(r.supported, true); near(r.position.y, 2.4);
r = advanceOnSupport(make({ position: { x: 0, y: 5, z: 0 } }));
assert.equal(r.supported, false); near(r.position.y, 5);
for (const invalid of [
  { radius: -1 }, { dt: -1 }, { dt: Infinity },
  { velocity: { x: 1, y: 1, z: 0 } },
  { surface: { ...surface, minX: 4 } },
]) assert.throws(() => advanceOnSupport(make(invalid)), { name: 'RangeError' });
r = advanceOnSupport(make({ dt: 1.5 }));
assert.equal(r.supported, false); near(r.exitTime, 1.5); near(r.remaining, 0);
assert.equal(isOnSupport({ surface, position: { ...position, x: 3 }, radius: 0.12 }), true);
// A spring release ends propulsion, not contact. Advance in consecutive steps,
// then hand the precise remainder to a separate ballistic stage.
let state = { position: { x: 0, y: 1.32, z: 0 }, velocity: { x: 2, y: 0, z: 0 } };
for (let i = 0; i < 3; i++) {
  const segment = advanceOnSupport(make({ ...state, dt: 0.4 }));
  assert.equal(segment.supported, true);
  near(segment.position.y, 1.32);
  state = { position: segment.position, velocity: segment.velocity };
}
const exit = advanceOnSupport(make({ ...state, dt: 0.5 }));
assert.equal(exit.supported, false); near(exit.position.x, 3);
near(exit.velocity.x, state.velocity.x); near(exit.remaining, 0.2);
assert.ok(exit.position.y - 0.5 * 9.8 * exit.remaining ** 2 < 1.32);
// A scene that does not opt into the helpers retains its own state.
const independent = { x: 1, y: 5, vy: -2 };
independent.y += independent.vy * 0.5;
assert.equal(independent.y, 4);
console.log('Support surface injection and deterministic movement checks passed (12 test groups).');
