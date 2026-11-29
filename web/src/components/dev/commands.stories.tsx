import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DEFAULT_SETUP, msOf } from "@xhire/common";
import { useTranslations } from "next-intl";
import { userEvent } from "storybook/test";

import { browserStorage } from "@/browser/storage";
import { Commands, useCommand } from "@/components/dev/commands";
import { describeSetup } from "@/components/dev/setup";

/** What a page's command does when run: answers, never answers, or fails. */
type Run = () => Promise<void>;

/** A command that works, after a short wait as the server's would. */
async function runAndAnswer(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, msOf("1s")));
}

/** A command that never answers, so it stays running at the foot of the screen. */
function runForever(): Promise<void> {
	return new Promise(() => {});
}

/** A command that fails, saying why, as the server's errors do. */
async function failToRun(): Promise<void> {
	throw new Error("No planned interview for this application");
}

/**
 * The commands an application's page registers, one or more in each of its sections, the
 * rewinds dangerous; each runs `run`. The voice's command has its hint, the default setup.
 */
function PageCommands({ run }: { run: Run }) {
	const t = useTranslations();
	useCommand({
		id: "record-microphone",
		section: "interview",
		label: t("commands.recordMicrophone"),
		run,
	});
	useCommand({
		id: "call-voice",
		section: "interview",
		label: t("call.voiceSetup.command"),
		hint: describeSetup(DEFAULT_SETUP),
		run,
	});
	useCommand({ id: "inspect", section: "inspect", label: t("inspect.command"), run });
	useCommand({
		id: "advance",
		section: "move",
		label: t("commands.advanceToNextStage"),
		run,
	});
	useCommand({
		id: "rewind-to-assessment",
		section: "move",
		label: t("commands.rewindToAssessment"),
		dangerous: true,
		run,
	});
	useCommand({
		id: "rewind-post-technical-invitation",
		section: "move",
		label: t("commands.rewindPostTechnicalInterviewInvitation"),
		dangerous: true,
		run,
	});
	useCommand({
		id: "fill-senior-full-stack",
		section: "fill",
		label: t("commands.fillSeniorFullStack"),
		run,
	});
	return null;
}

/** The page under the palette, its commands registered, each running `run`. */
function Page({ run }: { run: Run }) {
	return (
		<Commands enabled>
			<PageCommands run={run} />
			<div className="h-dvh bg-panel" />
		</Commands>
	);
}

/** Opens the palette with ⌘K, as the recruiter does. */
async function openPalette() {
	await userEvent.keyboard("{Meta>}k{/Meta}");
}

/** The row of the command with this id, in the palette's portal. */
function findRow(id: string): HTMLElement {
	const row = document.querySelector<HTMLElement>(`[data-command="${id}"]`);
	if (row === null) throw new Error(`The command ${id} is not listed`);
	return row;
}

/** Opens the palette, then chooses the command with this id, as a click does. */
function choose(id: string) {
	return async () => {
		await openPalette();
		await userEvent.click(findRow(id));
	};
}

/** The commands this story stars in this browser, by id: one of the page's, and a theme. */
const STARRED = ["fill-senior-full-stack", "theme-dark"];

/**
 * The development tools' command palette, opened with ⌘K as each story loads: the page's commands
 * under their sections, then the palette's own (themes, languages, sign out); starred ones first;
 * filtered as typed, and matching nothing; a dangerous command asking first; a command still
 * running at the foot of the screen; and one that failed, in a toast. The accounts to sign in as
 * come from the server, which Storybook has none of, so none is listed. Languages and themes come
 * from the toolbar.
 */
const meta = {
	title: "Dev/Commands",
	component: Page,
	args: { run: runAndAnswer },
	parameters: { nextjs: { appDirectory: true } },
	beforeEach: () => browserStorage.starred.remove(),
	play: openPalette,
} satisfies Meta<typeof Page>;

export default meta;

/** A story of the palette. */
type Story = StoryObj<typeof meta>;

/** Open: the page's commands by section, then the palette's own; a long label wraps. */
export const Open: Story = {};

/** Two commands starred in this browser, listed first under their own heading. */
export const Starred: Story = {
	beforeEach: () => {
		browserStorage.starred.write(STARRED);
		return () => browserStorage.starred.remove();
	},
};

/** "rewind" typed: only the commands it matches. */
export const Filtered: Story = {
	play: async () => {
		await openPalette();
		await userEvent.keyboard("rewind");
	},
};

/** Typed what no command is: the palette says so. */
export const NoMatches: Story = {
	play: async () => {
		await openPalette();
		await userEvent.keyboard("zzzz");
	},
};

/** A dangerous command chosen: the palette closes and asks before it runs. */
export const Confirming: Story = { play: choose("rewind-to-assessment") };

/** A command that takes a while: it shows running at the foot of the screen. */
export const Running: Story = {
	args: { run: runForever },
	play: choose("fill-senior-full-stack"),
};

/** A command that failed: a toast names it and says why. */
export const Failed: Story = {
	args: { run: failToRun },
	play: choose("fill-senior-full-stack"),
};
