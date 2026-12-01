const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isIpAllowed,
  isTenantIpAllowed,
  normalizeIpAddress,
  normalizeIpAddressList
} = require("../services/ipAccess");
const Tenant = require("../models/Tenant");
const { enforceTenantIpAccess, IP_ACCESS_DENIED } = require("../middleware/tenantIpAccess");

test("normalizes IPv4-mapped and expanded IPv6 addresses", () => {
  assert.equal(normalizeIpAddress("::ffff:192.0.2.10"), "192.0.2.10");
  assert.equal(normalizeIpAddress("2001:0db8:0:0:0:0:0:1"), "2001:db8::1");
});

test("rejects malformed entries and deduplicates normalized addresses", () => {
  assert.deepEqual(normalizeIpAddressList(["192.0.2.10", "192.0.2.10"]), {
    addresses: ["192.0.2.10"]
  });
  assert.match(normalizeIpAddressList(["not-an-ip"]).error, /invalid ip address/i);
});

test("matches only an explicitly allowed client IP", () => {
  assert.equal(isIpAllowed(["192.0.2.10", "2001:db8::1"], "::ffff:192.0.2.10"), true);
  assert.equal(isIpAllowed(["192.0.2.10"], "192.0.2.11"), false);
  assert.equal(isIpAllowed([], "192.0.2.10"), false);
});

test("enforces tenant IP restrictions only when enabled", () => {
  assert.equal(isTenantIpAllowed({ ipAllowlistEnabled: false }, "192.0.2.11"), true);
  assert.equal(isTenantIpAllowed({
    ipAllowlistEnabled: true,
    allowedIpAddresses: ["192.0.2.10"]
  }, "192.0.2.11"), false);
  assert.equal(isTenantIpAllowed({
    ipAllowlistEnabled: true,
    allowedIpAddresses: ["192.0.2.10"]
  }, "192.0.2.10"), true);
});

test("authenticated API middleware rejects a client outside the tenant allowlist", async () => {
  const originalFindById = Tenant.findById;
  const tenant = {
    ipAllowlistEnabled: true,
    allowedIpAddresses: ["192.0.2.10"]
  };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  let nextCalled = false;

  Tenant.findById = () => ({
    select() {
      return {
        lean: async () => tenant
      };
    }
  });

  try {
    await enforceTenantIpAccess(
      { tenantId: "tenant-id", ip: "192.0.2.11" },
      res,
      () => {
        nextCalled = true;
      }
    );
  } finally {
    Tenant.findById = originalFindById;
  }

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, IP_ACCESS_DENIED);
});
