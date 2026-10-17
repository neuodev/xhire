import type { ClerkProvider } from "@clerk/nextjs";
import type { ComponentProps } from "react";

/**
 * Clerk's components drawn with DESIGN.md's tokens. Every colour is one of the CSS variables
 * in globals.css, so Clerk switches between light and dark with the rest of the page.
 */
export const clerkAppearance = {
	variables: {
		colorBackground: "var(--canvas-elevated)",
		colorForeground: "var(--ink)",
		colorMuted: "var(--hairline-soft)",
		colorMutedForeground: "var(--body)",
		colorNeutral: "var(--ink)",
		colorPrimary: "var(--primary)",
		colorPrimaryForeground: "var(--on-primary)",
		colorInput: "var(--canvas-elevated)",
		colorInputForeground: "var(--ink)",
		colorBorder: "var(--hairline)",
		colorRing: "var(--link)",
		colorDanger: "var(--error)",
		colorWarning: "var(--warning)",
		/** DESIGN.md: success is the link blue. */
		colorSuccess: "var(--link)",
		fontFamily: "inherit",
		fontFamilyButtons: "inherit",
		/** rounded.sm, the app chrome radius. */
		borderRadius: "6px",
	},
	elements: {
		/**
		 * The user button's markup has its name before its avatar; a reversed row puts the avatar
		 * first, at the start of the line (the left in English, the right in Arabic), and the
		 * name after it.
		 */
		userButtonBox: { flexDirection: "row-reverse" },
		/**
		 * Clerk draws these with shades it derives from the colours above, which come out nearly
		 * invisible on our tokens, and its own selectors outrank plain overrides, hence `!`.
		 * "Continue with Google" is DESIGN.md's secondary button: the elevated surface with a
		 * hairline and ink text; the fields, and each box of a verification code, a hairline box.
		 *
		 * Clerk's fields take no dir attribute, so they read typed text as dir="auto" does through
		 * CSS instead (as our own inputs do, see textDirection in components/common/input.tsx):
		 * `unicode-bidi: plaintext` takes the direction from what is typed, and `text-align: start`
		 * follows it. "ahmed@company.com" in the Arabic page reads left to right from the left
		 * edge; "أحمد" from the right; an empty field follows the page, so its placeholder sits
		 * where the label does.
		 */
		socialButtonsBlockButton:
			"border! border-hairline! bg-canvas-elevated! shadow-none! hover:bg-hairline-soft!",
		socialButtonsBlockButtonText: "text-ink!",
		formFieldInput: "border! border-hairline! shadow-none! [unicode-bidi:plaintext]! text-start!",
		otpCodeFieldInput: "border! border-hairline! shadow-none! text-ink!",
		/**
		 * A verification code is digits, read and typed left to right in every locale: in the
		 * Arabic page's direction its first box would be the rightmost, so 424242 typed in order
		 * would fill the boxes right to left.
		 */
		otpCodeFieldInputs: "[direction:ltr]",
		/**
		 * Clerk's "Secured by clerk" badge (and "Development mode" under it) is English in every
		 * locale, so it reads left to right: in the Arabic page's direction the logo would come
		 * before the words, as "clerk Secured by".
		 */
		footerItem: "[direction:ltr]",
		/**
		 * Clerk's arrows point forward in English, to the right; in Arabic, forward is to the left,
		 * so they are mirrored there: the one on its Continue button, and the one on each company
		 * the switcher offers to switch to. That row's arrow has no element of its own, and is the
		 * row's only SVG (a company's avatar is an image or initials). `scale`, not `transform`, so
		 * Clerk's own nudge of an arrow on hover still applies.
		 */
		buttonArrowIcon: "rtl:-scale-x-100",
		organizationSwitcherPreviewButton: "rtl:[&_svg]:-scale-x-100",
	},
} satisfies ComponentProps<typeof ClerkProvider>["appearance"];
