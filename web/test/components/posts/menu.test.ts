import { Heading2, ImageIcon, Info } from "lucide-react";
import { describe, expect, it } from "vitest";

import { type MenuItem, matchItems } from "@/components/posts/menu";

/** A command the menu offers, doing nothing when run. */
function command(id: string, label: string, keywords: string): MenuItem {
	return { id, group: "commands", label, icon: ImageIcon, keywords, run: () => {} };
}

const image = command("image", "Image", "picture photo");
const note = { ...command("note", "Note", "callout"), icon: Info };
const heading = { ...command("heading2", "Heading", "h2 title"), icon: Heading2 };
const items = [image, note, heading];

describe("matchItems", () => {
	it("offers every item while nothing is typed after the @", () => {
		expect(matchItems(items, "")).toEqual(items);
	});

	it("finds items by their label, whatever its case", () => {
		expect(matchItems(items, "IMA")).toEqual([image]);
	});

	it("finds items by their keywords too, in the order given", () => {
		expect(matchItems(items, "h2")).toEqual([heading]);
		expect(matchItems(items, "photo")).toEqual([image]);
		expect(matchItems(items, "e")).toEqual([image, note, heading]);
	});

	it("finds nothing for what no item holds", () => {
		expect(matchItems(items, "zzz")).toEqual([]);
	});
});
