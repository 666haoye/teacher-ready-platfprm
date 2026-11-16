/**
 * 以子午面追迹光线。光线在均匀纤芯内沿直线传播，与纤芯壁相交时按
 * 斯涅耳定律判断全反射或折射入包层。直光纤用两条平行壁，弯光纤用同心圆弧壁。
 */
export const LIGHT_SPEED = 3e8;
export const CORE_RADIUS = 0.6;
export const TIME_COMPRESSION = 1e-8;
export const MAX_RAY_POINTS = 64;
const FIBER_LENGTH = 16;
const MAX_HALF_ARC = 1.2;
const RAY_OFFSETS = [0, -0.18, 0.18, -0.36, 0.36];
const DEG = 180 / Math.PI;
const EPS = 1e-9;
const finite = (v, fallback) => Number.isFinite(v) ? v : fallback;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function opticalOf(params) {
  const n1 = clamp(finite(params.coreIndex, 1.5), 1.01, 2.5);
  const n2 = clamp(finite(params.cladIndex, 1.4), 1, 2.5);
  const criticalAngle = Math.asin(Math.min(1, n2 / n1)) * DEG;
  const numericalAperture = Math.sqrt(Math.max(0, n1 ** 2 - n2 ** 2));
  const acceptanceAngle = Math.asin(Math.min(1, numericalAperture)) * DEG;
  const beta = clamp(finite(params.incidence, 10), 0, 89);
  return { n1, n2, criticalAngle, numericalAperture, acceptanceAngle, beta };
}

export function fiberPoint(fiber, distance, offset = 0) {
  const { radius, length } = fiber;
  if (radius === 0) return { x: distance - length / 2, y: -offset, tx: 1, ty: 0, nx: 0, ny: -1 };
  const theta = (distance - length / 2) / radius;
  const nx = Math.sin(theta);
  const ny = -Math.cos(theta);
  return {
    x: (radius + offset) * nx,
    y: radius + (radius + offset) * ny,
    tx: -ny,
    ty: nx,
    nx,
    ny,
  };
}

function endIntersection(position, direction, fiber) {
  let nearest = null;
  for (const [distance, sign] of [[0, -1], [fiber.length, 1]]) {
    const { x, y, tx, ty, nx, ny } = fiberPoint(fiber, distance);
    const projection = direction.x * tx + direction.y * ty;
    if (projection * sign <= EPS) continue;
    const travel = ((x - position.x) * tx + (y - position.y) * ty) / projection;
    if (travel <= EPS || (nearest && travel >= nearest.travel)) continue;
    const hitX = position.x + direction.x * travel;
    const hitY = position.y + direction.y * travel;
    const offset = (hitX - x) * nx + (hitY - y) * ny;
    if (Math.abs(offset) <= CORE_RADIUS + EPS) {
      nearest = { x: hitX, y: hitY, travel, nx: sign * tx, ny: sign * ty, end: true };
    }
  }
  return nearest;
}

function wallIntersection(position, direction, fiber, nearest) {
  const radius = fiber.radius;
  if (radius === 0) {
    if (Math.abs(direction.y) <= EPS) return nearest;
    const ny = Math.sign(direction.y);
    const y = ny * CORE_RADIUS;
    const travel = (y - position.y) / direction.y;
    const x = position.x + direction.x * travel;
    const half = fiber.length / 2;
    if (travel > EPS && x >= -half - EPS && x <= half + EPS && (!nearest || travel < nearest.travel)) {
      return { x, y, travel, nx: 0, ny, end: false };
    }
    return nearest;
  }

  const relativeY = position.y - radius;
  const halfArc = fiber.length / (2 * radius);
  const projection = position.x * direction.x + relativeY * direction.y;
  for (const sign of [-1, 1]) {
    const wallRadius = radius + sign * CORE_RADIUS;
    const discriminant = projection ** 2 - position.x ** 2 - relativeY ** 2 + wallRadius ** 2;
    if (discriminant < 0) continue;
    const travel = -projection + sign * Math.sqrt(discriminant);
    if (travel <= EPS || (nearest && travel >= nearest.travel)) continue;
    const x = position.x + direction.x * travel;
    const y = position.y + direction.y * travel;
    if (Math.abs(Math.atan2(x, radius - y)) > halfArc + EPS) continue;
    nearest = { x, y, travel, nx: sign * x / wallRadius, ny: sign * (y - radius) / wallRadius, end: false };
  }
  return nearest;
}

function traceRay(fiber, optics, offset) {
  const start = fiberPoint(fiber, 0, offset);
  const cos = Math.cos(optics.beta / DEG);
  const sin = Math.sin(optics.beta / DEG);
  let direction = { x: start.tx * cos + start.nx * sin, y: start.ty * cos + start.ny * sin };
  let position = { ...start, distance: 0 };
  const points = [position];
  const reflections = [];
  let leak = null;
  let end = null;
  while (points.length < MAX_RAY_POINTS - 1) {
    const hit = wallIntersection(position, direction, fiber, endIntersection(position, direction, fiber));
    if (!hit) break;

    const projection = clamp(direction.x * hit.nx + direction.y * hit.ny, 0, 1);
    const tangentX = direction.x - projection * hit.nx;
    const tangentY = direction.y - projection * hit.ny;
    const incidentAngle = Math.acos(projection) * DEG;
    position = { ...hit, distance: position.distance + hit.travel, incidentAngle };
    points.push(position);
    if (hit.end) {
      end = position;
      break;
    }

    const refractionRatio = optics.n1 / optics.n2;
    const sinRefraction = Math.min(1, Math.hypot(tangentX, tangentY) * refractionRatio);
    if (optics.n1 <= optics.n2 || sinRefraction < 1 - EPS) {
      const cosRefraction = Math.sqrt(1 - sinRefraction ** 2);
      leak = {
        ...position,
        dx: refractionRatio * tangentX + cosRefraction * hit.nx,
        dy: refractionRatio * tangentY + cosRefraction * hit.ny,
        refractedAngle: Math.asin(sinRefraction) * DEG,
      };
      break;
    }

    reflections.push(position);
    direction = { x: tangentX - projection * hit.nx, y: tangentY - projection * hit.ny };
  }
  return { points, reflections, leak, end, length: position.distance };
}

export function traceFiber(params) {
  const optics = opticalOf(params);
  const radius = params.mode === 'bent' ? clamp(finite(params.bendRadius, 4), 1, 9) : 0;
  const length = radius > 0 ? Math.min(FIBER_LENGTH, 2 * radius * MAX_HALF_ARC) : FIBER_LENGTH;
  const fiber = { length, radius };
  const rayCount = clamp(Math.round(finite(params.rayCount, 1)), 1, RAY_OFFSETS.length);
  const rays = RAY_OFFSETS.slice(0, rayCount).map((offset) => traceRay(fiber, optics, offset));
  return { fiber, rays, ...optics };
}

export function rayTravel(time, opticalModel) {
  return LIGHT_SPEED / opticalModel.n1 * TIME_COMPRESSION * Math.max(0, finite(time, 0));
}

export function computeState(time, params, model = traceFiber(params)) {
  const travel = rayTravel(time, model);
  const primary = model.rays[0];
  const arrived = primary.reflections.filter((event) => event.distance <= travel);
  const leaked = primary.leak && primary.leak.distance <= travel;
  const exited = primary.end && primary.end.distance <= travel;
  const leakageCount = model.rays.filter((ray) => ray.leak && ray.leak.distance <= travel).length;
  const wallHit = leaked ? primary.leak : arrived.at(-1) ?? primary.reflections[0] ?? primary.leak;
  return {
    criticalAngle: model.criticalAngle,
    wallAngle: wallHit?.incidentAngle ?? 90 - model.beta,
    reflectionCount: arrived.length,
    transmitted: leakageCount / model.rays.length,
    numericalAperture: model.numericalAperture,
    acceptanceAngle: model.acceptanceAngle,
    pathLength: Math.min(travel, primary.length),
    lightSpeed: LIGHT_SPEED / model.n1,
    outputAngle: leaked ? primary.leak.refractedAngle : exited ? primary.end.incidentAngle : 0,
  };
}
