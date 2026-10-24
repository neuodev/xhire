"use client";

import { Combobox } from "@base-ui/react/combobox";
import { safeAsync, searchable } from "@xhire/common";
import type { VaultWorkspace } from "@xhire/db/schemas";
import { Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useRef, useState } from "react";

import { menuItem, menuList, menuPopup } from "@/components/common/select";
import { useErrorMessage } from "@/components/vault/fields";
import { WorkspaceFormSchema } from "@/components/vault/schema";
import { addWorkspace } from "@/server/vault";

/**
 * The workspaces a setting (or an import's settings) is for, as the blog's tags and a job's skills
 * are picked (posts/tags.tsx, common/skills.tsx): each chosen one a pill, then a +; a click on any
 * of them opens a menu to change them. With none chosen, the setting is for every workspace, which
 * the row says in grey before the +.
 *
 * The menu filters as it is typed in, lower-cased, as workspaces are named; it lists the declared
 * workspaces, each with a checkbox, the chosen ones first and checked, so one is added or removed
 * with a click. A name no workspace has offers itself as a new one: picking it declares it, in
 * every environment, and chooses it; the page is read again so it joins the list, while the
 * dialog, and what is typed in it, stay. A name that is malformed says why in the menu.
 *   engine chosen, nothing typed → ☑ engine, ☐ agents, ☐ web
 *   engine chosen, "job" typed   → ☐ job-board, + Add workspace "job"
 */
export function WorkspacesProperty({
	workspaces,
	chosen,
	onChosen,
}: {
	/** Every declared workspace. */
	workspaces: VaultWorkspace[];
	/** The ones picked; none is every workspace. */
	chosen: string[];
	onChosen(chosen: string[]): void;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const message = useErrorMessage();
	const [text, setText] = useState("");
	const [error, setError] = useState<string | null>(null);
	const highlighted = useRef<string | undefined>(undefined);
	const row = useRef<HTMLDivElement>(null);
	const declared = workspaces.map((workspace) => workspace.name);
	const entries = menuWorkspaces({ chosen, declared, text });

	/**
	 * Takes the menu's choice: a name no workspace has is declared first, and the choice stands
	 * only once it is (a name declared meanwhile is simply chosen); a malformed one says why.
	 */
	async function choose(next: string[]) {
		const created = next.find((name) => !declared.includes(name));
		if (created !== undefined && !(await declare(created))) return;
		setError(null);
		setText("");
		onChosen(next);
	}

	/** Declares a workspace by the name; whether it can now be chosen. */
	async function declare(name: string): Promise<boolean> {
		const parsed = WorkspaceFormSchema.safeParse({ name });
		if (!parsed.success) {
			setError(problemOf({ issue: parsed.error.issues.at(0)?.message, message, t }));
			return false;
		}
		const made = await safeAsync(() => addWorkspace({ form: parsed.data }));
		if (made.errored()) {
			setError(t("errors.failed"));
			return false;
		}
		router.refresh();
		return true;
	}

	function type(typed: string, details: Combobox.Root.ChangeEventDetails) {
		if (details.reason === "item-press") return;
		setError(null);
		setText(typed.toLowerCase());
	}

	/**
	 * Enter with nothing highlighted takes the text as it is, as the + Add row would; it never
	 * sends the dialog's form.
	 */
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "Enter") return;
		event.preventDefault();
		const typed = text.trim();
		if (highlighted.current !== undefined || typed === "" || chosen.includes(typed)) return;
		choose([...chosen, typed]);
	}

	return (
		<Combobox.Root
			multiple
			items={entries}
			value={chosen}
			onValueChange={(next: string[]) => choose(next)}
			inputValue={text}
			onInputValueChange={type}
			onItemHighlighted={(name: string | undefined) => {
				highlighted.current = name;
			}}
			itemToStringLabel={(name: string) => name}
			filter={null}
		>
			<div ref={row}>
				<Combobox.Trigger
					aria-label={t("workspaces.label")}
					data-track="edit-vault-workspaces"
					className="group flex max-w-full flex-wrap items-center gap-1.5 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-hairline"
				>
					<Every show={chosen.length === 0} />
					{chosen.map((name) => (
						<Pill key={name} name={name} />
					))}
					<span className="flex h-7 items-center rounded-pill px-2 text-mute hover:bg-hairline-soft hover:text-ink">
						<Plus className="size-4" aria-hidden />
					</span>
				</Combobox.Trigger>
			</div>
			<Combobox.Portal>
				<Combobox.Positioner anchor={row} align="start" sideOffset={6} className="z-50">
					<Combobox.Popup className={menuPopup}>
						<div className="flex items-center border-b border-hairline px-3">
							<Combobox.Input
								placeholder={t("workspaces.namePlaceholder")}
								aria-label={t("workspaces.search")}
								dir="ltr"
								onKeyDown={onKeyDown}
								className="h-10 min-w-0 flex-1 bg-transparent font-mono text-body-md text-ink outline-none placeholder:text-faint"
							/>
						</div>
						<MenuError text={error} />
						<Combobox.Empty className="px-3 py-4 text-body-sm text-mute empty:hidden">
							{t("workspaces.none")}
						</Combobox.Empty>
						<Combobox.List className={menuList}>
							{(name: string) => (
								<MenuWorkspace key={name} name={name} isNew={!declared.includes(name)} />
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/**
 * What the menu lists for the text typed: the chosen workspaces it matches, then the other
 * declared ones it matches, then, when none is named as typed, the text as a new workspace.
 *   chosen [engine], declared [agents, engine, web], "e" → [engine, web]
 *   chosen [engine], "job"                              → ["job"]  (a new one)
 */
function menuWorkspaces({
	chosen,
	declared,
	text,
}: {
	chosen: string[];
	declared: string[];
	text: string;
}): string[] {
	const typed = text.trim();
	const query = searchable(typed);
	const matches = (name: string) => searchable(name).includes(query);
	const others = declared.filter((name) => !chosen.includes(name));
	const listed = [...chosen.filter(matches), ...others.filter(matches)];
	if (typed === "" || listed.includes(typed)) return listed;
	return [...listed, typed];
}

/**
 * Why a name can't be declared, in the page's language; that saving failed for a problem the
 * vault's messages don't name.
 *   "Engine" → "Use small letters, digits and hyphens, starting with a letter."
 */
function problemOf({
	issue,
	message,
	t,
}: {
	issue: string | undefined;
	message: (key: string | undefined) => string | undefined;
	t: (key: "errors.failed") => string;
}): string {
	const text = message(issue);
	if (text === undefined) return t("errors.failed");
	return text;
}

/** That the setting is for every workspace, in grey, while none is chosen. */
function Every({ show }: { show: boolean }) {
	const t = useTranslations("admin.vault.workspaces");
	if (!show) return null;
	return <span className="flex h-7 items-center px-1 text-body-sm text-mute">{t("every")}</span>;
}

/** A chosen workspace as a pill, in mono, lit up under the pointer. */
function Pill({ name }: { name: string }) {
	return (
		<span
			dir="ltr"
			className="flex h-7 items-center rounded-pill border border-hairline px-2.5 font-mono text-body-sm text-ink transition-colors hover:border-faint hover:bg-hairline-soft"
		>
			{name}
		</span>
	);
}

/** Why the typed name can't be a workspace, in red under the menu's field. */
function MenuError({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<p role="alert" className="border-b border-hairline px-3 py-2 text-body-sm text-error">
			{text}
		</p>
	);
}

/** One workspace in the menu: checked while chosen. A new name reads "Add workspace "…"" beside a +. */
function MenuWorkspace({ name, isNew }: { name: string; isNew: boolean }) {
	const t = useTranslations("admin.vault.workspaces");
	if (isNew)
		return (
			<Combobox.Item value={name} className={menuItem({ columns: "checkbox" })}>
				<Plus className="size-4 text-mute" aria-hidden />
				<span className="col-span-2 truncate text-start">{t("create", { name })}</span>
			</Combobox.Item>
		);
	return (
		<Combobox.Item value={name} className={menuItem({ columns: "checkbox" })}>
			<span className="flex size-4 items-center justify-center rounded-sm border border-hairline group-data-selected:border-primary group-data-selected:bg-primary">
				<Combobox.ItemIndicator>
					<Check className="size-3 text-on-primary" strokeWidth={3} aria-hidden />
				</Combobox.ItemIndicator>
			</span>
			<span dir="ltr" className="col-span-2 truncate text-start font-mono">
				{name}
			</span>
		</Combobox.Item>
	);
}
