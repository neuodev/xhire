import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";

import { EmptyApplicants } from "@/components/applicants/empty";
import { Button } from "@/components/common/button";
import { Empty } from "@/components/common/empty";
import { NoMatches } from "@/components/common/filters";

/**
 * A page while it has nothing to list, as Linear introduces an empty page: its picture, its name,
 * what it is for and the way to make the first; one with nothing to do about it (a closed job's
 * applicants), with no action; and one whose name says it all (no applicant matches a search),
 * with no intro either. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Empty",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** No one applied to an open job yet: its picture, name, intro, and an action. */
function WithAction() {
	const t = useTranslations("applicants");
	return (
		<Empty
			picture={<EmptyApplicants closed={false} />}
			title={t("empty.title")}
			intro={t("empty.body")}
			action={<Button track="story-empty">{t("copy")}</Button>}
		/>
	);
}

/** A closed job no one applied to: nothing to do about it. */
function WithoutAction() {
	const t = useTranslations("applicants.empty");
	return <Empty picture={<EmptyApplicants closed />} title={t("title")} intro={t("closed")} />;
}

/** No applicant matches a search: its name says it all. */
function TitleOnly() {
	const t = useTranslations("applicants");
	return <Empty picture={<NoMatches />} title={t("noMatch", { query: "Galal" })} />;
}

/** A picture, a name, an intro and an action. */
export const Full: Story = { render: () => <WithAction /> };

/** No action, so nothing under the words. */
export const NoAction: Story = { render: () => <WithoutAction /> };

/** No intro and no action: the name alone under the picture. */
export const NoIntro: Story = { render: () => <TitleOnly /> };
