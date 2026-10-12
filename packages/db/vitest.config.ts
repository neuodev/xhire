import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/**
 * Tests run inside workerd against a real D1 database (Miniflare's, backed by SQLite),
 * built from the same migrations production runs. Every test file gets its own copy.
 */
export default defineConfig(async () => {
	const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));

	return {
		plugins: [
			cloudflareTest({
				miniflare: {
					compatibilityDate: "2026-09-11",
					d1Databases: ["DB"],
					// Test-only binding, so the setup file can apply the migrations.
					bindings: { TEST_MIGRATIONS: migrations },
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
			setupFiles: ["./test/migrate.ts"],
			coverage: {
				// V8 coverage is unavailable inside workerd.
				provider: "istanbul",
				include: ["src/**/*.ts"],
				thresholds: { 100: true },
			},
		},
	};
});
