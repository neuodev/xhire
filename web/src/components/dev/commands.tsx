"use client";

/**
 * The development tools' command palette, like Zed's: ⌘K (Ctrl+K elsewhere) lists the commands the
 * mounted components registered with useCommand, filtered as you type. It is there under
 * `next dev`, and on preview for the accounts on its allowlist (auth/preview.ts, hasDevTools),
 * which the root layout tells it as `enabled`. Each command exists only while the component that
 * registered it is on screen, so the list fits the page. The palette's own commands (theme,
 * language, sign out, and sign in as each account it may switch to: server/accounts.ts) are there
 * on every page.
 *
 * A dangerous command, one that deletes what cannot be got back (rewinding an application),
 * asks first in a dialog of its own once the palette closes; choosing it with Shift held runs it
 * at once.
 *
 * Space, with nothing typed, stars the highlighted command, or unstars it: starred commands are
 * listed first, under their own heading, in this browser across reloads (useStarred). With
 * something typed, Space is the search's, as labels have spaces.
 */
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import { route } from "@xhire/common";
import type { User } from "@xhire/db/schemas";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import {
	createContext,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
	use,
	useEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";

import { signOut } from "@/auth/actions";
import { browserStorage } from "@/browser/storage";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";
import { isShortcut, type Keys } from "@/components/common/kbd";
import { menuItem, menuList } from "@/components/common/select";
import { Spinner } from "@/components/common/spinner";
import { useLatest } from "@/hooks/latest";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";
import { isNavigation } from "@/navigation";
import { listAccounts, signInAs } from "@/server/accounts";
import { themes } from "@/theme/config";
import { switchTheme } from "@/theme/switch";

/** A line of the palette, wherever it is listed. */
export type Line = {
	/** Its stable id, which stars and highlights it: "theme-dark". */
	id: string;
	/** What it does, as the palette lists it: "Switch to the dark theme". */
	label: string;
	/** What the palette shows after the label, quieter, and finds the line by too. */
	hint?: string;
};

/** What a line of the palette's own list does. */
export type Action = Line & {
	/** Whether it deletes what cannot be got back, so the palette asks before running it. */
	dangerous?: boolean;
	/** Does it; the palette shows it running until a promise it returns settles. */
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
export type Command = Action & {
	/** The section it is listed under. */
	section: CommandSection;
};

/** A heading in the list, and the commands under it, as Base UI's list groups them. */
type CommandGroup = {
	/** The section's id, or "starred". */
	id: string;
	/** The heading, in the page's language. */
	title: string;
	/** The commands under it. */
	items: readonly Action[];
};

/** Where a mounted component adds its command; what `register` returns takes it away again. */
type Registry = {
	/** Adds the command, replacing one with its id; what it returns takes it away. */
	register(command: Command): () => void;
};

/** The palette's registry; null where the development tools are off, and there is no palette. */
const CommandsContext = createContext<Registry | null>(null);

/**
 * ⌘K or Ctrl+K, which opens and closes the palette, read by isShortcut: the modifier first, so a
 * keydown with no key at all, as the browser fires when it autofills a field, is never read.
 */
const PALETTE_KEYS: Keys = { letter: "k" };

/**
 * The palette around the page where the development tools are on (`enabled`, from hasDevTools);
 * only the page anywhere else.
 */
export function Commands({
	enabled,
	children,
}: {
	/** Whether the development tools are on for this visitor. */
	enabled: boolean;
	/** The page. */
	children: ReactNode;
}) {
	if (!enabled) return children;
	return <Palette>{children}</Palette>;
}

/**
 * Whether the development tools are on for this page (the palette is there): what the inspector,
 * the side switch and the session inspector render by.
 */
export function useDevTools(): boolean {
	return use(CommandsContext) !== null;
}

/**
 * Registers a command for as long as the calling component is mounted. Does nothing where the
 * development tools are off, as there is no palette.
 */
export function useCommand(command: Command): void {
	const registry = use(CommandsContext);
	// The latest run, so a command sees the component's current state without re-registering.
	const latest = useLatest(command.run);

	const { id, label, hint, dangerous, section } = command;
	/** Registered again only when what the palette lists of it changes, not on every render. */
	useEffect(() => {
		if (registry === null) return;
		return registry.register({ id, label, hint, dangerous, section, run: () => latest.current() });
	}, [registry, id, label, hint, dangerous, section]);
}

/** The page with the palette over it, opened and closed by ⌘K, and the commands it lists. */
function Palette({
	children,
}: {
	/** The page. */
	children: ReactNode;
}) {
	const t = useTranslations("commands");
	const sections = useTranslations("commands.sections");
	/** A heading's title, in the page's language: "starred" → "Starred". */
	const readSectionTitle = (section: CommandSection | "starred") => sections(section);
	const stars = useStarred();
	/** Whether the palette is open. */
	const [open, setOpen] = useState(false);
	/** The commands the mounted components registered, the last registered last. */
	const [commands, setCommands] = useState<Command[]>([]);
	const globals = useGlobalCommands();
	const accounts = useAccountCommands(open);
	/** The registry, made once: a command registered again with its id replaces the one before. */
	const [registry] = useState<Registry>(() => ({
		register(command) {
			setCommands((current) => [...current.filter(({ id }) => id !== command.id), command]);
			return () => setCommands((current) => current.filter(({ id }) => id !== command.id));
		},
	}));

	/** ⌘K or Ctrl+K opens the palette, or closes it, instead of the browser's own. */
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (!isShortcut(event, PALETTE_KEYS)) return;
			event.preventDefault();
			setOpen((current) => !current);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const { running, track } = useRunning();
	const shift = useShiftHeld();
	/** The dangerous command asking before it runs; null while none is. */
	const [confirming, setConfirming] = useState<Action | null>(null);

	/**
	 * Closes the palette and runs the chosen command, or asks first for a dangerous one without
	 * Shift.
	 */
	function choose(command: Action) {
		setOpen(false);
		if (command.dangerous === true && !shift.current) return setConfirming(command);
		run(command);
	}

	/**
	 * Runs the command, showing it as running until it is done. One that fails is logged, and told in
	 * a toast: the command it was as its title, and why as its body, as the error says it.
	 *   "Rewind the application…" throws "No planned interview…"
	 *   → toast "“Rewind the application…” failed", body "No planned interview…"
	 * A redirect its server action asked for (sign out's, home) reaches here as Next's own throw,
	 * NEXT_REDIRECT, which Next's router has already followed: it is not a failure.
	 */
	function run(command: Action) {
		setConfirming(null);
		const done = track(command);
		Promise.resolve(command.run())
			.catch((error: unknown) => {
				if (isNavigation(error)) return;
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
			<Dialog.Root open={open} onOpenChange={setOpen}>
				<Dialog.Portal>
					<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
					<Dialog.Popup className="fixed inset-x-0 top-[15vh] z-50 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-body-md text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none">
						<Title />
						<CommandList
							groups={groupCommands({
								every: [...commands, ...globals, ...accounts],
								starred: stars.starred,
								readTitle: readSectionTitle,
							})}
							onStar={(command) => stars.toggle(command.id)}
							onRun={choose}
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
function useStarred(): {
	/** The starred commands' ids. */
	starred: ReadonlySet<string>;
	/** Stars the command, or unstars a starred one. */
	toggle(id: string): void;
} {
	const [starred, setStarred] = useState<ReadonlySet<string>>(new Set());
	/** The stars this browser kept, read once mounted. */
	useEffect(() => setStarred(new Set(browserStorage.starred.read())), []);

	/** Stars the command, or unstars a starred one, and keeps the stars for the next visit. */
	function toggle(id: string) {
		/** The stars with this one flipped: { a } and "b" → { a, b }; { a, b } and "b" → { a }. */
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
 * The commands of every page. Theme and language save as the settings page does, the palette
 * showing each running until its save is done: the theme also shows on the page at once
 * (theme/switch.ts), the language with the page re-rendered in it. Sign out ends this browser's
 * session, if any, and goes home.
 */
function useGlobalCommands(): Command[] {
	const t = useTranslations();

	return [
		...themes.map(
			(theme): Command => ({
				id: `theme-${theme}`,
				section: "preferences",
				label: t("commands.theme", { theme: t(`settings.themes.${theme}`) }),
				run: () => switchTheme(theme),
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
		{
			id: "sign-out",
			section: "account",
			label: t("commands.signOut"),
			run: signOut,
		},
	];
}

/**
 * "Sign in as …" for each user in D1 (see server/accounts.ts): signs out of this browser's session
 * and into the chosen user's, with no email or code to type, then goes to the jobs, which send
 * each user where they belong. The list is fetched each time the palette opens, so a user made
 * since shows up, and the one signed in now drops out. The palette lists these last, so the page's
 * commands and the preferences stay on top.
 */
function useAccountCommands(open: boolean): Command[] {
	const t = useTranslations("commands");
	/** The users it may switch to, as last fetched. */
	const [users, setUsers] = useState<User[]>([]);

	/** Fetches them afresh each time the palette opens; a failure is logged, the last list kept. */
	useEffect(() => {
		if (!open) return;
		listAccounts().then(setUsers, (error: unknown) => {
			console.error("could not list the accounts", error);
		});
	}, [open]);

	/** Signs in as the user, then reloads on the jobs. */
	async function switchTo(user: User) {
		await signInAs(user.id);
		window.location.assign(route("rJobs"));
	}

	/**
	 * By name and email, or by email alone for a user without a name:
	 *   Sign in as Omar Hassan (omar@xhire.net)
	 *   Sign in as ahmed@xhire.net
	 */
	function labelUser({ firstName, lastName, email }: User): string {
		/** The names given, joined: ("Omar", null) → "Omar"; (null, null) → "". */
		const name = [firstName, lastName].filter((part) => part !== null).join(" ");
		if (name === "") return t("signInAs", { email });
		return t("signInAsNamed", { name, email });
	}

	return users.map(
		(user): Command => ({
			id: `sign-in-${user.id}`,
			section: "account",
			label: labelUser(user),
			run: () => switchTo(user),
		}),
	);
}

/**
 * Whether Shift is held, as a ref the palette reads when a command is chosen: by a click, or by
 * Enter on the highlighted row, whose click the palette's list makes itself, without the key.
 * Losing the window's focus lets it go, so a Shift released elsewhere is not held forever.
 */
function useShiftHeld() {
	const held = useRef(false);
	/** Each key pressed or released says whether Shift is down; leaving the window lets it go. */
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
	/** The command asking; null while none is, and the dialog is closed. */
	command: Action | null;
	/** Runs the command. */
	onRun(command: Action): void;
	/** Runs nothing, and closes the dialog. */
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
function ConfirmTitle({
	command,
}: {
	/** The command asking; null while none is. */
	command: Action | null;
}) {
	const t = useTranslations("commands.confirm");
	if (command === null) return null;
	return t("title", { label: command.label });
}

/** The dialog's button that runs the command; nothing while no command is asking. */
function RunButton({
	command,
	onRun,
}: {
	/** The command asking; null while none is. */
	command: Action | null;
	/** Runs the command. */
	onRun(command: Action): void;
}) {
	const t = useTranslations("commands.confirm");
	if (command === null) return null;
	return (
		<Button variant="danger" track="confirm-command" onClick={() => onRun(command)}>
			{t("run")}
		</Button>
	);
}

/** One run of a command, numbered, so the same command run twice shows twice. */
type Run = {
	/** Its number, counted from 1 as runs start. */
	key: number;
	/** The command's label. */
	label: string;
};

/** The commands still running, and track(), which adds one and returns what removes it. */
function useRunning(): {
	/** The runs still under way, the first started first. */
	running: Run[];
	/** Adds a run of the command; what it returns removes it. */
	track(command: Action): () => void;
} {
	const [running, setRunning] = useState<Run[]>([]);
	/** How many runs have started, the next one's number less one. */
	const count = useRef(0);

	/** Adds a run, numbered next: after runs 1 and 2, this one is 3. */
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
function Running({
	runs,
}: {
	/** The runs still under way. */
	runs: Run[];
}) {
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
function RunningCommand({
	label,
}: {
	/** The command's label. */
	label: string;
}) {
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

/**
 * What the palette lists: the starred commands first, under their own heading, then every other
 * command under its section, the sections in COMMAND_SECTIONS' order, none for a section with no
 * command:
 *   recorder (interview), inspector (inspect), nothing starred → Interview: recorder; Inspect: inspector
 *   the same, inspector starred                                → Starred: inspector; Interview: recorder
 */
function groupCommands({
	every,
	starred,
	readTitle,
}: {
	/** Every command on screen, the page's and the palette's own. */
	every: readonly Command[];
	/** The starred commands' ids. */
	starred: ReadonlySet<string>;
	/** A heading's title, in the page's language. */
	readTitle: (section: CommandSection | "starred") => string;
}): readonly CommandGroup[] {
	/** The starred commands, under their own heading, then every other under its section. */
	const first = {
		id: "starred",
		title: readTitle("starred"),
		items: every.filter(({ id }) => starred.has(id)),
	};
	const rest = every.filter(({ id }) => !starred.has(id));
	const sections = COMMAND_SECTIONS.map((section) => ({
		id: section,
		title: readTitle(section),
		items: rest.filter((command) => command.section === section),
	}));
	return [first, ...sections].filter(({ items }) => items.length > 0);
}

/** A heading, and the commands under it. */
function CommandGroupRows({
	group,
	onRun,
}: {
	/** The heading and its commands. */
	group: CommandGroup;
	/** Runs the command chosen. */
	onRun(command: Action): void;
}) {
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

/** Focus for the search as it mounts, so typing filters the list as soon as the palette opens. */
function focusOnMount(input: HTMLInputElement | null) {
	input?.focus();
}

/**
 * Gives the row of the command with this id the highlight on the next frame, once the list has
 * drawn it where it now is, and scrolls it into sight, as hovering does: Base UI's list offers no
 * way to set it, so a row takes it on a mouse move, marked as moved so Safari's check for a pointer
 * standing still lets it through. Returns how to call it off.
 */
function highlightRow(id: string): () => void {
	const frame = requestAnimationFrame(() => {
		const row = document.querySelector(`[data-command="${CSS.escape(id)}"]`);
		row?.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, movementX: 1 }));
		row?.scrollIntoView({ block: "nearest" });
	});
	return () => cancelAnimationFrame(frame);
}

/** The palette's own list, under its search. */
function CommandList({
	groups,
	onStar,
	onRun,
}: {
	/** The headings and their commands, in the order listed. */
	groups: readonly CommandGroup[];
	/** Stars the command, or unstars it. */
	onStar(command: Action): void;
	/** Runs the command chosen. */
	onRun(command: Action): void;
}) {
	const t = useTranslations("commands");
	/** The command highlighted now, which Space stars; undefined while none is. */
	const highlighted = useRef<Action | undefined>(undefined);

	/** Space, with nothing typed, stars; with something typed, it is the search's. */
	function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
		if (event.currentTarget.value !== "") return;
		if (event.key === " ") star(event);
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
	return (
		<Autocomplete.Root
			items={groups}
			itemToStringValue={readSearchText}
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
				{(group: CommandGroup) => <CommandGroupRows key={group.id} group={group} onRun={onRun} />}
			</Autocomplete.List>
		</Autocomplete.Root>
	);
}

/**
 * What typing in the palette matches a line by: its label, and its hint when it has one:
 *   { label: "Sign in as Omar", hint: "Xhire" } → "Sign in as Omar Xhire";  no hint → its label
 */
function readSearchText({ label, hint }: Line): string {
	if (hint === undefined) return label;
	return `${label} ${hint}`;
}

/**
 * A command's line. A long label wraps rather than being cut off, as its end may be what tells it
 * from the next.
 */
function CommandItem({
	command,
	onRun,
}: {
	/** The command the line shows. */
	command: Action;
	/** Runs it. */
	onRun(command: Action): void;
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
			</span>
		</Autocomplete.Item>
	);
}

/**
 * A command's hint, at the end of its row, quieter than its label. The text's own direction is set
 * inside, so an Arabic name still sits at the row's end: on the span pushed there, dir="rtl" would
 * turn its start margin to the other side.
 */
function Hint({
	text,
}: {
	/** The hint; undefined for a command with none. */
	text: string | undefined;
}) {
	if (text === undefined) return null;
	return (
		<span className="ms-auto max-w-1/3 shrink-0 truncate text-body-sm text-mute">
			<span dir="auto">{text}</span>
		</span>
	);
}
