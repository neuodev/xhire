import { type ApplicantDetails, locationLabel } from "@xhire/db/schemas";
import { Download, Link2, type LucideIcon, Mail, Phone } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Avatar } from "@/components/applicants/avatar";
import type { Person } from "@/components/applicants/person";
import { useAmount, useSalaryText } from "@/components/applications/salary";
import { buttonVariants } from "@/components/common/button";
import { toLocale } from "@/i18n/config";

// An applicant's card: who they are, what they ask for, and how to reach them.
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
			<ul className="flex flex-col gap-2">
				{contacts(applicant, email, t("portfolio")).map((contact) => (
					<ContactLink key={contact.label} contact={contact} />
				))}
			</ul>
		</section>
	);
}

function Experience({ years }: { years: number | null }) {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return null;
	return <li>{t("experience", { count: years, years: amount(years) })}</li>;
}

type Contact = { href: string; label: string; icon: LucideIcon };

// The ways to reach the applicant that they filled in.
function contacts(applicant: ApplicantDetails, email: string | null, portfolio: string) {
	const { phone, github, linkedin, portfolio: site } = applicant;
	const all: [string | null, (value: string) => Contact][] = [
		[email, (value) => ({ href: `mailto:${value}`, label: value, icon: Mail })],
		[phone, (value) => ({ href: `tel:${value}`, label: value, icon: Phone })],
		[github, (value) => ({ href: `https://github.com/${value}`, label: "GitHub", icon: Link2 })],
		[
			linkedin,
			(value) => ({ href: `https://www.linkedin.com/in/${value}`, label: "LinkedIn", icon: Link2 }),
		],
		[site, (value) => ({ href: value, label: portfolio, icon: Link2 })],
	];
	return all.flatMap(([value, toContact]) => (value === null ? [] : [toContact(value)]));
}

function ContactLink({ contact }: { contact: Contact }) {
	const Icon = contact.icon;
	const external = contact.href.startsWith("https://");
	return (
		<li>
			<a
				href={contact.href}
				target={external ? "_blank" : undefined}
				rel={external ? "noopener" : undefined}
				data-track="contact-applicant"
				className="flex items-center gap-2 text-body-md text-ink hover:underline"
			>
				<Icon className="size-4 shrink-0 text-mute" aria-hidden />
				<bdi className="truncate">{contact.label}</bdi>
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
