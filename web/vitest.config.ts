import path from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** The image files a component imports, which Next hands it as StaticImageData. */
const IMAGE_FILE = /\.(svg|png|jpe?g|webp)$/;

/**
 * An image import as Next makes it, StaticImageData's `{ src }`, rather than the URL string Vite
 * makes it, so a component reads `image.src` in tests as it does in the app; `src` is the file's
 * path from web's root:
 *   import easy from "@/components/common/bars/easy.svg"
 *   → { src: "/src/components/common/bars/easy.svg" }
 */
function importImagesAsNext(): Plugin {
	return {
		name: "import-images-as-next",
		enforce: "pre",
		load(id) {
			if (!IMAGE_FILE.test(id)) return null;
			const src = `/${path.relative(import.meta.dirname, id)}`;
			return `export default ${JSON.stringify({ src })};`;
		},
	};
}

/**
 * web's unit tests, in Node: the code that runs without Cloudflare's bindings (the blog's MDX,
 * how Micropub requests are read and answered, how code is highlighted, and how a submitted
 * repository is checked), and hooks, rendered with Testing Library in jsdom, which such a file
 * asks for in its first line (`// @vitest-environment jsdom`). Pages, actions and anything
 * needing the bindings are not tested here.
 */
export default defineConfig({
	plugins: [importImagesAsNext()],
	resolve: {
		alias: {
			"@test": path.join(import.meta.dirname, "test"),
			"@": path.join(import.meta.dirname, "src"),
		},
	},
	test: {
		coverage: {
			provider: "v8",
			/** What is tested here is tested whole; the run fails below 100%. */
			include: [
				"src/applications/**/*.ts",
				"src/browser/**/*.ts",
				"src/blog/**/*.{ts,tsx}",
				"src/deployment/**/*.ts",
				"src/micropub/**/*.ts",
				"src/editor/code.ts",
				"src/editor/find.ts",
				"src/editor/guides.ts",
				"src/editor/limit.ts",
				"src/editor/mirror.ts",
				"src/editor/modes.ts",
				"src/editor/presence.ts",
				"src/editor/selection.ts",
				"src/editor/shifted.ts",
				"src/editor/stream.ts",
				"src/repository/**/*.ts",
				"src/server/range.ts",
				"src/server/repository.ts",
				"src/server/voice.ts",
				"src/server/workers.ts",
				"src/components/call/autosave.ts",
				"src/components/call/digesting.ts",
				"src/components/call/orb.ts",
				"src/hooks/send.ts",
				"src/components/call/signal.ts",
				"src/components/call/steps.ts",
				"src/components/applicants/display.ts",
				"src/components/applicants/query.ts",
				"src/components/common/query.ts",
			],
			thresholds: { 100: true },
		},
	},
});
