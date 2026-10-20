"use client";

import { searchable } from "@xhire/common";
import type { VaultEntry, VaultKind, VaultWorkspace } from "@xhire/db/schemas";
import { EyeOff } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useState } from "react";

import { Input } from "@/components/common/input";
import { Tooltip } from "@/components/common/tooltip";
import { CopyValue } from "@/components/vault/copy";
import { EditEntry } from "@/components/vault/edit";
import { KIND_ICONS } from "@/components/vault/kinds";
import { nameOf } from "@/components/vault/people";
import { RemoveEntry } from "@/components/vault/remove";
import type { People } from "@/vault/read";

/**
 * An environment's settings, searchable as they are typed into the field above them: the search
 * runs here, over the settings the page already has, so it costs no request and logs no access.
 */
export function EntryTable({
	entries,
	workspaces,
	people,
}: {
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
	people: People;
}) {
	const t = useTranslations("admin.vault");
	const [query, setQuery] = useState("");
	if (entries.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	return (
		<div className="flex flex-col gap-3">
			<Input
				type="search"
				value={query}
				onChange={(event) => setQuery(event.target.value)}
				aria-label={t("search.label")}
				placeholder={t("search.placeholder")}
				className="sm:w-64"
			/>
			<Matches
				entries={entries.filter((entry) => matches(entry, query))}
				workspaces={workspaces}
				people={people}
			/>
		</div>
	);
}

/**
 * Whether a setting matches what was typed, in its name, its workspaces or its note, ignoring case
 * and punctuation (searchable): "stream sec" and "stream_secret" both find STREAM_SECRET, "web"
 * finds every setting for web. Nothing typed matches every setting. A value is never searched: a
 * secret's must not be guessable by what finds it.
 */
function matches(entry: VaultEntry, query: string): boolean {
	const text = searchable(query);
	if (text === "") return true;
	return [entry.name, ...entry.workspaces, entry.note]
		.filter((field) => field !== null)
		.some((field) => searchable(field).includes(text));
}

/** The settings that matched; when none did, that the search found nothing. */
function Matches({
	entries,
	workspaces,
	people,
}: {
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
	people: People;
}) {
	const t = useTranslations("admin.vault");
	if (entries.length === 0) return <p className="text-body-md text-body">{t("search.none")}</p>;
	return <Table entries={entries} workspaces={workspaces} people={people} />;
}

/**
 * The settings as a table: name, value, changed, then the actions. Fixed columns, so a long name
 * or value is cut with an ellipsis (whole on hover) instead of pushing the others aside; who
 * changed it hides on a narrow screen.
 */
function Table({
	entries,
	workspaces,
	people,
}: {
	entries: VaultEntry[];
	workspaces: VaultWorkspace[];
	people: People;
}) {
	const t = useTranslations("admin.vault");
	return (
		<table className="w-full table-fixed text-start text-body-md">
			<thead className="border-b border-hairline text-body-sm text-mute">
				<tr>
					<th className="w-[38%] pb-2 pe-4 text-start font-medium">{t("columns.name")}</th>
					<th className="pb-2 pe-4 text-start font-medium">{t("columns.value")}</th>
					<th className="hidden w-40 pb-2 pe-4 text-start font-medium md:table-cell">
						{t("columns.changed")}
					</th>
					<th className="w-20 pb-2">
						<span className="sr-only">{t("columns.actions")}</span>
					</th>
				</tr>
			</thead>
			<tbody>
				{entries.map((entry) => (
					<EntryRow key={entry.id} entry={entry} workspaces={workspaces} people={people} />
				))}
			</tbody>
		</table>
	);
}

function EntryRow({
	entry,
	workspaces,
	people,
}: {
	entry: VaultEntry;
	workspaces: VaultWorkspace[];
	people: People;
}) {
	return (
		<tr className="border-b border-hairline last:border-b-0">
			<td className="py-2.5 pe-4">
				<Name entry={entry} />
			</td>
			<td className="py-2.5 pe-4">
				<Value entry={entry} />
			</td>
			<td className="hidden py-2.5 pe-4 md:table-cell">
				<Changed entry={entry} people={people} />
			</td>
			<td className="py-2.5">
				<div className="flex justify-end gap-1">
					<EditEntry entry={entry} workspaces={workspaces} />
					<RemoveEntry entry={entry} />
				</div>
			</td>
		</tr>
	);
}

/**
 * The name, after its kind's icon; under it, lined up with the name, the workspaces it is for and
 * its note. The name has its line to itself, so however many workspaces a setting is for, they
 * wrap below it instead of squeezing it out of sight. A name cut short shows whole in a tooltip.
 */
function Name({ entry }: { entry: VaultEntry }) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<span className="flex min-w-0 items-center gap-2">
				<KindIcon kind={entry.kind} />
				<Tooltip content={entry.name}>
					<code dir="ltr" className="truncate font-mono text-label-sm text-ink">
						{entry.name}
					</code>
				</Tooltip>
			</span>
			<EntryWorkspaces names={entry.workspaces} />
			<Note note={entry.note} />
		</div>
	);
}

/** Secret or variable, as its icon: named in a tooltip, and for screen readers. */
function KindIcon({ kind }: { kind: VaultKind }) {
	const t = useTranslations("admin.vault");
	const Icon = KIND_ICONS[kind];
	const label = t(`kinds.${kind}`);
	return (
		<Tooltip content={label}>
			<span className="flex shrink-0 text-mute">
				<Icon className="size-3.5" aria-hidden />
				<span className="sr-only">{label}</span>
			</span>
		</Tooltip>
	);
}

/** The workspaces a setting is for, each a small hairline pill; nothing for every workspace. */
function EntryWorkspaces({ names }: { names: string[] }) {
	if (names.length === 0) return null;
	return (
		<span className="flex flex-wrap gap-1 ps-5.5">
			{names.map((name) => (
				<WorkspaceTag key={name} name={name} />
			))}
		</span>
	);
}

function WorkspaceTag({ name }: { name: string }) {
	return (
		<span className="rounded-full border border-hairline px-1.5 font-mono text-body-sm text-mute">
			{name}
		</span>
	);
}

function Note({ note }: { note: string | null }) {
	if (note === null) return null;
	return (
		<Tooltip content={note}>
			<span dir="auto" className="truncate ps-5.5 text-body-sm text-mute">
				{note}
			</span>
		</Tooltip>
	);
}

/**
 * A variable's value, with the way to copy it, or that it is empty; a secret's last characters
 * (••••a1b2), or, when it is too short to give any away (an empty one too), that it is hidden.
 */
function Value({ entry }: { entry: VaultEntry }) {
	const t = useTranslations("admin.vault");
	if (entry.value === "") return <span className="text-body-sm text-mute">{t("emptyValue")}</span>;
	if (entry.value !== null)
		return (
			<span className="flex min-w-0 items-center gap-1">
				<Tooltip content={entry.value}>
					<code dir="ltr" className="truncate text-start font-mono text-body-sm text-body">
						{entry.value}
					</code>
				</Tooltip>
				<CopyValue name={entry.name} value={entry.value} />
			</span>
		);
	if (entry.hint !== null)
		return (
			<Tooltip content={t("hintTitle")}>
				<code dir="ltr" className="font-mono text-body-sm text-mute">
					••••{entry.hint}
				</code>
			</Tooltip>
		);
	return (
		<span className="flex items-center gap-1.5 text-body-sm text-mute">
			<EyeOff className="size-3.5" aria-hidden />
			{t("hidden")}
		</span>
	);
}

/** Who changed it last, and under it how long ago. */
function Changed({ entry, people }: { entry: VaultEntry; people: People }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ people, userId: entry.updatedBy, unknown: t("someone") });
	return (
		<span className="flex min-w-0 flex-col gap-0.5 text-body-sm">
			<span dir="auto" className="truncate text-body">
				{who}
			</span>
			<span className="truncate text-mute">{format.relativeTime(entry.updatedAt, now)}</span>
		</span>
	);
}
