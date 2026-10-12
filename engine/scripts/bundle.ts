/**
 * Pre-bundles the workflows into dist/bundle.js at build time, which src/worker.ts loads
 * instead of running webpack on every cold container start.
 */
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { bundleWorkflowCode } from "@temporalio/worker";

import { bundlerOptions } from "@/bundler";

const { code } = await bundleWorkflowCode({
	workflowsPath: fileURLToPath(new URL("../src/workflows/index.ts", import.meta.url)),
	...bundlerOptions,
});
await writeFile(new URL("../dist/bundle.js", import.meta.url), code);
