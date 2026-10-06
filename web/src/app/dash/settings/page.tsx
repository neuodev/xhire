import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { cookies } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { requireRecruiter } from "@/auth/recruiter";
import { Button } from "@/components/common/button";
import { Navbar } from "@/components/navbar";
import { setLocale } from "@/i18n/actions";
import { type Locale, locales, toLocale } from "@/i18n/config";
import { setTheme } from "@/theme/actions";
import { THEME_COOKIE, type Theme, themes, toTheme } from "@/theme/config";

// How the platform looks to the recruiter: its language and its theme. Each choice is a form
// posting to a server action that sets its cookie, so it works before hydration and the page
// comes back already switched.
export default async function SettingsPage() {
	await requireRecruiter();
	const t = await getTranslations("settings");
	const locale = toLocale(await getLocale());
	const theme = toTheme((await cookies()).get(THEME_COOKIE)?.value);

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<ul className="flex flex-col divide-y divide-hairline rounded-md border border-hairline bg-canvas-elevated">
					<Setting label={t("language")} hint={t("languageHint")}>
						{locales.map((option) => (
							<LocaleChoice key={option} locale={option} current={option === locale} />
						))}
					</Setting>
					<Setting label={t("theme")} hint={t("themeHint")}>
						{themes.map((option) => (
							<ThemeChoice key={option} theme={option} current={option === theme} />
						))}
					</Setting>
				</ul>
			</section>
		</>
	);
}

// One setting's row: its name and what it does at the start, its choices at the end.
function Setting({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
	return (
		<li className="flex items-center justify-between gap-6 px-6 py-5">
			<div className="flex flex-col gap-1">
				<h2 className="text-label-sm text-ink">{label}</h2>
				<p className="text-body-sm text-mute">{hint}</p>
			</div>
			<Choices label={label}>{children}</Choices>
		</li>
	);
}

// A segmented control: the options side by side in one hairline box, the current one pressed,
// named for screen readers by its legend.
function Choices({ label, children }: { label: string; children: ReactNode }) {
	return (
		<fieldset className="flex shrink-0 gap-0.5 rounded-sm border border-hairline bg-canvas p-0.5">
			<legend className="sr-only">{label}</legend>
			{children}
		</fieldset>
	);
}

// A language, named in itself (العربية, English), so it reads whichever is current.
async function LocaleChoice({ locale, current }: { locale: Locale; current: boolean }) {
	const t = await getTranslations("settings.locales");
	return (
		<form action={setLocale.bind(null, locale)}>
			<Button type="submit" variant="ghost" aria-pressed={current} lang={locale}>
				{t(locale)}
			</Button>
		</form>
	);
}

const THEME_ICONS: Record<Theme, LucideIcon> = { system: Monitor, light: Sun, dark: Moon };

async function ThemeChoice({ theme, current }: { theme: Theme; current: boolean }) {
	const t = await getTranslations("settings.themes");
	const Icon = THEME_ICONS[theme];
	return (
		<form action={setTheme.bind(null, theme)}>
			<Button type="submit" variant="ghost" aria-pressed={current}>
				<Icon className="size-4" aria-hidden />
				{t(theme)}
			</Button>
		</form>
	);
}
