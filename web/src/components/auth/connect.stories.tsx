import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";

import { ConnectAppCard, ConnectAppSkeleton, UnknownApp } from "@/components/auth/connect";
import { ToastAction } from "@/components/common/toaster";

/** Our failure to connect the app, as the page shows it: the toast with Try again, kept on screen. */
function FailedAnswer() {
	const t = useTranslations("auth.connect");
	useEffect(() => {
		const action = (
			<ToastAction track="retry-connect-app" onClick={() => {}}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t("failed", { app: "ChatGPT" }), { duration: Number.POSITIVE_INFINITY, action });
	}, [t]);
	return null;
}

/** The consent page an MCP client sends the user to, in each of its states, as stills. */
const meta = {
	title: "Auth/Connect app",
	component: ConnectAppCard,
	args: {
		app: { name: "ChatGPT", host: "chatgpt.com" },
		email: "galal@xhire.net",
		cancelUrl: "https://chatgpt.com/connector_platform_oauth_redirect?error=access_denied",
		busy: false,
		onConnect: () => {},
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ConnectAppCard>;

export default meta;

/** A story of the consent card. */
type Story = StoryObj<typeof meta>;

/** ChatGPT asking to act as the account. */
export const Asking: Story = {};

/** Connecting: busy until the browser leaves for the app. */
export const Connecting: Story = { args: { busy: true } };

/** Our side failed: the button ready again, and the toast whose Try again connects again. */
export const Failed: Story = {
	decorators: [
		(Story) => (
			<>
				<Story />
				<FailedAnswer />
			</>
		),
	],
};

/** An app with no name of its own, named by its host, on a long one: it wraps inside the card. */
export const LongHost: Story = {
	args: {
		app: {
			name: "mcp-client.engineering.tools.xhire-partner.com",
			host: "mcp-client.engineering.tools.xhire-partner.com",
		},
		email: "abdelrahman.mohamed.elsayed.hassan@engineering.xhire.net",
	},
};

/** A request whose app, or the address it would send the user back to, we can't trust. */
export const Unknown: Story = { render: () => <UnknownApp /> };

/** The card's skeleton, labelled in the toolbar's language, as the page's loading.tsx labels it. */
function LoadingCard() {
	const t = useTranslations("loading");
	return <ConnectAppSkeleton label={t("page")} />;
}

/** While the app's document is read: the card in its shape. */
export const Loading: Story = { render: () => <LoadingCard /> };
