import assert from 'node:assert/strict';
import vm from 'node:vm';
import { prepareGeneratedHtml } from '../src/ui/generatedScene.js';

// Run the actual injected helper in an isolated iframe-like context.
const source = prepareGeneratedHtml('<html><head></head><body></body></html>')
  .match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(source);
const window = { addEventListener() {}, parent: { postMessage() {} } };
const document = { documentElement: {}, addEventListener() {} };
class HTMLCanvasElement {}
HTMLCanvasElement.prototype.getContext = () => null;
class MutationObserver { observe() {} }
vm.runInNewContext(source, { window, document, HTMLCanvasElement, MutationObserver });
const { advanceOnSupport } = window.PhysicsSceneHelpers;
const surface = { minX: -2, maxX: 3, minZ: -1, maxZ: 1, height: 1.2 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

// The fixture explicitly models a spring release already completed before this
// step; it does not claim to validate arbitrary generated scene code.
function transition(mutation = '') {
  const previous = { position: { x: 2.8, y: 1.32, z: 0 }, velocity: { x: 2, y: 0, z: 0 } };
  const dt = 0.3, g = 10;
  const edge = advanceOnSupport({ surface, ...previous, radius: 0.12, dt });
  const flightVelocity = { ...edge.velocity };
  if (mutation === 'overwrite-velocity') flightVelocity.x = 4;
  if (mutation === 'initialize-flight') flightVelocity.y = -1;
  const flightTime = mutation === 'double-step' ? dt : edge.remaining;
  const after = {
    position: { x: edge.position.x + flightVelocity.x * flightTime,
      y: edge.position.y + flightVelocity.y * flightTime - 0.5 * g * flightTime ** 2,
      z: edge.position.z + flightVelocity.z * flightTime },
    velocity: { x: flightVelocity.x, y: flightVelocity.y - g * flightTime, z: flightVelocity.z },
  };
  return { previous, edge, flightVelocity, after };
}
function verify(result) {
  const { previous, edge, flightVelocity, after } = result;
  near(previous.position.x, 2.8); near(previous.position.y, 1.32);
  assert.equal(edge.supported, false);
  near(edge.elapsed, 0.1); near(edge.remaining, 0.2);
  near(edge.position.x, 3); near(edge.position.y, 1.32);
  near(edge.velocity.x, previous.velocity.x); near(edge.velocity.y, previous.velocity.y);
  near(flightVelocity.x, edge.velocity.x); near(flightVelocity.y, edge.velocity.y);
  near(after.position.x, 3.4); near(after.position.y, 1.12);
  near(after.velocity.x, 2); near(after.velocity.y, -2);
}
verify(transition());
for (const defect of ['overwrite-velocity', 'double-step', 'initialize-flight']) {
  assert.throws(() => verify(transition(defect)), { name: 'AssertionError' }, `missed ${defect}`);
}
// A smoothstep displacement ends with derivative zero. The historical real
// response then replaced that zero by its average speed at release. Test the
// boundary itself, before the ensuing support step can disguise the jump.
function releaseTransition(mutation = false) {
  const displacement = 0.35, duration = 0.18, t = duration;
  const p = t / duration;
  const spring = { position: { x: -0.5 + displacement * (3 * p * p - 2 * p ** 3), y: 1.32, z: 0 },
    velocity: { x: displacement * (6 * p - 6 * p * p) / duration, y: 0, z: 0 } };
  const initialSupportVelocity = { ...spring.velocity };
  if (mutation) initialSupportVelocity.x = displacement / duration;
  const firstSupport = advanceOnSupport({ surface, position: spring.position,
    velocity: initialSupportVelocity, radius: 0.12, dt: 0.05 });
  return { spring, initialSupportVelocity, firstSupport };
}
function verifyRelease({ spring, initialSupportVelocity, firstSupport }) {
  near(initialSupportVelocity.x, spring.velocity.x);
  near(initialSupportVelocity.y, spring.velocity.y);
  near(firstSupport.velocity.x, spring.velocity.x);
  near(firstSupport.position.x, spring.position.x + spring.velocity.x * 0.05);
  near(firstSupport.position.y, spring.position.y);
}
verifyRelease(releaseTransition());
assert.throws(() => verifyRelease(releaseTransition(true)), { name: 'AssertionError' }, 'missed release velocity overwrite');

// This full frame contains the last 0.1 s of release and 0.2 s of support.
// A break immediately after switching phase would silently lose that 0.2 s.
function releaseCrossingFrame(dropRemainder = false) {
  const frameDt = 0.3, releaseRemaining = 0.1, vx = 2;
  const releaseEnd = { x: 0.2, y: 1.32, z: 0 };
  const remaining = frameDt - releaseRemaining;
  const result = advanceOnSupport({ surface, position: releaseEnd,
    velocity: { x: vx, y: 0, z: 0 }, radius: 0.12,
    dt: dropRemainder ? 0 : remaining });
  return { releaseEnd, remaining, result };
}
function verifyReleaseRemainder({ releaseEnd, remaining, result }) {
  near(remaining, 0.2);
  near(result.elapsed, remaining);
  near(result.position.x, releaseEnd.x + 2 * remaining);
  near(result.position.y, releaseEnd.y);
  near(result.velocity.x, 2);
}
verifyReleaseRemainder(releaseCrossingFrame());
assert.throws(() => verifyReleaseRemainder(releaseCrossingFrame(true)), { name: 'AssertionError' }, 'missed discarded release remainder');
console.log('State continuity: 3 valid transitions passed; 5 injected defects detected.');
