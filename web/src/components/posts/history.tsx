"use client";

import { Dialog } from "@base-ui/react/dialog";
import { type PostId, type RevisionId, safeAsync, safePromise } from "@xhire/common";
import type { PostRevision } from "@xhire/db/schemas";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import type { TeamMember } from "@/blog/authors";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopupWide } from "@/components/common/dialog";
import { Skeleton } from "@/components/common/skeleton";
import type { PostForm } from "@/components/posts/schema";
import { listRevisions, restoreRevision } from "@/server/posts";

/** The skeleton rows the history shows while it loads, three, named for their keys. */
const LOADING_ROWS = ["one", "two", "three"];

/**
 * The post's version history, in a dialog: every version it was published as, the newest first,
 * each with when, by whom and in which languages, the one the blog reads marked Live. Restore
 * puts a version back into the editor, after asking once, as it replaces the drafts: it saves
 * what is waiting first (`save`), then restores (onRestored, with the post as it now opens).
 * The public reads what it read until the post is published again. Read afresh each time it
 * opens, so a version just published is there.
 */
export function HistoryDialog({
	open,
	postId,
	liveId,
	team,
	save,
	onRestored,
	onClose,
}: {
	open: boolean;
	postId: PostId;
	/** The version the blog reads; null while the post is unpublished. */
	liveId: RevisionId | null;
	/** The team, to name who published each version. */
	team: TeamMember[];
	save(): Promise<boolean>;
	onRestored(form: PostForm): void;
	onClose(): void;
}) {
	const t = useTranslations("admin.blog.editor.history");

	/** Closing the dialog (Escape, the backdrop) tells the editor; it opens only from the menu. */
	function onOpenChange(next: boolean) {
		if (!next) onClose();
	}

	/**
	 * The versions' key, which changes each time the dialog opens or closes, so they are read
	 * afresh on every opening, with a version just published among them: "true", then "false".
	 */
	const opening = String(open);

	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className={dialogPopupWide}>
					<div className="flex flex-col gap-1">
						<Dialog.Title className="text-heading-md text-ink">{t("title")}</Dialog.Title>
						<Dialog.Description className="text-body-md text-body">
							{t("description")}
						</Dialog.Description>
					</div>
					<Versions
						key={opening}
						postId={postId}
						liveId={liveId}
						team={team}
						save={save}
						onRestored={onRestored}
					/>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/** The versions as they load: skeleton rows, a line when there are none or they failed. */
function Versions({
	postId,
	liveId,
	team,
	save,
	onRestored,
}: {
	postId: PostId;
	liveId: RevisionId | null;
	team: TeamMember[];
	save(): Promise<boolean>;
	onRestored(form: PostForm): void;
}) {
	const t = useTranslations("admin.blog.editor.history");
	const versions = useVersions(postId);

	/**
	 * Where a Restore stands: the version asked about while Restore waits for a yes (its id, null
	 * when none is), `restoring` until the restore is answered, and `failed` once it failed.
	 */
	const [asking, setAsking] = useState<string | null>(null);
	const [restoring, setRestoring] = useState(false);
	const [failed, setFailed] = useState(false);

	/** Saves what is waiting, then puts the version back into the editor (onRestored). */
	async function restore(revisionId: RevisionId) {
		/** Restoring from the yes, and the last failure cleared, as this try starts afresh. */
		setRestoring(true);
		setFailed(false);

		/**
		 * Whatever was waiting saves first, so no save lands after the restore and undoes it; what
		 * it saved, the restore then replaces, so whether it saved does not matter.
		 */
		await safeAsync(save);

		/** Restored on the server, which answers with the post as the editor now opens it. */
		const restored = await safePromise(restoreRevision({ id: postId, revisionId }));
		setRestoring(false);
		if (restored.errored()) return setFailed(true);
		onRestored(restored.unwrap());
	}

	if (versions === "loading") return <LoadingVersions />;
	if (versions === "failed") return <Note text={t("failed")} tone="error" />;
	if (versions.length === 0) return <Note text={t("empty")} tone="mute" />;

	/**
	 * Who each team member is, by id, to name who published a version: their name, or their email
	 * while they have not set one, null with neither. Someone who has left the team is not in it;
	 * either way, the version names them as someone (t("someone")).
	 *   [{ id: "u1", name: "Sara Adel", … }, { id: "u2", name: null, email: "omar@xhire.net" }]
	 *     → { u1 → "Sara Adel", u2 → "omar@xhire.net" }
	 */
	const names = new Map(team.map((member) => [member.id, member.name ?? member.email]));
	return (
		<div className="flex flex-col gap-3">
			<RestoreFailed show={failed} />
			<ol className="flex flex-col divide-y divide-hairline rounded-md border border-hairline">
				{versions.map((version) => (
					<Version
						key={version.id}
						version={version}
						live={version.id === liveId}
						by={names.get(version.createdBy) ?? null}
						asking={asking === version.id}
						restoring={restoring}
						onAsk={() => setAsking(version.id)}
						onCancel={() => setAsking(null)}
						onRestore={() => restore(version.id)}
					/>
				))}
			</ol>
		</div>
	);
}

/** The post's versions, read when the history opens; "failed" when they could not be. */
function useVersions(postId: PostId): PostRevision[] | "loading" | "failed" {
	const [versions, setVersions] = useState<PostRevision[] | "loading" | "failed">("loading");

	/**
	 * Read once the history mounts, and again for another post. An answer that comes after the
	 * history closed, or after it moved on to another post, is dropped (`current`), so it never
	 * lands on what it was not read for.
	 */
	useEffect(() => {
		let current = true;
		void safePromise(listRevisions({ id: postId })).then((listed) => {
			if (!current) return;
			setVersions(listed.errored() ? "failed" : listed.unwrap());
		});
		return () => {
			current = false;
		};
	}, [postId]);
	return versions;
}

/**
 * A version: when it was published, by whom (unnamed once they have left the team) and in which
 * languages, Live while the blog reads it; then Restore, which asks first, in place.
 *   "October 24, 2026 at 3:12 PM · Sara Adel · AR, EN  [Live]  Restore"
 */
function Version({
	version,
	live,
	by,
	asking,
	restoring,
	onAsk,
	onCancel,
	onRestore,
}: {
	version: PostRevision;
	live: boolean;
	by: string | null;
	asking: boolean;
	restoring: boolean;
	onAsk(): void;
	onCancel(): void;
	onRestore(): void;
}) {
	const t = useTranslations("admin.blog.editor.history");
	const locale = useLocale();

	/**
	 * When it was published, in the page's language, in Western digits.
	 *   en → "October 24, 2026 at 3:12 PM"
	 */
	const when = new Intl.DateTimeFormat(locale, {
		dateStyle: "long",
		timeStyle: "short",
		numberingSystem: "latn",
	}).format(version.createdAt);

	/**
	 * Who published it, and in which languages, as their codes in capitals.
	 *   by "Sara Adel", locales ["ar", "en"] → ["Sara Adel", "AR, EN"]
	 *   by null (left the team), ["en"]      → ["Someone who left the team", "EN"]
	 */
	const details = [
		by ?? t("someone"),
		version.locales.map((each) => each.toUpperCase()).join(", "),
	];

	return (
		<li className="flex flex-col gap-3 px-4 py-3">
			<div className="flex items-center gap-3">
				<div className="flex min-w-0 flex-1 flex-col">
					<span className="text-label-sm text-ink">{when}</span>
					<span className="truncate text-body-sm text-mute">{details.join(" · ")}</span>
				</div>
				<LiveBadge show={live} />
				<RestoreButton show={!asking} onClick={onAsk} />
			</div>
			<AskRestore show={asking} restoring={restoring} onRestore={onRestore} onCancel={onCancel} />
		</li>
	);
}

/** The version the blog reads, marked. */
function LiveBadge({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.editor.history");
	if (!show) return null;
	return (
		<span className="rounded-pill border border-hairline px-2 py-0.5 text-body-sm text-body">
			{t("live")}
		</span>
	);
}

/** Restore, beside a version, until it is clicked and its question shows in its place. */
function RestoreButton({ show, onClick }: { show: boolean; onClick(): void }) {
	const t = useTranslations("admin.blog.editor.history");
	if (!show) return null;
	return (
		<Button variant="ghost" track="restore-version" onClick={onClick}>
			{t("restore")}
		</Button>
	);
}

/** Restore's question, under the version: what it replaces, and the answers. */
function AskRestore({
	show,
	restoring,
	onRestore,
	onCancel,
}: {
	show: boolean;
	restoring: boolean;
	onRestore(): void;
	onCancel(): void;
}) {
	const t = useTranslations("admin.blog.editor.history");
	if (!show) return null;
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 rounded-sm bg-hairline-soft px-3 py-2">
			<p className="text-body-sm text-body">{t("confirm")}</p>
			<div className="flex gap-2">
				<Button variant="ghost" track="cancel-restore-version" onClick={onCancel}>
					{t("cancel")}
				</Button>
				<Button track="confirm-restore-version" busy={restoring} onClick={onRestore}>
					{t("restore")}
				</Button>
			</div>
		</div>
	);
}

/** That the last Restore failed, above the versions: "Couldn't restore this version. Try again." */
function RestoreFailed({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.editor.history");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("restoreFailed")}
		</p>
	);
}

/** A line in place of the versions: none yet, or they could not be read. */
function Note({ text, tone }: { text: string; tone: "mute" | "error" }) {
	return (
		<p data-tone={tone} className="text-body-md text-mute data-[tone=error]:text-error">
			{text}
		</p>
	);
}

/** The versions' rows while they load. */
function LoadingVersions() {
	const t = useTranslations("admin.blog.editor.history");
	return (
		<div role="status" className="flex flex-col gap-2">
			<span className="sr-only">{t("loading")}</span>
			{LOADING_ROWS.map((row) => (
				<Skeleton key={row} className="h-14 w-full rounded-md" />
			))}
		</div>
	);
}
