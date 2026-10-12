import { match } from "@formatjs/intl-localematcher";
import { safe } from "@xhire/common";
import Negotiator from "negotiator";

import { defaultLocale, isLocale, type Locale, locales } from "@/i18n/config";

/**
 * Picks the best supported locale for an Accept-Language header. Returns null when there
 * is no usable header (absent, empty, only "*", or malformed), so the caller owns that
 * fallback; a valid header that names none of our locales resolves to defaultLocale.
 *
 * Two steps, each done by a library that follows the spec rather than by string splitting:
 *   1. negotiator parses the header (RFC 9110 §12.5.4): q-weights, q=0 meaning "not
 *      acceptable", whitespace, and ordering by weight.
 *   2. intl-localematcher matches the result against our locales (RFC 4647 / BCP 47), so
 *      ar-EG, ar-SA and ar all resolve to "ar".
 */
export function localeFromAcceptLanguage(header: string | null): Locale | null {
	if (header === null) return null;

	// "*" means "anything" and says nothing about which of ours to pick.
	const requested = new Negotiator({ headers: { "accept-language": header } })
		.languages()
		.filter((tag) => tag !== "*");
	if (requested.length === 0) return null;

	// match() throws a RangeError on a malformed language tag, which any client can send.
	// A garbage header should fall back, not fail the request.
	const matched = safe(() => match(requested, locales, defaultLocale));
	if (matched.errored()) return null;

	const locale = matched.unwrap();
	return isLocale(locale) ? locale : null;
}
