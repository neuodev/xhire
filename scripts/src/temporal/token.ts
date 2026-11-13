/**
 * Signs a JWT for a Temporal server's built-in JWT claim mapper: the local stack's, or with
 * --prod, the VPS's (infra/).
 *
 * Each has its own RSA key pair, made on the first run, so a token signed for one is refused by
 * the other. The public half is a JWKS (JSON Web Key Set, `{"keys":[…]}`), which the server checks
 * each token's signature with, finding the key by the token's `kid`:
 *   dev         .temporal/dev/private.pem and .temporal/dev/jwks.json; docker-compose.yml mounts
 *               the public half (jwks.json) into the local server
 *   prod        .temporal/prod/private.pem and .temporal/prod/jwks.json; the public half goes in
 *               the vault as TEMPORAL_JWKS (production, infra), base64-encoded
 * Both stay on this machine (git ignores .temporal/) to sign more tokens. Deleting one's folder
 * rotates its key and invalidates every token it signed.
 *
 * In a terminal, each value comes under a heading naming its setting and where it goes, so one is
 * never copied with the other; with --prod, the public half comes too:
 *   ── TEMPORAL_API_KEY → vault: Production, containers and web
 *   eyJhbGciOiJSUzI1NiIs…
 *
 *   ── TEMPORAL_JWKS → vault: Production, infra
 *   ewoJImtleXMiOiBb…
 * Piped or captured, it prints the token alone, so `$(…)` and `| pbcopy` take only the token.
 *
 * Usage: pnpm -s --filter @xhire/scripts temporal-token [--prod] [subject] [permission ...]
 *   --prod      sign with production's key instead of the local one
 *   subject     who the token is for; Temporal records it as the caller. Default: local, or
 *               production with --prod
 *   permission  <namespace>:<read|write|worker|admin>, or temporal-system:<role> for every
 *               namespace plus cluster APIs. Default: temporal-system:admin
 *
 *   pnpm -s --filter @xhire/scripts temporal-token --prod production default:write
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Command as Program } from "commander";
import { filter, isEmpty } from "remeda";
import { z } from "zod";

import { ROOT } from "@/lib/root";
import { createSigningKey, signJwt } from "@/temporal/jwt";

/** A permission Temporal accepts: `<namespace>:<role>`, e.g. `default:write`. */
const PERMISSION = /^[^:]+:(read|write|worker|admin)$/;

/** What a token may do when no permission is given: everything, on every namespace. */
const DEFAULT_PERMISSION = "temporal-system:admin";

/** The key pairs' folder, at the repository's root: one folder in it for each. */
const KEYS = path.join(ROOT, ".temporal");

/** The private half's file mode: readable and writable by this user alone. */
const PRIVATE = 0o600;

/** Milliseconds in a second, for the token's issue time, which JWTs count in seconds. */
const MS_PER_SECOND = 1000;

/** A key pair, where it is kept, and where the values it makes go. */
type Key = {
	/** Its id, which Temporal looks the verification key up by: the token's `kid`. */
	id: string;
	/** Its folder, holding private.pem and jwks.json. */
	folder: string;
	/**
	 * Where each value goes, for its heading: the token's setting, and the public half's, or null
	 * when no setting holds it (the local server reads jwks.json itself).
	 */
	destinations: { token: string; jwks: string | null };
};

/** The local stack's key, in .temporal/dev; its id stays `local`, which every local token already carries. */
const DEV: Key = {
	id: "local",
	folder: path.join(KEYS, "dev"),
	destinations: { token: ".env, which ./start.sh fills", jwks: null },
};

/** The VPS's key, in .temporal/prod; its id is `production`, which its JWKS already names. */
const PRODUCTION_KEY: Key = {
	id: "production",
	folder: path.join(KEYS, "prod"),
	destinations: {
		token: "vault: Production, containers and web",
		jwks: "vault: Production, infra",
	},
};

/** The options commander parsed: --prod → { prod: true }; none → false. */
const OptionsSchema = z.strictObject({ prod: z.boolean() });

/**
 * The arguments commander parsed, which it types loosely: the subject, unless left out, then the
 * permissions, none when left out.
 *   web default:write → { subject: "web", permissions: ["default:write"] }
 *   (none)            → { subject: undefined, permissions: [] }
 */
const ArgumentsSchema = z.strictObject({
	subject: z.string().optional(),
	permissions: z.array(z.string()),
});

/**
 * Its command line, as commander parses it; an option it does not know stops it with its usage
 * before it does anything:
 *   --prod web default:write → { prod: true }, "web", ["default:write"]
 *   --prd                    → "error: unknown option '--prd'"
 */
const program = new Program()
	.name("temporal-token")
	.description("Signs a token for Temporal's server, the local stack's or production's.")
	.argument("[subject]", "who the token is for; Temporal records it as the caller")
	.argument("[permissions...]", "<namespace>:<read|write|worker|admin>, or temporal-system:<role>")
	.option("--prod", "sign with production's key instead of the local one", false)
	.parse();
const options = OptionsSchema.parse(program.opts());
const args = ArgumentsSchema.parse({
	subject: program.processedArgs.at(0),
	permissions: program.processedArgs.at(1),
});

/**
 * The key asked for, and the subject and permissions, each defaulting when not given:
 *   --prod web default:write → production's key, "web", ["default:write"]
 *   (none)                   → the dev key, "local", ["temporal-system:admin"]
 */
const key = options.prod ? PRODUCTION_KEY : DEV;
const subject = args.subject === undefined ? key.id : args.subject;
const permissions = isEmpty(args.permissions) ? [DEFAULT_PERMISSION] : args.permissions;

/**
 * Stops on a malformed permission: Temporal skips one with only a server-side warning, which
 * would leave a token that authenticates but is denied everything.
 */
const invalid = filter(permissions, (permission) => !PERMISSION.test(permission));
if (!isEmpty(invalid)) program.error(`error: invalid permission(s): ${invalid.join(", ")}`);

/** The key's files: the private half, which signs, and the public half (JWKS), which checks. */
const privateKeyPath = path.join(key.folder, "private.pem");
const jwksPath = path.join(key.folder, "jwks.json");

/**
 * Makes the key's pair and writes both halves, the private one readable by this user alone. A new
 * pair invalidates every token the old one signed, and changes the public half the server checks.
 */
function createKeyFiles(): void {
	const signing = createSigningKey(key.id);
	mkdirSync(key.folder, { recursive: true });
	writeFileSync(privateKeyPath, signing.pem, { mode: PRIVATE });
	writeFileSync(jwksPath, `${JSON.stringify(signing.jwks, null, "\t")}\n`);
	console.error(
		`created ${privateKeyPath} and ${jwksPath}: a new key, so every value below is new`,
	);
}

/** The key pair, made on its first use. */
const made = existsSync(privateKeyPath);
if (!made) createKeyFiles();

/**
 * A token, issued now in seconds since the epoch:
 *   Date.now() 1,793,972,169,512 → iat 1793972169
 */
function signToken(): string {
	return signJwt({
		pem: readFileSync(privateKeyPath, "utf8"),
		kid: key.id,
		claims: { sub: subject, iat: Math.floor(Date.now() / MS_PER_SECOND), permissions },
	});
}

/** A value printed in a terminal, under a heading naming its setting and where it goes. */
type Section = { name: string; destination: string; value: string };

/**
 * The values this key makes, each its own section: the token, then the public half as the vault
 * takes it (the JWKS file, base64-encoded) when a setting holds it.
 *   dev  → [TEMPORAL_API_KEY]
 *   prod → [TEMPORAL_API_KEY, TEMPORAL_JWKS]
 */
function listSections(token: string): Section[] {
	const tokenSection = {
		name: "TEMPORAL_API_KEY",
		destination: key.destinations.token,
		value: token,
	};
	if (key.destinations.jwks === null) return [tokenSection];
	const jwks = readFileSync(jwksPath).toString("base64");
	return [tokenSection, { name: "TEMPORAL_JWKS", destination: key.destinations.jwks, value: jwks }];
}

/**
 * A section as printed: its heading, then its value alone on the next line.
 *   { name: "TEMPORAL_JWKS", destination: "vault: Production, infra", value: "ewoJ…" }
 *   → "── TEMPORAL_JWKS → vault: Production, infra\newoJ…"
 */
function renderSection(section: Section): string {
	return `── ${section.name} → ${section.destination}\n${section.value}`;
}

/**
 * What this prints: in a terminal, every section, a blank line apart; piped or captured, the token
 * alone, which is what `$(…)` and `| pbcopy` want.
 */
const token = signToken();
const terminal = process.stdout.isTTY === true;
if (terminal) console.log(listSections(token).map(renderSection).join("\n\n"));
else console.log(token);
