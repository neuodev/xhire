import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AuthSessionIdSchema, msOf, newAuthSessionId, newUserId } from "@xhire/common";
import type { Session } from "@xhire/db/schemas";
import { keys } from "remeda";
import { userEvent } from "storybook/test";

import { BrowserList, PagedBrowserList } from "@/components/browsers";

/** A session of Galal's, last used `ago` before now, in the browser `device` (its user agent). */
function sessionOf({
	id,
	device,
	ago,
}: {
	/** The session's id. */
	id: string;
	/** Its browser's user agent; null when the browser sent none. */
	device: string | null;
	/** How long ago it was last used, in ms. */
	ago: number;
}): Session {
	const lastSeenAt = Date.now() - ago;
	return {
		id: AuthSessionIdSchema.parse(id),
		userId: GALAL,
		orgId: null,
		device,
		createdAt: lastSeenAt,
		lastSeenAt,
		expiresAt: lastSeenAt + msOf("30d"),
		resetExpiresAt: null,
	};
}

/** Whose sessions the stories list. */
const GALAL = newUserId();

/** What each browser's user agent carries after its system, as auth/device.ts reads them. */
const AGENT_BY_BROWSER = {
	chrome: "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
	edge: "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0",
	firefox: "Gecko/20100101 Firefox/145.0",
	opera: "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 OPR/125.0.0.0",
	safari: "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/604.1",
	unknown: "",
};

/** What each system's user agent carries in its brackets. */
const AGENT_BY_SYSTEM = {
	android: "Linux; Android 15",
	ios: "iPhone; CPU iPhone OS 18_1 like Mac OS X",
	linux: "X11; Linux x86_64",
	macos: "Macintosh; Intel Mac OS X 10_15_7",
	windows: "Windows NT 10.0; Win64; x64",
	unknown: "",
};

/**
 * A user agent naming this browser on this system:
 *   ("firefox", "windows") → "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko/20100101 Firefox/145.0"
 */
function agentOf(browser: keyof typeof AGENT_BY_BROWSER, system: keyof typeof AGENT_BY_SYSTEM) {
	return `Mozilla/5.0 (${AGENT_BY_SYSTEM[system]}) ${AGENT_BY_BROWSER[browser]}`;
}

/** This browser, Chrome on macOS, used just now. */
const THIS = sessionOf({
	id: "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90",
	device: agentOf("chrome", "macos"),
	ago: 0,
});

/**
 * Another browser of each age: today, yesterday, a few days and weeks ago; the last sent no user
 * agent, so it reads as an unknown device.
 */
const OTHERS = [
	sessionOf({
		id: "1c7a3d0f-5e2b-4d4c-8b8f-3a6e9d2c7b01",
		device: agentOf("safari", "ios"),
		ago: msOf("3h"),
	}),
	sessionOf({
		id: "2d8b4e1a-6f3c-4e5d-9c9a-4b7f0e3d8c12",
		device: agentOf("firefox", "windows"),
		ago: msOf("30h"),
	}),
	sessionOf({
		id: "3e9c5f2b-7a4d-4f6e-8dab-5c8a1f4e9d23",
		device: agentOf("edge", "windows"),
		ago: msOf("4d"),
	}),
	sessionOf({ id: "4fad6a3c-8b5e-4a7f-9ebc-6d9b2a5fae34", device: null, ago: msOf("27d") }),
];

/** A sign-out that works, after a short wait as the server's would. */
async function signOut(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, msOf("1s")));
}

/** A sign-out that fails, as one does when the network is down. */
async function failToSignOut(): Promise<void> {
	throw new Error("The network is down");
}

/** The settings' Sessions section: the browsers signed in, each signed out from its row. */
const meta = {
	title: "Settings/Browsers",
	component: BrowserList,
	/** The App Router, which a sign-out refreshes the page with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		sessions: [THIS, ...OTHERS],
		current: THIS.id,
		signOutOf: signOut,
		signOutOthers: signOut,
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-160 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BrowserList>;

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** Signed in on several browsers, of every age. */
export const Several: Story = {};

/** Signed in on this browser alone: no row for the others. */
export const ThisOneOnly: Story = { args: { sessions: [THIS] } };

/** A sign-out that never answers, as one still on its way. */
function signOutForever(): Promise<void> {
	return new Promise(() => {});
}

/** Presses the first browser's sign-out, this one's. */
async function signOutFirst({ canvasElement }: { canvasElement: HTMLElement }): Promise<void> {
	const button = canvasElement.querySelector<HTMLElement>('[data-track="sign-out-session"]');
	if (button === null) throw new Error("No browser's sign-out is drawn");
	await userEvent.click(button);
}

/** Signing this browser out fails: it stays in the list, and a toast says so with Try again. */
export const Failing: Story = {
	args: { signOutOf: failToSignOut, signOutOthers: failToSignOut },
	play: signOutFirst,
};

/** Signing this browser out, on its way: its icon is off until the page goes. */
export const SigningOut: Story = { args: { signOutOf: signOutForever }, play: signOutFirst };

/** Every browser auth/device.ts names, unknown last. */
const BROWSERS = keys(AGENT_BY_BROWSER);

/** Every system it names, unknown last. */
const SYSTEMS = keys(AGENT_BY_SYSTEM);

/**
 * A browser of every kind on every system, each a day older than the one before:
 *   6 browsers × 6 systems → 36 rows, Chrome on Android used a day ago … unknown on unknown 36
 */
const EVERY_KIND = BROWSERS.flatMap((browser, row) =>
	SYSTEMS.map((system, column) =>
		sessionOf({
			id: newAuthSessionId(),
			device: agentOf(browser, system),
			ago: msOf("1d") * (row * SYSTEMS.length + column + 1),
		}),
	),
);

/** Signed in on a browser of every kind: a long list, the oldest at its end, then the others' row. */
export const Many: Story = { args: { sessions: [THIS, ...EVERY_KIND] } };

/** A cursor past the first page, as the server hands one with more sessions after it. */
const NEXT = "eyJsYXN0U2VlbkF0IjoxfQ";

/** More browsers than a page: a skeleton row at the list's end while the next page is on its way. */
export const LoadingMore: Story = {
	render: (args) => (
		<PagedBrowserList
			first={{ items: args.sessions, next: NEXT }}
			loadSessions={() => new Promise(() => {})}
			current={args.current}
			signOutOf={args.signOutOf}
			signOutOthers={args.signOutOthers}
		/>
	),
};
