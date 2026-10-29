"use client";

import { safeAsync } from "@xhire/common";
import {
	ArrowLeftRight,
	ClipboardList,
	CodeXml,
	Library as LibraryIcon,
	Lock,
	type LucideIcon,
	RotateCcw,
	TextSearch,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { useAmount } from "@/components/applications/salary";
import { Button } from "@/components/common/button";
import { Document, DocumentTitle } from "@/components/common/document";
import { FieldError } from "@/components/common/field";
import { Skeleton } from "@/components/common/skeleton";
import { Tooltip } from "@/components/common/tooltip";
import type { Loading } from "@/hooks/loaded";

/**
 * What a draft's assessment and question steps share, so they look and behave alike: the step
 * before it links one (EmptyStep), and over the one it links, its header and title.
 */

/**
 * What editing a draft's assessment or question needs: the draft's steps, whether it is the
 * company's copy of ours (`edited`), restoring ours, and choosing another.
 */
type LinkedEditing = {
	steps: ReactNode;
	edited: boolean;
	onRestore(): Promise<void>;
	onChange(): void;
};

/** What editing a draft's linked row needs: its form, the draft's steps, and choosing another. */
export type Editing<Draft> = { draft: Draft; steps: ReactNode; onChange(): void };

/** The header's editing, from the draft's: a copy of ours is edited, and restores ours. */
export function headerEditing(
	row: { basedOn: string | null },
	editing: Editing<{ restore(): Promise<void> }> | undefined,
): LinkedEditing | undefined {
	if (editing === undefined) return undefined;
	const { steps, draft, onChange } = editing;
	return { steps, edited: row.basedOn !== null, onRestore: draft.restore, onChange };
}

/** What a draft links, which names its messages and analytics: assessment, question. */
export type Kind = "assessment" | "question";

/** The part of a draft's form its title is written in, whichever row it links. */
type TitleForm = {
	state: { title: string };
	errors: { title?: string };
	set(field: "title", value: string): void;
};

/** The title of what a draft links, as its document's heading: written in place on a draft (`form`). */
export function LinkedTitle({
	kind,
	title,
	form,
	maxLength,
}: {
	kind: Kind;
	title: string;
	form: TitleForm | undefined;
	maxLength: number;
}) {
	const t = useTranslations(kind);
	if (form === undefined) return <DocumentTitle value={title} />;
	return (
		<DocumentTitle
			value={form.state.title}
			onChange={(value) => form.set("title", value)}
			maxLength={maxLength}
			label={t("title")}
			placeholder={t("titlePlaceholder")}
			invalid={form.errors.title !== undefined}
			notes={<FieldError message={form.errors.title} />}
		/>
	);
}

/** Each kind's icons: its step's, and its library's on the button opening it. */
const ICONS: Record<Kind, { step: LucideIcon; browse: LucideIcon }> = {
	assessment: { step: ClipboardList, browse: LibraryIcon },
	question: { step: CodeXml, browse: TextSearch },
};

/**
 * A draft's step before it links anything, in the document's column like every step: what it is
 * for, whatever helps choose (`children`), then the library, how many it holds told on hover
 * (`count`, asked for through `onAsk` when it is not loaded yet). `required` marks it as what
 * Publish found missing.
 */
export function EmptyStep({
	kind,
	steps,
	count,
	onAsk,
	onBrowse,
	required,
	children,
}: {
	kind: Kind;
	steps: ReactNode;
	count: Loading<number>;
	onAsk?(): void;
	onBrowse(): void;
	required: boolean;
	children?: ReactNode;
}) {
	const t = useTranslations(kind);
	const { step: Icon } = ICONS[kind];
	return (
		<Document header={steps}>
			<span className="flex size-10 items-center justify-center rounded-md border border-hairline bg-canvas-elevated">
				<Icon className="size-5 text-body" aria-hidden />
			</span>
			<div className="flex flex-col gap-1.5">
				<h2 className="text-heading-md text-ink">{t("empty.title")}</h2>
				<p className="text-body-md text-body">{t("empty.body")}</p>
			</div>
			{children}
			<Browse kind={kind} count={count} onAsk={onAsk} onBrowse={onBrowse} />
			<Required show={required} />
		</Document>
	);
}

/** Opens the library; its tooltip tells how many it holds, without one once that failed to load. */
function Browse({
	kind,
	count,
	onAsk,
	onBrowse,
}: {
	kind: Kind;
	count: Loading<number>;
	onAsk?(): void;
	onBrowse(): void;
}) {
	const t = useTranslations(kind);
	const { browse: Icon } = ICONS[kind];
	const button = (
		<Button
			variant="secondary"
			track={`browse-${kind}-library`}
			onClick={onBrowse}
			className="self-start"
		>
			<Icon className="size-4" aria-hidden />
			{t("empty.browse")}
		</Button>
	);
	if (count.status === "failed") return button;
	return (
		<Tooltip content={<Count kind={kind} count={count} />} onOpen={onAsk}>
			{button}
		</Tooltip>
	);
}

/** How many the library holds; its skeleton until known. */
function Count({ kind, count }: { kind: Kind; count: Loading<number> }) {
	const t = useTranslations(kind);
	const amount = useAmount();
	if (count.status !== "ready") return <Skeleton className="h-3 w-16" />;
	return t("empty.count", { count: count.value, shown: amount(count.value) });
}

/** That Publish needs the step's choice, once it found none. */
function Required({ show }: { show: boolean }) {
	const t = useTranslations("job.form");
	if (!show) return null;
	return <FieldError message={t("required")} />;
}

/**
 * Over the document of what a draft links: its steps, then restoring ours and choosing another.
 * Over a published job's: that it is locked. The actions are icon buttons, their icon inset in
 * them, so they are pulled out by that inset at the header's end: the last icon lines up with
 * the document's text under it, and the hover fill spills past it, as Linear's do.
 *   28px button, 16px icon → (28 − 16) / 2 = 6px → -me-1.5
 */
export function LinkedHeader({
	kind,
	editing,
}: {
	kind: Kind;
	editing: LinkedEditing | undefined;
}) {
	const t = useTranslations(kind);
	if (editing === undefined)
		return (
			<p className="flex w-full items-center gap-2 rounded-sm bg-hairline-soft px-3 py-2 text-body-sm text-body">
				<Lock className="size-3.5 shrink-0" aria-hidden />
				{t("locked")}
			</p>
		);
	return (
		<>
			{editing.steps}
			<span className="-me-1.5 flex items-center gap-1">
				<Restore kind={kind} editing={editing} />
				<Tooltip content={t("change")}>
					<Button
						variant="ghost"
						size="icon"
						track={`change-${kind}`}
						aria-label={t("change")}
						onClick={editing.onChange}
					>
						<ArrowLeftRight className="size-4" aria-hidden />
					</Button>
				</Tooltip>
			</span>
		</>
	);
}

/** Points the job back at ours, for a company's copy of one; the copy stays the company's. */
function Restore({ kind, editing }: { kind: Kind; editing: LinkedEditing }) {
	const t = useTranslations(kind);
	const [busy, setBusy] = useState(false);
	if (!editing.edited) return null;

	/** Restores ours, the button waiting until it is done. */
	async function restore() {
		setBusy(true);
		await safeAsync(editing.onRestore);
		setBusy(false);
	}

	return (
		<Tooltip content={t("restore")}>
			<Button
				variant="ghost"
				size="icon"
				track={`restore-${kind}`}
				aria-label={t("restore")}
				disabled={busy}
				onClick={restore}
			>
				<RotateCcw className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}
