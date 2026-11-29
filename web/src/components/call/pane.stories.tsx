import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CodeXml, FolderTree, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { Pane } from "@/components/call/pane";
import { RepositoryTabs } from "@/components/call/repository/tabs";
import { Button } from "@/components/common/button";

/**
 * One of the technical interview's panes, as Zed lays them out: a surface under a 32px header
 * naming it; with an action at the header's end; with the repository's open files as tabs in the
 * header instead of its name; and with a name too long for it. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Call/Pane",
	decorators: [
		(Story) => (
			<div className="flex p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the pane. */
type Story = StoryObj<typeof meta>;

/** The files the tabs story has open, the first active. */
const TABS = ["src/limiter.ts", "README.md", "test/limiter.test.ts"];

/** What fills a pane in a story: a line of code, set in as the pane's real content is. */
function Body({ text }: { text: string }) {
	return (
		<p dir="ltr" className="p-3 font-mono text-body-sm text-body">
			{text}
		</p>
	);
}

/** The files' pane, under its icon and name. */
function Files() {
	const t = useTranslations("call.repository");
	return (
		<Pane label={t("files")} icon={FolderTree} className="h-80 w-60">
			<Body text="src/limiter.ts" />
		</Pane>
	);
}

/** The code pane with its find button at the header's end, as the call has it. */
function WithFind() {
	const t = useTranslations("call.repository");
	return (
		<Pane
			label={t("title")}
			icon={CodeXml}
			className="h-80 w-[36rem]"
			actions={
				<Button variant="ghost" size="icon-sm" track="repository-find" aria-label={t("find.label")}>
					<Search className="size-4" aria-hidden />
				</Button>
			}
		>
			<Body text="export class Limiter {}" />
		</Pane>
	);
}

/** The code pane, its open files as tabs in its name's place. */
function WithTabs() {
	const t = useTranslations("call.repository");
	return (
		<Pane
			label={t("title")}
			icon={CodeXml}
			className="h-80 w-[36rem]"
			tabs={<RepositoryTabs tabs={TABS} active="src/limiter.ts" open={() => {}} close={() => {}} />}
		>
			<Body text="export class Limiter {}" />
		</Pane>
	);
}

/** A pane under its icon and name. */
export const Named: Story = { render: () => <Files /> };

/** A pane with an action at its header's end: the code pane's find. */
export const Actions: Story = { render: () => <WithFind /> };

/**
 * The code pane, its open files as tabs in the header in its name's place, the name for screen
 * readers only; the header reads left to right in Arabic too.
 */
export const Tabs: Story = { render: () => <WithTabs /> };

/** A name longer than the header holds, cut with an ellipsis. */
export const LongName: Story = {
	render: () => (
		<Pane
			label="Files of the submitted repository, read-only, with every folder it holds"
			icon={FolderTree}
			className="h-80 w-60"
		>
			<Body text="src/limiter.ts" />
		</Pane>
	),
};
