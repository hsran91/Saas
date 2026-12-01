const Tenant = require("../models/Tenant");
const { isTenantIpAllowed } = require("../services/ipAccess");

const IP_ACCESS_DENIED = "IP_ACCESS_DENIED";

async function getTenantIpPolicy(tenantId) {
  return Tenant.findById(tenantId)
    .select("ipAllowlistEnabled allowedIpAddresses")
    .lean();
}

async function enforceTenantIpAccess(req, res, next) {
  try {
    const tenant = await getTenantIpPolicy(req.tenantId);
    if (!tenant) {
      return res.status(403).json({ error: "Organization access is unavailable" });
    }

    if (!isTenantIpAllowed(tenant, req.ip)) {
      return res.status(403).json({
        code: IP_ACCESS_DENIED,
        error: "Access is not allowed from this network"
      });
    }

    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  IP_ACCESS_DENIED,
  enforceTenantIpAccess,
  getTenantIpPolicy
};
