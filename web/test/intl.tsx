import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import messages from "../messages/en.json";

/** The markup of UI that reads its copy (a code block's copy button), rendered in English. */
export function renderInEnglish(node: ReactNode): string {
	return renderToStaticMarkup(
		<NextIntlClientProvider locale="en" messages={messages}>
			{node}
		</NextIntlClientProvider>,
	);
}
