import { type Locale, type Localized, LocationIdSchema, OrgIdSchema } from "@xhire/common";
import { z } from "zod";

import { AliasesSchema, json, localName, NameSchema } from "@/schemas/names";

export const LOCATION_KINDS = ["governorate", "district", "custom"] as const;

/**
 * A location as read: the place, with its governorate's name, so it shows as "Nasr City,
 * Cairo" without another read.
 */
export const LocationSchema = z
	.strictObject({
		id: LocationIdSchema,
		kind: z.enum(LOCATION_KINDS),
		orgId: OrgIdSchema.nullable(),
		name: json(NameSchema),
		aliases: json(AliasesSchema),
		parentId: LocationIdSchema.nullable(),
		parentName: json(NameSchema).nullable(),
		latitude: z.number().nullable(),
		longitude: z.number().nullable(),
	})
	.transform(({ parentId, parentName, ...location }) => ({
		...location,
		parent: parentOf(parentId, parentName),
	}));

export type Location = z.output<typeof LocationSchema>;

/** What a form or a search result keeps of a place: enough to save it and to show it. */
export const ChosenLocationSchema = z.strictObject({
	id: LocationIdSchema,
	name: NameSchema,
	parent: z.strictObject({ name: NameSchema }).nullable(),
});

export type ChosenLocation = z.infer<typeof ChosenLocationSchema>;

export function chosenLocation(location: Location): ChosenLocation {
	return {
		id: location.id,
		name: location.name,
		parent: location.parent === null ? null : { name: location.parent.name },
	};
}

/** How a place reads in a language: its name, then its governorate's ("Nasr City, Cairo"). */
export function locationLabel(location: ChosenLocation, locale: Locale): string {
	const name = localName(location.name, locale);
	if (location.parent === null) return name;
	const separator = locale === "ar" ? "، " : ", ";
	return `${name}${separator}${localName(location.parent.name, locale)}`;
}

function parentOf(
	id: string | null,
	name: Localized<string | null> | null,
): { id: string; name: Localized<string | null> } | null {
	if (id === null || name === null) return null;
	return { id, name };
}
