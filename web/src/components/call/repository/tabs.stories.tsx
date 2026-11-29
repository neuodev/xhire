import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CodeXml } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Pane } from "@/components/call/pane";
import { RepositoryTabs } from "@/components/call/repository/tabs";

/**
 * The repository's open files, as Zed's tabs, in the header of the code pane they sit in: several
 * open, one of them active; a single one; none; and more than the header holds, scrolling sideways,
 * their long paths whole on hover. A click opens a tab and its × closes it, as on the call.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Repository/Tabs",
	decorators: [
		(Story) => (
			<div className="flex p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the tabs. */
type Story = StoryObj<typeof meta>;

/** A small rate limiter's open files, the first active. */
const OPEN = ["src/limiter.ts", "README.md", "test/limiter.test.ts"];

/** More files than the header holds, some deep in folders. */
const MANY = [
	"src/limiter.ts",
	"src/buckets/token-bucket-with-sliding-window-refill.ts",
	"src/storage/redis.ts",
	"src/storage/memory.ts",
	"test/limiter.test.ts",
	"test/buckets/token-bucket-with-sliding-window-refill.test.ts",
	"README.md",
	"package.json",
];

/**
 * The tabs in the code pane's header, opening and closing as on the call: closing the active one
 * makes the next the active one, or the one before when it was the last.
 */
function Tabs({ files }: { files: readonly string[] }) {
	const [tabs, setTabs] = useState(files);
	const [active, setActive] = useState(files.at(0) ?? null);

	/** Closes a tab; the active one gives way to its neighbour. */
	function close(path: string) {
		const at = tabs.indexOf(path);
		const left = tabs.filter((tab) => tab !== path);
		setTabs(left);
		if (path === active) setActive(left.at(at) ?? left.at(at - 1) ?? null);
	}

	const t = useTranslations("call.repository");
	return (
		<Pane
			label={t("title")}
			icon={CodeXml}
			className="h-40 w-[36rem]"
			tabs={<RepositoryTabs tabs={tabs} active={active} open={setActive} close={close} />}
		>
			<p dir="ltr" className="p-3 font-mono text-body-sm text-body">
				{active}
			</p>
		</Pane>
	);
}

/** Three files open, the first active. */
export const Open: Story = { render: () => <Tabs files={OPEN} /> };

/** One file open. */
export const Single: Story = { render: () => <Tabs files={["README.md"]} /> };

/** Every file closed: the header holds no tab. */
export const Empty: Story = { render: () => <Tabs files={[]} /> };

/** More files than the header holds: the tabs scroll sideways, each long path whole on hover. */
export const Many: Story = { render: () => <Tabs files={MANY} /> };
