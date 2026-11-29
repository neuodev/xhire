/**
 * The frame every email shares: a card holding the logo, the content and the footer, in the
 * reader's language.
 */
import type { Locale, Localized } from "@xhire/common";
import type { ReactNode } from "react";
import {
	Body,
	Container,
	Head,
	Hr,
	Html,
	Img,
	Link,
	Preview,
	Section,
	Tailwind,
	Text,
} from "react-email";
import { fill, MESSAGES } from "@/messages";
import { TAILWIND } from "@/tailwind";

/** Our site, linked in the footer. */
const SITE_URL = "https://xhire.net";

/** The public xhire-assets R2 bucket. */
const ASSETS_URL = "https://assets.xhire.net";

/** The black logo for the white card, built from `brand/black`: logo/black/ar.png, …/en.png. */
function logoUrl(locale: Locale): string {
	return `${ASSETS_URL}/logo/black/${locale}.png`;
}

/**
 * Shown size of each logo: half the PNG, with 20px tall letters in both. Each
 * brand file draws its letters 100 units tall, so a unit shows at 0.2px:
 *   horizontal.svg, 345.017 x 103.538 → 69 x 21;  arabic.svg, 674.078 x 137.331 → 135 x 27
 */
const LOGO_SIZE_PX: Localized<{ width: number; height: number }> = {
	ar: { width: 135, height: 27 },
	en: { width: 69, height: 21 },
};

/** The card's width in Outlook for Windows, which ignores CSS `max-width`. */
const CARD_WIDTH_PX = 600;

/** Each language's writing direction. */
const DIRECTION: Localized<"rtl" | "ltr"> = { ar: "rtl", en: "ltr" };

/** The job a candidate applied to, which their email is about. */
type Job = {
	/** The job's title: "Senior Backend Engineer". */
	role: string;
	/** The company hiring: "Xhire". */
	company: string;
};

/** Props of {@link Layout}. */
type LayoutProps = {
	/** The language the email is in, which sets its direction. */
	locale: Locale;
	/** The inbox's preview line, shown after the subject. */
	preview: string;
	/** The job the email is about, named in the footer; none for one about the account, a code say. */
	job?: Job;
	/** The template's content, between the logo and the footer. */
	children: ReactNode;
};

/**
 * Wraps a template's content in DESIGN.md's `feature-card`, which repeats `dir` for Gmail. `Body`
 * gets `dir` and `lang` too, as React Email sets it left to right in English otherwise.
 */
export function Layout({ locale, preview, job, children }: LayoutProps) {
	const dir = DIRECTION[locale];
	return (
		<Html lang={locale} dir={dir}>
			<Tailwind config={TAILWIND}>
				<Head />
				<Preview>{preview}</Preview>
				<Body dir={dir} lang={locale} className="m-0 bg-canvas px-4 py-8">
					<Container
						dir={dir}
						width={CARD_WIDTH_PX}
						className="w-full rounded-md border border-solid border-hairline bg-canvas-elevated"
					>
						<Section className="p-8">
							<Img
								src={logoUrl(locale)}
								{...LOGO_SIZE_PX[locale]}
								alt={MESSAGES[locale].layout.name}
								className="mb-6 h-auto max-w-full"
							/>
							{children}
							<Hr className="mt-8 mb-4 border-t-hairline" />
							<Footer locale={locale} job={job} />
						</Section>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}

/** The application the email is about, if any, then our domain, underlined, as `Link` removes it. */
function Footer({
	locale,
	job,
}: {
	/** The email's language. */
	locale: Locale;
	/** The job the email is about; none for one about the account. */
	job?: Job;
}) {
	return (
		<>
			<About locale={locale} job={job} />
			<Text className="m-0 font-sans text-body-sm text-mute">
				<Link href={SITE_URL} className="text-mute underline">
					{new URL(SITE_URL).host}
				</Link>
			</Text>
		</>
	);
}

/** Why the email reached the candidate: the application it is about; nothing without one. */
function About({
	locale,
	job,
}: {
	/** The email's language. */
	locale: Locale;
	/** The job the email is about; none for one about the account. */
	job?: Job;
}) {
	if (job === undefined) return null;
	return (
		<Text className="mt-0 mb-2 font-sans text-body-sm text-mute">
			{fill(MESSAGES[locale].layout.about, job)}
		</Text>
	);
}
