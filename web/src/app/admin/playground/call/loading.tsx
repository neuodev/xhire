import { useTranslations } from "next-intl";

import { type SectionSkeleton, SettingsSkeleton } from "@/components/settings";

/**
 * The test call's page in its shape while it loads, as a settings page: the voice's four rows
 * (what it runs on, then a pipeline's three models), then the call's language. A call's steps take
 * the same shape.
 */
const SECTIONS: readonly SectionSkeleton[] = [
	{ id: "voice", rows: ["kind", "stt", "llm", "tts"] },
	{ id: "call", rows: ["language"] },
];

/** The test call's page while it loads. */
export default function Loading() {
	const t = useTranslations("admin.playground.call");
	return <SettingsSkeleton title={t("title")} label={t("loading")} sections={SECTIONS} />;
}
