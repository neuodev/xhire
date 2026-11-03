import { type Locale, OrgIdSchema, SkillIdSchema } from "@xhire/common";
import { z } from "zod";

import { AliasesSchema, json, localName, NameSchema } from "@/schemas/names";

export const SKILL_KINDS = ["catalog", "custom"] as const;

export const SkillSchema = z.strictObject({
	id: SkillIdSchema,
	kind: z.enum(SKILL_KINDS),
	orgId: OrgIdSchema.nullable(),
	name: json(NameSchema),
	aliases: json(AliasesSchema),
	/** A public image of the tool's logo; null for a skill with no brand. */
	iconUrl: z.url().nullable(),
});

export type Skill = z.infer<typeof SkillSchema>;

/** What a form or a search result keeps of a skill: enough to save it and to show it. */
export const ChosenSkillSchema = z.strictObject({
	id: SkillIdSchema,
	name: NameSchema,
	iconUrl: z.url().nullable(),
});

export type ChosenSkill = z.infer<typeof ChosenSkillSchema>;

export function chosenSkill(skill: Skill): ChosenSkill {
	return { id: skill.id, name: skill.name, iconUrl: skill.iconUrl };
}

/** How a skill reads in a language; a technical one keeps its English name. */
export function skillLabel(skill: ChosenSkill, locale: Locale): string {
	return localName(skill.name, locale);
}
