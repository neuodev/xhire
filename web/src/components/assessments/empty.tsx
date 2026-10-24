"use client";

import { safeAsync } from "@xhire/common";
import type { AssessmentSummary } from "@xhire/db/schemas";
import { ClipboardList, Library as LibraryIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { useAmount } from "@/components/applications/salary";
import type { LibraryState } from "@/components/assessments/library";
import { CompanyTag, Meta, UseFailed } from "@/components/assessments/meta";
import { Button } from "@/components/common/button";
import { Skeleton } from "@/components/common/skeleton";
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
	onUse(id: string): Promise<void>;
	onBrowse(): void;
	required: boolean;
}) {
	const t = useTranslations("assessment");
	return (
		<div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-8 py-8">
			{steps}
			<span className="flex size-10 items-center justify-center rounded-md border border-hairline bg-canvas-elevated">
				<ClipboardList className="size-5 text-body" aria-hidden />
			</span>
			<div className="flex flex-col gap-1.5">
				<h2 className="text-heading-md text-ink">{t("empty.title")}</h2>
				<p className="text-body-md text-body">{t("empty.body")}</p>
			</div>
			<Suggestions library={library} onUse={onUse} />
			<div className="flex items-center gap-3">
				<Button variant="secondary" track="browse-library" onClick={onBrowse}>
					<LibraryIcon className="size-4" aria-hidden />
					{t("empty.browse")}
				</Button>
				<Count library={library} />
			</div>
			<Required show={required} />
		</div>
	);
}

/** The job's best matches as a card, its skeleton while they load, or why there are none. */
function Suggestions({
	library,
	onUse,
}: {
	library: LibraryState;
	onUse(id: string): Promise<void>;
}) {
	const t = useTranslations("assessment");
	const { state } = library;
	if (state.status === "loading") return <SuggestionsSkeleton />;
	if (state.status === "failed")
		return (
			<Card>
				<p className="text-body-md text-body">{t("failed")}</p>
				<Button
					variant="ghost"
					track="retry-library"
					onClick={library.retry}
					className="self-start"
				>
					{t("retry")}
				</Button>
			</Card>
		);
	const suggested = suggestions(state.value);
	if (suggested.length === 0)
		return (
			<Card>
				<p className="text-body-md text-mute">{t("empty.unready")}</p>
			</Card>
		);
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
	onUse(id: string): Promise<void>;
}) {
	const t = useTranslations("assessment");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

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
					<CompanyTag assessment={entry} />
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

/** How many assessments the library holds, once it is here. */
function Count({ library }: { library: LibraryState }) {
	const t = useTranslations("assessment.empty");
	const amount = useAmount();
	if (library.state.status !== "ready") return null;
	const count = library.state.value.assessments.length;
	return (
		<span className="text-body-sm text-mute">{t("count", { count, shown: amount(count) })}</span>
	);
}

/** That Publish needs an assessment, once it found none. */
function Required({ show }: { show: boolean }) {
	const t = useTranslations("job.form");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("required")}
		</p>
	);
}
