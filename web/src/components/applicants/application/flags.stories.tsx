import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FolderCode } from "lucide-react";
import { useTranslations } from "next-intl";

import type { Flag, Found } from "@/applications/overview";
import { FoundFlags, RowGroup } from "@/components/applicants/application/flags";
import { RowColumns, rowVariants } from "@/components/common/list";

/**
 * What an application was flagged for, where it was found: every kind of flag, each with the
 * details behind it (a month by its name, a number in Western digits and its plural); a single
 * flag; none, which draws nothing; and a group of rows with its count, without one, and with a
 * count of none. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Flags",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="mx-auto flex max-w-3xl flex-col gap-6 bg-panel px-8 py-8">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the flags. */
type Story = StoryObj<typeof meta>;

/** Where LinkedIn's flags are found. */
const ON_LINKEDIN: Found = { tab: "analysis", view: "linkedin" };

/** Where GitHub's flags are found. */
const ON_GITHUB: Found = { tab: "analysis", view: "github" };

/** Where the submission's flags are found. */
const IN_CODE: Found = { tab: "assessment", view: "code" };

/** A gap between roles: no role listed from Apr 2021 to Jan 2022, 9 months. */
const GAP: Flag = {
	kind: "gap",
	details: { from: "2021-04", to: "2022-01", months: 9 },
	found: ON_LINKEDIN,
};

/**
 * Every kind of flag, each with the details its message reads; a profile made this month and one
 * made 2 months ago, for both of new-profile's plurals, and a secret at a path too long for its row.
 */
const EVERY_FLAG: readonly Flag[] = [
	GAP,
	{ kind: "new-profile", details: { months: 2 }, found: ON_LINKEDIN },
	{ kind: "new-profile", details: { months: 0 }, found: ON_LINKEDIN },
	{ kind: "job-hopping", details: { stints: 3 }, found: ON_LINKEDIN },
	{ kind: "silent-profile", details: {}, found: ON_LINKEDIN },
	{ kind: "empty-profile", details: {}, found: ON_LINKEDIN },
	{ kind: "no-photo", details: {}, found: ON_LINKEDIN },
	{
		kind: "experience-mismatch",
		details: { linkedinMonths: 18, statedYears: 5 },
		found: ON_LINKEDIN,
	},
	{ kind: "empty-linkedin", details: {}, found: ON_LINKEDIN },
	{ kind: "empty-github", details: {}, found: ON_GITHUB },
	{ kind: "committed-secret", details: { path: "config/prod.env" }, found: IN_CODE },
	{
		kind: "committed-secret",
		details: { path: "services/payments/deploy/production/credentials/service-account.json" },
		found: IN_CODE,
	},
];

/** Every kind of flag, under their count. */
export const EveryKind: Story = { render: () => <FoundFlags flags={EVERY_FLAG} /> };

/** A single flag. */
export const One: Story = { render: () => <FoundFlags flags={[GAP]} /> };

/** No flags: no group at all. */
export const None: Story = { render: () => <FoundFlags flags={[]} /> };

/** A repository's row, as a group's rows are: its name, then its kind. */
function RepositoryRow({ name, kind }: { name: string; kind: string }) {
	const t = useTranslations("applicants.application.answers.complexity.options");
	return (
		<li className={rowVariants()}>
			<FolderCode aria-hidden className="size-3.5 shrink-0 text-mute" />
			<RowColumns name={name}>{t(kind)}</RowColumns>
		</li>
	);
}

/** Two repositories' rows under the repositories' title, and `count` when given. */
function Repositories({ count }: { count?: number }) {
	const t = useTranslations("applicants.application.analysis");
	return (
		<RowGroup
			icon={<FolderCode aria-hidden className="size-3.5 text-mute" />}
			title={t("repositoriesTitle")}
			count={count}
		>
			<RepositoryRow name="queue-kit" kind="library" />
			<RepositoryRow name="ledger-service" kind="application" />
		</RowGroup>
	);
}

/** A group of rows under its title and count, 1,240 in Western digits. */
export const GroupWithCount: Story = { render: () => <Repositories count={1240} /> };

/** A group of rows under its title alone. */
export const GroupWithoutCount: Story = { render: () => <Repositories /> };

/** A group with a count of none: nothing. */
export const GroupOfNone: Story = { render: () => <Repositories count={0} /> };
