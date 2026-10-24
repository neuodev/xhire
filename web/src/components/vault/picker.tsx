"use client";

import { safeAsync } from "@xhire/common";
import type { VaultWorkspace } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useState } from "react";
import type { z } from "zod";

import { ChipGroup, ToggleChip } from "@/components/common/chip";
import { useErrorMessage } from "@/components/vault/fields";
import { WorkspaceFormSchema } from "@/components/vault/schema";
import { addWorkspace } from "@/server/vault";

/**
 * The workspaces a setting is for, as property chips under a dialog's fields, one per workspace
 * our admins declared, each pressed or not, then the way to declare another (NewWorkspace). An
 * entry is for any of them (`several`), and while none is pressed, a grey word says it is for
 * every workspace; an import is for one, or every workspace, its own chip.
 *
 *   several:  [agents] [✓ engine] [web] [+ New workspace]          (none pressed → "Every workspace")
 *   one:      [✓ Every workspace] [agents] [engine] [web] [+ New workspace]
 */
export function WorkspaceChips({
	workspaces,
	chosen,
	onChosen,
	several,
}: {
	/** Every declared workspace. */
	workspaces: VaultWorkspace[];
	/** The ones picked; none is every workspace. */
	chosen: readonly string[];
	onChosen(chosen: string[]): void;
	/** Several may be picked; otherwise one, or every workspace. */
	several: boolean;
}) {
	const t = useTranslations("admin.vault.workspaces");
	return (
		<ChipGroup label={t("label")}>
			<EveryChip show={!several} pressed={chosen.length === 0} onPress={() => onChosen([])} />
			{workspaces.map(({ name }) => (
				<ToggleChip
					key={name}
					label={name}
					mono
					track="vault-pick-workspace"
					pressed={chosen.includes(name)}
					onPress={() => onChosen(toggled({ chosen, name, several }))}
				/>
			))}
			<NewWorkspace onCreated={(name) => onChosen(added({ chosen, name, several }))} />
			<Every show={several && chosen.length === 0} />
		</ChipGroup>
	);
}

/**
 * Declaring a workspace from the picker, as Linear makes a label from its own: a chip that turns
 * into a small field. Enter declares it, in every environment, and picks it; the page is read
 * again, so its chip joins the others while the dialog, and what is typed in it, stay. A name that
 * is malformed or taken says why beside the field; leaving it empty closes it.
 *   [+ New workspace]  →  [engine       ]  →  [✓ engine]
 */
function NewWorkspace({ onCreated }: { onCreated(name: string): void }) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	/** Declares the workspace typed, once it is well formed; why not, when it can't be. */
	async function create() {
		const parsed = WorkspaceFormSchema.safeParse({ name });
		if (!parsed.success)
			return setError(firstError({ error: parsed.error, message, failed: t("errors.failed") }));
		setBusy(true);
		const made = await safeAsync(() => addWorkspace({ form: parsed.data }));
		setBusy(false);
		if (made.errored()) return setError(t("errors.failed"));
		if (made.unwrap() === "taken") return setError(t("workspaces.taken"));
		onCreated(parsed.data.name);
		setName("");
		setError(null);
		setOpen(false);
		router.refresh();
	}

	/** Enter declares it, instead of sending the dialog's form. */
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
		event.preventDefault();
		if (!busy) create();
	}

	if (!open)
		return (
			<ToggleChip
				label={t("workspaces.add")}
				icon={Plus}
				pressed={false}
				onPress={() => setOpen(true)}
				track="vault-new-workspace-inline"
			/>
		);
	return (
		<span className="flex items-center gap-2">
			<input
				// biome-ignore lint/a11y/noAutofocus: it opens because the admin asked to type a name.
				autoFocus
				type="text"
				aria-label={t("workspaces.name")}
				aria-invalid={error !== null}
				value={name}
				onChange={(event) => setName(event.target.value.toLowerCase())}
				onKeyDown={onKeyDown}
				onBlur={() => setOpen(name !== "")}
				placeholder={t("workspaces.namePlaceholder")}
				autoComplete="off"
				spellCheck={false}
				disabled={busy}
				dir="ltr"
				className="h-6 w-32 rounded-sm border border-hairline bg-transparent px-2 font-mono text-label-sm text-ink outline-none placeholder:text-faint focus:border-mute aria-invalid:border-error"
			/>
			<FieldError text={error} />
		</span>
	);
}

/** Why the name can't be declared, in red beside its field; nothing while it can. */
function FieldError({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{text}
		</span>
	);
}

/**
 * The first problem with a name, in the page's language; `failed` for one the vault's messages
 * don't name.
 *   "Engine" → "Use small letters, digits and hyphens, starting with a letter."
 */
function firstError({
	error,
	message,
	failed,
}: {
	error: z.ZodError;
	message: (key: string | undefined) => string | undefined;
	failed: string;
}): string {
	const text = message(error.issues.at(0)?.message);
	if (text === undefined) return failed;
	return text;
}

/**
 * The workspaces picked once `name` is declared from the picker: added to them, among several;
 * alone, for one.
 *   several, ["web"], "engine" → ["web", "engine"];  one, ["web"], "engine" → ["engine"]
 */
function added({
	chosen,
	name,
	several,
}: {
	chosen: readonly string[];
	name: string;
	several: boolean;
}): string[] {
	if (several) return [...chosen, name];
	return [name];
}

/** The chip for every workspace, for picking one: pressed while none other is. */
function EveryChip({
	show,
	pressed,
	onPress,
}: {
	show: boolean;
	pressed: boolean;
	onPress(): void;
}) {
	const t = useTranslations("admin.vault.workspaces");
	if (!show) return null;
	return (
		<ToggleChip
			label={t("every")}
			track="vault-pick-workspace"
			pressed={pressed}
			onPress={onPress}
		/>
	);
}

/** That a setting with no workspace picked is for every one, in grey after the chips. */
function Every({ show }: { show: boolean }) {
	const t = useTranslations("admin.vault.workspaces");
	if (!show) return null;
	return <span className="text-body-sm text-faint">{t("every")}</span>;
}

/**
 * The workspaces picked once `name` is pressed: added or taken out, among several; alone, or none
 * when pressed again, for one.
 *   several, ["web"], "engine" → ["web", "engine"];  several, ["web"], "web" → []
 *   one, ["web"], "engine"     → ["engine"];         one, ["web"], "web"     → []
 */
function toggled({
	chosen,
	name,
	several,
}: {
	chosen: readonly string[];
	name: string;
	several: boolean;
}): string[] {
	if (chosen.includes(name)) return chosen.filter((each) => each !== name);
	if (several) return [...chosen, name];
	return [name];
}
