"use client";

import { safe } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { revealEntry } from "@/server/vault";

/**
 * Revealing a secret's value in its row of /admin/vault (entries.tsx): an eye among the row's
 * actions, which reads the value from the server, logged there as the member's reveal, and shows
 * it in place of its last characters until pressed again.
 *   ⚿ DIGITALOCEAN_TOKEN  infra  ••••d242            [👁] → ⚿ DIGITALOCEAN_TOKEN  infra  dop_v1_…d242
 */

/** A row's reveal: the value once read (null while hidden), whether it is being read or failed. */
export type Reveal = {
	value: string | null;
	busy: boolean;
	failed: boolean;
	/** Reads the value and shows it; hides it again when it shows. */
	toggle(): Promise<void>;
};

/**
 * The reveal of one setting's value. Reading it again each time it is shown logs each look. A
 * setting removed meanwhile reads the page again, which drops its row; a failure says so in the
 * row, to try again.
 */
export function useReveal(entry: VaultEntry): Reveal {
	const router = useRouter();
	const [value, setValue] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	async function toggle() {
		if (value !== null) return setValue(null);
		setBusy(true);
		setFailed(false);
		const revealed = await safe(revealEntry({ id: entry.id }));
		setBusy(false);
		setFailed(revealed.errored());
		if (revealed.errored()) return;
		const read = revealed.unwrap();
		if (read === null) return router.refresh();
		setValue(read);
	}

	return { value, busy, failed, toggle };
}

/**
 * The eye that reveals a secret's value, or the struck-out one that hides it again, spinning while
 * the value is read; named in its tooltip and for screen readers. None for a variable, whose value
 * the row shows already.
 */
export function RevealButton({ entry, reveal }: { entry: VaultEntry; reveal: Reveal }) {
	const t = useTranslations("admin.vault");
	if (entry.kind !== "secret") return null;

	/** Hiding the value while it shows, else revealing it: "Reveal DIGITALOCEAN_TOKEN". */
	const label = t(reveal.value === null ? "reveal" : "hide", { name: entry.name });

	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon"
				track="reveal-vault-value"
				aria-label={label}
				aria-pressed={reveal.value !== null}
				busy={reveal.busy}
				onClick={reveal.toggle}
				className="shrink-0"
			>
				<RevealIcon reveal={reveal} />
			</Button>
		</Tooltip>
	);
}

/** The button's icon: none while the value is read (the button spins), else the eye for what it does. */
function RevealIcon({ reveal }: { reveal: Reveal }) {
	if (reveal.busy) return null;
	if (reveal.value !== null) return <EyeOff className="size-4" aria-hidden />;
	return <Eye className="size-4" aria-hidden />;
}
