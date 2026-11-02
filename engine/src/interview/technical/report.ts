import { type Block, type Document, md } from "@xhire/common";

import type { FileText } from "@/github/repository";
import {
	PLANNED_SECTIONS,
	type Plan,
	type PlannedSection,
	type PlanQuestion,
	parseAnchor,
} from "@/interview/technical/plan";
import { numberLines } from "@/interview/technical/source";

/**
 * An assessment review's plan as a document for an engineer to check by hand, each question beside
 * the lines it points at (scripts/plan.ts): the anchors and truths are what the call leans on.
 *
 *   # Plan
 *   ## code-reading
 *   ### src/limiter.ts:42-44 (must, 3 minutes)
 *   What happens when two calls refill at once?
 *   **Truth:** …
 *     42 | refill() {
 */

/** The lines an anchor points at, numbered as Sonnet read them; a text saying when they are not. */
function renderAnchoredLines(anchor: string, files: readonly FileText[]): Block {
	const parsed = parseAnchor(anchor);
	const file = files.find(({ path }) => path === parsed?.path);
	if (parsed === null || file === undefined) return md.text(`${anchor} is not there.`);
	const lines = numberLines(file.text)
		.split("\n")
		.slice(parsed.from - 1, parsed.to);
	return md.code(lines.join("\n"));
}

/** What a question shows, and how long it takes: src/a.ts:1-3 (must, 3 minutes). */
function buildQuestionHeading(question: PlanQuestion): string {
	const timing = `(${question.priority}, ${question.minutes} minutes)`;
	if (question.anchor === null) return `no anchor ${timing}`;
	return `${question.anchor} ${timing}`;
}

/** A question: what it asks, how it digs in, then its truth beside its lines. */
function renderQuestion(question: PlanQuestion, files: readonly FileText[]): Block {
	return md.section(
		buildQuestionHeading(question),
		md.text(question.question),
		md.section("Follow-ups", md.list(question.followUps)),
		md.section("Listen for", md.list(question.listenFor)),
		md.when(question.truth, (truth) => md.field("Truth", truth)),
		md.when(question.anchor, (anchor) => renderAnchoredLines(anchor, files)),
	);
}

/** A section of the plan, with its questions in order. */
function renderPlanSection(name: PlannedSection, plan: Plan, files: readonly FileText[]): Block {
	const questions = plan.sections[name].questions.map((question) =>
		renderQuestion(question, files),
	);
	return md.section(name, ...questions);
}

/** The plan, as Sonnet restated the work, then each section the call holds. */
export function buildReport(plan: Plan, files: readonly FileText[]): Document {
	return md.document(
		"Plan",
		md.field("Asked", plan.assessmentInMyOwnWords),
		md.field("Built", plan.submissionInMyOwnWords),
		md.field("Must minutes", plan.mustMinutes),
		...PLANNED_SECTIONS.map((name) => renderPlanSection(name, plan, files)),
	);
}
