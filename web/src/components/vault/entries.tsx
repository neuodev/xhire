import type { VaultEntry, VaultEnv } from "@xhire/db/schemas";
import { EyeOff } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { AddEntry } from "@/components/vault/add";
import { EditEntry } from "@/components/vault/edit";
import { ImportEntries } from "@/components/vault/importer";
import { KIND_ICONS } from "@/components/vault/kinds";
import { nameOf } from "@/components/vault/people";
import { RemoveEntry } from "@/components/vault/remove";
import type { People } from "@/vault/read";

/**
 * An environment's settings, by name: each one's kind, its value when it is a variable (a
 * secret's never leaves the vault for this page), who changed it last and when, and its note,
 * with the actions on it. The ways to import many from an env file, and to add one, head the list.
 */
export function Entries({
	env,
	entries,
	people,
}: {
	env: VaultEnv;
	entries: VaultEntry[];
	people: People;
}) {
	const t = useTranslations("admin.vault");
	return (
		<Panel title={t("entries")} action={<EntryActions env={env} entries={entries} />}>
			<EntryList entries={entries} people={people} />
		</Panel>
	);
}

/** Importing many settings from an env file, and adding one. */
function EntryActions({ env, entries }: { env: VaultEnv; entries: VaultEntry[] }) {
	return (
		<div className="flex shrink-0 items-center gap-2">
			<ImportEntries env={env} names={entries.map((entry) => entry.name)} />
			<AddEntry env={env} />
		</div>
	);
}

/** DESIGN.md's feature-card with a heading, and an action at the heading's end. */
export function Panel({
	title,
	description,
	action,
	children,
}: {
	title: string;
	description?: string;
	action: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<header className="flex items-start justify-between gap-4">
				<div className="flex min-w-0 flex-col gap-1">
					<h2 className="text-heading-md text-ink">{title}</h2>
					<PanelDescription text={description} />
				</div>
				{action}
			</header>
			{children}
		</section>
	);
}

function PanelDescription({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return <p className="text-body-md text-body">{text}</p>;
}

function EntryList({ entries, people }: { entries: VaultEntry[]; people: People }) {
	const t = useTranslations("admin.vault");
	if (entries.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<ul className="flex flex-col">
			{entries.map((entry) => (
				<EntryRow key={entry.id} entry={entry} people={people} />
			))}
		</ul>
	);
}

function EntryRow({ entry, people }: { entry: VaultEntry; people: People }) {
	return (
		<li className="flex items-center gap-4 border-b border-hairline py-3 last:border-b-0">
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<span className="flex min-w-0 items-center gap-2">
					<code dir="ltr" className="truncate font-mono text-label-sm text-ink">
						{entry.name}
					</code>
					<Kind entry={entry} />
				</span>
				<Value entry={entry} />
				<Changed entry={entry} people={people} />
			</div>
			<div className="flex shrink-0 items-center gap-1">
				<EditEntry entry={entry} />
				<RemoveEntry entry={entry} />
			</div>
		</li>
	);
}

/** Secret or variable, as a small hairline pill with its icon. */
function Kind({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	const Icon = KIND_ICONS[entry.kind];
	return (
		<span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-hairline px-2 text-body-sm text-mute">
			<Icon className="size-3" aria-hidden />
			{t(`kinds.${entry.kind}`)}
		</span>
	);
}

/** A variable's value, as written; a secret only says it is hidden. */
function Value({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	if (entry.value === null)
		return (
			<span className="flex items-center gap-1.5 text-body-sm text-mute">
				<EyeOff className="size-3.5" aria-hidden />
				{t("hidden")}
			</span>
		);
	return (
		<code dir="ltr" className="truncate text-start font-mono text-body-sm text-body">
			{entry.value}
		</code>
	);
}

/** Who changed it last and how long ago, then its note when it has one. */
function Changed({ entry, people }: { entry: VaultEntry; people: People }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ people, userId: entry.updatedBy, unknown: t("someone") });
	return (
		<span className="flex min-w-0 flex-col gap-0.5 text-body-sm text-mute">
			<span className="truncate">
				{t("changed", { who, when: format.relativeTime(entry.updatedAt, now) })}
			</span>
			<Note note={entry.note} />
		</span>
	);
}

function Note({ note }: { note: string | null }) {
	if (note === null) return null;
	return (
		<span dir="auto" className="truncate text-body">
			{note}
		</span>
	);
}
