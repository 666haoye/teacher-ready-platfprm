const FUNCTION_PREFIX = '/functions/v1/app';

export function apiPath(path) {
  return `${FUNCTION_PREFIX}${path.startsWith('/') ? path : `/${path}`}`;
}
