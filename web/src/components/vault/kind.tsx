"use client";

import { VAULT_KINDS, type VaultKind } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { KIND_ICONS } from "@/components/vault/kinds";

/**
 * Secret or variable, as a two-way switch: both choices side by side in one hairline track, the
 * chosen one raised on the elevated surface, and under it what the choice means. Native radio
 * buttons underneath, so the arrow keys move between them and a screen reader names the group.
 */
export function KindSwitch({
	name,
	kind,
	onKind,
	hint,
}: {
	/** The radio group's name, unique on the page. */
	name: string;
	kind: VaultKind;
	onKind(kind: VaultKind): void;
	/** What the chosen kind means here. */
	hint: string;
}) {
	const t = useTranslations("admin.vault");
	return (
		<fieldset className="flex flex-col gap-1.5">
			<legend className="mb-1.5 text-label-sm text-ink">{t("form.kind")}</legend>
			<div className="grid grid-cols-2 gap-1 rounded-sm border border-hairline bg-canvas p-1">
				{VAULT_KINDS.map((each) => (
					<Choice key={each} name={name} kind={each} checked={each === kind} onKind={onKind} />
				))}
			</div>
			<p className="text-body-sm text-mute">{hint}</p>
		</fieldset>
	);
}

function Choice({
	name,
	kind,
	checked,
	onKind,
}: {
	name: string;
	kind: VaultKind;
	checked: boolean;
	onKind(kind: VaultKind): void;
}) {
	const t = useTranslations("admin.vault");
	const Icon = KIND_ICONS[kind];
	return (
		<label
			data-track={`vault-kind-${kind}`}
			className="flex h-8 cursor-pointer items-center justify-center gap-2 rounded-[4px] text-button-md text-body transition-colors hover:text-ink has-checked:bg-canvas-elevated has-checked:text-ink has-checked:shadow-[0_1px_1px_rgba(0,0,0,0.04)] has-focus-visible:outline-2 has-focus-visible:outline-link"
		>
			<input
				type="radio"
				name={name}
				value={kind}
				checked={checked}
				onChange={() => onKind(kind)}
				className="sr-only"
			/>
			<Icon className="size-4" aria-hidden />
			{t(`kinds.${kind}`)}
		</label>
	);
}
