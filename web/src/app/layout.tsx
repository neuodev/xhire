import { DirectionProvider } from "@base-ui/react/direction-provider";
import { ClerkProvider } from "@clerk/nextjs";
import { route } from "@xhire/common";
import type { Metadata } from "next";
import { Geist, Geist_Mono, IBM_Plex_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Analytics } from "@/analytics/provider";
import { clerkAppearance } from "@/auth/appearance";
import { clerkLocalization } from "@/auth/localization";
import { Commands } from "@/components/dev/commands";
import { direction, isLocale } from "@/i18n/config";
import { THEME_COOKIE, toTheme } from "@/theme/config";

import "./globals.css";

/**
 * Self-hosted at build time by next/font. globals.css orders them into --font-sans and
 * --font-mono by family name; the classes below only make sure their @font-face rules ship.
 */
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const plexArabic = IBM_Plex_Sans_Arabic({
	subsets: ["arabic"],
	weight: ["400", "500", "600"],
	variable: "--font-plex-arabic",
});

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("metadata");
	return { title: t("title"), description: t("description") };
}

/**
 * Every page, in the visitor's language and its direction, and in their theme (data-theme;
 * globals.css follows the system's for "system"). Clerk's components speak that language and
 * wear the page's theme; Base UI's menus and popups position and navigate the page's way.
 * In development, every page has the command palette (⌘K). Analytics watches every page.
 *
 * Signing up lands a recruiter on onboarding, to set up their company. Signing in lands every
 * user on the recruiter's jobs, which send each where they belong (see requireRecruiter): a
 * candidate to their side, a recruiter without a company to onboarding, and, until launch,
 * one with a company but no early access to the coming-soon page (see auth/access.ts).
 * Candidates sign up from a job, and go back to it.
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
	const locale = await getLocale();
	const dir = isLocale(locale) ? direction(locale) : "rtl";
	const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);

	return (
		<html
			lang={locale}
			dir={dir}
			data-theme={theme}
			className={`${geist.variable} ${geistMono.variable} ${plexArabic.variable}`}
		>
			<body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
				<ClerkProvider
					localization={await clerkLocalization(locale)}
					appearance={clerkAppearance}
					signInUrl={route("signIn")}
					signUpUrl={route("signUp")}
					signInFallbackRedirectUrl={route("rJobs")}
					signUpFallbackRedirectUrl={route("onboarding")}
					afterSignOutUrl="/"
				>
					<NextIntlClientProvider>
						<Analytics />
						<DirectionProvider direction={dir}>
							<Commands>{children}</Commands>
						</DirectionProvider>
					</NextIntlClientProvider>
				</ClerkProvider>
			</body>
		</html>
	);
}
