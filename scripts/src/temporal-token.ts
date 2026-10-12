/**
 * Signs a JWT for the local Temporal server's built-in JWT claim mapper.
 *
 * The first run creates an RSA key pair in .temporal/ at the repo root. docker-compose.yml
 * mounts only the public half (jwks.json) into the server; private.pem stays here to sign
 * more tokens. Deleting .temporal/ rotates the key and invalidates every token.
 *
 * Usage: pnpm -s --filter @xhire/scripts temporal-token [subject] [permission ...]
 *   subject     who the token is for; Temporal records it as the caller. Default: local
 *   permission  <namespace>:<read|write|worker|admin>, or temporal-system:<role> for every
 *               namespace plus cluster APIs. Default: temporal-system:admin
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createSigningKey, signJwt } from "@/lib/jwt";

/** Temporal looks the verification key up by the token's `kid` header. */
const KEY_ID = "local";
const PERMISSION = /^[^:]+:(read|write|worker|admin)$/;

const keyDir = path.resolve(import.meta.dirname, "../../.temporal");
const privateKeyPath = path.join(keyDir, "private.pem");
const jwksPath = path.join(keyDir, "jwks.json");

const [subject = "local", ...permissions] = process.argv.slice(2);
if (permissions.length === 0) {
	permissions.push("temporal-system:admin");
}
/**
 * Temporal skips malformed permissions with only a server-side warning, which would leave
 * a token that authenticates but is denied everything.
 */
const invalid = permissions.filter((permission) => !PERMISSION.test(permission));
if (invalid.length > 0) {
	console.error(`invalid permission(s): ${invalid.join(", ")}`);
	process.exit(1);
}

if (!existsSync(privateKeyPath)) {
	const { privateKeyPem, jwks } = createSigningKey(KEY_ID);
	mkdirSync(keyDir, { recursive: true });
	writeFileSync(privateKeyPath, privateKeyPem, { mode: 0o600 });
	writeFileSync(jwksPath, `${JSON.stringify(jwks, null, "\t")}\n`);
	console.error(`created ${privateKeyPath} and ${jwksPath}`);
}

console.log(
	signJwt(readFileSync(privateKeyPath, "utf8"), KEY_ID, {
		sub: subject,
		iat: Math.floor(Date.now() / 1000),
		permissions,
	}),
);
