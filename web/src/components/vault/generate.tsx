"use client";

import { safeAsync } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/common/button";
import { Failure, FormActions } from "@/components/vault/fields";
import { Modal } from "@/components/vault/modal";
import { OneTime } from "@/components/vault/reveal";
import { generateValue } from "@/server/vault";

/**
 * Replaces a setting's value with a fresh random one, once the admin confirms, and shows it this
 * once, to copy wherever it must also go (a provider's dashboard, a webhook's settings). Closing
 * the dialog forgets it.
 */
export function GenerateValue({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	const [open, setOpen] = useState(false);
	const [value, setValue] = useState<string | null>(null);
	const label = t("generate", { name: entry.name });

	function change(next: boolean) {
		setOpen(next);
		if (!next) setValue(null);
	}

	return (
		<>
			<Button
				variant="ghost"
				size="icon"
				track="generate-vault-value"
				aria-label={label}
				title={label}
				onClick={() => change(true)}
			>
				<RefreshCw className="size-4" aria-hidden />
			</Button>
			<Modal open={open} onOpenChange={change} {...dialogText({ t, entry, value })}>
				<Step entry={entry} value={value} onValue={setValue} onCancel={() => change(false)} />
			</Modal>
		</>
	);
}

/** The dialog's words: what generating will do, then, once done, what it made. */
function dialogText({
	t,
	entry,
	value,
}: {
	t: ReturnType<typeof useTranslations<"admin.vault">>;
	entry: VaultEntry;
	value: string | null;
}): { title: string; description?: string } {
	if (value !== null) return { title: t("generated", { name: entry.name }) };
	return {
		title: t("generateTitle", { name: entry.name }),
		description: t("generateDescription"),
	};
}

/** Asking to generate, or the value generated. */
function Step({
	entry,
	value,
	onValue,
	onCancel,
}: {
	entry: VaultEntry;
	value: string | null;
	onValue(value: string): void;
	onCancel(): void;
}) {
	if (value !== null) return <OneTime value={value} track="copy-generated-value" />;
	return <Confirm entry={entry} onValue={onValue} onCancel={onCancel} />;
}

function Confirm({
	entry,
	onValue,
	onCancel,
}: {
	entry: VaultEntry;
	onValue(value: string): void;
	onCancel(): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const failure = failed ? t("errors.failed") : null;

	async function generate(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		const made = await safeAsync(() => generateValue({ env: entry.env, name: entry.name }));
		setBusy(false);
		setFailed(made.errored());
		if (made.errored()) return;
		onValue(made.unwrap());
		router.refresh();
	}

	return (
		<form onSubmit={generate} className="flex flex-col gap-4">
			<Failure message={failure} />
			<FormActions
				label={t("generateConfirm")}
				track="confirm-generate-vault-value"
				busy={busy}
				onCancel={onCancel}
				danger
			/>
		</form>
	);
}
