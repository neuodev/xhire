import { type ApplicationId, isApplicationId } from "@xhire/common";
import type { ApplicationIdlePhase, ApplicationPhase } from "@xhire/workflows";

import { isSamePhase } from "@/workflows/application/phase";

/**
 * Who the job advances: the one place that decides. So far everyone at a gate moves on, the first to
 * arrive taking the budget's slots, until scores let it choose among them. Each stage's charge is still
 * held as it was, so a stage past its cap or the company's credit waits there.
 */

/** A point an application waits at for the job, and where advancing it from there leaves it. */
type Gate = { from: ApplicationIdlePhase; to: ApplicationPhase };

/**
 * Every gate. A candidate with no report to be moved on by has no gate: `screening, dormant`,
 * `screening, uninvited`, and `screening, completed`, its call unreadable or Clef failing on it. Nor does
 * one who cut the call short, `screening, abandoned`, or one whose score raised a flag, `analysis,
 * flagged`. They stay where they are, until someone moves them on by hand.
 */
const GATES: readonly Gate[] = [
	{ from: { name: "analysis", sub: "analyzed" }, to: { name: "screening", sub: "inviting" } },
	{ from: { name: "screening", sub: "evaluated" }, to: { name: "assessment", sub: "inviting" } },
	{ from: { name: "assessment", sub: "submitted" }, to: { name: "assessment", sub: "holding" } },
	{ from: { name: "assessment", sub: "evaluated" }, to: { name: "technical", sub: "inviting" } },
];

/** An application to advance: the phase it was seen at, and where it stands once told, until it reports. */
export type Advance = Gate & { applicationId: ApplicationId };

/**
 * The applications to advance, the oldest first:
 *   { a: analysis, analyzed;  b: analysis, reading;  c: screening, evaluated }
 *     → [{ a, from analysis, analyzed, to screening, inviting },
 *        { c, from screening, evaluated, to assessment, inviting }]
 */
export function selectAdvancing(
	phases: Readonly<Record<ApplicationId, ApplicationPhase>>,
): Advance[] {
	return Object.entries(phases).flatMap(([applicationId, phase]) => {
		const gate = GATES.find(({ from }) => isSamePhase(from, phase));
		if (gate === undefined || !isApplicationId(applicationId)) return [];
		return [{ applicationId, from: gate.from, to: gate.to }];
	});
}
