"use client";

import { safeAsync } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { Check, Copy, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { Modal, ModalNote, ModalTitleInput } from "@/components/common/modal";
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
 * the dialog it opens, fresh each time.
 */
export function CreateBlogToken() {
	const t = useTranslations("admin.blog.tokens");
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the dialog's steps so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	function start() {
		setOpened((count) => count + 1);
		setOpen(true);
	}

	return (
		<>
			<Button track="create-blog-token" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("create")}
			</Button>
			<TokenSteps key={opened} open={open} onOpenChange={setOpen} />
		</>
	);
}

/** Naming the token, then the token made; closing forgets it. */
function TokenSteps({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
	const [secret, setSecret] = useState<string | null>(null);
	if (secret !== null) return <TokenMade open={open} onOpenChange={onOpenChange} secret={secret} />;
	return <TokenForm open={open} onOpenChange={onOpenChange} onSecret={setSecret} />;
}

/**
 * The token's name, as large as a title, and the way to make it; the page lists it once it is
 * made.
 *   [Publishing tokens › New token]
 *   Xsocial
 *   Writes and publishes posts as you, through Micropub.
 *   ─────────────────────────────── (Cancel) (Create)
 */
function TokenForm({
	open,
	onOpenChange,
	onSecret,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	onSecret(secret: string): void;
}) {
	const t = useTranslations("admin.blog.tokens");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	/** The name's field, which the dialog focuses as it opens. */
	const field = useRef<HTMLDivElement>(null);

	const form = useForm({
		schema: TokenFormSchema,
		defaults: NEW_TOKEN,
		onSubmit: async (values) => {
			setBusy(true);
			const made = await safeAsync(() => createBlogToken({ form: values }));
			setBusy(false);
			setFailed(made.errored());
			if (made.errored()) return;
			onSecret(made.unwrap());
			router.refresh();
		},
	});

	/** Under the name: why it is wrong, else why saving failed, else what a token does. */
	const error = message(form.errors.name);
	const note = noteOf({ error, failed: failed ? t("failed") : null, hint: t("note") });

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("createTitle")]}
			onSubmit={form.handleSubmit}
			busy={busy}
			initialFocus={field}
			footer={
				<>
					<Button
						variant="ghost"
						track="cancel-create-blog-token"
						onClick={() => onOpenChange(false)}
					>
						{t("cancel")}
					</Button>
					<Button type="submit" track="confirm-create-blog-token" busy={busy}>
						{t("createConfirm")}
					</Button>
				</>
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
 * The line under the name: its error, else why saving failed, both in red, else what a token
 * does, in grey.
 *   ({ error: "Fill this in." }) → { text: "Fill this in.", tone: "error" }
 *   ({ hint: "Writes and…" })    → { text: "Writes and…", tone: "mute" }
 */
function noteOf({
	error,
	failed,
	hint,
}: {
	error: string | undefined;
	failed: string | null;
	hint: string;
}): { text: string; tone: "mute" | "error" } {
	if (error !== undefined) return { text: error, tone: "error" };
	if (failed !== null) return { text: failed, tone: "error" };
	return { text: hint, tone: "mute" };
}

/**
 * The token made, shown this once: that it won't be shown again, the token to copy, and the way
 * out. It lives only in this dialog's state.
 *   [Publishing tokens › Token created]
 *   Copy it now: it won't be shown again.
 *   [xb_Lr7Wq0aP…                       ⧉]
 *   ─────────────────────────────────── (Done)
 */
function TokenMade({
	open,
	onOpenChange,
	secret,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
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
function CopyToken({ secret }: { secret: string }) {
	const t = useTranslations("admin.blog.tokens");
	const { copied, copy } = useCopy();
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

function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}

/**
 * Revokes a token, once the member confirms: it publishes nothing from then on. Its button shows
 * on its row's hover, as Linear's row actions do.
 */
export function RevokeBlogToken({ token }: { token: BlogToken }) {
	const t = useTranslations("admin.blog.tokens");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const failure = failed ? t("failed") : null;

	async function revoke(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const revoked = await safeAsync(() => revokeBlogToken({ id: token.id }));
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
						<Button variant="ghost" track="cancel-revoke-blog-token" onClick={() => setOpen(false)}>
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
