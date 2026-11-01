"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import { useAuth } from "@clerk/nextjs";
import { ChevronRight, Search } from "lucide-react";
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

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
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
 */

/** What a line of the palette does, wherever it is listed. */
export type Action = {
	id: string;
	label: string;
	/** What the palette shows after the label, quieter, and finds the command by too. */
	hint?: string;
	/** Whether it deletes what cannot be got back, so the palette asks before running it. */
	dangerous?: boolean;
	/**
	 * What choosing this one lists in the palette's place, under `title`, one of which is what runs
	 * then, not this one's `run`: a model, then its voices (CommandList, for the keys).
	 */
	options?: { title: string; items: readonly Action[] };
	run(): void | Promise<void>;
};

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

type Registry = { register(command: Command): () => void };

const CommandsContext = createContext<Registry | null>(null);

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
	const latestOptions = useLatest(command.options);

	const { id, label, dangerous, section } = command;
	const optionsTitle = command.options?.title;
	/** What the options look like, so a change registers them again, and a re-render does not. */
	const shown = command.options?.items.map((option) => `${option.id} ${option.label}`).join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `shown` stands for the options, whose latest run each reads.
	useEffect(() => {
		if (registry === null) return;
		const options = withLatestRuns(latestOptions.current, latestOptions);
		return registry.register({
			id,
			label,
			dangerous,
			section,
			options,
			run: () => latest.current(),
		});
	}, [registry, id, label, dangerous, section, optionsTitle, shown]);
}

function Palette({ children }: { children: ReactNode }) {
	const sections = useTranslations("commands.sections");
	const sectionTitle = (section: CommandSection) => sections(section);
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
	/** The command whose options the palette lists; null for the palette's own list. */
	const [opened, setOpened] = useState<Action | null>(null);
	/** The command last opened, whose row takes the highlight on the way back to the list. */
	const [cameFrom, setCameFrom] = useState<string | null>(null);
	useEffect(() => {
		if (open) return;
		setOpened(null);
		setCameFrom(null);
	}, [open]);

	/**
	 * Lists the chosen command's options if it has some; else runs it, or asks first for a dangerous
	 * one chosen without Shift.
	 */
	function choose(command: Action) {
		if (command.options !== undefined) {
			setCameFrom(command.id);
			setOpened(command);
			return;
		}
		setOpen(false);
		if (command.dangerous === true && !shift.current) return setConfirming(command);
		run(command);
	}

	function run(command: Action) {
		setConfirming(null);
		const done = track(command);
		Promise.resolve(command.run())
			.catch((error: unknown) => {
				console.error(`the command "${command.id}" failed`, error);
			})
			.finally(done);
	}

	return (
		<CommandsContext value={registry}>
			{children}
			<Running runs={running} />
			<Confirm command={confirming} onRun={run} onCancel={() => setConfirming(null)} />
			<Dialog.Root open={open} onOpenChange={setOpen}>
				<Dialog.Portal>
					<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
					<Dialog.Popup className="fixed inset-x-0 top-[15vh] z-50 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-body-md text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none">
						<Title />
						<CommandList
							key={opened?.id}
							groups={listedGroups(opened, [...commands, ...globals, ...accounts], sectionTitle)}
							placeholder={opened?.label}
							startAt={opened === null ? cameFrom : null}
							onBack={() => setOpened(null)}
							onRun={choose}
						/>
					</Dialog.Popup>
				</Dialog.Portal>
			</Dialog.Root>
		</CommandsContext>
	);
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

function Title() {
	const t = useTranslations("commands");
	return <Dialog.Title className="sr-only">{t("title")}</Dialog.Title>;
}

/**
 * What the palette lists: the opened command's options under their title, or else every command
 * under its section, the sections in COMMAND_SECTIONS' order, none for a section with no command:
 *   recorder (interview), inspector (inspect)  → Interview: recorder; Inspect: inspector
 */
function listedGroups(
	opened: Action | null,
	every: readonly Command[],
	titleOf: (section: CommandSection) => string,
): readonly CommandGroup[] {
	if (opened?.options !== undefined)
		return [{ id: opened.id, title: opened.options.title, items: opened.options.items }];
	return COMMAND_SECTIONS.map((section) => ({
		id: section,
		title: titleOf(section),
		items: every.filter((command) => command.section === section),
	})).filter(({ items }) => items.length > 0);
}

/** A heading, and the commands under it. */
function CommandGroupRows({ group, onRun }: { group: CommandGroup; onRun(command: Action): void }) {
	return (
		<Autocomplete.Group items={group.items}>
			<Autocomplete.GroupLabel className="flex h-7 items-center px-2 text-body-sm text-mute">
				{group.title}
			</Autocomplete.GroupLabel>
			<Autocomplete.Collection>
				{(command: Action) => <CommandItem key={command.id} command={command} onRun={onRun} />}
			</Autocomplete.Collection>
		</Autocomplete.Group>
	);
}

/**
 * Focus for the search as it mounts: the dialog gives it focus only as it opens, and opening a
 * command's options draws a new list, whose keys would otherwise go nowhere.
 */
function focusOnMount(input: HTMLInputElement | null) {
	input?.focus();
}

/**
 * Moves the highlight to a command's row as a list first draws, so going back lands where it left.
 * Base UI's list offers no way to set it, and always starts on its first row, so this does what
 * hovering does: a row takes the highlight on a mouse move, marked as moved so Safari's check for a
 * pointer standing still lets it through. It waits a frame for the list's own first highlight.
 */
function useStartAt(id: string | null): void {
	// biome-ignore lint/correctness/useExhaustiveDependencies: only as the list first draws: CommandList has a key per level.
	useEffect(() => {
		if (id === null) return;
		const frame = requestAnimationFrame(() => {
			const row = document.querySelector(`[data-command="${CSS.escape(id)}"]`);
			row?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX: 1 }));
			row?.scrollIntoView({ block: "nearest" });
		});
		return () => cancelAnimationFrame(frame);
	}, []);
}

/** Options whose run is always their latest, found by id, as the rows keep the ones first listed. */
function withLatestRuns(
	options: Action["options"],
	latest: RefObject<Action["options"]>,
): Action["options"] {
	if (options === undefined) return undefined;
	return {
		title: options.title,
		items: options.items.map((option) => ({
			...option,
			run: () => latest.current?.items.find(({ id }) => id === option.id)?.run(),
		})),
	};
}

/** The arrow keys that open a command's options and go back, by the way the page reads. */
const ARROWS = {
	rtl: { into: "ArrowLeft", back: "ArrowRight" },
	ltr: { into: "ArrowRight", back: "ArrowLeft" },
} as const;

/**
 * The list, under its search. `placeholder` says which command's options these are, when they are
 * some; `onBack` goes back to the palette's own list (moveBetweenLists).
 */
function CommandList({
	groups,
	placeholder,
	startAt,
	onBack,
	onRun,
}: {
	groups: readonly CommandGroup[];
	placeholder: string | undefined;
	/** The id of the command to highlight at first, rather than the list's first. */
	startAt: string | null;
	onBack(): void;
	onRun(command: Action): void;
}) {
	const t = useTranslations("commands");
	const reading = useDirection();
	const highlighted = useRef<Action | undefined>(undefined);
	useStartAt(startAt);
	/**
	 * With nothing typed, the keys move between the lists, the way the page reads; with something
	 * typed, the arrows are the caret's, and Backspace the text's.
	 *   Arabic:  ← opens the highlighted command's options,  → or Backspace goes back
	 *   English: → opens them,                               ← or Backspace goes back
	 */
	function moveBetweenLists(event: ReactKeyboardEvent<HTMLInputElement>) {
		if (event.currentTarget.value !== "") return;
		if (event.key === "Backspace" || event.key === ARROWS[reading].back) return onBack();
		if (event.key !== ARROWS[reading].into || highlighted.current?.options === undefined) return;
		event.preventDefault();
		onRun(highlighted.current);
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
					placeholder={placeholder ?? t("placeholder")}
					onKeyDown={moveBetweenLists}
					className="h-11 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
				/>
			</div>
			<Autocomplete.Empty className="px-3 py-2 text-body-sm text-mute empty:hidden">
				{t("empty")}
			</Autocomplete.Empty>
			<Autocomplete.List className={`max-h-80 ${menuList}`}>
				{(group: CommandGroup) => <CommandGroupRows key={group.id} group={group} onRun={onRun} />}
			</Autocomplete.List>
		</Autocomplete.Root>
	);
}

/** What typing in the palette matches a command by: its label, and its hint when it has one. */
function searchText({ label, hint }: Action): string {
	if (hint === undefined) return label;
	return `${label} ${hint}`;
}

/**
 * A command's line. A long label wraps rather than being cut off, as its end may be what tells it
 * from the next: "… TTS (Eleven v4 Turbo) (current)".
 */
function CommandItem({ command, onRun }: { command: Action; onRun(command: Action): void }) {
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
				<OpensOptions command={command} />
			</span>
		</Autocomplete.Item>
	);
}

/** A chevron at the end of a command that lists options rather than running. */
function OpensOptions({ command }: { command: Action }) {
	if (command.options === undefined) return null;
	return <ChevronRight className="ms-auto size-4 shrink-0 text-mute rtl:rotate-180" aria-hidden />;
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
