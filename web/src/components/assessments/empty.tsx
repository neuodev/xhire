"use client";

import { type AssessmentId, safe } from "@xhire/common";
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

/**
 * The job's best matches as Linear's list rows under their group's label, its skeleton while they
 * load, why they could not; nothing while it has none.
 */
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
			<Group>
				<p className="px-2 text-ui-label leading-5 text-tertiary">{loading("failed")}</p>
				<Button
					variant="ghost"
					track="retry-library"
					onClick={library.retry}
					className="self-start"
				>
					{loading("retry")}
				</Button>
			</Group>
		);
	const suggested = suggestions(state.value);
	if (suggested.length === 0) return null;
	return (
		<Group>
			<h3 className="px-2 pb-1.5 text-meta font-medium text-tertiary">{t("empty.suggested")}</h3>
			<ul className="flex flex-col">
				{suggested.map((entry) => (
					<Suggestion key={entry.id} entry={entry} onUse={onUse} />
				))}
			</ul>
		</Group>
	);
}

/** The suggested entries, in the order they were ranked. */
function suggestions({ assessments, suggested }: Library): AssessmentSummary[] {
	return suggested.flatMap((id) => assessments.filter((entry) => entry.id === id));
}

/**
 * A suggested assessment in one row: its title, whose it is, its level and time, then using it,
 * shown while the row is hovered or focused, or while it is being used.
 */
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
		const result = await safe(() => onUse(entry.id));
		setBusy(false);
		setFailed(result.errored());
	}

	return (
		<li className="group flex min-h-10 items-center gap-2 rounded-[8px] px-2 hover:bg-ghost-hover">
			<span dir="auto" className="truncate text-label-sm text-ink">
				{entry.title}
			</span>
			<CompanyTag own={entry.kind === "custom"} />
			<Meta assessment={entry} />
			<UseFailed show={failed} />
			<Button
				variant="secondary"
				track="use-suggested-assessment"
				busy={busy}
				onClick={use}
				className="ms-auto opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 aria-busy:opacity-100"
			>
				{t("empty.use")}
			</Button>
		</li>
	);
}

/** Where the suggestions sit, under the step's action: the full width of its column. */
function Group({ children }: { children: ReactNode }) {
	return <section className="mt-7 flex w-full flex-col">{children}</section>;
}

/** The suggestions while they load: the label's line, then one row for each on its way. */
function SuggestionsSkeleton() {
	const t = useTranslations("assessment.empty");
	return (
		<Group>
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="mx-2 mb-3 h-3 w-28" />
			{SKELETON_ROWS.map((row) => (
				<div key={row} className="flex h-10 items-center gap-2 px-2">
					<Skeleton className="h-4 w-1/2" />
					<Skeleton className="h-4 w-20" />
				</div>
			))}
		</Group>
	);
}

/** One row for each suggestion on its way. */
const SKELETON_ROWS = [1, 2, 3];
