/**
 * Our assessment library on disk, a folder per assessment, named by its slug:
 *
 *   tmp/assessments/<slug>/  assessment.json, and the data files it lists, at their paths
 */

import path from "node:path";
import { type CuratedAssessment, CuratedAssessmentSchema } from "@xhire/db/node";

import { read } from "@/lib/files";
import { ROOT } from "@/lib/root";

/** The library, ready to upload and index. */
export const LIBRARY = path.join(ROOT, "tmp/assessments");

/** An assessment's own file. */
export const ASSESSMENT = "assessment.json";

/** The assessment in the folder, checked against the format. */
export function readAssessment(slug: string): Promise<CuratedAssessment> {
	return read(path.join(LIBRARY, slug, ASSESSMENT), CuratedAssessmentSchema);
}
