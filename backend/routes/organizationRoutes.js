const express = require("express");
const auth = require("../middleware/auth");
const Tenant = require("../models/Tenant");
const { isIpAllowed, normalizeIpAddressList } = require("../services/ipAccess");
const { logRequest } = require("../utils/logger");

const router = express.Router();

router.get("/network-access", auth.requireRole("admin"), async (req, res, next) => {
  try {
    const tenant = await Tenant.findById(req.tenantId)
      .select("ipAllowlistEnabled allowedIpAddresses")
      .lean();

    if (!tenant) {
      return res.status(404).json({ error: "Organization not found" });
    }

    return res.json({
      enabled: tenant.ipAllowlistEnabled,
      allowedIpAddresses: tenant.allowedIpAddresses || [],
      currentIpAddress: req.ip
    });
  } catch (err) {
    return next(err);
  }
});

router.put("/network-access", auth.requireRole("admin"), async (req, res, next) => {
  try {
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

    if (enabled && !isIpAllowed(normalized.addresses, req.ip)) {
      return res.status(400).json({
        error: "Add your current public IP address before enabling or saving restrictions"
      });
    }

    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) {
      return res.status(404).json({ error: "Organization not found" });
    }

    tenant.ipAllowlistEnabled = enabled;
    tenant.allowedIpAddresses = normalized.addresses;
    await tenant.save();

    logRequest("info", req, "Organization IP access policy updated", {
      ipAllowlistEnabled: enabled,
      allowedIpAddressCount: normalized.addresses.length
    });

    return res.json({
      enabled: tenant.ipAllowlistEnabled,
      allowedIpAddresses: tenant.allowedIpAddresses,
      currentIpAddress: req.ip
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
