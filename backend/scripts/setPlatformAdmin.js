require("dotenv").config();

const mongoose = require("mongoose");
const Tenant = require("../models/Tenant");
const User = require("../models/User");

async function main() {
  const [tenantSlug, email, action] = process.argv.slice(2);
  if (!tenantSlug || !email || !["grant", "revoke"].includes(action)) {
    throw new Error("Usage: node scripts/setPlatformAdmin.js <tenant-slug> <admin-email> <grant|revoke>");
  }
  if (!process.env.MONGODB_URI) {
    throw new Error("Missing required environment variable: MONGODB_URI");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const tenant = await Tenant.findOne({ slug: tenantSlug });
  if (!tenant) throw new Error(`Tenant not found: ${tenantSlug}`);

  const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const user = await User.findOne({
    tenantId: tenant._id,
    role: "admin",
    email: new RegExp(`^${escapedEmail}$`, "i")
  });
  if (!user) throw new Error("No matching tenant admin account was found");

  user.isPlatformAdmin = action === "grant";
  await user.save();
  console.log(`Platform admin access ${action === "grant" ? "granted to" : "revoked from"} ${user.email} (${tenant.slug}).`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
