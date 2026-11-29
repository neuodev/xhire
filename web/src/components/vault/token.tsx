"use client";

import { route, safe } from "@xhire/common";
import { VAULT_ENVS, type VaultEnv, type VaultToken } from "@xhire/db/schemas";
import { Ban, Check, Copy, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ComponentProps, type SubmitEvent, useRef, useState } from "react";

import { Button } from "@/components/common/button";
import { ChipGroup, ToggleChip } from "@/components/common/chip";
import {
	Modal,
	ModalActions,
	ModalNote,
	ModalProperties,
	ModalTitleInput,
	noteOf,
} from "@/components/common/modal";
import { Tooltip } from "@/components/common/tooltip";
import { useErrorMessage } from "@/components/vault/fields";
import { newVaultToken, VaultTokenFormSchema } from "@/components/vault/schema";
import { useCopy } from "@/hooks/copy";
import { useForm } from "@/hooks/form";
import { createToken, revokeToken } from "@/server/vault";

/**
 * Making and revoking the vault's tokens, in Linear's dialogs (common/modal.tsx), as the blog's
 * publishing tokens are: a token is named for whose or what it is and given its environments, then
 * shown this once, as only its hash is kept; closing the dialog forgets it. Revoking asks first,
 * as it can't be undone.
 */

/**
 * The way to make a token: the page's primary action, in its navbar and on its empty page, and
 * the dialog it opens, fresh each time, the environment the link names (env) picked to start with.
 *
 * `startOpen` opens the dialog with the page, for the link ./start.sh gives a checkout without a
 * token (/admin/vault/tokens?env=local&token=new). Closing it then takes the link's query out of
 * the address (the history's own entry, so the page is not read again), so a reload does not open
 * it once more.
 *
 * `size` is the button's: sm (24px) in the navbar, the app's 28px on the empty page.
 *   <CreateToken env={env} startOpen={token} size="sm" />  in the navbar
 */
export function CreateToken({
	env,
	startOpen,
	size,
}: {
	env: VaultEnv | null;
	startOpen: boolean;
	size?: ComponentProps<typeof Button>["size"];
}) {
	const t = useTranslations("admin.vault.tokens");
	const [open, setOpen] = useState(startOpen);

	/** How many times it was opened, which keys the dialog's steps so each opening starts empty. */
	const [opened, setOpened] = useState(0);

	/** Opens or closes the dialog; closing drops the link's `token=new`. */
	function change(next: boolean) {
		setOpen(next);
		if (!next && startOpen) window.history.replaceState(null, "", route("adminVaultTokens"));
	}

	/** Opens the dialog afresh: one more opening, so its steps start empty. */
	function start() {
		setOpened((count) => count + 1);
		change(true);
	}

	return (
		<>
			<Button size={size} track="create-vault-token" onClick={start}>
				<Plus className="size-4" aria-hidden />
				{t("create")}
			</Button>
			<TokenSteps key={opened} env={env} open={open} onOpenChange={change} />
		</>
	);
}

/** Naming the token and picking its environments, then the token made; closing forgets it. */
function TokenSteps({
	env,
	open,
	onOpenChange,
}: {
	env: VaultEnv | null;
	open: boolean;
	onOpenChange(open: boolean): void;
}) {
	const [secret, setSecret] = useState<string | null>(null);
	if (secret !== null) return <TokenMade open={open} onOpenChange={onOpenChange} secret={secret} />;
	return <TokenForm env={env} open={open} onOpenChange={onOpenChange} onSecret={setSecret} />;
}

/**
 * The token's name, as large as a title, what it pulls in grey, its environments as chips, and
 * the way to make it, held until one environment is picked.
 *   (Vault) › (Tokens) › New token
 *   Ahmed's laptop
 *   It pulls every setting in each one picked, secrets included.
 *   [✓ Production] [Staging] [✓ Local]
 *                                            (Create)
 */
function TokenForm({
	env,
	open,
	onOpenChange,
	onSecret,
}: {
	env: VaultEnv | null;
	open: boolean;
	onOpenChange(open: boolean): void;
	onSecret(secret: string): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [failed, setFailed] = useState(false);

	/** The name's field, which the dialog focuses as it opens. */
	const field = useRef<HTMLDivElement>(null);

	/**
	 * The name and environments, checked as they are sent: made, the token is shown and the page
	 * reads its list again; a failure says so under the name.
	 */
	const form = useForm({
		schema: VaultTokenFormSchema,
		defaults: newVaultToken(env),
		onSubmit: async (values) => {
			const made = await safe(createToken({ form: values }));
			setFailed(made.errored());
			if (made.errored()) return;
			onSecret(made.unwrap());
			router.refresh();
		},
	});

	/** Under the name: why it is wrong, else why saving failed, else what a token pulls. */
	const error = message(form.errors.name);
	const note = noteOf({
		errors: [error],
		failed: failed ? t("errors.failed") : null,
		hint: t("tokens.envsHint"),
	});

	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("tokens.title"), t("tokens.createTitle")]}
			onSubmit={form.handleSubmit}
			busy={form.submitting}
			initialFocus={field}
			footer={
				<ModalActions
					label={t("tokens.createConfirm")}
					track="confirm-create-vault-token"
					busy={form.submitting}
					disabled={form.state.envs.length === 0}
					onCancel={() => onOpenChange(false)}
				/>
			}
		>
			<ModalTitleInput
				ref={field}
				value={form.state.name}
				onValue={(value) => form.set("name", value)}
				placeholder={t("tokens.namePlaceholder")}
				label={t("tokens.name")}
				invalid={error !== undefined}
			/>
			<ModalNote text={note.text} tone={note.tone} />
			<ModalProperties>
				<EnvChips chosen={form.state.envs} onChosen={(envs) => form.set("envs", envs)} />
			</ModalProperties>
		</Modal>
	);
}

/**
 * The environments the token pulls, as chips, each pressed or not, in VAULT_ENVS' order:
 * pressing one adds it or takes it out.
 *   ["local"], pressing production → ["production", "local"];  ["local"], pressing local → []
 */
function EnvChips({
	chosen,
	onChosen,
}: {
	chosen: readonly VaultEnv[];
	onChosen(chosen: VaultEnv[]): void;
}) {
	const t = useTranslations("admin.vault");
	return (
		<ChipGroup label={t("tokens.envs")}>
			{VAULT_ENVS.map((env) => (
				<ToggleChip
					key={env}
					label={t(`envs.${env}`)}
					track="vault-token-env"
					pressed={chosen.includes(env)}
					onPress={() => onChosen(toggledEnv({ chosen, env }))}
				/>
			))}
		</ChipGroup>
	);
}

/** The environments picked once `env` is pressed, in VAULT_ENVS' order (see EnvChips). */
function toggledEnv({ chosen, env }: { chosen: readonly VaultEnv[]; env: VaultEnv }): VaultEnv[] {
	if (chosen.includes(env)) return chosen.filter((each) => each !== env);
	return VAULT_ENVS.filter((each) => each === env || chosen.includes(each));
}

/**
 * The token made, shown this once: that it won't be shown again, the token to copy, and the way
 * out. It lives only in this dialog's state. Exported for its story, as only a token the server
 * made opens it in the app.
 *   (Vault) › (Tokens) › Your new token
 *   Copy it now. It won't be shown again.
 *   [xv_3fA9kQ2z…                       ⧉]
 *                                              (Done)
 */
export function TokenMade({
	open,
	onOpenChange,
	secret,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	secret: string;
}) {
	const t = useTranslations("admin.vault");
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("title"), t("tokens.title"), t("tokens.created")]}
			footer={
				<Button track="close-vault-token" onClick={() => onOpenChange(false)}>
					{t("tokens.done")}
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
	const t = useTranslations("admin.vault");
	const { copied, copy } = useCopy();
	const label = t(copied ? "copied" : "copy");
	return (
		<Button
			variant="ghost"
			size="icon"
			track="copy-vault-token"
			aria-label={label}
			title={label}
			onClick={() => copy(secret)}
		>
			<CopyIcon copied={copied} />
		</Button>
	);
}

/** The button's icon: a check for a moment after copying, the copy icon otherwise. */
function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <Check className="size-4" aria-hidden />;
	return <Copy className="size-4" aria-hidden />;
}

/**
 * Revokes a token, once the admin confirms: it pulls nothing from then on, in any environment. Its
 * button is one of its row's actions (RowActions), showing on hover.
 */
export function RevokeToken({ token }: { token: VaultToken }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [open, setOpen] = useState(false);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const failure = failed ? t("errors.failed") : null;
	const label = t("tokens.revokeName", { name: token.name });

	/** Revokes it, then reads the list again; a failure stays in the dialog. */
	async function revoke(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const revoked = await safe(revokeToken({ id: token.id }));
		setBusy(false);
		setFailed(revoked.errored());
		if (revoked.errored()) return;
		setOpen(false);
		router.refresh();
	}

	return (
		<>
			<Tooltip content={label}>
				<Button
					variant="ghost"
					size="icon"
					track="revoke-vault-token"
					aria-label={label}
					onClick={() => setOpen(true)}
				>
					<Ban className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<Modal
				open={open}
				onOpenChange={setOpen}
				crumbs={[t("tokens.title"), t("tokens.revokeTitle", { name: token.name })]}
				onSubmit={revoke}
				busy={busy}
				footer={
					<ModalActions
						label={t("tokens.revoke")}
						track="confirm-revoke-vault-token"
						busy={busy}
						onCancel={() => setOpen(false)}
						danger
					/>
				}
			>
				<p className="text-body-md text-body">{t("tokens.revokeDescription")}</p>
				<ModalNote text={failure} tone="error" />
			</Modal>
		</>
	);
}
