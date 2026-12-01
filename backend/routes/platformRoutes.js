const express = require("express");
const mongoose = require("mongoose");
const auth = require("../middleware/auth");
const Tenant = require("../models/Tenant");
const { isIpAllowed, normalizeIpAddressList } = require("../services/ipAccess");
const { logRequest } = require("../utils/logger");

const router = express.Router();

router.get("/tenants", auth.requirePlatformAdmin, async (req, res, next) => {
  try {
    const tenants = await Tenant.find()
      .select("name slug ipAllowlistEnabled allowedIpAddresses")
      .sort({ name: 1 })
      .lean();

    return res.json(tenants.map((tenant) => ({
      id: String(tenant._id),
      name: tenant.name,
      slug: tenant.slug,
      enabled: tenant.ipAllowlistEnabled === true,
      allowedIpAddresses: tenant.allowedIpAddresses || []
    })));
  } catch (err) {
    return next(err);
  }
});

router.put("/tenants/:tenantId/network-access", auth.requirePlatformAdmin, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.tenantId)) {
      return res.status(400).json({ error: "A valid tenantId is required" });
    }

    const { enabled, allowedIpAddresses } = req.body;
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ error: "enabled must be a boolean" });
    }

    const normalized = normalizeIpAddressList(allowedIpAddresses);
    if (normalized.error) {
      return res.status(400).json({ error: normalized.error });
    }

    if (enabled && normalized.addresses.length === 0) {
      return res.status(400).json({ error: "Add at least one approved IP address before enabling restrictions" });
    }

    const tenant = await Tenant.findById(req.params.tenantId);
    if (!tenant) {
      return res.status(404).json({ error: "Organization not found" });
    }

    if (
      enabled &&
      String(tenant._id) === String(req.tenantId) &&
      !isIpAllowed(normalized.addresses, req.ip)
    ) {
      return res.status(400).json({
        error: "Keep your current public IP address in the list for your own organization"
      });
    }

    tenant.ipAllowlistEnabled = enabled;
    tenant.allowedIpAddresses = normalized.addresses;
    await tenant.save();

    logRequest("info", req, "Platform administrator updated organization IP access policy", {
      targetTenantId: String(tenant._id),
      ipAllowlistEnabled: enabled,
      allowedIpAddressCount: normalized.addresses.length
    });

    return res.json({
      id: String(tenant._id),
      enabled: tenant.ipAllowlistEnabled,
      allowedIpAddresses: tenant.allowedIpAddresses
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
