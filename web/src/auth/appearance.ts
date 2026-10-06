import type { ClerkProvider } from "@clerk/nextjs";
import type { ComponentProps } from "react";

// Clerk's components drawn with DESIGN.md's tokens. Every colour is one of the CSS variables
// in globals.css, so Clerk switches between light and dark with the rest of the page.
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
		// DESIGN.md: success is the link blue.
		colorSuccess: "var(--link)",
		fontFamily: "inherit",
		fontFamilyButtons: "inherit",
		// rounded.sm, the app chrome radius.
		borderRadius: "6px",
	},
	elements: {
		// The user button's markup has its name before its avatar; a reversed row puts the avatar
		// first, at the start of the line (the left in English, the right in Arabic), and the
		// name after it.
		userButtonBox: { flexDirection: "row-reverse" },
		// Clerk draws these with shades it derives from the colours above, which come out nearly
		// invisible on our tokens, and its own selectors outrank plain overrides, hence `!`.
		// "Continue with Google" is DESIGN.md's secondary button: the elevated surface with a
		// hairline and ink text; the fields, and each box of a verification code, a hairline box.
		socialButtonsBlockButton:
			"border! border-hairline! bg-canvas-elevated! shadow-none! hover:bg-hairline-soft!",
		socialButtonsBlockButtonText: "text-ink!",
		formFieldInput: "border! border-hairline! shadow-none!",
		otpCodeFieldInput: "border! border-hairline! shadow-none! text-ink!",
	},
} satisfies ComponentProps<typeof ClerkProvider>["appearance"];
