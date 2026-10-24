"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Menu } from "@base-ui/react/menu";
import { route, safeAsync } from "@xhire/common";
import { EyeOff, History, MoreHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
import { menuItem, menuList, menuPopup } from "@/components/common/select";
import { Tooltip } from "@/components/common/tooltip";
import type { LivePost } from "@/components/posts/schema";
import { deletePost, unpublishPost } from "@/server/posts";

/** What the post's menu asks to be sure of before it does it. */
type Confirming = "unpublish" | "delete";

/** The server action each confirmation runs, on the post's id: "delete" → deletePost. */
const RUNS = { unpublish: unpublishPost, delete: deletePost } satisfies Record<
	Confirming,
	(post: { id: string }) => Promise<null>
>;

/** The look of each confirmation's button: red for what cannot be undone. "delete" → "danger". */
const LOOKS = { unpublish: "primary", delete: "danger" } as const satisfies Record<
	Confirming,
	string
>;

/**
 * The post's menu, behind … in the navbar, as Linear keeps a document's rarer actions: its
 * version history (onHistory), taking it off the blog while it is published or scheduled
 * (Unpublish), and deleting it for good (Delete post), each of the last two asked once in a
 * dialog first. Nothing on the new post page until its first save made a post.
 */
export function PostMenu({
	postId,
	live,
	onHistory,
	onUnpublished,
}: {
	postId: string | null;
	live: LivePost | null;
	onHistory(): void;
	onUnpublished(): void;
}) {
	const t = useTranslations("admin.blog.editor.manage");

	/** What the dialog asks to be sure of, chosen in the menu; null while it is closed. */
	const [confirming, setConfirming] = useState<Confirming | null>(null);
	if (postId === null) return null;

	/**
	 * Done as asked: the dialog closes, and the editor hears of an unpublish, as the post it shows
	 * is no longer live. (A delete never gets here: its page goes back to the list instead.)
	 */
	function onDone(done: Confirming) {
		setConfirming(null);
		if (done === "unpublish") onUnpublished();
	}

	return (
		<>
			<Menu.Root>
				<Tooltip content={t("label")}>
					<Menu.Trigger
						aria-label={t("label")}
						render={<Button variant="ghost" size="icon" track="post-menu" />}
					>
						<MoreHorizontal className="size-4" aria-hidden />
					</Menu.Trigger>
				</Tooltip>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={6} className="z-50">
						<Menu.Popup className={menuPopup}>
							<div className={menuList}>
								<Menu.Item className={menuItem()} data-track="post-history" onClick={onHistory}>
									<History className="size-4 text-mute" aria-hidden />
									{t("history")}
								</Menu.Item>
								<UnpublishItem live={live} onClick={() => setConfirming("unpublish")} />
								<Menu.Separator className="-mx-1 my-1 border-hairline border-t" />
								<Menu.Item
									className={menuItem({ className: "text-error" })}
									data-track="delete-post"
									onClick={() => setConfirming("delete")}
								>
									<Trash2 className="size-4" aria-hidden />
									{t("delete")}
								</Menu.Item>
							</div>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<Confirm
				postId={postId}
				confirming={confirming}
				onDone={onDone}
				onCancel={() => setConfirming(null)}
			/>
		</>
	);
}

/** Unpublish, in the menu while the post is published or scheduled; nothing before. */
function UnpublishItem({ live, onClick }: { live: LivePost | null; onClick(): void }) {
	const t = useTranslations("admin.blog.editor.manage");
	if (live === null) return null;
	return (
		<Menu.Item className={menuItem()} data-track="unpublish-post" onClick={onClick}>
			<EyeOff className="size-4 text-mute" aria-hidden />
			{t("unpublish")}
		</Menu.Item>
	);
}

/**
 * Asks once before taking the post off the blog or deleting it, saying what follows, then does
 * it: unpublished, the editor hears of it (onDone); deleted, the page goes back to the list of
 * posts. A failure says so in the dialog.
 */
function Confirm({
	postId,
	confirming,
	onDone,
	onCancel,
}: {
	postId: string;
	confirming: Confirming | null;
	onDone(done: Confirming): void;
	onCancel(): void;
}) {
	const t = useTranslations("admin.blog.editor.manage");
	const router = useRouter();

	/** Where the confirmed action stands: `busy` until it is answered, `failed` once it failed. */
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	/**
	 * The last one asked, so the dialog keeps its words while it closes: Delete asked, then
	 * cancelled, `confirming` goes null at once, but the dialog fades out still saying Delete.
	 * Taken up as it is rendered, as React lets a component set its own state from its props.
	 *   confirming "delete" → shown "delete";  then confirming null → shown still "delete"
	 */
	const [shown, setShown] = useState<Confirming>("unpublish");
	if (confirming !== null && confirming !== shown) setShown(confirming);

	/** That it did not go through: no longer busy, and the dialog says so, open for a retry. */
	function fail() {
		setBusy(false);
		setFailed(true);
	}

	/**
	 * Runs what was asked (RUNS), then closes the dialog through onDone; a deleted post's page is
	 * gone, so it goes back to the list of posts instead, still busy until the list shows.
	 */
	async function confirm() {
		/** Busy from the click, and the last failure cleared, as this try starts afresh. */
		setBusy(true);
		setFailed(false);
		const done = await safeAsync(() => RUNS[shown]({ id: postId }));
		if (done.errored()) return fail();

		/** Done: back to the list after a delete; else no longer busy, and the editor told. */
		if (shown === "delete") return router.push(route("adminBlog"));
		setBusy(false);
		onDone(shown);
	}

	/**
	 * Closing the dialog (Cancel, Escape, the backdrop) cancels it and forgets its failure; not
	 * while the action runs, which it would leave unanswered.
	 */
	function onOpenChange(open: boolean) {
		if (open || busy) return;
		setFailed(false);
		onCancel();
	}

	return (
		<AlertDialog.Root open={confirming !== null} onOpenChange={onOpenChange}>
			<AlertDialog.Portal>
				<AlertDialog.Backdrop className={dialogBackdrop} />
				<AlertDialog.Popup className={dialogPopup}>
					<AlertDialog.Title className="text-heading-md text-ink">
						{t(`${shown}Title`)}
					</AlertDialog.Title>
					<AlertDialog.Description className="-mt-2 text-body-md text-body">
						{t(`${shown}Description`)}
					</AlertDialog.Description>
					<Failed show={failed} />
					<div className="flex justify-end gap-2">
						<AlertDialog.Close
							disabled={busy}
							render={<Button variant="ghost" track={`cancel-${shown}-post`} />}
						>
							{t("cancel")}
						</AlertDialog.Close>
						<Button
							variant={LOOKS[shown]}
							track={`confirm-${shown}-post`}
							busy={busy}
							onClick={confirm}
						>
							{t(shown)}
						</Button>
					</div>
				</AlertDialog.Popup>
			</AlertDialog.Portal>
		</AlertDialog.Root>
	);
}

/** That the last try failed, in the dialog. */
function Failed({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.editor.manage");
	if (!show) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failed")}
		</p>
	);
}
