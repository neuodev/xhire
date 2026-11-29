import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FileText } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Pending } from "@/components/common/pending";

/**
 * Inside a link, the marker of its navigation under way, which the link's own style reads
 * (has-data-pending) to look current from the click on, as the sidebar's links and the
 * application's pager do. It draws nothing itself: idle, there is no marker, and the link looks as
 * it is. Storybook's router never leaves the page, so no navigation is ever under way here: the
 * marker shows only in the app, while the next page loads. Themes come from the toolbar.
 */
const meta = {
	title: "Common/Pending",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="w-60 p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the marker. */
type Story = StoryObj<typeof meta>;

/**
 * A link whose style reads the marker, as the sidebar's does: filled while its navigation is under
 * way, as it is while hovered.
 */
const LINK =
	"flex h-7 items-center gap-2 rounded-[8px] ps-2 pe-[9px] text-ui-label text-sidebar-text transition-colors duration-150 hover:bg-nav-hover hover:text-ink has-data-pending:bg-nav-active has-data-pending:text-ink";

/** A link with the marker inside it. */
function PendingLink() {
	const t = useTranslations("sidebar");
	return (
		<Link href="/c/applications" data-track="story-pending" className={LINK}>
			<FileText className="size-4" aria-hidden />
			{t("applications")}
			<Pending />
		</Link>
	);
}

/** Idle: no navigation under way, so no marker, and the link as it is. */
export const Idle: Story = { render: () => <PendingLink /> };
