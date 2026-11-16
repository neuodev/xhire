import path from "node:path";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig, type TestProjectInlineConfiguration } from "vitest/config";

/**
 * The secrets the Worker is given (src/types.ts, Env), each a sample of its own name, so a test
 * can tell which one reached a container: TEMPORAL_API_KEY is "temporal-api-key".
 */
const SECRETS = Object.fromEntries(
	[
		"WORKER_CONTROLLER_TOKEN",
		"TEMPORAL_API_KEY",
		"CLOUDFLARE_API_TOKEN",
		"APIFY_TOKEN",
		"GITHUB_TOKEN",
		"ANTHROPIC_API_KEY",
		"CLERK_SECRET_KEY",
		"STREAM_SECRET",
		"EGRESS_TOKEN",
		"LIVEKIT_API_KEY",
		"LIVEKIT_API_SECRET",
		"REDIS_PASSWORD",
		"R2_ACCESS_KEY_ID",
		"R2_SECRET_ACCESS_KEY",
		"ELEVEN_API_KEY",
		"OPENAI_API_KEY",
		"GEMINI_API_KEY",
		"VERTEX_API_KEY",
		"AI_GATEWAY_TOKEN",
	].map((name) => [name, name.toLowerCase().replaceAll("_", "-")]),
);

/** Each binding to a Durable Object class src/index.ts exports, as wrangler.jsonc binds them. */
const DURABLE_OBJECTS = {
	ENGINE_MAIN_V1: { className: "EngineMainV1", useSQLite: true },
	ENGINE_MEDIA_V1: { className: "EngineMediaV1", useSQLite: true },
	ENGINE_MAIN_V2: { className: "EngineMainV2", useSQLite: true },
	ENGINE_MEDIA_V2: { className: "EngineMediaV2", useSQLite: true },
	ENGINE_MAIN_V3: { className: "EngineMainV3", useSQLite: true },
	ENGINE_MEDIA_V3: { className: "EngineMediaV3", useSQLite: true },
	EGRESS: { className: "EgressContainer", useSQLite: true },
	VOICE_AGENTS: { className: "VoiceAgentContainer", useSQLite: true },
	VOICE_AGENT_POOL: { className: "VoiceAgentPool", useSQLite: true },
};

/**
 * The Worker's tests, inside workerd as it runs deployed, through Cloudflare's Vitest plugin: the
 * Worker (src/index.ts) is the main module, its Durable Objects bound as wrangler.jsonc binds
 * them, with the secrets above. wrangler.jsonc itself is not read, as it names container images
 * Miniflare would pull. Two projects, run one at a time (`vitest run --project unit`), each with
 * its own coverage report under coverage/<type>:
 *   unit         each module on its own: its functions, and each class's methods called directly
 *   integration  the Worker as its callers reach it: its routes, its entrypoint, and the alarms
 */
export default defineConfig({
	plugins: [
		cloudflareTest({
			main: "./src/index.ts",
			miniflare: {
				compatibilityDate: "2026-09-11",
				durableObjects: DURABLE_OBJECTS,
				bindings: SECRETS,
			},
		}),
	],
	resolve: {
		alias: {
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		projects: ["unit", "integration"].map(
			(type): TestProjectInlineConfiguration => ({
				extends: true,
				test: { name: type, include: [`test/${type}/**/*.test.ts`] },
			}),
		),
		/** The fake `Container`, and each test's fresh state (test/setup.ts). */
		setupFiles: ["test/setup.ts"],
		/** Every test starts from the real environment and globals, and spies restored. */
		unstubEnvs: true,
		unstubGlobals: true,
		restoreMocks: true,
		coverage: {
			// V8 coverage is unavailable inside workerd.
			provider: "istanbul",
			include: ["src/**/*.ts"],
			/** Each type covers every line of the Worker on its own; a run fails below 100%. */
			thresholds: { 100: true },
		},
	},
});
