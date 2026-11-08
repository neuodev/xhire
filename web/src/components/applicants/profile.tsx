/**
 * An applicant's page, laid out as Linear lays out an issue (common/document.tsx): their photo and
 * name as the document's title, and beside it a rail of cards: how far they got, then what they
 * told us.
 *
 *   ┌ Stage        ◇ Assessment         ┐  → their row's stage and state on the list
 *   │ State        ● Evaluated          │
 *   └───────────────────────────────────┘
 *   ┌ Properties ──────────────────────┐
 *   │ Location     Nasr City, Cairo     │
 *   │ Experience   6 yrs                │
 *   │ Salary       20,000–30,000 EGP/mo │
 *   │ Applied      Oct 20, 2026         │
 *   └───────────────────────────────────┘
 *   ┌ Email        galal@example.com ⧉ ┐
 *   │ Phone        +201552832217        │
 *   └───────────────────────────────────┘
 *   ┌ CV           ▤ View CV            ┐  → the CV over the page (applicants/cv.tsx)
 *   │ GitHub       ◯ galal-ahmed        │
 *   │ LinkedIn     in galal-ahmed       │
 *   │ Portfolio    ⊕ galal.dev          │
 *   └───────────────────────────────────┘
 *   ┌ Skills                            ┐
 *   │ (Next.js) (PostgreSQL) (Docker)   │
 *   └───────────────────────────────────┘
 */

import {
	type ApplicantDetails,
	type ApplicantProgress,
	locationLabel,
	type ViewedApplicant,
} from "@xhire/db/schemas";
import { Globe } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { ComponentType } from "react";

import { Avatar } from "@/components/applicants/avatar";
import { CopyContact } from "@/components/applicants/copy";
import { type CvFile, CvValue } from "@/components/applicants/cv";
import type { Person } from "@/components/applicants/person";
import { StateMark } from "@/components/applicants/properties";
import { useAmount } from "@/components/applications/salary";
import { GitHub, LinkedIn } from "@/components/brands";
import {
	DocumentTitle,
	MarkedValue,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { StageIcon } from "@/components/common/stage";
import { SkillList } from "@/components/jobs/overview";
import { toLocale } from "@/i18n/config";

/**
 * The size of the applicant's photo beside their name, in px: DESIGN.md's largest user avatar
 * (§7), as tall as the title's line.
 */
const AVATAR_SIZE = 32;

/** The document's title: the applicant's photo, then their name as the page's heading. */
export function ApplicantTitle({ person, name }: { person: Person | null; name: string }) {
	return (
		<div className="flex items-center gap-3">
			<Avatar person={person} size={AVATAR_SIZE} />
			<DocumentTitle value={name} />
		</div>
	);
}

/**
 * The rail beside the document: how far the applicant got, their properties, how to reach them,
 * their CV and where their work is, and their skills, each card left out while it has nothing to
 * hold.
 */
export function ApplicantProperties({
	applicant,
	person,
	cv,
}: {
	applicant: ViewedApplicant;
	person: Person | null;
	/** The CV they sent, opened from the links' card. */
	cv: CvFile;
}) {
	const t = useTranslations();
	return (
		<Properties label={t("applicants.fields.label")}>
			<PropertyCard>
				<Progress progress={applicant.progress} />
			</PropertyCard>
			<PropertyCard title={t("document.properties")}>
				<Details applicant={applicant} />
			</PropertyCard>
			<PropertyCard>
				<Contact label={t("applicants.fields.email")} value={emailOf(person)} />
				<Contact label={t("applicants.fields.phone")} value={applicant.phone} />
			</PropertyCard>
			<PropertyCard>
				<Property label={t("applicants.cv")}>
					<CvValue cv={cv} />
				</Property>
				<Links applicant={applicant} />
			</PropertyCard>
			<PropertyCard>
				<Skills applicant={applicant} />
			</PropertyCard>
		</Properties>
	);
}

/**
 * The applicant's stage and their state in it, marked as their row on the list marks them (its
 * stage's icon, and StateMark).
 */
function Progress({ progress }: { progress: ApplicantProgress }) {
	const t = useTranslations();
	return (
		<>
			<Property label={t("applicants.fields.stage")}>
				<MarkedValue mark={<StageIcon stage={progress.stage} />}>
					{t(`billing.stages.${progress.stage}`)}
				</MarkedValue>
			</Property>
			<Property label={t("applicants.fields.state")}>
				<MarkedValue mark={<StateMark state={progress.state} />}>
					{t(`applicants.states.${progress.state}`)}
				</MarkedValue>
			</Property>
		</>
	);
}

/**
 * Where the applicant lives, their years of experience when they gave them, the salary they ask
 * for, and the day they applied.
 */
function Details({ applicant }: { applicant: ApplicantDetails }) {
	const t = useTranslations("applicants");
	const format = useFormatter();
	const locale = toLocale(useLocale());
	const salary = useSalary(applicant);
	const years = useYears(applicant.experienceYears);

	/** The day they applied, in Western digits: "Oct 20, 2026", "20 أكتوبر 2026". */
	const applied = format.dateTime(applicant.createdAt, {
		dateStyle: "medium",
		numberingSystem: "latn",
	});
	return (
		<>
			<Property label={t("fields.location")}>{locationLabel(applicant.location, locale)}</Property>
			<Property label={t("fields.experience")}>{years}</Property>
			<Property label={t("fields.salary")}>{salary}</Property>
			<Property label={t("fields.applied")}>{applied}</Property>
		</>
	);
}

/** Years of experience as the rail says them: 6 → "6 yrs"; null when they never gave them. */
function useYears(years: number | null): string | null {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return null;
	return t("years", { count: years, years: amount(years) });
}

/**
 * The salary asked for, in full, in its currency, a month:
 *   20000–30000 → "20,000–30,000 EGP/month";  25000–25000 → "25,000 EGP/month"
 */
function useSalary({ salaryMin, salaryMax }: ApplicantDetails): string {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (salaryMin === salaryMax) return t("salary", { amount: amount(salaryMin) });
	return t("salary", { amount: `${amount(salaryMin)}–${amount(salaryMax)}` });
}

/** The applicant's email, from their account; null for a deleted one. */
function emailOf(person: Person | null): string | null {
	if (person === null) return null;
	return person.email;
}

/** A way to reach the applicant under its label, copied by a click; left out when they gave none. */
function Contact({ label, value }: { label: string; value: string | null }) {
	if (value === null) return null;
	return (
		<Property label={label}>
			<CopyContact value={value} />
		</Property>
	);
}

/**
 * A link to where the applicant's work is: its label in the rail, where it goes, what it shows
 * (the handle, or the site's address without its scheme), and its icon (a lucide icon, or a
 * brand's mark for GitHub and LinkedIn).
 */
type WorkLink = {
	label: string;
	href: string;
	text: string;
	icon: ComponentType<{ className?: string }>;
};

/** Where the applicant's work is, as far as they gave it: GitHub, LinkedIn, their portfolio. */
function Links({ applicant }: { applicant: ApplicantDetails }) {
	const t = useTranslations("applicants.fields");
	const links = workLinks(applicant, t("portfolio"));
	return links.map((link) => <LinkProperty key={link.label} link={link} />);
}

/**
 * The links the applicant gave, each from the handle or address they typed:
 *   github "galal-ahmed" → https://github.com/galal-ahmed, shown "galal-ahmed"
 *   portfolio "https://galal.dev/" → https://galal.dev/, shown "galal.dev"
 */
function workLinks(applicant: ApplicantDetails, portfolio: string): WorkLink[] {
	const { github, linkedin, portfolio: site } = applicant;
	const all: [string | null, (value: string) => WorkLink][] = [
		[
			github,
			(value) => ({
				label: "GitHub",
				href: `https://github.com/${value}`,
				text: value,
				icon: GitHub,
			}),
		],
		[
			linkedin,
			(value) => ({
				label: "LinkedIn",
				href: `https://www.linkedin.com/in/${value}`,
				text: value,
				icon: GreyLinkedIn,
			}),
		],
		[site, (value) => ({ label: portfolio, href: value, text: bareAddress(value), icon: Globe })],
	];
	return all.flatMap(([value, toLink]) => (value === null ? [] : [toLink(value)]));
}

/**
 * An address as it reads without its scheme, "www." or trailing slash:
 *   "https://www.galal.dev/" → "galal.dev";  "http://galal.dev/work" → "galal.dev/work"
 */
function bareAddress(address: string): string {
	return address.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** LinkedIn's mark in the text colour, greyed like the other links' icons, not in its blue. */
function GreyLinkedIn({ className }: { className?: string }) {
	return <LinkedIn className={className} mono />;
}

/**
 * A link under its label, opening in a new tab: its icon, then its handle or address, filled on
 * hover as a property's value is.
 */
function LinkProperty({ link }: { link: WorkLink }) {
	const Icon = link.icon;
	return (
		<Property label={link.label}>
			<a
				href={link.href}
				target="_blank"
				rel="noopener"
				title={link.href}
				data-track="contact-applicant"
				className="flex h-7 w-fit max-w-full items-center gap-2 rounded-pill px-2 text-body-md text-ink transition-colors hover:bg-ghost-hover"
			>
				<Icon className="size-3.5 shrink-0 text-mute" />
				<bdi dir="ltr" className="min-w-0 truncate">
					{link.text}
				</bdi>
			</a>
		</Property>
	);
}

/** The applicant's skills, strongest first, under their label; left out while they have none. */
function Skills({ applicant }: { applicant: ApplicantDetails }) {
	const t = useTranslations("applicants.fields");
	const locale = toLocale(useLocale());
	if (applicant.skills.length === 0) return null;
	return (
		<Property label={t("skills")} layout="stack">
			<SkillList skills={applicant.skills} locale={locale} />
		</Property>
	);
}
