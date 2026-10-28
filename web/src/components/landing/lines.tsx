import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

/** The landing page's messages that a locale may break into lines of its own. */
type Message = "slogan" | "tagline";

/**
 * A message from `home`, each `<line>` of it on a line of its own, so a locale picks where
 * it breaks instead of leaving the width to strand a word: Arabic's slogan,
 * `<line>انشر الوظيفة دلوقتي</line> <line>وعيّن في نفس الأسبوع</line>`, is two lines on any
 * screen wide enough for each. A message without `<line>` wraps as plain text.
 */
export async function Lines({ message }: { message: Message }) {
	const t = await getTranslations("home");

	return t.rich(message, { line: (chunks) => <Line>{chunks}</Line> });
}

/** One line of a message, a block so the next begins below it. */
function Line({ children }: { children: ReactNode }) {
	return <span className="block">{children}</span>;
}
