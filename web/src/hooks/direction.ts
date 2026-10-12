"use client";

import { useLocale } from "next-intl";

import { direction, toLocale } from "@/i18n/config";

/**
 * The page's direction, for what logical CSS cannot reach: canvases, and layouts drawn in
 * pixels.
 */
export function useDirection(): "rtl" | "ltr" {
	return direction(toLocale(useLocale()));
}
