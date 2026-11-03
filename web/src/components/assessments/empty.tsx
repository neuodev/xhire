"use client";

import { type AssessmentId, safeAsync } from "@xhire/common";
import type { AssessmentSummary } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import type { LibraryState } from "@/components/assessments/library";
import { Meta, UseFailed } from "@/components/assessments/meta";
import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
import { CompanyTag } from "@/components/jobs/library";
import { EmptyStep } from "@/components/jobs/linked";
import type { Loading } from "@/hooks/loaded";
import type { Library } from "@/server/assessments";

/**
 * The assessment step before one is chosen: what it is for, the job's suggestions to use in one
 * click, and the whole library one more. `required` marks it as what Publish found missing.
 */
export function EmptyAssessment({
	library,
	steps,
	onUse,
	onBrowse,
	required,
}: {
	library: LibraryState;
	steps: ReactNode;
	onUse(id: AssessmentId): Promise<void>;
	onBrowse(): void;
	required: boolean;
}) {
	const { state } = library;
	return (
		<EmptyStep
			kind="assessment"
			steps={steps}
			count={countOf(state)}
			onBrowse={onBrowse}
			required={required}
		>
			<Suggestions library={library} onUse={onUse} />
		</EmptyStep>
	);
}

/** How many assessments the library holds, as it loads. */
function countOf(state: Loading<Library>): Loading<number> {
	if (state.status !== "ready") return state;
	return { status: "ready", value: state.value.assessments.length };
}

/** The job's best matches as a card, its skeleton while they load; nothing while it has none. */
function Suggestions({
	library,
	onUse,
}: {
	library: LibraryState;
	onUse(id: AssessmentId): Promise<void>;
}) {
	const t = useTranslations("assessment");
	const loading = useTranslations("library");
	const { state } = library;
	if (state.status === "loading") return <SuggestionsSkeleton />;
	if (state.status === "failed")
		return (
			<Card>
				<p className="text-body-md text-body">{loading("failed")}</p>
				<Button
					variant="ghost"
					track="retry-library"
					onClick={library.retry}
					className="self-start"
				>
					{loading("retry")}
				</Button>
			</Card>
		);
	const suggested = suggestions(state.value);
	if (suggested.length === 0) return null;
	return (
		<Card>
			<h3 className="font-mono text-mono-eyebrow text-mute uppercase">{t("empty.suggested")}</h3>
			<ul className="-mx-2 flex flex-col">
				{suggested.map((entry) => (
					<Suggestion key={entry.id} entry={entry} onUse={onUse} />
				))}
			</ul>
		</Card>
	);
}

/** The suggested entries, in the order they were ranked. */
function suggestions({ assessments, suggested }: Library): AssessmentSummary[] {
	return suggested.flatMap((id) => assessments.filter((entry) => entry.id === id));
}

/** A suggested assessment: its title, whose it is, its level, time and focus, and using it. */
function Suggestion({
	entry,
	onUse,
}: {
	entry: AssessmentSummary;
	onUse(id: AssessmentId): Promise<void>;
}) {
	const t = useTranslations("assessment");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	/** Uses the suggestion, the button waiting until it is done. */
	async function use() {
		setBusy(true);
		setFailed(false);
		const result = await safeAsync(() => onUse(entry.id));
		setBusy(false);
		setFailed(result.errored());
	}

	return (
		<li className="flex items-center gap-4 rounded-sm px-2 py-2.5 hover:bg-hairline-soft">
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="flex min-w-0 items-center gap-2">
					<span dir="auto" className="truncate text-label-sm text-ink">
						{entry.title}
					</span>
					<CompanyTag own={entry.kind === "custom"} />
					<Meta assessment={entry} />
				</span>
				<span dir="auto" className="truncate text-body-sm text-mute">
					{entry.focus}
				</span>
				<UseFailed show={failed} />
			</div>
			<Button variant="secondary" track="use-suggested-assessment" busy={busy} onClick={use}>
				{t("empty.use")}
			</Button>
		</li>
	);
}

/** The card the suggestions sit on. */
function Card({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-col gap-3 rounded-md border border-hairline bg-canvas-elevated p-4">
			{children}
		</div>
	);
}

/** The suggestions while they load. */
function SuggestionsSkeleton() {
	const t = useTranslations("assessment.empty");
	return (
		<Card>
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-4 w-40" />
			{SKELETON_ROWS.map((row) => (
				<div key={row} className="flex flex-col gap-1.5 py-1">
					<Skeleton className="h-4 w-2/3" />
					<Skeleton className="h-3 w-1/2" />
				</div>
			))}
		</Card>
	);
}

/** One row for each suggestion on its way. */
const SKELETON_ROWS = [1, 2, 3];
