/**
 * Bundles src into dist/index.js, replacing tsc's. Only the react-email components we use go in,
 * Tailwind's among them, so the rest of react-email (Markdown, the preview tooling) stays a dev
 * dependency.
 */
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

/** Our runtime dependencies: imported, not bundled, so each runtime resolves its own build. */
const EXTERNAL = ["@react-email/render", "@xhire/common", "react", "react-dom", "tailwindcss"];

/**
 * Empties react-email's `export * from "@react-email/render"`: esbuild cannot tree-shake a module
 * that re-exports an external one, and we import `@react-email/render` directly.
 */
const dropRenderReexport: Plugin = {
	name: "drop-render-reexport",
	setup(build) {
		build.onResolve({ filter: /^@react-email\/render$/ }, ({ importer }) =>
			importer.includes("/react-email/dist/") ? { path: "render", namespace: "empty" } : undefined,
		);
		build.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
	},
};

await build({
	entryPoints: [fileURLToPath(new URL("../src/index.ts", import.meta.url))],
	outfile: fileURLToPath(new URL("../dist/index.js", import.meta.url)),
	bundle: true,
	format: "esm",
	// Runs on Node (the engine) and Workers (web).
	platform: "neutral",
	// Neutral resolves no `main`, which some of react-email's dependencies rely on (prismjs).
	mainFields: ["module", "main"],
	external: EXTERNAL,
	plugins: [dropRenderReexport],
});
