"use client";

/**
 * The navbar's actions on one of our curated assessments or questions being edited (PublishActions):
 * publish, unpublish, and delete a draft no job uses.
 */
import { safe } from "@xhire/common";
import type { CuratedUsage } from "@xhire/db/schemas";
import { EyeOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import { Tooltip } from "@/components/common/tooltip";

/**
 * What the navbar's actions do to one of ours being edited, an assessment or a question: whether it
 * is saved yet and published, and the ways to publish, unpublish and delete it.
 */
export type Publishing = {
	/** Its row once saved; null for a new one not yet saved. */
	row: object | null;
	/** Whether it is published, which candidates' jobs can then use. */
	published: boolean;
	/** Publishes it. */
	publish(): Promise<void>;
	/** Takes it back to a draft. */
	unpublish(): Promise<void>;
	/** Deletes the draft; false when a job started using it since. */
	remove(): Promise<boolean>;
};

/**
 * The navbar's actions on one of ours, by status, at the header's size (sm and icon-sm, 24px), and
 * that the last one failed. `usage` keeps a draft a job uses from deletion; `kind` names it in the
 * analytics ids ("publish-question"); `list` is where deleting it goes back to.
 */
export function PublishActions({
	editing,
	usage,
	kind,
	list,
}: {
	/** The one being edited, and what the actions do to it. */
	editing: Publishing;
	/** How many draft and published jobs use it. */
	usage: CuratedUsage;
	/** What it is, in the analytics ids: "publish-question". */
	kind: "assessment" | "question";
	/** The list deleting it goes back to: "/admin/questions". */
	list: string;
}) {
	/** Whether Publish or Unpublish is running. */
	const [busy, setBusy] = useState(false);
	/** Whether the last one failed. */
	const [failed, setFailed] = useState(false);

	/** Runs Publish or Unpublish, busy until it answers. */
	async function run(action: () => Promise<void>) {
		setBusy(true);
		setFailed(false);
		const done = await safe(action);
		setBusy(false);
		setFailed(done.errored());
	}

	return (
		<>
			<Failed show={failed} />
			<StatusActions
				editing={editing}
				unused={usage.drafts === 0 && usage.published === 0}
				kind={kind}
				list={list}
				busy={busy}
				run={run}
			/>
		</>
	);
}

/** A published one's Unpublish; a draft's Delete, while saved and no job uses it, and Publish. */
function StatusActions({
	editing,
	unused,
	kind,
	list,
	busy,
	run,
}: {
	/** The one being edited. */
	editing: Publishing;
	/** Whether no job, draft or published, uses it, so a draft can be deleted. */
	unused: boolean;
	/** What it is, in the analytics ids. */
	kind: "assessment" | "question";
	/** The list deleting it goes back to. */
	list: string;
	/** Whether Publish or Unpublish is running. */
	busy: boolean;
	/** Runs Publish or Unpublish. */
	run(action: () => Promise<void>): void;
}) {
	const t = useTranslations("admin.curated.editor");
	/** Published: only Unpublish. */
	if (editing.published)
		return (
			<Tooltip content={t("unpublish")}>
				<Button
					variant="ghost"
					size="icon-sm"
					track={`unpublish-${kind}`}
					aria-label={t("unpublish")}
					disabled={busy}
					onClick={() => run(editing.unpublish)}
				>
					<EyeOff className="size-4" aria-hidden />
				</Button>
			</Tooltip>
		);
	return (
		<>
			<DeleteDraft
				editing={editing}
				kind={kind}
				list={list}
				show={editing.row !== null && unused}
			/>
			<Button size="sm" track={`publish-${kind}`} busy={busy} onClick={() => run(editing.publish)}>
				{t("publish")}
			</Button>
		</>
	);
}

/** Deletes the draft after asking once (ConfirmDialog), then goes back to the list. */
function DeleteDraft({
	editing,
	kind,
	list,
	show,
}: {
	/** The draft being edited. */
	editing: Publishing;
	/** What it is, in the analytics ids. */
	kind: "assessment" | "question";
	/** The list it goes back to once deleted. */
	list: string;
	/** Whether it can be deleted: saved, and used by no job. */
	show: boolean;
}) {
	const t = useTranslations("admin.curated.editor");
	const router = useRouter();
	/** Whether the dialog asking is open. */
	const [asking, setAsking] = useState(false);
	if (!show) return null;

	/** Deletes it and goes back to the list; false when a job started using it since. */
	async function remove(): Promise<boolean> {
		const removed = await editing.remove();
		if (removed) router.push(list);
		return removed;
	}

	return (
		<>
			<Tooltip content={t("delete")}>
				<Button
					variant="ghost"
					size="icon-sm"
					track={`delete-${kind}`}
					aria-label={t("delete")}
					onClick={() => setAsking(true)}
				>
					<Trash2 className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<ConfirmDialog
				open={asking}
				title={t("deleteTitle")}
				description={t("deleteDescription")}
				action={t("delete")}
				danger
				track={`delete-${kind}`}
				onConfirm={remove}
				onClose={() => setAsking(false)}
			/>
		</>
	);
}

/** That the last action did not go through. */
function Failed({
	show,
}: {
	/** Whether it failed; nothing shows when not. */
	show: boolean;
}) {
	const t = useTranslations("modal");
	if (!show) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{t("failed")}
		</span>
	);
}
