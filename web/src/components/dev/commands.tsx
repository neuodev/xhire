"use client";

import { Autocomplete } from "@base-ui/react/autocomplete";
import { Dialog } from "@base-ui/react/dialog";
import { useAuth } from "@clerk/nextjs";
import { LoaderCircle, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, use, useEffect, useRef, useState } from "react";

import { menuItem, menuList } from "@/components/common/select";
import { isDev } from "@/env";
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
 */

export type Command = { id: string; label: string; run(): void | Promise<void> };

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

	const { id, label } = command;
	useEffect(() => {
		if (registry === null) return;
		return registry.register({ id, label, run: () => latest.current() });
	}, [registry, id, label]);
}

function Palette({ children }: { children: ReactNode }) {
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

	function run(command: Command) {
		setOpen(false);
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
			<Dialog.Root open={open} onOpenChange={setOpen}>
				<Dialog.Portal>
					<Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
					<Dialog.Popup className="fixed inset-x-0 top-[15vh] z-50 mx-auto flex w-full max-w-lg flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-body-md text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none">
						<Title />
						<CommandList commands={[...commands, ...globals, ...accounts]} onRun={run} />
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
		...themes.map((theme) => ({
			id: `theme-${theme}`,
			label: t("commands.theme", { theme: t(`settings.themes.${theme}`) }),
			run: () => setTheme(theme),
		})),
		...locales.map((locale) => ({
			id: `language-${locale}`,
			label: t("commands.language", { language: t(`settings.locales.${locale}`) }),
			run: () => setLocale(locale),
		})),
	];
	if (!isSignedIn) return preferences;
	return [...preferences, { id: "sign-out", label: t("commands.signOut"), run: () => signOut() }];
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

	return accounts.map((account) => ({
		id: `sign-in-${account.id}`,
		label: label(account),
		run: () => switchTo(account),
	}));
}

/** One run of a command, numbered, so the same command run twice shows twice. */
type Run = { key: number; label: string };

/** The commands still running, and track(), which adds one and returns what removes it. */
function useRunning(): { running: Run[]; track(command: Command): () => void } {
	const [running, setRunning] = useState<Run[]>([]);
	const count = useRef(0);

	function track(command: Command): () => void {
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
			<LoaderCircle className="size-4 shrink-0 animate-spin text-mute" aria-hidden />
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

function CommandList({ commands, onRun }: { commands: Command[]; onRun(command: Command): void }) {
	const t = useTranslations("commands");
	return (
		<Autocomplete.Root
			items={commands}
			itemToStringValue={(command: Command) => command.label}
			inline
			open
			autoHighlight="always"
		>
			<div className="flex items-center gap-2 border-b border-hairline px-3">
				<Search className="size-4 shrink-0 text-mute" aria-hidden />
				<Autocomplete.Input
					aria-label={t("search")}
					placeholder={t("placeholder")}
					className="h-11 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
				/>
			</div>
			<Autocomplete.Empty className="px-3 py-2 text-body-sm text-mute empty:hidden">
				{t("empty")}
			</Autocomplete.Empty>
			<Autocomplete.List className={`max-h-80 ${menuList}`}>
				{(command: Command) => <CommandItem key={command.id} command={command} onRun={onRun} />}
			</Autocomplete.List>
		</Autocomplete.Root>
	);
}

function CommandItem({ command, onRun }: { command: Command; onRun(command: Command): void }) {
	return (
		<Autocomplete.Item value={command} onClick={() => onRun(command)} className={menuItem()}>
			<span dir="auto" className="col-span-2 truncate text-start">
				{command.label}
			</span>
		</Autocomplete.Item>
	);
}
