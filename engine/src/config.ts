import { existsSync } from "node:fs";
import { once, REQUEST_MODES } from "@xhire/common";
import { z } from "zod";

/**
 * Locally the settings come from engine/.env (see .env.example); in production the containers
 * Worker sets them when it starts the container. loadEnvFile never overwrites a variable that is
 * already set, so a real environment variable wins over the file.
 */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/**
 * Each group of settings is parsed the first time it is read, so a setting only the activities
 * need (an API token) never stops the worker from starting, nor a test that does not use it.
 */
export const config = {
	temporal: once(() =>
		z
			.strictObject({
				address: z.string().min(1),
				// A JWT from scripts/src/temporal-token.ts; the server rejects every call without
				// one.
				apiKey: z.string().min(1),
				// On unless "false": production reaches Temporal through TLS, the local stack is
				// plaintext.
				tls: z
					.enum(["true", "false"])
					.default("true")
					.transform((value) => value === "true"),
			})
			.parse({
				address: process.env.TEMPORAL_ADDRESS,
				apiKey: process.env.TEMPORAL_API_KEY,
				tls: process.env.TEMPORAL_TLS,
			}),
	),

	/**
	 * Cloudflare's REST API: Workers AI (Clef) and, in production, D1 and R2. The token needs the
	 * Workers AI Read, D1 Edit and Workers R2 Storage Write permissions: the engine reads the CVs
	 * and writes the prompts Clef read.
	 */
	cloudflare: once(() =>
		z.strictObject({ accountId: z.string().min(1), token: z.string().min(1) }).parse({
			accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
			token: process.env.CLOUDFLARE_API_TOKEN,
		}),
	),

	/**
	 * Where the models' queries run: the D1 database over its REST API in production
	 * (D1_DATABASE_ID), or in development the SQLite file `pnpm web dev` keeps its local D1 in
	 * (D1_FILE). Exactly one is set.
	 */
	database: once(() =>
		z
			.union([
				z.strictObject({ kind: z.literal("remote"), databaseId: z.string().min(1) }),
				z.strictObject({ kind: z.literal("local"), file: z.string().min(1) }),
			])
			.parse(databaseSettings()),
	),

	/**
	 * The R2 bucket web keeps candidates' CVs in (R2_BUCKET, web's wrangler.jsonc): over
	 * Cloudflare's REST API in production, or in development from the folder `pnpm web dev`
	 * keeps its local R2 in (R2_DIR), as D1 is.
	 */
	bucket: once(() =>
		z
			.union([
				z.strictObject({ kind: z.literal("remote"), name: z.string().min(1) }),
				z.strictObject({
					kind: z.literal("local"),
					name: z.string().min(1),
					dir: z.string().min(1),
				}),
			])
			.parse(bucketSettings()),
	),

	/**
	 * Claude (clients/anthropic.ts), and how requests reach it (ANTHROPIC_MODE): through the
	 * Batch API, at half price, answered within minutes to 24 hours, in production (`batch`, the
	 * default); or straight to the Messages API, answered in the same call, in development
	 * (`direct`), where nobody wants to wait.
	 */
	anthropic: once(() =>
		z
			.strictObject({
				apiKey: z.string().min(1),
				mode: z.enum(REQUEST_MODES).default("batch"),
			})
			// Left empty in .env, ANTHROPIC_MODE is unset: the default.
			.parse({
				apiKey: process.env.ANTHROPIC_API_KEY,
				mode: process.env.ANTHROPIC_MODE || undefined,
			}),
	),

	/** Apify runs the LinkedIn scrapers (activities/linkedin). */
	apify: once(() =>
		z.strictObject({ token: z.string().min(1) }).parse({ token: process.env.APIFY_TOKEN }),
	),

	/**
	 * GitHub's GraphQL API (activities/github), which answers no request without a token, even
	 * for public data. The token reads public repositories only and needs no other permission.
	 */
	github: once(() =>
		z.strictObject({ token: z.string().min(1) }).parse({ token: process.env.GITHUB_TOKEN }),
	),
};

/** D1_FILE wins locally; without it, or left empty in .env, the remote database. */
function databaseSettings() {
	const file = process.env.D1_FILE;
	if (file) return { kind: "local", file };
	return { kind: "remote", databaseId: process.env.D1_DATABASE_ID };
}

/** R2_DIR wins locally; without it, or left empty in .env, the remote bucket. */
function bucketSettings() {
	const name = process.env.R2_BUCKET;
	const dir = process.env.R2_DIR;
	if (dir) return { kind: "local", name, dir };
	return { kind: "remote", name };
}
