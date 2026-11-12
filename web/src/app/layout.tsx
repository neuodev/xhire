import { DirectionProvider } from "@base-ui/react/direction-provider";
import previewAr from "@brand/preview/ar.png";
import previewEn from "@brand/preview/en.png";
import { ClerkProvider } from "@clerk/nextjs";
import { route } from "@xhire/common";
import type { Metadata } from "next";
import { Geist_Mono, Rubik } from "next/font/google";
import { cookies } from "next/headers";
import type { StaticImageData } from "next/image";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { readIdentity } from "@/analytics/identity";
import { Analytics } from "@/analytics/provider";
import { clerkAppearance } from "@/auth/appearance";
import { clerkLocalization } from "@/auth/localization";
import { hasDevTools } from "@/auth/preview";
import { Toaster } from "@/components/common/toaster";
import { Commands } from "@/components/dev/commands";
import { direction, isLocale, type Locale, toLocale } from "@/i18n/config";
import { paneSizes } from "@/panes/config";
import { appOrigin } from "@/server/links";
import { THEME_COOKIE, toTheme } from "@/theme/config";

import "./globals.css";

/**
 * Self-hosted at build time by next/font: Rubik for text in both languages, its Latin and Arabic
 * letters at every weight (300 to 900), and Geist Mono for code. globals.css orders them into
 * --font-sans and --font-mono by family name; the classes below only make sure their @font-face
 * rules ship.
 */
const rubik = Rubik({ subsets: ["latin", "arabic"], variable: "--font-rubik" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

/**
 * The image a link to us shows when shared (WhatsApp, LinkedIn, X, …): the white logo on the
 * dark canvas, in each language. 1200×630 is the 1.91:1 size every platform shows in full; the
 * logo fits the middle 630×630, so the square crops some platforms make still hold all of it.
 */
const PREVIEWS: Record<Locale, StaticImageData> = { ar: previewAr, en: previewEn };

/**
 * The page's title, description and link preview, in the visitor's language. A platform
 * fetching the link sends no cookie, so the preview's language comes from its crawler's
 * Accept-Language, and Arabic when it sends none (see i18n/request.ts): WhatsApp's sends none.
 * Each platform then caches the preview for the URL, so all its users see the one it fetched.
 * The image's URL is relative; Next resolves it against metadataBase, since platforms only
 * load an absolute one. Next fills the Twitter card's title, description and image from
 * openGraph.
 *
 * Every tab names Xhire: a page with no title of its own shows the brand line, and one with its
 * own title shows it before the brand (metadata.titleTemplate). A page whose title names Xhire
 * already sets it as `absolute`, so the brand is not said twice.
 *   no title of its own   → "Xhire: AI-native hiring"
 *   "Screening interview" → "Screening interview | Xhire"
 *   { absolute: "Xhire blog" } → "Xhire blog"
 */
export async function generateMetadata(): Promise<Metadata> {
	/** The page's copy and its language's preview: Arabic → preview/ar.png at 1200×630. */
	const t = await getTranslations("metadata");
	const locale = toLocale(await getLocale());
	const preview = PREVIEWS[locale];
	const title = t("title");
	const description = t("description");
	const images = [
		{ url: preview.src, width: preview.width, height: preview.height, alt: t("previewAlt") },
	];

	return {
		metadataBase: new URL(appOrigin()),
		title: { default: title, template: t("titleTemplate") },
		description,
		openGraph: { type: "website", title, description, images },
		twitter: { card: "summary_large_image" },
	};
}

/**
 * Every page, in the visitor's language and its direction, and in their theme (data-theme;
 * globals.css follows the system's for "system"). Clerk's components speak that language and
 * wear the page's theme; Base UI's menus and popups position and navigate the page's way.
 * Under `next dev`, and on preview for the accounts on its allowlist (auth/preview.ts), every
 * page has the command palette (⌘K). Analytics watches every page, and
 * every page can show a toast, at its bottom end.
 *
 * Signing up lands a recruiter on onboarding, to set up their company. Signing in lands every
 * user on the recruiter's jobs, which send each where they belong (see requireRecruiter): a
 * candidate to their side, a recruiter without a company to onboarding, and, until launch,
 * one with a company but no early access to the waitlist (see auth/access.ts).
 * Candidates sign up from a job, and go back to it.
 *
 * <body> lets its own attributes differ from what the server rendered (suppressHydrationWarning):
 * browser extensions mark it before React loads (Grammarly adds data-gr-ext-installed), which
 * would otherwise fail hydration on every page. React ignores only <body>'s attributes, so a
 * mismatch anywhere inside the page is still reported.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
	/**
	 * The page's language, its direction (right to left for one we don't know, as Arabic is the
	 * default), the theme its cookie holds, and the sizes the resizable panes were left at, as
	 * CSS variables on <html> (panes/config.ts).
	 *   "en" → ltr;  "ar" → rtl;  "fr" → rtl
	 */
	const locale = await getLocale();
	const dir = isLocale(locale) ? direction(locale) : "rtl";
	const jar = await cookies();
	const theme = toTheme(jar.get(THEME_COOKIE)?.value);

	/** Whether the page gets the development tools: `next dev`, or an allowlisted account on preview. */
	const devTools = await hasDevTools();

	return (
		<html
			lang={locale}
			dir={dir}
			style={paneSizes((name) => jar.get(name)?.value)}
			data-theme={theme}
			data-scroll-behavior="smooth"
			className={`${rubik.variable} ${geistMono.variable}`}
		>
			<body className="min-h-dvh bg-canvas font-sans text-ink antialiased" suppressHydrationWarning>
				<ClerkProvider
					localization={await clerkLocalization(locale)}
					appearance={clerkAppearance}
					signInUrl={route("signIn")}
					signUpUrl={route("rSignUp")}
					signInFallbackRedirectUrl={route("rJobs")}
					signUpFallbackRedirectUrl={route("rOnboarding")}
					afterSignOutUrl="/"
				>
					<NextIntlClientProvider>
						<Analytics identity={await readIdentity()} />
						<DirectionProvider direction={dir}>
							<Commands enabled={devTools}>{children}</Commands>
						</DirectionProvider>
						<Toaster dir={dir} />
					</NextIntlClientProvider>
				</ClerkProvider>
			</body>
		</html>
	);
}
