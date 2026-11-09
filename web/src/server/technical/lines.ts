/**
 * Development only: the lines the palette's "Highlight the next question's lines" goes through
 * (components/dev/technical.tsx), until the agent highlights them. A server action is an endpoint
 * anyone can call, so it refuses outside `next dev`, as the plan's lines never reach a candidate's
 * browser.
 */
"use server";

import type { RepositoryHighlight } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { type DevTarget, requireDevApplication } from "@/server/scope";

/**
 * The lines of the technical interview's questions that show code, in the order they are asked, as
 * the highlights the call draws:
 *   { path: "src/limiter.ts", from: 42, to: 67 } → { path: "src/limiter.ts", start: 42, end: 67 }
 */
export async function readQuestionLines(target: DevTarget): Promise<RepositoryHighlight[]> {
	/** The application, refused unless this user may act on it. */
	const { applicationId } = await requireDevApplication(target);
	/** No technical interview yet means no lines to highlight. */
	const interview = await models.interviews.readByKind({ applicationId, kind: "technical" });
	if (interview === null) return [];
	/** Every section's questions in order, a question showing no code left out: `code: null` → nothing. */
	const sections = await models.interviews.readSections(interview.id);
	return sections.flatMap(({ questions }) =>
		questions.flatMap(({ code }) =>
			code === null ? [] : [{ path: code.path, start: code.from, end: code.to }],
		),
	);
}
