import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { msOf, OAuthClientIdSchema } from "@xhire/common";
import type { ConnectedApp } from "@xhire/db/schemas";

import { AppList } from "@/components/apps";

/** An app connected from `address`, named `name`, last used `ago` before now. */
function appOf({
	address,
	name,
	ago,
}: {
	address: string;
	name: string;
	ago: number;
}): ConnectedApp {
	return {
		clientId: OAuthClientIdSchema.parse(address),
		clientName: name,
		usedAt: Date.now() - ago,
	};
}

/** An app of each age: today, yesterday and a few days ago. */
const APPS = [
	appOf({ address: "https://claude.ai/oauth/mcp-client.json", name: "Claude", ago: msOf("3h") }),
	appOf({
		address: "https://claude.ai/oauth/claude-code-client-metadata",
		name: "Claude Code",
		ago: msOf("30h"),
	}),
	appOf({ address: "https://chatgpt.com/oauth/client.json", name: "ChatGPT", ago: msOf("6d") }),
];

/** A disconnect that works, after a short wait as the server's would. */
async function disconnect(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, msOf("1s")));
}

/** A disconnect that fails, as one does when the network is down. */
async function failToDisconnect(): Promise<void> {
	throw new Error("The network is down");
}

/** The settings' Connected apps section: each app disconnected from its row. */
const meta = {
	title: "Settings/Apps",
	component: AppList,
	/** The App Router, which a disconnect refreshes the page with. */
	parameters: { nextjs: { appDirectory: true } },
	args: { apps: APPS, disconnect },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-160 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AppList>;

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** Several apps connected, of every age. */
export const Several: Story = {};

/** No app connected. */
export const Empty: Story = { args: { apps: [] } };

/** An app whose name is long. */
export const LongName: Story = {
	args: {
		apps: [
			appOf({
				address: "https://agents.example-workspace-platform.com/oauth/client.json",
				name: "Workspace research assistant for hiring teams",
				ago: 0,
			}),
		],
	},
};

/** Disconnecting fails, and says so. */
export const Failing: Story = { args: { disconnect: failToDisconnect } };
