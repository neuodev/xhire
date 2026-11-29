import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { egp } from "@xhire/common";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Money } from "@/components/billing/money";
import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import { LanguageSelect, ThemeSelect } from "@/components/interface";
import { SettingsTabs } from "@/components/recruiters/tabs";
import {
	type SectionSkeleton,
	SettingEmpty,
	SettingField,
	SettingRow,
	Settings,
	SettingsCard,
	SettingsRows,
	SettingsSection,
	SettingsSectionSkeleton,
	SettingsSkeleton,
} from "@/components/settings";
import { toLocale } from "@/i18n/config";

/** The billing page's sections while they load: the credit's rows, the spending's table, history. */
const BILLING_SECTIONS: readonly SectionSkeleton[] = [
	{ id: "credit", rows: ["available", "top-up"] },
	{ id: "usage", rows: ["one", "two", "total"], shape: "table" },
	{ id: "history", rows: ["one", "two", "three", "four"] },
];

/** The profile's sections while they load: about, experience, links, then the CVs as files. */
const PROFILE_SECTIONS: readonly SectionSkeleton[] = [
	{ id: "about", rows: ["photo", "first", "last", "phone", "city"] },
	{ id: "experience", rows: ["years", "skills"] },
	{ id: "links", rows: ["github", "linkedin", "portfolio"] },
	{ id: "cvs", rows: ["cv"], shape: "files" },
];

/** The spending's table while it loads, alone, as a company's page in /admin lays it out. */
const USAGE_SECTION: SectionSkeleton = {
	id: "usage",
	rows: ["one", "two", "three", "total"],
	shape: "table",
};

/** The company's credit available for its next candidates: 102,432 EGP. */
const AVAILABLE = egp(102_432).units;

/** Its credit held for candidates in a stage now: 4,800 EGP. */
const HELD = egp(4800).units;

/** What a job's screenings cost in the spending's table: 1,200 EGP. */
const SPENT = egp(1200).units;

/** The days the spending's card covers, as billing's title says them. */
const USAGE_DAYS = 30;

/** A member's name longer than the row, and his email after it. */
const LONG_MEMBER = {
	name: "Abdelrahman Mostafa Abdelaziz El-Sayed Abdelrahman",
	email: "abdelrahman.mostafa.abdelaziz.elsayed@nile-valley-engineering.com",
};

/**
 * A settings page as Linear lays out its preferences: a 640px column, its title, then sections of
 * rows, a setting's control at each row's end; with tabs under the title, a hint and the navbar's
 * actions; a card holding a table, an empty card, the profile's fields with their widths and
 * errors, long names and hints wrapping; and each page's skeleton while it loads. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Settings/Page",
	component: Account,
	/** The App Router, which the tabs read the open tab from. */
	parameters: { nextjs: { appDirectory: true } },
	args: { tabs: false },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Account>;

export default meta;

/** A story of the settings. */
type Story = StoryObj<typeof meta>;

/** The settings' Account page: Interface's language and theme, with the recruiter's tabs. */
function Account({ tabs }: { tabs: boolean }) {
	const t = useTranslations("settings");
	return (
		<Settings title={t("title")} tabs={<Tabs show={tabs} />}>
			<Interface />
		</Settings>
	);
}

/** The recruiter's tabs, Account and Company; none on the other sides. */
function Tabs({ show }: { show: boolean }) {
	if (!show) return null;
	return <SettingsTabs />;
}

/** The Interface section: the language and theme, each a select at its row's end. */
function Interface() {
	const t = useTranslations("settings");
	const locale = toLocale(useLocale());
	return (
		<SettingsSection title={t("interface")}>
			<SettingRow label={t("language")} hint={t("languageHint")}>
				<LanguageSelect locale={locale} />
			</SettingRow>
			<SettingRow label={t("theme")} hint={t("themeHint")}>
				<ThemeSelect theme="system" />
			</SettingRow>
		</SettingsSection>
	);
}

/** The candidate's or an admin's settings: the title, then Interface. */
export const Plain: Story = {};

/** The recruiter's settings, Account and Company tabs under the title. */
export const WithTabs: Story = { args: { tabs: true } };

/** A page with a hint under its title and an action at the navbar's end, over its credit. */
export const HintAndActions: StoryObj<typeof Billing> = { render: () => <Billing /> };

/** Billing, said what it is for under its title, Add credit at the navbar's end. */
function Billing() {
	const t = useTranslations();
	return (
		<Settings
			title={t("billing.title")}
			hint={t("pricing.description")}
			actions={
				<Button size="sm" track="story-top-up">
					{t("billing.credit.topUp")}
				</Button>
			}
		>
			<SettingsSection title={t("billing.credit.title")}>
				<SettingRow label={t("billing.credit.available")} hint={t("billing.credit.availableHint")}>
					<span className="text-body-md text-ink">
						<Money egp={AVAILABLE} />
					</span>
				</SettingRow>
				<SettingRow label={t("billing.credit.held")} hint={t("billing.credit.heldHint")}>
					<span className="text-body-md text-ink">
						<Money egp={HELD} />
					</span>
				</SettingRow>
			</SettingsSection>
		</Settings>
	);
}

/** The settings' column without its page, for a part alone. */
function Column({ children }: { children: ReactNode }) {
	return <div className="mx-auto flex max-w-160 flex-col gap-8 px-8 py-16">{children}</div>;
}

/** A section with an action at its heading's end: the company's members, and Invite. */
export const SectionWithAction: StoryObj<typeof Members> = {
	render: () => <Members name="Galal Ahmed" email="galal@xhire.net" />,
};

/** A member's name and email longer than the row: the name wraps, his role stays at the end. */
export const LongContent: StoryObj<typeof Members> = {
	render: () => <Members name={LONG_MEMBER.name} email={LONG_MEMBER.email} />,
};

/** The company's members, the first one as given, Omar after him, Invite at the heading's end. */
function Members({ name, email }: { name: string; email: string }) {
	const t = useTranslations("settings.company");
	const roles = useTranslations("admin.company.roles");
	return (
		<Column>
			<SettingsSection
				title={t("members")}
				action={
					<Button variant="secondary" size="sm" track="story-invite">
						{t("invitations.invite")}
					</Button>
				}
			>
				<SettingRow label={`${name} · ${t("you")}`} hint={email}>
					<Button variant="secondary" size="sm" track="story-role">
						{roles("admin")}
					</Button>
				</SettingRow>
				<SettingRow label="Omar Khaled" hint="omar@xhire.net">
					<Button variant="secondary" size="sm" track="story-role">
						{roles("member")}
					</Button>
				</SettingRow>
			</SettingsSection>
		</Column>
	);
}

/** A card with nothing to list: its one grey row. */
export const Empty: StoryObj<typeof History> = { render: () => <History /> };

/** The billing's transactions before there are any. */
function History() {
	const t = useTranslations("billing.history");
	return (
		<Column>
			<SettingsSection title={t("title")}>
				<SettingEmpty>{t("empty")}</SettingEmpty>
			</SettingsSection>
		</Column>
	);
}

/** A card holding something other than rows: billing's table of spending. */
export const Card: StoryObj<typeof Usage> = { render: () => <Usage /> };

/** The spending of the last 30 days, a table in its card. */
function Usage() {
	const t = useTranslations("billing");
	return (
		<Column>
			<SettingsCard title={t("usage.title", { days: USAGE_DAYS })}>
				<table className="w-full text-body-sm">
					<thead className="text-label-sm text-mute">
						<tr className="h-9">
							<th className="px-4 text-start font-medium">{t("usage.job")}</th>
							<th className="px-4 text-start font-medium">{t("usage.stage")}</th>
							<th className="px-4 text-end font-medium">{t("usage.spent")}</th>
						</tr>
					</thead>
					<tbody className="text-ink">
						<tr className="h-9 border-card-ring border-t-[0.5px]">
							<td className="px-4">Senior Backend Engineer</td>
							<td className="px-4">{t("stages.screening")}</td>
							<td className="px-4 text-end">
								<Money egp={SPENT} />
							</td>
						</tr>
					</tbody>
				</table>
			</SettingsCard>
		</Column>
	);
}

/**
 * A card of fields with no heading over it, as the profile edits its own: a text field (180px), a
 * link (256px) and a list (384px); the first name emptied, its error under it.
 */
export const Fields: StoryObj<typeof Profile> = { render: () => <Profile /> };

/** The profile's fields: first name, GitHub and skills, each at its width. */
function Profile() {
	const t = useTranslations("profile");
	const [first, setFirst] = useState("");
	const [github, setGithub] = useState("galal-ahmed");
	const [skills, setSkills] = useState("React, TypeScript, Go");
	return (
		<Column>
			<SettingsRows>
				<SettingField id="first" label={t("fields.firstName")} error={t("errors.required")}>
					<Input
						id="first"
						value={first}
						onChange={(event) => setFirst(event.target.value)}
						placeholder={t("placeholders.firstName")}
						aria-invalid
					/>
				</SettingField>
				<SettingField id="github" label={t("fields.github")} width="link" error={undefined}>
					<Input id="github" value={github} onChange={(event) => setGithub(event.target.value)} />
				</SettingField>
				<SettingField
					id="skills"
					label={t("fields.skills")}
					hint={t("hints.skills")}
					width="list"
					error={undefined}
				>
					<Input id="skills" value={skills} onChange={(event) => setSkills(event.target.value)} />
				</SettingField>
			</SettingsRows>
		</Column>
	);
}

/** The settings while they load: Interface's two rows, Sessions' one. */
export const Loading: StoryObj<typeof SettingsLoading> = {
	render: () => <SettingsLoading tabs={false} />,
};

/** The recruiter's settings while they load, the tabs already there. */
export const LoadingWithTabs: StoryObj<typeof SettingsLoading> = {
	render: () => <SettingsLoading tabs />,
};

/** The settings' skeleton, with the recruiter's tabs or without. */
function SettingsLoading({ tabs }: { tabs: boolean }) {
	const t = useTranslations("settings");
	return <SettingsSkeleton title={t("title")} tabs={<Tabs show={tabs} />} label={t("loading")} />;
}

/** Billing while it loads: its credit's rows, its spending as a table, its history. */
export const BillingLoading: StoryObj<typeof SettingsSkeleton> = {
	render: () => <Skeletons namespace="billing" sections={BILLING_SECTIONS} />,
};

/** The profile while it loads: its fields, then its CV as a file over the drop zone. */
export const ProfileLoading: StoryObj<typeof SettingsSkeleton> = {
	render: () => <Skeletons namespace="profile" sections={PROFILE_SECTIONS} />,
};

/** A page's skeleton of `sections`, titled and announced in the copy of `namespace`. */
function Skeletons({
	namespace,
	sections,
}: {
	namespace: "billing" | "profile";
	sections: readonly SectionSkeleton[];
}) {
	const t = useTranslations(namespace);
	return <SettingsSkeleton title={t("title")} label={t("loading")} sections={sections} />;
}

/** One section loading alone, as a company's page lays out its own: the spending's table. */
export const SectionLoading: StoryObj<typeof SettingsSectionSkeleton> = {
	render: () => (
		<Column>
			<SettingsSectionSkeleton section={USAGE_SECTION} />
		</Column>
	),
};
