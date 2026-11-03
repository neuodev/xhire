import { newLocationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { type ChosenLocation, locationLabel } from "@/schemas/locations";

const nasrCity: ChosenLocation = {
	id: newLocationId(),
	name: { ar: "مدينة نصر", en: "Nasr City" },
	parent: { name: { ar: "القاهرة", en: "Cairo" } },
};

describe("locationLabel", () => {
	it("reads a place and its governorate in the language asked for", () => {
		expect(locationLabel(nasrCity, "en")).toBe("Nasr City, Cairo");
		expect(locationLabel(nasrCity, "ar")).toBe("مدينة نصر، القاهرة");
	});

	it("reads a place without a governorate on its own", () => {
		expect(locationLabel({ ...nasrCity, parent: null }, "en")).toBe("Nasr City");
	});

	it("falls back to the language a custom place was typed in", () => {
		const custom = { id: newLocationId(), name: { ar: "مبنى ٧", en: null }, parent: null };

		expect(locationLabel(custom, "en")).toBe("مبنى ٧");
	});

	it("throws for a place with no name, which the table forbids", () => {
		const nameless = { id: newLocationId(), name: { ar: null, en: null }, parent: null };

		expect(() => locationLabel(nameless, "en")).toThrow("A name has no text");
	});
});
