"use client";

import { safeAsync } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { OneTime } from "@/components/vault/reveal";
import { NEW_TOKEN, TokenFormSchema } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { createBlogToken, revokeBlogToken } from "@/server/tokens";

/**
 * Making and revoking the blog's publishing tokens, in the vault's dialogs: a token is named for
 * whose or what it is, then shown this once, as only its hash is kept; closing the dialog forgets
 * it. Revoking asks first, as it can't be undone.
 */

/** The way to make a token: its button, and the dialog it opens, fresh each time. */
export function CreateBlogToken() {
	const t = useTranslations("admin.blog.tokens");
	const [open, setOpen] = useState(false);

	/** How many times it was opened, which keys the form so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	/** The token made, while the dialog shows it; null while it is being named. */
	const [secret, setSecret] = useState<string | null>(null);

	/** Opening or closing it; closing forgets the token shown. */
	function change(next: boolean) {
		setOpen(next);
		if (!next) setSecret(null);
	}

	function start() {
		setOpened((count) => count + 1);
		change(true);
	}

	return (
		<>
			<Button variant="secondary" track="create-blog-token" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("create")}
			</Button>
			<Modal open={open} onOpenChange={change} title={t(titleOf(secret))}>
				<TokenStep
					key={opened}
					secret={secret}
					onSecret={setSecret}
					onCancel={() => change(false)}
				/>
			</Modal>
		</>
	);
}

/** The dialog's title: naming the token, or the token made. */
function titleOf(secret: string | null): "createTitle" | "created" {
	if (secret === null) return "createTitle";
	return "created";
}

/** Naming the token, or the token made. */
function TokenStep({
	secret,
	onSecret,
	onCancel,
}: {
	secret: string | null;
	onSecret(secret: string): void;
	onCancel(): void;
}) {
	if (secret !== null) return <OneTime value={secret} track="copy-blog-token" />;
	return <TokenForm onSecret={onSecret} onCancel={onCancel} />;
}

/** The token's name, and the way to make it; the page lists it once it is made. */
function TokenForm({ onSecret, onCancel }: { onSecret(secret: string): void; onCancel(): void }) {
	const t = useTranslations("admin.blog.tokens");
	const failed = useTranslations("admin.vault.errors")("failed");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	const form = useForm({
		schema: TokenFormSchema,
		defaults: NEW_TOKEN,
		onSubmit: async (values) => {
			setBusy(true);
			const made = await safeAsync(() => createBlogToken({ form: values }));
			setBusy(false);

			/** Saying it failed, and keeping the dialog on the form to try again. */
			if (made.errored()) return setFailure(failed);

			setFailure(null);
			onSecret(made.unwrap());
			router.refresh();
		},
	});

	return (
		<Form onSubmit={form.handleSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			<TextField
				id="blog-token-name"
				label={t("name")}
				value={form.state.name}
				onValue={(value) => form.set("name", value)}
				placeholder={t("namePlaceholder")}
				error={message(form.errors.name)}
			/>
			<Failure message={failure} />
			<FormActions
				label={t("createConfirm")}
				track="confirm-create-blog-token"
				busy={busy}
				onCancel={onCancel}
			/>
		</Form>
	);
}

/** Revokes a token, once the member confirms: it publishes nothing from then on. */
export function RevokeBlogToken({ token }: { token: BlogToken }) {
	const t = useTranslations("admin.blog.tokens");
	const failed = useTranslations("admin.vault.errors")("failed");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);

	async function revoke(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const revoked = await safeAsync(() => revokeBlogToken({ id: token.id }));
		setBusy(false);

		/** Saying it failed, and keeping the dialog open to try again. */
		if (revoked.errored()) return setFailure(failed);

		setFailure(null);
		setOpen(false);
		router.refresh();
	}

	return (
		<>
			<Button variant="secondary" track="revoke-blog-token" onClick={() => setOpen(true)}>
				{t("revoke")}
			</Button>
			<Modal
				open={open}
				onOpenChange={setOpen}
				title={t("revokeTitle", { name: token.name })}
				description={t("revokeDescription")}
			>
				<Form onSubmit={revoke} busy={busy} className="flex flex-col gap-4">
					<Failure message={failure} />
					<FormActions
						label={t("revoke")}
						track="confirm-revoke-blog-token"
						busy={busy}
						onCancel={() => setOpen(false)}
						danger
					/>
				</Form>
			</Modal>
		</>
	);
}
