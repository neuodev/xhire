import path from "node:path";
import { Config } from "@remotion/cli/config";

/**
 * Remotion's webpack ignores tsconfig paths, so `@/` and `@repo/` are resolved here too. The
 * CLI runs from this workspace, so the working directory is its root. Markdown is imported as
 * its text, so the theme reads DESIGN.md itself instead of a copy of its tokens. The logos in
 * brand/ sit outside this workspace, where the bundler can't serve them as files, so they come
 * inline as data URLs. Any SVG imported with `?raw` comes as its text, to read its own paths.
 *   "@repo/brand/black/mark.svg" → "data:image/svg+xml;base64,…"
 *   "@repo/brand/black/mark.svg?raw" → '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 …'
 */
Config.overrideWebpackConfig((config) => {
	if (!config.module?.rules) throw new Error("Remotion's webpack config has no module rules");
	return {
		...config,
		resolve: {
			...config.resolve,
			alias: {
				...config.resolve?.alias,
				"@": path.join(process.cwd(), "src"),
				"@repo": path.join(process.cwd(), ".."),
			},
		},
		module: {
			...config.module,
			rules: [
				...config.module.rules,
				{ test: /\.md$/, type: "asset/source" },
				{
					test: /\.svg$/,
					include: path.join(process.cwd(), "..", "brand"),
					resourceQuery: { not: [/raw/] },
					type: "asset/inline",
				},
				{ test: /\.svg$/, resourceQuery: /raw/, type: "asset/source" },
			],
		},
	};
});
