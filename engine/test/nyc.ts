import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { WorkflowCoverage } from "@temporalio/nyc-test-coverage";
import { createCoverageMap, type FileCoverage } from "istanbul-lib-coverage";
import { createSourceMapStore } from "istanbul-lib-source-maps";

/**
 * Coverage of workflow code, which runs in Temporal's sandbox where V8 coverage cannot see it. The bundle
 * is instrumented, and each workflow task sends what it ran back to the test over a sink.
 *
 *   const coverage = startWorkflowCoverage();
 *   bundleWorkflowCode(coverage.augmentBundleOptions({ workflowsPath, ...bundlerOptions }));
 *   Worker.create(coverage.augmentWorkerOptionsWithBundle({ workflowBundle, ... }));
 *   expect(await reportWorkflowCoverage({ coverage, folder: "src/workflows/job" })).toEqual({});
 */

/** Where the engine's reports go, beside V8's, resolved from this file, which sits in `test/`. */
const REPORT_FOLDER = path.join(import.meta.dirname, "..", "coverage", "workflows");

/** Percent that means everything ran. */
const FULL_PERCENT = 100;

/** What a file left unrun: its lines, its functions, and the lines of its branches. */
type Uncovered = { lines: number[]; functions: string[]; branches: number[] };

/**
 * A collector ready to instrument a bundle. `WorkflowCoverage` does nothing unless `__coverage__` exists,
 * as it expects nyc to have made it; Vitest does not, so it is made here.
 */
export function startWorkflowCoverage(): WorkflowCoverage {
	Object.assign(globalThis, { __coverage__: {} });
	return new WorkflowCoverage();
}

/** What one file left unrun, or null when it ran in full. */
function findUncovered(file: FileCoverage): Uncovered | null {
	const summary = file.toSummary();
	const full = [summary.lines, summary.statements, summary.functions, summary.branches].every(
		(total) => total.pct === FULL_PERCENT,
	);
	if (full) return null;
	return {
		lines: Object.entries(file.s).flatMap(([id, hits]) => {
			const statement = file.statementMap[id];
			return hits === 0 && statement !== undefined ? [statement.start.line] : [];
		}),
		functions: Object.entries(file.f).flatMap(([id, hits]) =>
			hits === 0 ? [file.fnMap[id]?.name ?? id] : [],
		),
		branches: Object.entries(file.getBranchCoverageByLine()).flatMap(([line, branch]) =>
			branch.coverage < FULL_PERCENT ? [Number(line)] : [],
		),
	};
}

/**
 * Writes the report (`coverage/workflows/coverage-final.json`), and answers what the files under `folder`
 * left unrun, by file: `{}` when everything ran.
 *   { "src/workflows/job/index.ts": { lines: [108], functions: [], branches: [107] } }
 */
export async function reportWorkflowCoverage({
	coverage,
	folder,
}: {
	/** The collector the bundle and the workers were made with. */
	coverage: WorkflowCoverage;
	/** The source folder that must be covered, from the engine's root. */
	folder: string;
}): Promise<Record<string, Uncovered>> {
	const engine = path.join(import.meta.dirname, "..");
	const prefix = path.join(engine, folder) + path.sep;
	const compiled = createCoverageMap({});
	for (const data of coverage.coverageMapsData) compiled.merge(data);
	compiled.filter((file) => file.startsWith(prefix));

	/** The bundle is compiled JavaScript: its source maps give the lines of the TypeScript. */
	const map = await createSourceMapStore().transformCoverage(compiled);

	await mkdir(REPORT_FOLDER, { recursive: true });
	await writeFile(path.join(REPORT_FOLDER, "coverage-final.json"), JSON.stringify(map.toJSON()));

	if (map.files().length === 0) throw new Error(`No coverage was reported for ${folder}`);
	const uncoveredByFile: Record<string, Uncovered> = {};
	for (const file of map.files()) {
		const uncovered = findUncovered(map.fileCoverageFor(file));
		if (uncovered !== null) uncoveredByFile[path.relative(engine, file)] = uncovered;
	}
	return uncoveredByFile;
}
