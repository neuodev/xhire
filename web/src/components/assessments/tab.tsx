"use client";

import { type ReactNode, useEffect, useState } from "react";

import { AssessmentDocument } from "@/components/assessments/document";
import { EmptyAssessment } from "@/components/assessments/empty";
import type { DraftAssessment } from "@/components/assessments/form";
import { AssessmentLibrary, type LibraryState } from "@/components/assessments/library";

/**
 * A draft's assessment step: the one it uses, edited in place, or, before one is chosen, the
 * job's suggestions; the library opens over either to choose.
 */
export function AssessmentTab({
	draft,
	library,
	steps,
}: {
	draft: DraftAssessment;
	library: LibraryState;
	steps: ReactNode;
}) {
	const [browsing, setBrowsing] = useState(false);
	const { ensure } = library;
	useEffect(ensure, [ensure]);
	return (
		<>
			<Content draft={draft} library={library} steps={steps} onBrowse={() => setBrowsing(true)} />
			<AssessmentLibrary
				open={browsing}
				onClose={() => setBrowsing(false)}
				library={library}
				onUse={draft.choose}
			/>
		</>
	);
}

/** The assessment the draft uses, edited; before it has one, the way to choose it. */
function Content({
	draft,
	library,
	steps,
	onBrowse,
}: {
	draft: DraftAssessment;
	library: LibraryState;
	steps: ReactNode;
	onBrowse(): void;
}) {
	const assessment = draft.current;
	if (assessment === null)
		return (
			<EmptyAssessment
				library={library}
				steps={steps}
				onUse={draft.choose}
				onBrowse={onBrowse}
				required={draft.missing === "assessmentId"}
			/>
		);
	return (
		<AssessmentDocument assessment={assessment} editing={{ draft, steps, onChange: onBrowse }} />
	);
}
