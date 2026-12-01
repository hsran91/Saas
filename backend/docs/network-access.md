# Organization network access

Each tenant can maintain its own public IP allowlist in **Network Access** in the admin dashboard. Companies and subcompanies represented by separate tenants have independent policies.

Company administrators can manage their own tenant. A central platform administrator can manage all tenant policies in **Organization Access**. To grant or revoke platform administration, run `npm run admin:platform -- northwind admin@example.com grant` from the backend directory, replacing the example tenant slug and email. Use `revoke` instead of `grant` to remove access. The target must already be an admin in that tenant. The platform endpoint verifies the privilege against the database on every request, so revocation takes effect immediately; signing in again refreshes the admin navigation.

Platform administrators are still restricted by the IP policy of their own tenant. Each company or subcompany needing an independent list must be represented by its own tenant.

To enable restrictions safely:

1. Sign in from the organization's work network.
2. Open **Network Access** and note the detected current public IP.
3. Enter that IP and any other approved office or VPN exit IPs, one per line.
4. Save the list, then enable the restriction.

The server checks the policy at login and on every authenticated API request. When enabled, requests from any other IP are denied. Existing tenants remain unrestricted until an administrator enables the policy.

Use stable public IP addresses, not internal addresses such as `192.168.x.x`. If the organization's public IP changes, an administrator must update the allowlist from an already approved network. A company VPN with a stable public exit IP is an option for staff who need remote access. The administrator's current IP must remain in the list while editing an enabled policy to prevent accidental lockout.

When deploying behind a reverse proxy, configure `TRUST_PROXY=true` only when the application is behind the expected trusted proxy. The server uses the client address resolved by Express; do not expose the application directly while trusting untrusted forwarded-IP headers.
