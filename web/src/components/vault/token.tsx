"use client";

import { route, safeAsync } from "@xhire/common";
import { VAULT_ENVS, type VaultEnv, type VaultToken } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/common/button";
import { Form } from "@/components/common/form";
import { Failure, FormActions, TextField, useErrorMessage } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { Pill } from "@/components/vault/picker";
import { OneTime } from "@/components/vault/reveal";
import { newVaultToken, VaultTokenFormSchema } from "@/components/vault/schema";
import { useForm } from "@/hooks/form";
import { createToken, revokeToken } from "@/server/vault";

/**
 * Makes a token that pulls the settings of the environments picked, the page's own picked to
 * start with: named for whose or what it is, then shown this once, as the vault keeps only its
 * hash. Closing the dialog forgets it.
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

	/** Opens or closes the dialog; closing forgets the token, and the link's `token=new`. */
	function change(next: boolean) {
		setOpen(next);
		if (next) return;
		setSecret(null);
		const address = route("adminVault", {}, { query: { env } });
		if (startOpen) window.history.replaceState(null, "", address);
	}

	/** Opens a fresh form: a new key remounts it, so nothing typed last time stays. */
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
				title={t(secret === null ? "tokens.createTitle" : "tokens.created")}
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

/**
 * The new token's name and environments; it is sent only once at least one environment is
 * picked.
 */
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
		schema: VaultTokenFormSchema,
		defaults: newVaultToken(env),
		onSubmit: async (values) => {
			setBusy(true);
			const made = await safeAsync(() => createToken({ form: values }));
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
			<EnvPicker chosen={form.state.envs} onChosen={(envs) => form.set("envs", envs)} />
			<Failure message={failure} />
			<FormActions
				label={t("tokens.createConfirm")}
				track="confirm-create-vault-token"
				busy={busy}
				disabled={form.state.envs.length === 0}
				onCancel={onCancel}
			/>
		</Form>
	);
}

/**
 * The environments the token pulls, as pills, each pressed or not, in VAULT_ENVS' order:
 * pressing one adds it or takes it out.
 *   ["local"], pressing production → ["production", "local"];  ["local"], pressing local → []
 */
function EnvPicker({
	chosen,
	onChosen,
}: {
	chosen: readonly VaultEnv[];
	onChosen(chosen: VaultEnv[]): void;
}) {
	const t = useTranslations("admin.vault");
	return (
		<fieldset className="flex flex-col gap-1.5">
			<legend className="mb-1.5 text-label-sm text-ink">{t("tokens.envs")}</legend>
			<div className="flex flex-wrap gap-2">
				{VAULT_ENVS.map((env) => (
					<Pill
						key={env}
						label={t(`envs.${env}`)}
						track="vault-token-env"
						pressed={chosen.includes(env)}
						onPress={() => onChosen(toggledEnv({ chosen, env }))}
					/>
				))}
			</div>
			<p className="text-body-sm text-mute">{t("tokens.envsHint")}</p>
		</fieldset>
	);
}

/** The environments picked once `env` is pressed, in VAULT_ENVS' order (see EnvPicker). */
function toggledEnv({ chosen, env }: { chosen: readonly VaultEnv[]; env: VaultEnv }): VaultEnv[] {
	if (chosen.includes(env)) return chosen.filter((each) => each !== env);
	return VAULT_ENVS.filter((each) => each === env || chosen.includes(each));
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
