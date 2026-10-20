import { type ApplicantDetails, locationLabel } from "@xhire/db/schemas";
import { Download, Globe } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { ComponentType } from "react";

import { Avatar } from "@/components/applicants/avatar";
import { type ContactKind, CopyContact } from "@/components/applicants/copy";
import type { Person } from "@/components/applicants/person";
import { useAmount, useSalaryText } from "@/components/applications/salary";
import { GitHub, LinkedIn } from "@/components/brands";
import { buttonVariants } from "@/components/common/button";
import { toLocale } from "@/i18n/config";

// An applicant's card: who they are, what they ask for, how to reach them, and their profiles
// as a row of icons.
export function Profile({
	applicant,
	person,
	name,
}: {
	applicant: ApplicantDetails;
	person: Person | null;
	name: string;
}) {
	const t = useTranslations("applicants");
	const format = useFormatter();
	const locale = toLocale(useLocale());
	const date = format.dateTime(applicant.createdAt, { dateStyle: "medium" });
	const salary = useSalaryText(applicant);
	const email = person === null ? null : person.email;

	return (
		<section className="flex flex-col gap-5 rounded-md border border-hairline bg-canvas-elevated p-6">
			<header className="flex items-center gap-4">
				<Avatar person={person} size={56} />
				<h1 className="text-heading-md text-ink">
					<bdi>{name}</bdi>
				</h1>
			</header>
			<ul className="flex flex-col gap-1 text-body-md text-body">
				<li>
					<bdi>{locationLabel(applicant.location, locale)}</bdi>
				</li>
				<Experience years={applicant.experienceYears} />
				<li>{salary}</li>
				<li>{t("appliedOn", { date })}</li>
			</ul>
			<ul className="-mx-2 flex flex-col items-start">
				{contacts(applicant, email).map((contact) => (
					<CopyContact key={contact.kind} kind={contact.kind} value={contact.value} />
				))}
			</ul>
			<Profiles links={profiles(applicant, t("portfolio"))} />
		</section>
	);
}

function Experience({ years }: { years: number | null }) {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return null;
	return <li>{t("experience", { count: years, years: amount(years) })}</li>;
}

/** The ways to reach the applicant that they filled in, their email and phone, to copy. */
function contacts(applicant: ApplicantDetails, email: string | null) {
	const all: { kind: ContactKind; value: string | null }[] = [
		{ kind: "email", value: email },
		{ kind: "phone", value: applicant.phone },
	];
	return all.flatMap(({ kind, value }) => (value === null ? [] : [{ kind, value }]));
}

/**
 * A link to where the applicant's work is: where it goes, its name (for screen readers and the
 * tooltip, as it shows only its icon), and its icon (a lucide icon, or a brand's mark for
 * GitHub and LinkedIn). Both kinds of icon hide themselves from screen readers.
 */
type ProfileLink = { href: string; label: string; icon: ComponentType<{ className?: string }> };

/** Where the applicant's work is, shown as icons only: GitHub, LinkedIn, their portfolio. */
function profiles(applicant: ApplicantDetails, portfolio: string) {
	const { github, linkedin, portfolio: site } = applicant;
	const all: [string | null, (value: string) => ProfileLink][] = [
		[github, (value) => ({ href: `https://github.com/${value}`, label: "GitHub", icon: GitHub })],
		[
			linkedin,
			(value) => ({
				href: `https://www.linkedin.com/in/${value}`,
				label: "LinkedIn",
				icon: GreyLinkedIn,
			}),
		],
		[site, (value) => ({ href: value, label: portfolio, icon: Globe })],
	];
	return all.flatMap(([value, toLink]) => (value === null ? [] : [toLink(value)]));
}

/** LinkedIn's mark in the text colour, greyed like the other links' icons, not in its blue. */
function GreyLinkedIn({ className }: { className?: string }) {
	return <LinkedIn className={className} mono />;
}

/** The profiles the applicant gave, as a row of grey icons, or nothing when they gave none. */
function Profiles({ links }: { links: ProfileLink[] }) {
	if (links.length === 0) return null;
	return (
		<ul className="-ms-2 flex items-center gap-1">
			{links.map((link) => (
				<ProfileIcon key={link.label} link={link} />
			))}
		</ul>
	);
}

/** One profile as an icon-only link, opening in a new tab; its name is its tooltip. */
function ProfileIcon({ link }: { link: ProfileLink }) {
	const Icon = link.icon;
	return (
		<li>
			<a
				href={link.href}
				target="_blank"
				rel="noopener"
				aria-label={link.label}
				title={link.label}
				data-track="contact-applicant"
				className={buttonVariants({ variant: "ghost", size: "icon" })}
			>
				<Icon className="size-4.5" />
			</a>
		</li>
	);
}

// The CV the applicant sent: its name opens it in a new tab, and a button downloads it. Wider
// screens preview it inline; phone browsers can't show a PDF in a frame.
export function CvPreview({ src, name }: { src: string; name: string }) {
	const t = useTranslations("applicants");
	return (
		<section className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			<header className="flex items-center justify-between gap-4 border-hairline px-6 py-3 md:border-b">
				<a
					href={src}
					target="_blank"
					rel="noopener"
					data-track="open-cv"
					className="truncate text-label-sm text-ink hover:underline"
				>
					<bdi>{name}</bdi>
				</a>
				<a
					href={src}
					download={name}
					data-track="download-cv"
					className={buttonVariants({ variant: "secondary" })}
				>
					<Download className="size-4" aria-hidden />
					{t("download")}
				</a>
			</header>
			<iframe src={src} title={t("cv")} className="hidden h-[75vh] w-full md:block" />
		</section>
	);
}
