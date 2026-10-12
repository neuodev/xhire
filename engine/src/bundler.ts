import { fileURLToPath } from "node:url";
import type { WorkerOptions } from "@temporalio/worker";

/**
 * How Temporal's bundler builds the workflows: webpack, which knows nothing of our `@/` import
 * alias. Every place that bundles workflow code passes these options: the build
 * (scripts/bundle.ts), `pnpm engine dev`, which bundles from source, and the tests.
 */

/** The engine's source folder, which `@/` names; resolved from this file, which sits in it. */
const SOURCE = fileURLToPath(new URL("./", import.meta.url));

type BundlerOptions = NonNullable<WorkerOptions["bundlerOptions"]>;
type WebpackConfig = Parameters<NonNullable<BundlerOptions["webpackConfigHook"]>>[0];
type Alias = NonNullable<NonNullable<WebpackConfig["resolve"]>["alias"]>;

/**
 * The aliases Temporal set, with `@` added: as an entry of a list, or a key of an object,
 * whichever form webpack was given.
 */
function withSource(aliases: Alias | undefined): Alias {
	if (Array.isArray(aliases)) return [...aliases, { name: "@", alias: SOURCE }];
	return { ...aliases, "@": SOURCE };
}

export const bundlerOptions: BundlerOptions = {
	webpackConfigHook: (config) => ({
		...config,
		resolve: { ...config.resolve, alias: withSource(config.resolve?.alias) },
	}),
};
