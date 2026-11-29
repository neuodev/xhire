"use client";

import { safe } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { Check, Copy, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ComponentProps, type SubmitEvent, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { Modal, ModalNote, ModalTitleInput, noteOf } from "@/components/common/modal";
import { useErrorMessage } from "@/components/vault/fields";
import { NEW_TOKEN, TokenFormSchema } from "@/components/vault/schema";
import { useCopy } from "@/hooks/copy";
import { useForm } from "@/hooks/form";
import { createBlogToken, revokeBlogToken } from "@/server/tokens";

/**
 * Making and revoking the blog's publishing tokens, in Linear's dialogs (common/modal.tsx): a
 * token is named for whose or what it is, then shown this once, as only its hash is kept; closing
 * the dialog forgets it. Revoking asks first, as it can't be undone.
 */

/**
 * The way to make a token: the page's primary action, in its navbar and on its empty page, and
 * the dialog it opens, fresh each time. `size` is the button's: sm (24px) in the navbar, the app's
 * 28px on the empty page.
 *   <CreateBlogToken size="sm" />  in the navbar;  <CreateBlogToken />  on the empty page
 */
export function CreateBlogToken({ size }: Pick<ComponentProps<typeof Button>, "size">) {
	const t = useTranslations("admin.blog.tokens");
	/** Whether the dialog is open. */
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the dialog's steps so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	/** Opens a fresh dialog: opened 2 → 3, a new key, an empty name. */
	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button size={size} track="create-blog-token" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("create")}
			</Button>
			<TokenSteps key={opened} open={open} onOpenChange={setOpen} />
		</>
	);
}

/** Naming the token, then the token made; closing forgets it. */
function TokenSteps({
	open,
	onOpenChange,
}: {
	/** Whether the dialog is open. */
	open: boolean;
	/** Told the dialog opened or closed. */
	onOpenChange(open: boolean): void;
}) {
	/** The token made, shown this once; null until it is. */
	const [secret, setSecret] = useState<string | null>(null);
	if (secret !== null) return <TokenMade open={open} onOpenChange={onOpenChange} secret={secret} />;
	return <TokenForm open={open} onOpenChange={onOpenChange} onSecret={setSecret} />;
}

/**
 * The token's name, as large as a title, and the way to make it; the page lists it once it is
 * made.
 *   (Publishing tokens) › New token
 *   Xsocial
 *   Writes and publishes posts as you, through Micropub.
 *                                            (Create)
 */
function TokenForm({
	open,
	onOpenChange,
	onSecret,
}: {
	/** Whether the dialog is open. */
	open: boolean;
	/** Told the dialog opened or closed. */
	onOpenChange(open: boolean): void;
	/** Told the token once it is made, to show it. */
	onSecret(secret: string): void;
}) {
	const t = useTranslations("admin.blog.tokens");
	const router = useRouter();
	const message = useErrorMessage();
	/** Whether the last try at making it failed. */
	const [failed, setFailed] = useState(false);

	/** The name's field, which the dialog focuses as it opens. */
	const field = useRef<HTMLDivElement>(null);

	/**
	 * The name, checked as it is sent: made, the token is shown and the page reads its list again;
	 * a failure says so under the name.
	 */
	const form = useForm({
		schema: TokenFormSchema,
		defaults: NEW_TOKEN,
		/** Makes the token, then shows it and reads the list again; a failure says so in the note. */
		onSubmit: async (values) => {
			const made = await safe(createBlogToken({ form: values }));
			setFailed(made.errored());
			if (made.errored()) return;
			onSecret(made.unwrap());
			router.refresh();
		},
	});

	/** Under the name: why it is wrong, else why saving failed, else what a token does. */
	const error = message(form.errors.name);
	const note = noteOf({ errors: [error], failed: failed ? t("failed") : null, hint: t("note") });

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("createTitle")]}
			onSubmit={form.handleSubmit}
			busy={form.submitting}
			initialFocus={field}
			footer={
				<Button type="submit" track="confirm-create-blog-token" busy={form.submitting}>
					{t("createConfirm")}
				</Button>
			}
		>
			<ModalTitleInput
				ref={field}
				value={form.state.name}
				onValue={(value) => form.set("name", value)}
				placeholder={t("namePlaceholder")}
				label={t("name")}
				invalid={error !== undefined}
			/>
			<ModalNote text={note.text} tone={note.tone} />
		</Modal>
	);
}

/**
 * The token made, shown this once: that it won't be shown again, the token to copy, and the way
 * out. It lives only in this dialog's state. Exported for its story, as only a token the server
 * made opens it in the app.
 *   (Publishing tokens) › Token created
 *   Copy it now: it won't be shown again.
 *   [xb_Lr7Wq0aP…                       ⧉]
 *                                              (Done)
 */
export function TokenMade({
	open,
	onOpenChange,
	secret,
}: {
	/** Whether the dialog is open. */
	open: boolean;
	/** Told the dialog opened or closed: Done closes it. */
	onOpenChange(open: boolean): void;
	/** The token made: "xb_Lr7Wq0aP…". */
	secret: string;
}) {
	const t = useTranslations("admin.blog.tokens");
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("created")]}
			footer={
				<Button track="close-blog-token" onClick={() => onOpenChange(false)}>
					{t("done")}
				</Button>
			}
		>
			<ModalNote text={t("once")} />
			<div className="flex items-center gap-2 rounded-sm border border-hairline bg-canvas py-1 ps-3 pe-1">
				<code
					dir="ltr"
					className="min-w-0 flex-1 select-all break-all font-mono text-body-sm text-ink"
				>
					{secret}
				</code>
				<CopyToken secret={secret} />
			</div>
		</Modal>
	);
}

/** Copies the token, its icon a check for a moment after. */
function CopyToken({
	secret,
}: {
	/** The token it copies. */
	secret: string;
}) {
	const t = useTranslations("admin.blog.tokens");
	const { copied, copy } = useCopy();
	/** What it does, or that it did, for a moment after: "Copy", then "Copied". */
	const label = t(copied ? "copied" : "copy");
	return (
		<Button
			variant="ghost"
			size="icon"
			track="copy-blog-token"
			aria-label={label}
			title={label}
			onClick={() => copy(secret)}
		>
			<CopyIcon copied={copied} />
		</Button>
	);
}

/** The copy button's icon: a check for a moment after copying, the copy icon otherwise. */
function CopyIcon({
	copied,
}: {
	/** Whether it was just copied. */
	copied: boolean;
}) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}

/**
 * Revokes a token, once the member confirms: it publishes nothing from then on. Its button shows
 * on its row's hover, as Linear's row actions do.
 */
export function RevokeBlogToken({
	token,
}: {
	/** The token it revokes. */
	token: BlogToken;
}) {
	const t = useTranslations("admin.blog.tokens");
	const router = useRouter();
	/** Whether the dialog asking first is open. */
	const [open, setOpen] = useState(false);
	/** Whether revoking is under way. */
	const [busy, setBusy] = useState(false);
	/** Whether the last try failed, which the dialog says. */
	const [failed, setFailed] = useState(false);
	const failure = failed ? t("failed") : null;

	/** Revokes it, then closes and reads the list again; a failure stays in the dialog. */
	async function revoke(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const revoked = await safe(revokeBlogToken({ id: token.id }));
		setBusy(false);
		setFailed(revoked.errored());
		if (revoked.errored()) return;
		setOpen(false);
		router.refresh();
	}

	return (
		<>
			<Button
				variant="ghost"
				track="revoke-blog-token"
				onClick={() => setOpen(true)}
				className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
			>
				{t("revoke")}
			</Button>
			<Modal
				open={open}
				onOpenChange={setOpen}
				crumbs={[t("title"), t("revokeTitle", { name: token.name })]}
				onSubmit={revoke}
				busy={busy}
				footer={
					<>
						<Button
							variant="secondary"
							track="cancel-revoke-blog-token"
							onClick={() => setOpen(false)}
						>
							{t("cancel")}
						</Button>
						<Button type="submit" variant="danger" track="confirm-revoke-blog-token" busy={busy}>
							{t("revoke")}
						</Button>
					</>
				}
			>
				<p className="text-body-md text-body">{t("revokeDescription")}</p>
				<ModalNote text={failure} tone="error" />
			</Modal>
		</>
	);
}
