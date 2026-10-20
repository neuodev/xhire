import type { VaultKind } from "@xhire/db/schemas";
import { KeyRound, type LucideIcon, Variable } from "lucide-react";

/**
 * The icon each kind of setting is drawn with, in the list and the form. Plain, not "use client",
 * so the server-rendered list reads it too.
 */
export const KIND_ICONS: Record<VaultKind, LucideIcon> = { secret: KeyRound, variable: Variable };
