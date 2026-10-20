import "server-only";

import { vaultKey } from "@xhire/db/worker";

/**
 * The key the vault's values are sealed under, from VAULT_KEY: 64 hex characters
 * (`openssl rand -hex 32`), a Worker secret in production (`wrangler secret put VAULT_KEY`) and
 * web/.env.development.local's in development, which ./start.sh makes. Null when it is not set,
 * so the vault's pages can say so; a malformed one throws.
 *
 * Losing it loses every value in the vault, and changing it leaves them unreadable: keep a copy
 * outside Cloudflare.
 */
export async function readVaultKey(): Promise<CryptoKey | null> {
	const hex = process.env.VAULT_KEY;
	if (hex === undefined || hex === "") return null;
	return vaultKey(hex);
}
