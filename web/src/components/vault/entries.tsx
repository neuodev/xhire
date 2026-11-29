"use client";

import { route, searchable } from "@xhire/common";
import {
	VAULT_ENVS,
	type VaultEntry,
	type VaultEnv,
	type VaultKind,
	type VaultWorkspace,
} from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { type MouseEvent, type ReactNode, useState, useTransition } from "react";

import {
	ChipLink,
	ListBar,
	ListNone,
	ListRows,
	ListSkeleton,
	ListSummary,
	RowActions,
	RowDate,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { FindField } from "@/components/common/search";
import { Tooltip } from "@/components/common/tooltip";
import { By } from "@/components/vault/by";
import { CopyValue } from "@/components/vault/copy";
import { EditEntry } from "@/components/vault/edit";
import { KIND_ICONS } from "@/components/vault/kinds";
import { nameOf } from "@/components/vault/people";
import { RemoveEntry } from "@/components/vault/remove";
import { type Reveal, RevealButton, useReveal } from "@/components/vault/reveal";
import type { PersonByUser } from "@/vault/read";

/**
 * An environment's settings in /admin/vault, as a Linear list across the page: chips for the
 * environments, with the search at the bar's end; then one dense row per setting, by name. How many
 * the environment holds and in what order is in the navbar (EntriesSummary).
 *
 *   (Production) (Staging) (Local)                                [LIVEKIT_URL      ]
 *   ⚿  ANTHROPIC_API_KEY  engine  ••••a1b2 · The team key                 👁 ⧉ ✎ 🗑  (A)  20 Oct
 *   ◇  APP_URL  https://xhire.net · Web's public address                            (S)  24 Oct
 *
 * The search runs here, over the settings the page already has, so it costs no request and logs
 * no access.
 */
export function EntryList({
	env,
	entries,
	workspaces,
	people,
}: {
	env: VaultEnv;
	entries: VaultEntry[];
	/** Every declared workspace, to pick from when editing one. */
	workspaces: VaultWorkspace[];
	people: PersonByUser;
}) {
	const t = useTranslations("admin.vault");
	const router = useRouter();
	const [query, setQuery] = useState("");

	/**
	 * Picking another environment: its chip is pressed at once, and the page loads it in a
	 * transition, so the navbar, the chips and the search stay as they are while only the list
	 * under them shows its skeleton. A click opening a new tab (⌘, Ctrl, Shift, the middle button)
	 * is left to the browser.
	 */
	const [loading, startLoading] = useTransition();
	const [picked, setPicked] = useState(env);
	function pick(event: MouseEvent<HTMLAnchorElement>, next: VaultEnv) {
		if (opensElsewhere(event)) return;
		event.preventDefault();
		setPicked(next);
		startLoading(() => router.push(addressOf(next)));
	}

	/**
	 * The chip pressed: the one picked while it loads; otherwise the page's, so going back or
	 * forward in the history presses the right one.
	 */
	const pressed = loading ? picked : env;

	/** The settings what was typed finds; every one while nothing is. */
	const shown = entries.filter((entry) => matches(entry, query));

	return (
		<section className="flex flex-col">
			<ListBar>
				{VAULT_ENVS.map((each) => (
					<ChipLink
						key={each}
						href={addressOf(each)}
						label={t(`envs.${each}`)}
						active={each === pressed}
						track="vault-env"
						onClick={(event) => pick(event, each)}
					/>
				))}
				<Search query={query} onQuery={setQuery} />
			</ListBar>
			<Body loading={loading}>
				<Rows entries={entries} shown={shown} workspaces={workspaces} people={people} />
			</Body>
		</section>
	);
}

/**
 * How many settings the environment holds and in what order, for the navbar: every one of them, as
 * the search that narrows the list runs in the list, under it.
 */
export function EntriesSummary({ env, count }: { env: VaultEnv; count: number }) {
	const t = useTranslations("admin.vault");
	return (
		<ListSummary count={t("count", { count })} detail={t("order", { env: t(`envs.${env}`) })} />
	);
}

/** Placeholder rows' keys while another environment loads. */
const LOADING_ROWS = ["one", "two", "three", "four", "five", "six"];

/** The list under the bar: its skeleton while another environment loads, else the list itself. */
function Body({ loading, children }: { loading: boolean; children: ReactNode }) {
	const t = useTranslations("admin.vault");
	if (loading) return <ListSkeleton header={false} rows={LOADING_ROWS} label={t("loading")} />;
	return children;
}

/** The vault's page for the environment: /admin/vault?env=staging. */
function addressOf(env: VaultEnv): string {
	return route("adminVault", {}, { query: { env } });
}

/** Whether a click opens its link elsewhere (a new tab or window), which the browser does itself. */
function opensElsewhere(event: MouseEvent<HTMLAnchorElement>): boolean {
	return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}

/**
 * The search, at the end of the bar of chips, on their line, once ⌘F asks for it (FindField), run
 * as it is typed.
 */
function Search({ query, onQuery }: { query: string; onQuery(query: string): void }) {
	const t = useTranslations("admin.vault.search");
	return (
		<FindField label={t("label")} placeholder={t("placeholder")} value={query} onValue={onQuery} />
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

/**
 * The rows of the settings the search finds; while the environment has none, that it is empty,
 * and when the search finds none, that nothing matches.
 */
function Rows({
	entries,
	shown,
	workspaces,
	people,
}: {
	entries: VaultEntry[];
	shown: VaultEntry[];
	workspaces: VaultWorkspace[];
	people: PersonByUser;
}) {
	const t = useTranslations("admin.vault");
	if (entries.length === 0) return <ListNone text={t("empty")} />;
	if (shown.length === 0) return <ListNone text={t("search.none")} />;
	return (
		<ListRows>
			{shown.map((entry) => (
				<EntryRow
					key={`${entry.id}-${entry.updatedAt}`}
					entry={entry}
					workspaces={workspaces}
					people={people}
				/>
			))}
		</ListRows>
	);
}

/**
 * A setting as one dense line, as xsocial lists its leads: its kind; its name and the workspaces
 * it is for, then its value and note in grey, running on until cut; on hover, the ways to reveal
 * a secret's value, copy a value shown, edit it and remove it; who changed it last; and the day
 * they did. Its key carries when it was last changed (Rows), so a value revealed before an edit
 * is hidden again rather than shown stale.
 */
function EntryRow({
	entry,
	workspaces,
	people,
}: {
	entry: VaultEntry;
	workspaces: VaultWorkspace[];
	people: PersonByUser;
}) {
	const reveal = useReveal(entry);
	return (
		<li className={rowVariants()}>
			<KindIcon kind={entry.kind} />
			<RowText name={<Name entry={entry} />}>
				<Value entry={entry} reveal={reveal} />
				<Note note={entry.note} />
			</RowText>
			<RowActions>
				<RevealButton entry={entry} reveal={reveal} />
				<Copy entry={entry} revealed={reveal.value} />
				<EditEntry entry={entry} workspaces={workspaces} />
				<RemoveEntry entry={entry} />
			</RowActions>
			<Changed entry={entry} people={people} />
			<RowDate at={entry.updatedAt} />
		</li>
	);
}

/**
 * The setting's name, in mono, cut past 40% of the row (whole on hover), then the workspaces it
 * is for as small tags.
 */
function Name({ entry }: { entry: VaultEntry }) {
	return (
		<span className="flex max-w-[45%] shrink-0 items-center gap-2">
			<Tooltip content={entry.name}>
				<code dir="ltr" className="truncate font-mono text-body-md text-ink">
					{entry.name}
				</code>
			</Tooltip>
			<EntryWorkspaces names={entry.workspaces} />
		</span>
	);
}

/**
 * The way to copy the value the row shows, among its actions: a variable's, or a secret's once
 * revealed; none for a secret still hidden, or an empty value.
 */
function Copy({ entry, revealed }: { entry: VaultEntry; revealed: string | null }) {
	const value = shownValue({ entry, revealed });
	if (value === null || value === "") return null;
	return <CopyValue name={entry.name} value={value} />;
}

/**
 * The value the row shows: a secret's once revealed, else a variable's; null for a secret still
 * hidden.
 *   variable "temporal" → "temporal";  secret, revealed "dop_v1_…" → "dop_v1_…";  secret → null
 */
function shownValue({
	entry,
	revealed,
}: {
	entry: VaultEntry;
	revealed: string | null;
}): string | null {
	if (revealed !== null) return revealed;
	return entry.value;
}

/** Secret or variable, as its icon: named in a tooltip, and for screen readers. */
function KindIcon({ kind }: { kind: VaultKind }) {
	const t = useTranslations("admin.vault");
	const Icon = KIND_ICONS[kind];
	const label = t(`kinds.${kind}`);
	return (
		<Tooltip content={label}>
			<span className="flex shrink-0 text-mute">
				<Icon className="size-4" aria-hidden />
				<span className="sr-only">{label}</span>
			</span>
		</Tooltip>
	);
}

/** The workspaces a setting is for, each a small hairline tag; nothing for every workspace. */
function EntryWorkspaces({ names }: { names: string[] }) {
	if (names.length === 0) return null;
	return (
		<span className="flex shrink-0 gap-1">
			{names.map((name) => (
				<WorkspaceTag key={name} name={name} />
			))}
		</span>
	);
}

function WorkspaceTag({ name }: { name: string }) {
	return (
		<span className="rounded-sm border border-hairline px-1.5 font-mono text-body-sm text-mute">
			{name}
		</span>
	);
}

/** What the setting is for, after its value and a dot; nothing without a note. */
function Note({ note }: { note: string | null }) {
	if (note === null) return null;
	return (
		<>
			{" · "}
			<bdi>{note}</bdi>
		</>
	);
}

/**
 * The value the row shows (shownValue), in mono, or that it is empty; that revealing a secret
 * failed; else a secret's last characters (••••a1b2), or, when it is too short to give any away
 * (an empty one too), that it is hidden.
 */
function Value({ entry, reveal }: { entry: VaultEntry; reveal: Reveal }) {
	const t = useTranslations("admin.vault");
	const value = shownValue({ entry, revealed: reveal.value });
	if (value === "") return t("emptyValue");
	if (value !== null) return <Mono text={value} />;
	if (reveal.failed) return <span className="text-error">{t("revealFailed")}</span>;
	if (entry.hint !== null) return <Mono text={`••••${entry.hint}`} />;
	return t("hidden");
}

/** Text from an env file, in mono, left to right whatever the page's direction. */
function Mono({ text }: { text: string }) {
	return (
		<bdi dir="ltr" className="font-mono">
			{text}
		</bdi>
	);
}

/** Who changed it last, as their avatar; who and how long ago on hover. */
function Changed({ entry, people }: { entry: VaultEntry; people: PersonByUser }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ people, userId: entry.updatedBy, unknown: t("someone") });
	const label = t("changedBy", { who, when: format.relativeTime(entry.updatedAt, now) });
	return <By people={people} userId={entry.updatedBy} label={label} />;
}
