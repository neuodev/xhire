"use client";

import { Menu } from "@base-ui/react/menu";
import { type PostId, route } from "@xhire/common";
import { EyeOff, History, MoreHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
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

/**
 * The post's menu, behind … in the navbar (a 24px icon, icon-sm), as Linear keeps a document's
 * rarer actions: its version history (onHistory), taking it off the blog while it is published or
 * scheduled (Unpublish), and deleting it for good (Delete post), each of the last two asked once
 * in a dialog first. Nothing on the new post page until its first save made a post.
 */
export function PostMenu({
	postId,
	live,
	onHistory,
	onUnpublished,
}: {
	/** The post; null on the new post page until its first save. */
	postId: PostId | null;
	/** Its live version; null while it is unpublished. */
	live: LivePost | null;
	/** Opens its version history. */
	onHistory(): void;
	/** Told once it is taken off the blog. */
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
						render={<Button variant="ghost" size="icon-sm" track="post-menu" />}
					>
						<MoreHorizontal className="size-4" aria-hidden />
					</Menu.Trigger>
				</Tooltip>
				<Menu.Portal>
					<Menu.Positioner align="end" sideOffset={6} className="z-50">
						<Menu.Popup className={menuPopup}>
							<div className={menuList}>
								<Menu.Item className={menuItem()} data-track="post-history" onClick={onHistory}>
									<History className="size-3.5 text-mute" aria-hidden />
									{t("history")}
								</Menu.Item>
								<UnpublishItem live={live} onClick={() => setConfirming("unpublish")} />
								<Menu.Separator className="-mx-1.5 my-1 border-hairline border-t" />
								<Menu.Item
									className={menuItem({ className: "text-error" })}
									data-track="delete-post"
									onClick={() => setConfirming("delete")}
								>
									<Trash2 className="size-3.5" aria-hidden />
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
function UnpublishItem({
	live,
	onClick,
}: {
	/** The post's live version; null while it is unpublished. */
	live: LivePost | null;
	/** Asks whether to unpublish it. */
	onClick(): void;
}) {
	const t = useTranslations("admin.blog.editor.manage");
	if (live === null) return null;
	return (
		<Menu.Item className={menuItem()} data-track="unpublish-post" onClick={onClick}>
			<EyeOff className="size-3.5 text-mute" aria-hidden />
			{t("unpublish")}
		</Menu.Item>
	);
}

/**
 * Asks once before taking the post off the blog or deleting it (ConfirmDialog), then does it:
 * unpublished, the editor hears of it (onDone); deleted, the page goes back to the list of posts,
 * still busy until it shows.
 */
function Confirm({
	postId,
	confirming,
	onDone,
	onCancel,
}: {
	/** The post it acts on. */
	postId: PostId;
	/** What it asks to be sure of; null while it is closed. */
	confirming: Confirming | null;
	/** Told what was done, once it is (not after a delete, which leaves the page). */
	onDone(done: Confirming): void;
	/** Closes it, nothing done. */
	onCancel(): void;
}) {
	const t = useTranslations("admin.blog.editor.manage");
	const router = useRouter();

	/**
	 * The last one asked, so the dialog keeps its words while it closes: Delete asked, then
	 * cancelled, `confirming` goes null at once, but the dialog fades out still saying Delete.
	 * Taken up as it is rendered, as React lets a component set its own state from its props.
	 *   confirming "delete" → shown "delete";  then confirming null → shown still "delete"
	 */
	const [shown, setShown] = useState<Confirming>("unpublish");
	if (confirming !== null && confirming !== shown) setShown(confirming);

	/** Runs what was asked (RUNS), then goes back to the list after a delete, or tells the editor. */
	async function confirm(): Promise<boolean> {
		await RUNS[shown]({ id: postId });
		if (shown === "delete") {
			router.push(route("adminBlog"));
			return true;
		}
		onDone(shown);
		return true;
	}

	return (
		<ConfirmDialog
			open={confirming !== null}
			title={t(`${shown}Title`)}
			description={t(`${shown}Description`)}
			action={t(shown)}
			danger={shown === "delete"}
			track={`${shown}-post`}
			onConfirm={confirm}
			onClose={onCancel}
		/>
	);
}
