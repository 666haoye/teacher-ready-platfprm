export function normalizeFunctionRequestPath(req) {
  const match = String(req.url || '').match(/^\/functions\/v1\/app(?=\/|\?|$)(.*)$/s);
  if (match) req.url = match[1] || '/';
}
