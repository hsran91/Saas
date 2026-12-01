const net = require("net");

function normalizeIpAddress(value) {
  if (typeof value !== "string") return null;

  const candidate = value.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(candidate);
  if (!version) return null;

  if (version === 4) return candidate;

  const mappedIpv4 = candidate.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mappedIpv4 && net.isIP(mappedIpv4[1]) === 4) {
    return mappedIpv4[1];
  }

  return new URL(`http://[${candidate}]/`).hostname.slice(1, -1).toLowerCase();
}

function normalizeIpAddressList(value) {
  if (!Array.isArray(value)) {
    return { error: "allowedIpAddresses must be an array" };
  }

  if (value.length > 100) {
    return { error: "A maximum of 100 IP addresses can be allowed" };
  }

  const addresses = [];
  for (const entry of value) {
    const address = normalizeIpAddress(entry);
    if (!address) {
      return { error: `Invalid IP address: ${String(entry)}` };
    }
    if (!addresses.includes(address)) addresses.push(address);
  }

  return { addresses };
}

function isIpAllowed(allowedIpAddresses, clientIp) {
  const normalizedClientIp = normalizeIpAddress(clientIp);
  if (!normalizedClientIp || !Array.isArray(allowedIpAddresses)) return false;

  return allowedIpAddresses.some((address) => normalizeIpAddress(address) === normalizedClientIp);
}

function isTenantIpAllowed(tenant, clientIp) {
  if (!tenant) return false;
  return !tenant.ipAllowlistEnabled || isIpAllowed(tenant.allowedIpAddresses, clientIp);
}

module.exports = {
  isIpAllowed,
  isTenantIpAllowed,
  normalizeIpAddress,
  normalizeIpAddressList
};
