import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AuthSessionIdSchema, msOf, newUserId } from "@xhire/common";
import type { Session } from "@xhire/db/schemas";

import { BrowserList } from "@/components/browsers";

/** A session of Galal's, last used `ago` before now, on `device`. */
function sessionOf({ id, device, ago }: { id: string; device: string; ago: number }): Session {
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

/** This browser, used just now. */
const THIS = sessionOf({
	id: "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90",
	device: "Chrome on macOS",
	ago: 0,
});

/** Another browser of each age: today, yesterday, a few days and weeks ago. */
const OTHERS = [
	sessionOf({
		id: "1c7a3d0f-5e2b-4d4c-8b8f-3a6e9d2c7b01",
		device: "Safari on iOS",
		ago: msOf("3h"),
	}),
	sessionOf({
		id: "2d8b4e1a-6f3c-4e5d-9c9a-4b7f0e3d8c12",
		device: "Firefox on Windows",
		ago: msOf("30h"),
	}),
	sessionOf({
		id: "3e9c5f2b-7a4d-4f6e-8dab-5c8a1f4e9d23",
		device: "Edge on Windows",
		ago: msOf("4d"),
	}),
	sessionOf({ id: "4fad6a3c-8b5e-4a7f-9ebc-6d9b2a5fae34", device: "Unknown", ago: msOf("27d") }),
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

/** Signing out fails, and says so. */
export const Failing: Story = {
	args: { signOutOf: failToSignOut, signOutOthers: failToSignOut },
};
