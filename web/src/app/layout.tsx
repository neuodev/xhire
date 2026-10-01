import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { direction, isLocale } from "@/i18n/config";

import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("metadata");
	return { title: t("title"), description: t("description") };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
	const locale = await getLocale();
	const dir = isLocale(locale) ? direction(locale) : "rtl";

	return (
		<html lang={locale} dir={dir}>
			<body className="min-h-dvh bg-white font-sans text-neutral-900 antialiased">
				<NextIntlClientProvider>{children}</NextIntlClientProvider>
			</body>
		</html>
	);
}
