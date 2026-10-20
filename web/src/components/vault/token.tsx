"use client";

import { route, safeAsync } from "@xhire/common";
import type { VaultEnv, VaultToken } from "@xhire/db/schemas";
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
import { createToken, revokeToken } from "@/server/vault";

/**
 * Makes a token that pulls the environment's settings: named for whose or what it is, then shown
 * this once, as the vault keeps only its hash. Closing the dialog forgets it.
 *
 * `startOpen` opens the dialog with the page, for the link ./start.sh gives a checkout without a
 * token (/admin/vault?env=local&token=new). Closing it then takes `token=new` out of the address
 * (the history's own entry, so the page is not read, nor its view logged, again), so a reload does
 * not open it once more.
 */
export function CreateToken({ env, startOpen }: { env: VaultEnv; startOpen: boolean }) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(startOpen);
	const [opened, setOpened] = useState(0);
	const [secret, setSecret] = useState<string | null>(null);
	const place = t(`envs.${env}`);

	function change(next: boolean) {
		setOpen(next);
		if (next) return;
		setSecret(null);
		const address = route("adminVault", {}, { query: { env } });
		if (startOpen) window.history.replaceState(null, "", address);
	}

	function start() {
		setOpened((count) => count + 1);
		change(true);
	}

	return (
		<>
			<Button variant="secondary" track="create-vault-token" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("tokens.create")}
			</Button>
			<Modal
				open={open}
				onOpenChange={change}
				title={t(secret === null ? "tokens.createTitle" : "tokens.created", { env: place })}
			>
				<TokenStep
					key={opened}
					env={env}
					secret={secret}
					onSecret={setSecret}
					onCancel={() => change(false)}
				/>
			</Modal>
		</>
	);
}

/** Naming the token, or the token made. */
function TokenStep({
	env,
	secret,
	onSecret,
	onCancel,
}: {
	env: VaultEnv;
	secret: string | null;
	onSecret(secret: string): void;
	onCancel(): void;
}) {
	if (secret !== null) return <OneTime value={secret} track="copy-vault-token" />;
	return <TokenForm env={env} onSecret={onSecret} onCancel={onCancel} />;
}

function TokenForm({
	env,
	onSecret,
	onCancel,
}: {
	env: VaultEnv;
	onSecret(secret: string): void;
	onCancel(): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const failure = failed ? t("errors.failed") : null;

	const form = useForm({
		schema: TokenFormSchema,
		defaults: NEW_TOKEN,
		onSubmit: async (values) => {
			setBusy(true);
			const made = await safeAsync(() => createToken({ env, form: values }));
			setBusy(false);
			setFailed(made.errored());
			if (made.errored()) return;
			onSecret(made.unwrap());
			router.refresh();
		},
	});

	return (
		<Form onSubmit={form.handleSubmit} noValidate busy={busy} className="flex flex-col gap-4">
			<TextField
				id="vault-token-name"
				label={t("tokens.name")}
				value={form.state.name}
				onValue={(value) => form.set("name", value)}
				placeholder={t("tokens.namePlaceholder")}
				error={message(form.errors.name)}
			/>
			<Failure message={failure} />
			<FormActions
				label={t("tokens.createConfirm")}
				track="confirm-create-vault-token"
				busy={busy}
				onCancel={onCancel}
			/>
		</Form>
	);
}

/** Revokes a token, once the admin confirms: it pulls nothing from then on. */
export function RevokeToken({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const failure = failed ? t("errors.failed") : null;

	async function revoke(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const revoked = await safeAsync(() => revokeToken({ id: token.id }));
		setBusy(false);
		setFailed(revoked.errored());
		if (revoked.errored()) return;
		setOpen(false);
		router.refresh();
	}

	return (
		<>
			<Button variant="secondary" track="revoke-vault-token" onClick={() => setOpen(true)}>
				{t("tokens.revoke")}
			</Button>
			<Modal
				open={open}
				onOpenChange={setOpen}
				title={t("tokens.revokeTitle", { name: token.name })}
				description={t("tokens.revokeDescription")}
			>
				<Form onSubmit={revoke} busy={busy} className="flex flex-col gap-4">
					<Failure message={failure} />
					<FormActions
						label={t("tokens.revoke")}
						track="confirm-revoke-vault-token"
						busy={busy}
						onCancel={() => setOpen(false)}
						danger
					/>
				</Form>
			</Modal>
		</>
	);
}
