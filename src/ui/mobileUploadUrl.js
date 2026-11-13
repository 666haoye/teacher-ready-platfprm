// Local addresses are useful for a phone on the same network during development.
function isLoopback(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host === '[::]' || /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(host) || host === '0.0.0.0' || /^127\./.test(host);
}
function isPrivateIPv4(hostname) {
  const parts = hostname.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
}

export function mobileUploadBase(configuredBase, pageOrigin, addresses) {
  const page = new URL(pageOrigin);
  const base = new URL(configuredBase || pageOrigin);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) throw new Error('手机上传地址配置无效');
  const pageIsLocal = isLoopback(page.hostname) || isPrivateIPv4(page.hostname);
  const local = isLoopback(base.hostname);
  if (local && !pageIsLocal) throw new Error('手机上传地址不能使用 localhost，请配置公网 HTTPS 地址');
  const localAddresses = (addresses || []).filter(isPrivateIPv4);
  if (local && !localAddresses.length) throw new Error('未找到可供手机访问的局域网地址，请使用局域网地址打开网站');
  const localTarget = local || isPrivateIPv4(base.hostname);
  if (base.protocol !== 'https:' && !(pageIsLocal && localTarget)) {
    throw new Error('公网手机上传需要 HTTPS 地址，请配置 MOBILE_UPLOAD_BASE_URL');
  }
  if (!pageIsLocal && localTarget) throw new Error('公网手机上传需要可访问的 HTTPS 域名');
  return { base, addresses: local ? localAddresses : [] };
}
