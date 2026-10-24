"use client";

import type { VaultWorkspace } from "@xhire/db/schemas";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * The workspaces a setting is for, as DESIGN.md's category pills, one per workspace our admins
 * declared, each pressed or not. An entry is for any of them (`several`), none picked meaning
 * every workspace; an import is for one, or every workspace, its own pill.
 */
export function WorkspacePicker({
	label,
	hint,
	workspaces,
	chosen,
	onChosen,
	several,
}: {
	label: string;
	hint: string;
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
		<fieldset className="flex flex-col gap-1.5">
			<legend className="mb-1.5 text-label-sm text-ink">{label}</legend>
			<div className="flex flex-wrap gap-2">
				<EveryPill show={!several} pressed={chosen.length === 0} onPress={() => onChosen([])} />
				{workspaces.map(({ name }) => (
					<Pill
						key={name}
						label={name}
						track={PICK_TRACK}
						pressed={chosen.includes(name)}
						onPress={() => onChosen(toggled({ chosen, name, several }))}
					/>
				))}
			</div>
			<p className="text-body-sm text-mute">{hint}</p>
			<NoneDeclared show={workspaces.length === 0} text={t("noneDeclared")} />
		</fieldset>
	);
}

/** The pill for every workspace, for picking one: pressed while none other is. */
function EveryPill({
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
	return <Pill label={t("every")} track={PICK_TRACK} pressed={pressed} onPress={onPress} />;
}

/** The analytics id of a workspace's pill. */
const PICK_TRACK = "vault-pick-workspace";

/**
 * One choice as DESIGN.md's category pill, pressed or not, with a check while pressed: a
 * workspace here, an environment in the new token's form.
 */
export function Pill({
	label,
	track,
	pressed,
	onPress,
}: {
	label: string;
	/** Its analytics id (data-track). */
	track: string;
	pressed: boolean;
	onPress(): void;
}) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			data-track={track}
			onClick={onPress}
			className="flex h-8 items-center gap-1.5 rounded-full border border-hairline bg-canvas-elevated px-3 text-button-md text-body transition-colors hover:text-ink aria-pressed:border-ink aria-pressed:bg-primary aria-pressed:text-on-primary"
		>
			<PressedMark pressed={pressed} />
			{label}
		</button>
	);
}

function PressedMark({ pressed }: { pressed: boolean }) {
	if (!pressed) return null;
	return <Check className="size-3.5" aria-hidden />;
}

function NoneDeclared({ show, text }: { show: boolean; text: string }) {
	if (!show) return null;
	return <p className="text-body-sm text-mute">{text}</p>;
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
