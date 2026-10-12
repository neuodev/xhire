import ar from "@repo/web/messages/ar.json";
import { z } from "zod";

/**
 * The landing page's own words, read from web's Arabic messages so the cover changes with them.
 * Not strict: the file holds the whole site's copy, and only these keys are read here.
 */
const MessagesSchema = z.object({
	home: z.object({ slogan: z.string(), tagline: z.string(), cta: z.string() }),
});

const { home } = MessagesSchema.parse(ar);

/**
 * The waitlist discount. It mirrors web's DISCOUNT_LABEL (web/src/components/landing/prices.ts),
 * which cannot be imported here because it is TypeScript; change both together.
 */
const DISCOUNT = "20%";

export const copy = {
	/** «انشر الوظيفة دلوقتي وعيّن في نفس الأسبوع» */
	slogan: home.slogan,
	tagline: home.tagline,
	/** «انضم إلى قائمة الانتظار» */
	cta: home.cta,
	address: "xhire.net",
	/**
	 * «20%» over «خصم عند الإطلاق», after the landing page's closing line («واحصل على خصم 20%
	 * عند الإطلاق»). The amount sets left to right, or right-to-left text shows it as "%20".
	 */
	discount: { label: "خصم عند الإطلاق", amount: DISCOUNT },
};
