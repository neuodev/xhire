/**
 * Signs a JWT for a Temporal server's built-in JWT claim mapper: the local stack's, or with
 * --prod, the VPS's (infra/).
 *
 * Each has its own RSA key pair, made on the first run, so a token signed for one is refused by
 * the other:
 *   dev         .temporal/dev/private.pem and .temporal/dev/jwks.json; docker-compose.yml mounts
 *               the public half (jwks.json) into the local server
 *   prod        .temporal/prod/private.pem and .temporal/prod/jwks.json; the public
 *               half goes in the vault as TEMPORAL_JWKS (production, infra), base64-encoded,
 *               which this prints
 * Both stay on this machine (git ignores .temporal/) to sign more tokens. Deleting one's folder
 * rotates its key and invalidates every token it signed.
 *
 * The token goes to stdout alone, so a shell can capture it; everything else goes to stderr.
 *
 * Usage: pnpm -s --filter @xhire/scripts temporal-token [--prod] [subject] [permission ...]
 *   --prod      sign with production's key instead of the local one
 *   subject     who the token is for; Temporal records it as the caller. Default: local, or
 *               production with --prod
 *   permission  <namespace>:<read|write|worker|admin>, or temporal-system:<role> for every
 *               namespace plus cluster APIs. Default: temporal-system:admin
 *
 *   pnpm -s --filter @xhire/scripts temporal-token --prod web default:write
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createSigningKey, signJwt } from "@/lib/jwt";

/** The flag that signs with production's key. */
const PRODUCTION = "--prod";

/** A permission Temporal accepts: `<namespace>:<role>`, e.g. `default:write`. */
const PERMISSION = /^[^:]+:(read|write|worker|admin)$/;

/** What a token may do when no permission is given: everything, on every namespace. */
const DEFAULT_PERMISSION = "temporal-system:admin";

/** The key pairs' folder, at the repository's root: one folder in it for each. */
const KEYS = path.resolve(import.meta.dirname, "../../.temporal");

/**
 * A key pair: its id, which Temporal looks the verification key up by (the token's `kid`), and
 * where it is kept.
 */
type Key = { id: string; folder: string };

/**
 * The local stack's key, in .temporal/dev; its id stays `local`, which every local token already
 * carries. Then the VPS's, in .temporal/prod; its id is `production`, which its JWKS already names.
 */
const DEV: Key = { id: "local", folder: path.join(KEYS, "dev") };
const PRODUCTION_KEY: Key = { id: "production", folder: path.join(KEYS, "prod") };

/**
 * The key asked for, and the rest of the arguments: the subject, then the permissions, each
 * defaulting when not given.
 *   ["--prod", "web", "default:write"] → production's key, "web", ["default:write"]
 *   []                                 → the dev key, "local", ["temporal-system:admin"]
 */
const flags = process.argv.slice(2);
const production = flags.includes(PRODUCTION);
const key = production ? PRODUCTION_KEY : DEV;
const [subject = key.id, ...permissions] = flags.filter((flag) => flag !== PRODUCTION);
if (permissions.length === 0) permissions.push(DEFAULT_PERMISSION);

/**
 * Stops on a malformed permission: Temporal skips one with only a server-side warning, which
 * would leave a token that authenticates but is denied everything.
 */
const invalid = permissions.filter((permission) => !PERMISSION.test(permission));
if (invalid.length > 0) {
	console.error(`invalid permission(s): ${invalid.join(", ")}`);
	process.exit(1);
}

/** The key's files: the private half, which signs, and the public half (JWKS), which checks. */
const privateKeyPath = path.join(key.folder, "private.pem");
const jwksPath = path.join(key.folder, "jwks.json");

/** The key pair, made on its first use. */
const made = existsSync(privateKeyPath);
if (!made) createKey();

/** For production, the public half as the vault takes it: the JWKS file, base64-encoded. */
if (production) {
	const jwks = Buffer.from(readFileSync(jwksPath)).toString("base64");
	console.error(`TEMPORAL_JWKS for the vault (production, infra):\n${jwks}`);
}

console.log(
	signJwt(readFileSync(privateKeyPath, "utf8"), key.id, {
		sub: subject,
		iat: Math.floor(Date.now() / 1000),
		permissions,
	}),
);

/** Makes the key's pair and writes both halves, the private one readable by this user alone. */
function createKey(): void {
	const { privateKeyPem, jwks } = createSigningKey(key.id);
	mkdirSync(key.folder, { recursive: true });
	writeFileSync(privateKeyPath, privateKeyPem, { mode: 0o600 });
	writeFileSync(jwksPath, `${JSON.stringify(jwks, null, "\t")}\n`);
	console.error(`created ${privateKeyPath} and ${jwksPath}`);
}
