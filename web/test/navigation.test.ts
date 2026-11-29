import { safe } from "@xhire/common";
import { notFound, redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { isNavigation } from "@/navigation";

/** Whether a server action's failure is Next navigating (src/navigation.ts). */

describe("isNavigation", () => {
	it("tells Next's redirect and not-found throws from a failure", () => {
		expect(isNavigation(safe(() => redirect("/sign-in")).error())).toBe(true);
		expect(isNavigation(safe(() => notFound()).error())).toBe(true);
		expect(isNavigation(new Error("D1 is down"))).toBe(false);
	});
});
