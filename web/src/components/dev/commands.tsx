"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import type { BaseUIEvent } from "@base-ui/react/types";
import { useAuth } from "@clerk/nextjs";
import { Check, ChevronRight, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	createContext,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
	type RefObject,
	use,
	useEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";

import { browserStorage } from "@/browser/storage";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
import { Key } from "@/components/common/kbd";
import { menuItem, menuList } from "@/components/common/select";
import { Spinner } from "@/components/common/spinner";
import { isDev } from "@/env";
import { useDirection } from "@/hooks/direction";
import { useLatest } from "@/hooks/latest";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";
import { type Account, listAccounts, signInUrl } from "@/server/accounts";
import { setTheme } from "@/theme/actions";
import { themes } from "@/theme/config";

/**
 * A development-only command palette, like Zed's: ⌘K (Ctrl+K elsewhere) lists the commands the
 * mounted components registered with useCommand, filtered as you type. Each command exists
 * only while the component that registered it is on screen, so the list fits the page. The
 * palette's own commands (theme, language, sign out, and sign in as each of the development
 * instance's accounts) are there on every page.
 *
 * A dangerous command, one that deletes what cannot be got back (rewinding an application),
 * asks first in a dialog of its own once the palette closes; choosing it with Shift held runs it
 * at once.
 *
 * A command with choices runs like any other when chosen, by Enter or a click on its row; only the
 * arrow key the page reads towards, or its chevron, opens its panel in the palette's place, to set
 * them first and apply them together (ChoicesPanel): a model's voice and thinking.
 *
 * Space, with nothing typed, stars the highlighted command, or unstars it: starred commands are
 * listed first, under their own heading, in this browser across reloads (useStarred). With
 * something typed, Space is the search's, as labels have spaces.
 */

/** A line of the palette, wherever it is listed. */
export type Line = {
	id: string;
	label: string;
	/** What the palette shows after the label, quieter, and finds the line by too. */
	hint?: string;
};

/** What a line of the palette's own list does. */
export type Action = Line & {
	/** Whether it deletes what cannot be got back, so the palette asks before running it. */
	dangerous?: boolean;
	/** What its arrow key or chevron opens, to set rather than take what `run` does. */
	choices?: Choices;
	run(): void | Promise<void>;
};

/** One thing a panel sets: its name, what it may be, and the id of what it is so far. */
export type Choice = { title: string; items: readonly Line[]; picked: string };

/** What a panel has marked: the id of a line of each of its choices. */
export type Marked = { list: string; row: string | null };

/**
 * What a command's panel sets, and what applying it does:
 *   list  many lines, searched, scrolling, one marked with Space: a model's 30 voices
 *   row   a few values, always in sight, stepped through with Tab: its thinking; null for no such
 *         choice, which then shows no such row
 */
export type Choices = { list: Choice; row: Choice | null; apply(marked: Marked): void };

/**
 * The sections of the palette, in the order it lists them, each named in `commands.sections`. A
 * section shows only while a command on screen is in it.
 */
export const COMMAND_SECTIONS = [
	"interview",
	"inspect",
	"move",
	"fill",
	"preferences",
	"account",
] as const;

/** A section of the palette. */
export type CommandSection = (typeof COMMAND_SECTIONS)[number];

/** A command of the palette's own list: what it does, and the section it is listed under. */
export type Command = Action & { section: CommandSection };

/** A heading in the list, and the commands under it, as Base UI's list groups them. */
type CommandGroup = { id: string; title: string; items: readonly Action[] };

/** Where a mounted component adds its command; what `register` returns takes it away again. */
type Registry = { register(command: Command): () => void };

/** The palette's registry; null outside development, where there is no palette. */
const CommandsContext = createContext<Registry | null>(null);

/** The palette around the page in development; only the page anywhere else. */
export function Commands({ children }: { children: ReactNode }) {
	if (!isDev()) return children;
	return <Palette>{children}</Palette>;
}

/**
 * Registers a command for as long as the calling component is mounted. Does nothing outside
 * development, where there is no palette.
 */
export function useCommand(command: Command): void {
	const registry = use(CommandsContext);
	// The latest run, so a command sees the component's current state without re-registering.
	const latest = useLatest(command.run);
	const latestChoices = useLatest(command.choices);

	const { id, label, dangerous, section } = command;
	/** What the choices look like, so a change registers them again, and a re-render does not. */
	const shown = shownChoices(command.choices);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `shown` stands for the choices, whose latest apply they read.
	useEffect(() => {
		if (registry === null) return;
		return registry.register({
			id,
			label,
			dangerous,
			section,
			choices: withLatestApply(latestChoices.current, latestChoices),
			run: () => latest.current(),
		});
	}, [registry, id, label, dangerous, section, shown]);
}

/**
 * What a command's choices look like, as a string a re-render leaves the same:
 *   Voice: puck, kore; picked puck → "Voice|puck|puck puck\nkore kore"
 */
function shownChoices(choices: Choices | undefined): string | undefined {
	if (choices === undefined) return undefined;
	return [choices.list, choices.row].flatMap(shownChoice).join("\n");
}

/** One choice of a panel as shownChoices reads it; nothing for a row it does not have. */
function shownChoice(choice: Choice | null): string[] {
	if (choice === null) return [];
	const lines = choice.items.map((line) => `${line.id} ${line.label} ${line.hint}`);
	return [choice.title, choice.picked, ...lines];
}

/** The page with the palette over it, opened and closed by ⌘K, and the commands it lists. */
function Palette({ children }: { children: ReactNode }) {
	const t = useTranslations("commands");
	const sections = useTranslations("commands.sections");
	const sectionTitle = (section: CommandSection | "starred") => sections(section);
	const stars = useStarred();
	const [open, setOpen] = useState(false);
	const [commands, setCommands] = useState<Command[]>([]);
	const globals = useGlobalCommands();
	const accounts = useAccountCommands(open);
	const [registry] = useState<Registry>(() => ({
		register(command) {
			setCommands((current) => [...current.filter(({ id }) => id !== command.id), command]);
			return () => setCommands((current) => current.filter(({ id }) => id !== command.id));
		},
	}));

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
			event.preventDefault();
			setOpen((current) => !current);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const { running, track } = useRunning();
	const shift = useShiftHeld();
	const [confirming, setConfirming] = useState<Action | null>(null);
	/** The command whose panel the palette shows; null for the palette's own list. */
	const [opened, setOpened] = useState<Action | null>(null);
	/** The command last opened, whose row takes the highlight on the way back to the list. */
	const [cameFrom, setCameFrom] = useState<string | null>(null);
	useEffect(() => {
		if (open) return;
		setOpened(null);
		setCameFrom(null);
	}, [open]);

	/** Closes the palette and runs the chosen command, or asks first for a dangerous one without Shift. */
	function choose(command: Action) {
		setOpen(false);
		if (command.dangerous === true && !shift.current) return setConfirming(command);
		run(command);
	}

	/** Shows the command's panel in the palette's place. */
	function openChoices(command: Action) {
		setCameFrom(command.id);
		setOpened(command);
	}

	/** Closes the palette and applies what the command's panel has marked. */
	function applyChoices(command: Action, marked: Marked) {
		setOpen(false);
		run({ ...command, run: () => command.choices?.apply(marked) });
	}

	/**
	 * Runs the command, showing it as running until it is done. One that fails is logged, and told in
	 * a toast: the command it was as its title, and why as its body, as the error says it.
	 *   "Rewind the application…" throws "No planned interview…"
	 *   → toast "“Rewind the application…” failed", body "No planned interview…"
	 */
	function run(command: Action) {
		setConfirming(null);
		const done = track(command);
		Promise.resolve(command.run())
			.catch((error: unknown) => {
				console.error(`the command "${command.id}" failed`, error);
				toast.error(t("failed", { label: command.label }), { description: readReason(error) });
			})
			.finally(done);
	}

	return (
		<CommandsContext value={registry}>
			{children}
			<Running runs={running} />
			<Confirm command={confirming} onRun={run} onCancel={() => setConfirming(null)} />
			<Dialog.Root
				open={open}
				onOpenChange={(next, details) => {
					// Escape leaves a panel first, marking nothing, and only then the palette.
					if (details.reason === "escape-key" && opened !== null) return setOpened(null);
					setOpen(next);
				}}
			>
				<Dialog.Portal>
					<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
					<Dialog.Popup className="fixed inset-x-0 top-[15vh] z-50 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-body-md text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none">
						<Title />
						<PaletteBody
							opened={opened}
							groups={listedGroups({
								every: [...commands, ...globals, ...accounts],
								starred: stars.starred,
								titleOf: sectionTitle,
							})}
							startAt={cameFrom}
							onBack={() => setOpened(null)}
							onStar={(command) => stars.toggle(command.id)}
							onRun={choose}
							onChoices={openChoices}
							onApply={applyChoices}
						/>
					</Dialog.Popup>
				</Dialog.Portal>
			</Dialog.Root>
		</CommandsContext>
	);
}

/**
 * The commands starred in this browser, by id, and how to star or unstar one. They are read once
 * the palette mounts, as the server has no browser storage to render them from.
 */
function useStarred(): { starred: ReadonlySet<string>; toggle(id: string): void } {
	const [starred, setStarred] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => setStarred(new Set(browserStorage.starred.read())), []);

	/** Stars the command, or unstars a starred one, and keeps the stars for the next visit. */
	function toggle(id: string) {
		const next = new Set(starred);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setStarred(next);
		browserStorage.starred.write([...next]);
	}
	return { starred, toggle };
}

/**
 * Why a command failed, as its error says it; null for a throw that is no Error, which says nothing:
 *   new Error("No planned interview") → "No planned interview";  "oops" → null
 */
function readReason(error: unknown): string | null {
	if (error instanceof Error) return error.message;
	return null;
}

/**
 * The commands of every page. Theme and language call the settings page's server actions,
 * which set their cookie and re-render the page already switched; sign out shows only when
 * someone is signed in.
 */
function useGlobalCommands(): Command[] {
	const t = useTranslations();
	const { isSignedIn, signOut } = useAuth();

	const preferences: Command[] = [
		...themes.map(
			(theme): Command => ({
				id: `theme-${theme}`,
				section: "preferences",
				label: t("commands.theme", { theme: t(`settings.themes.${theme}`) }),
				run: () => setTheme(theme),
			}),
		),
		...locales.map(
			(locale): Command => ({
				id: `language-${locale}`,
				section: "preferences",
				label: t("commands.language", { language: t(`settings.locales.${locale}`) }),
				run: () => setLocale(locale),
			}),
		),
	];
	if (!isSignedIn) return preferences;
	return [
		...preferences,
		{ id: "sign-out", section: "account", label: t("commands.signOut"), run: () => signOut() },
	];
}

/**
 * "Sign in as …" for each account of Clerk's development instance (see server/accounts.ts),
 * a recruiter and a candidate say: signs out of the current one and into the chosen one, with
 * no email or code to type. The list is fetched each time the palette opens, so an account
 * made since shows up, and the one signed in now drops out. The palette lists these last, so
 * however many accounts there are, the page's commands and the preferences stay on top.
 */
function useAccountCommands(open: boolean): Command[] {
	const t = useTranslations("commands");
	const { isSignedIn, signOut } = useAuth();
	const [accounts, setAccounts] = useState<Account[]>([]);

	useEffect(() => {
		if (!open) return;
		listAccounts().then(setAccounts, (error: unknown) => {
			console.error("could not list the accounts", error);
		});
	}, [open]);

	async function switchTo(account: Account) {
		const url = await signInUrl(account.id);
		if (isSignedIn) return signOut({ redirectUrl: url });
		window.location.assign(url);
	}

	/**
	 * By name and email, or by email alone for an account without a name:
	 *   Sign in as Sara Ali (sara@example.com)
	 *   Sign in as mona@example.com
	 */
	function label({ name, email }: Account): string {
		if (name === null) return t("signInAs", { email });
		return t("signInAsNamed", { name, email });
	}

	return accounts.map(
		(account): Command => ({
			id: `sign-in-${account.id}`,
			section: "account",
			label: label(account),
			...organizationsHint(account),
			run: () => switchTo(account),
		}),
	);
}

/**
 * The account's organizations as its command's hint, so the palette shows whose company each
 * recruiter is in, and typing a company's name finds them; none for an account in none:
 *   ["Nile Labs"]            → { hint: "Nile Labs" }
 *   ["Nile Labs", "Acme"]    → { hint: "Nile Labs, Acme" }
 *   []                       → {}
 */
function organizationsHint({ organizations }: Account): { hint?: string } {
	if (organizations.length === 0) return {};
	return { hint: organizations.join(", ") };
}

/**
 * Whether Shift is held, as a ref the palette reads when a command is chosen: by a click, or by
 * Enter on the highlighted row, whose click the palette's list makes itself, without the key.
 * Losing the window's focus lets it go, so a Shift released elsewhere is not held forever.
 */
function useShiftHeld() {
	const held = useRef(false);
	useEffect(() => {
		const press = (event: KeyboardEvent) => {
			held.current = event.shiftKey;
		};
		const release = () => {
			held.current = false;
		};
		// Captured, before the palette's input sees the key, so nothing it stops is missed.
		window.addEventListener("keydown", press, true);
		window.addEventListener("keyup", press, true);
		window.addEventListener("blur", release);
		return () => {
			window.removeEventListener("keydown", press, true);
			window.removeEventListener("keyup", press, true);
			window.removeEventListener("blur", release);
		};
	}, []);
	return held;
}

/**
 * The question a dangerous command asks before it runs: its name, that it cannot be undone, and
 * how to skip the question next time. Run is the danger button; Escape, a click outside or Cancel
 * runs nothing.
 */
function Confirm({
	command,
	onRun,
	onCancel,
}: {
	command: Action | null;
	onRun(command: Action): void;
	onCancel(): void;
}) {
	const t = useTranslations("commands.confirm");
	return (
		<AlertDialog.Root open={command !== null} onOpenChange={(open) => open || onCancel()}>
			<AlertDialog.Portal>
				<AlertDialog.Backdrop className={dialogBackdrop} />
				<AlertDialog.Popup className={dialogPopup}>
					<AlertDialog.Title className="text-heading-md text-ink">
						<ConfirmTitle command={command} />
					</AlertDialog.Title>
					<AlertDialog.Description className="-mt-2 text-body-md text-body">
						{t("description")}
					</AlertDialog.Description>
					<div className="flex justify-end gap-2">
						<AlertDialog.Close render={<Button variant="ghost" track="cancel-command" />}>
							{t("cancel")}
						</AlertDialog.Close>
						<RunButton command={command} onRun={onRun} />
					</div>
				</AlertDialog.Popup>
			</AlertDialog.Portal>
		</AlertDialog.Root>
	);
}

/** "Run “Rewind the application”?"; nothing while no command is asking. */
function ConfirmTitle({ command }: { command: Action | null }) {
	const t = useTranslations("commands.confirm");
	if (command === null) return null;
	return t("title", { label: command.label });
}

/** The dialog's button that runs the command; nothing while no command is asking. */
function RunButton({ command, onRun }: { command: Action | null; onRun(command: Action): void }) {
	const t = useTranslations("commands.confirm");
	if (command === null) return null;
	return (
		<Button variant="danger" track="confirm-command" onClick={() => onRun(command)}>
			{t("run")}
		</Button>
	);
}

/** One run of a command, numbered, so the same command run twice shows twice. */
type Run = { key: number; label: string };

/** The commands still running, and track(), which adds one and returns what removes it. */
function useRunning(): { running: Run[]; track(command: Action): () => void } {
	const [running, setRunning] = useState<Run[]>([]);
	const count = useRef(0);

	function track(command: Action): () => void {
		count.current += 1;
		const key = count.current;
		setRunning((current) => [...current, { key, label: command.label }]);
		return () => setRunning((current) => current.filter((run) => run.key !== key));
	}

	return { running, track };
}

/**
 * The commands still running, at the foot of the screen above the agent's bar: the palette closes
 * as a command starts, and some take a while (filling a job looks up each of its skills).
 */
function Running({ runs }: { runs: Run[] }) {
	if (runs.length === 0) return null;
	return (
		<div
			role="status"
			className="pointer-events-none fixed inset-x-0 bottom-14 z-50 mx-auto flex w-fit max-w-lg flex-col gap-1"
		>
			{runs.map((run) => (
				<RunningCommand key={run.key} label={run.label} />
			))}
		</div>
	);
}

/** One command still running: a spinner, and its name. */
function RunningCommand({ label }: { label: string }) {
	return (
		<div className="flex items-center gap-2 rounded-md border border-hairline bg-canvas-elevated px-3 py-2 text-body-sm text-ink shadow-float">
			<Spinner className="size-4 shrink-0 text-mute" />
			<span dir="auto" className="truncate">
				{label}
			</span>
		</div>
	);
}

/** The palette's name, for screen readers alone. */
function Title() {
	const t = useTranslations("commands");
	return <Dialog.Title className="sr-only">{t("title")}</Dialog.Title>;
}

/** What the palette shows: the opened command's panel, or else its own list. */
function PaletteBody({
	opened,
	groups,
	startAt,
	onBack,
	onStar,
	onRun,
	onChoices,
	onApply,
}: {
	opened: Action | null;
	groups: readonly CommandGroup[];
	startAt: string | null;
	onBack(): void;
	onStar(command: Action): void;
	onRun(command: Action): void;
	onChoices(command: Action): void;
	onApply(command: Action, marked: Marked): void;
}) {
	if (opened?.choices !== undefined)
		return (
			<ChoicesPanel
				title={opened.label}
				choices={opened.choices}
				onBack={onBack}
				onApply={(marked) => onApply(opened, marked)}
			/>
		);
	return (
		<CommandList
			groups={groups}
			startAt={startAt}
			onStar={onStar}
			onRun={onRun}
			onChoices={onChoices}
		/>
	);
}

/**
 * What the palette lists: the starred commands first, under their own heading, then every other
 * command under its section, the sections in COMMAND_SECTIONS' order, none for a section with no
 * command:
 *   recorder (interview), inspector (inspect), nothing starred → Interview: recorder; Inspect: inspector
 *   the same, inspector starred                                → Starred: inspector; Interview: recorder
 */
function listedGroups({
	every,
	starred,
	titleOf,
}: {
	every: readonly Command[];
	starred: ReadonlySet<string>;
	titleOf: (section: CommandSection | "starred") => string;
}): readonly CommandGroup[] {
	const first = {
		id: "starred",
		title: titleOf("starred"),
		items: every.filter(({ id }) => starred.has(id)),
	};
	const rest = every.filter(({ id }) => !starred.has(id));
	const sections = COMMAND_SECTIONS.map((section) => ({
		id: section,
		title: titleOf(section),
		items: rest.filter((command) => command.section === section),
	}));
	return [first, ...sections].filter(({ items }) => items.length > 0);
}

/** A heading, and the commands under it. */
function CommandGroupRows({
	group,
	onRun,
	onChoices,
}: {
	group: CommandGroup;
	onRun(command: Action): void;
	onChoices(command: Action): void;
}) {
	return (
		<Autocomplete.Group items={group.items}>
			<Autocomplete.GroupLabel className="flex h-7 items-center px-2 text-body-sm text-mute">
				{group.title}
			</Autocomplete.GroupLabel>
			<Autocomplete.Collection>
				{(command: Action) => (
					<CommandItem key={command.id} command={command} onRun={onRun} onChoices={onChoices} />
				)}
			</Autocomplete.Collection>
		</Autocomplete.Group>
	);
}

/**
 * Focus for the search as it mounts: the dialog gives it focus only as it opens, and opening a
 * command's panel draws a new search, whose keys would otherwise go nowhere.
 */
function focusOnMount(input: HTMLInputElement | null) {
	input?.focus();
}

/**
 * Moves the highlight to a row as a list first draws: going back lands on the command it left, and a
 * panel opens on what is marked. Base UI's list offers no way to set it, and always starts on its
 * first row, so this does what hovering does: a row takes the highlight on a mouse move, marked as
 * moved so Safari's check for a pointer standing still lets it through. It waits a frame for the
 * list's own first highlight.
 */
function useStartAt(id: string | null): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: only as the list first draws: each level mounts anew.
	useEffect(() => {
		if (id === null) return;
		return highlightRow(id);
	}, []);
}

/**
 * Gives the row of the command with this id the highlight on the next frame, once the list has
 * drawn it where it now is, and scrolls it into sight; returns how to call it off.
 */
function highlightRow(id: string): () => void {
	const frame = requestAnimationFrame(() => {
		const row = document.querySelector(`[data-command="${CSS.escape(id)}"]`);
		row?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX: 1 }));
		row?.scrollIntoView({ block: "nearest" });
	});
	return () => cancelAnimationFrame(frame);
}

/** Choices whose apply is always their latest, as the panel keeps the ones first registered. */
function withLatestApply(
	choices: Choices | undefined,
	latest: RefObject<Choices | undefined>,
): Choices | undefined {
	if (choices === undefined) return undefined;
	return { ...choices, apply: (marked) => latest.current?.apply(marked) };
}

/** The arrow keys that open a command's panel and go back, by the way the page reads. */
const ARROWS = {
	rtl: { into: "ArrowLeft", back: "ArrowRight" },
	ltr: { into: "ArrowRight", back: "ArrowLeft" },
} as const;

/** The palette's own list, under its search. */
function CommandList({
	groups,
	startAt,
	onStar,
	onRun,
	onChoices,
}: {
	groups: readonly CommandGroup[];
	/** The id of the command to highlight at first, rather than the list's first. */
	startAt: string | null;
	onStar(command: Action): void;
	onRun(command: Action): void;
	onChoices(command: Action): void;
}) {
	const t = useTranslations("commands");
	const reading = useDirection();
	const highlighted = useRef<Action | undefined>(undefined);
	useStartAt(startAt);

	/** The keys the list reads with nothing typed; with something typed, they are the search's. */
	function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
		if (event.currentTarget.value !== "") return;
		if (event.key === " ") return star(event);
		if (event.key === ARROWS[reading].into) return openPanel(event);
	}

	/**
	 * Space stars the highlighted command, or unstars it, and the highlight goes with it to where it
	 * is now listed: under Starred at the top, or back under its section.
	 */
	function star(event: ReactKeyboardEvent<HTMLInputElement>) {
		event.preventDefault();
		const command = highlighted.current;
		if (command === undefined) return;
		onStar(command);
		highlightRow(command.id);
	}

	/**
	 * The arrow the page reads towards opens the highlighted command's panel, when it has one.
	 *   Arabic: ← opens it;  English: → opens it
	 */
	function openPanel(event: ReactKeyboardEvent<HTMLInputElement>) {
		if (highlighted.current?.choices === undefined) return;
		event.preventDefault();
		onChoices(highlighted.current);
	}
	return (
		<Autocomplete.Root
			items={groups}
			itemToStringValue={searchText}
			inline
			open
			autoHighlight="always"
			onItemHighlighted={(command) => {
				highlighted.current = command;
			}}
		>
			<div className="flex items-center gap-2 border-b border-hairline px-3">
				<Search className="size-4 shrink-0 text-mute" aria-hidden />
				<Autocomplete.Input
					ref={focusOnMount}
					aria-label={t("search")}
					placeholder={t("placeholder")}
					onKeyDown={onKeyDown}
					className="h-11 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
				/>
			</div>
			<Autocomplete.Empty className="px-3 py-2 text-body-sm text-mute empty:hidden">
				{t("empty")}
			</Autocomplete.Empty>
			<Autocomplete.List className={`max-h-80 ${menuList}`}>
				{(group: CommandGroup) => (
					<CommandGroupRows key={group.id} group={group} onRun={onRun} onChoices={onChoices} />
				)}
			</Autocomplete.List>
		</Autocomplete.Root>
	);
}

/**
 * A row's next value with Tab, round to the first after the last:
 *   Low → Medium, Medium → High, High → Low
 */
function nextInRow(row: Choice, picked: string | null): string | null {
	const at = row.items.findIndex(({ id }) => id === picked);
	const next = row.items.at((at + 1) % row.items.length);
	if (next === undefined) return picked;
	return next.id;
}

/** What a list's marked line reads as, by its id; the id itself for one it no longer has. */
function labelOf(choice: Choice, id: string): string {
	const line = choice.items.find((item) => item.id === id);
	if (line === undefined) return id;
	return line.label;
}

/**
 * What Enter applies, as the panel's foot says, so it never surprises whatever is highlighted:
 *   puck, no row → "puck";  puck, Low → "puck · Low"
 */
function summaryOf(choices: Choices, marked: Marked): string {
	const list = labelOf(choices.list, marked.list);
	if (choices.row === null || marked.row === null) return list;
	return `${list} · ${labelOf(choices.row, marked.row)}`;
}

/** A panel's first value of its row; null for a panel with no row. */
function pickedInRow(choices: Choices): string | null {
	if (choices.row === null) return null;
	return choices.row.picked;
}

/**
 * A command's panel, in the palette's place: its name, its row, its list under its search, and a
 * foot saying what Enter applies. The highlight and the mark are apart, so moving through the list
 * changes nothing until Space marks a line:
 *
 *   Type           filters the list
 *   ↑ ↓            moves the highlight
 *   Space          marks the highlighted line (no line's name has a space, so never typed)
 *   Tab            steps the row: Low → Medium → High → Low
 *   Enter          applies what is marked, whatever is highlighted, and closes the palette
 *   Escape, or the arrow the page reads back from or Backspace with nothing typed: back to the
 *   palette's list, marking nothing (Escape is the palette's, in Palette)
 */
function ChoicesPanel({
	title,
	choices,
	onBack,
	onApply,
}: {
	title: string;
	choices: Choices;
	onBack(): void;
	onApply(marked: Marked): void;
}) {
	const t = useTranslations("commands.choices");
	const reading = useDirection();
	const highlighted = useRef<Line | undefined>(undefined);
	const [list, setList] = useState(choices.list.picked);
	const [row, setRow] = useState(pickedInRow(choices));
	useStartAt(choices.list.picked);

	/** Takes the panel's keys before the list does: Enter would otherwise click the highlighted row. */
	function onKeyDown(event: BaseUIEvent<ReactKeyboardEvent<HTMLInputElement>>) {
		if (event.key === "Enter") {
			event.preventBaseUIHandler();
			event.preventDefault();
			return onApply({ list, row });
		}
		if (event.key === " ") {
			event.preventDefault();
			const line = highlighted.current;
			if (line !== undefined) setList(line.id);
			return;
		}
		if (event.key === "Tab") {
			event.preventDefault();
			if (choices.row !== null) setRow(nextInRow(choices.row, row));
			return;
		}
		if (event.currentTarget.value !== "") return;
		if (event.key === "Backspace" || event.key === ARROWS[reading].back) onBack();
	}

	return (
		<Autocomplete.Root
			items={choices.list.items}
			itemToStringValue={searchText}
			inline
			open
			autoHighlight="always"
			onItemHighlighted={(line) => {
				highlighted.current = line;
			}}
		>
			<div className="flex items-center gap-2 border-b border-hairline px-3">
				<Search className="size-4 shrink-0 text-mute" aria-hidden />
				<Autocomplete.Input
					ref={focusOnMount}
					aria-label={t("search")}
					placeholder={choices.list.items.at(0)?.label}
					onKeyDown={onKeyDown}
					className="h-11 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
				/>
			</div>
			<p dir="auto" className="px-3.5 pt-2.5 text-body-sm text-ink">
				{title}
			</p>
			<ChoiceRow row={choices.row} picked={row} onPick={setRow} />
			<p className="px-3.5 pt-2.5 text-body-sm text-mute">{choices.list.title}</p>
			<Autocomplete.Empty className="px-3.5 py-2 text-body-sm text-mute empty:hidden">
				{t("empty")}
			</Autocomplete.Empty>
			<Autocomplete.List className={`max-h-64 ${menuList}`}>
				{(line: Line) => (
					<ChoiceItem key={line.id} line={line} marked={line.id === list} onMark={setList} />
				)}
			</Autocomplete.List>
			<ChoicesFoot
				summary={summaryOf(choices, { list, row })}
				row={choices.row}
				onApply={() => onApply({ list, row })}
			/>
		</Autocomplete.Root>
	);
}

/**
 * A panel's row, always in sight above its list, as DESIGN.md's segmented control: pills, the one
 * picked filled; nothing for a panel with no row.
 */
function ChoiceRow({
	row,
	picked,
	onPick,
}: {
	row: Choice | null;
	picked: string | null;
	onPick(id: string): void;
}) {
	if (row === null) return null;
	return (
		<div className="flex items-center gap-1.5 px-3.5 pt-2.5">
			<span className="me-1.5 text-body-sm text-mute">{row.title}</span>
			{row.items.map((item) => (
				<RowValue key={item.id} item={item} picked={item.id === picked} onPick={onPick} />
			))}
		</div>
	);
}

/**
 * One value of a panel's row. It takes no focus, on a click or by Tab, which stay the search's: Tab
 * steps the row from there.
 */
function RowValue({
	item,
	picked,
	onPick,
}: {
	item: Line;
	picked: boolean;
	onPick(id: string): void;
}) {
	return (
		<button
			type="button"
			tabIndex={-1}
			aria-pressed={picked}
			data-track="pick-command-row"
			onMouseDown={(event) => event.preventDefault()}
			onClick={() => onPick(item.id)}
			className="h-7 rounded-full border border-hairline px-3 text-body-sm font-medium text-mute hover:text-ink aria-pressed:border-transparent aria-pressed:bg-hairline aria-pressed:text-ink"
		>
			{item.label}
		</button>
	);
}

/**
 * A line of a panel's list, its check at the end while it is the one marked. A click marks it, as
 * Space does, and tells Base UI nothing, which would put the line's text in the search.
 */
function ChoiceItem({
	line,
	marked,
	onMark,
}: {
	line: Line;
	marked: boolean;
	onMark(id: string): void;
}) {
	return (
		<Autocomplete.Item
			value={line}
			data-command={line.id}
			onClick={(event) => {
				event.preventBaseUIHandler();
				onMark(line.id);
			}}
			className={menuItem({ columns: "check" })}
		>
			<span className="flex min-w-0 items-center gap-3">
				<span dir="auto" className="min-w-0 wrap-anywhere text-start">
					{line.label}
				</span>
				<Hint text={line.hint} />
			</span>
			<Mark show={marked} />
		</Autocomplete.Item>
	);
}

/** The check at the end of the marked line; nothing on the others. */
function Mark({ show }: { show: boolean }) {
	if (!show) return null;
	return <Check className="size-3.5 text-ink" aria-hidden />;
}

/**
 * A panel's foot: what Enter applies, which a click on it applies too, and the keys that set it.
 * Like the row, it takes no focus from the search.
 */
function ChoicesFoot({
	summary,
	row,
	onApply,
}: {
	summary: string;
	row: Choice | null;
	onApply(): void;
}) {
	const t = useTranslations("commands.choices");
	return (
		<div className="flex h-9 items-center gap-3 border-t border-hairline px-3.5 text-body-sm text-mute">
			<button
				type="button"
				tabIndex={-1}
				aria-label={t("apply", { summary })}
				data-track="apply-command-choices"
				onMouseDown={(event) => event.preventDefault()}
				onClick={onApply}
				className="flex min-w-0 items-center gap-1.5 text-ink"
			>
				<Key>Enter</Key>
				<span dir="auto" className="truncate">
					{summary}
				</span>
			</button>
			<span className="ms-auto flex shrink-0 items-center gap-1.5">
				<Key>Space</Key>
				{t("mark")}
			</span>
			<RowKey row={row} />
		</div>
	);
}

/** The key that steps a panel's row, under the row's name; nothing for a panel with no row. */
function RowKey({ row }: { row: Choice | null }) {
	if (row === null) return null;
	return (
		<span className="flex shrink-0 items-center gap-1.5">
			<Key>Tab</Key>
			{row.title}
		</span>
	);
}

/** What typing in the palette matches a line by: its label, and its hint when it has one. */
function searchText({ label, hint }: Line): string {
	if (hint === undefined) return label;
	return `${label} ${hint}`;
}

/**
 * A command's line. A long label wraps rather than being cut off, as its end may be what tells it
 * from the next: "… TTS (Eleven v4 Turbo) (current)".
 */
function CommandItem({
	command,
	onRun,
	onChoices,
}: {
	command: Action;
	onRun(command: Action): void;
	onChoices(command: Action): void;
}) {
	return (
		<Autocomplete.Item
			value={command}
			data-command={command.id}
			onClick={() => onRun(command)}
			className={menuItem()}
		>
			<span className="col-span-2 flex min-w-0 items-center gap-3">
				<span dir="auto" className="min-w-0 wrap-anywhere text-start">
					{command.label}
				</span>
				<Hint text={command.hint} />
				<OpensChoices command={command} onChoices={onChoices} />
			</span>
		</Autocomplete.Item>
	);
}

/**
 * A chevron at the end of a command with choices, which opens its panel. Its click stops here, or
 * the row under it would run the command too; the keyboard has the arrow key instead, so it takes no
 * focus from the search.
 */
function OpensChoices({
	command,
	onChoices,
}: {
	command: Action;
	onChoices(command: Action): void;
}) {
	if (command.choices === undefined) return null;
	return (
		<button
			type="button"
			tabIndex={-1}
			aria-label={command.choices.list.title}
			data-track="open-command-choices"
			onClick={(event) => {
				event.stopPropagation();
				onChoices(command);
			}}
			className="-m-1 ms-auto shrink-0 rounded-sm p-1 text-mute hover:text-ink"
		>
			<ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
		</button>
	);
}

/**
 * A command's hint, at the end of its row, quieter than its label. The text's own direction is set
 * inside, so an Arabic name still sits at the row's end: on the span pushed there, dir="rtl" would
 * turn its start margin to the other side.
 */
function Hint({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return (
		<span className="ms-auto max-w-1/3 shrink-0 truncate text-body-sm text-mute">
			<span dir="auto">{text}</span>
		</span>
	);
}
