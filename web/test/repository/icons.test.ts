import { siDocker, siDotenv, siReact, siTypescript, siVite } from "simple-icons";
import { describe, expect, it } from "vitest";

import { fileIcon } from "@/repository/icons";

describe("fileIcon", () => {
	it("marks a file a tool names by its whole name, whatever its case", () => {
		expect(fileIcon("web/Dockerfile")).toEqual({ kind: "mark", mark: siDocker });
		expect(fileIcon("tsconfig.json")).toEqual({ kind: "mark", mark: siTypescript });
	});

	it("draws a plain icon for a name with no mark of its own", () => {
		expect(fileIcon("LICENSE")).toEqual({ kind: "plain", name: "license" });
	});

	it("marks a file by how its name starts", () => {
		expect(fileIcon(".env.example")).toEqual({ kind: "mark", mark: siDotenv });
		expect(fileIcon("web/vite.config.ts")).toEqual({ kind: "mark", mark: siVite });
	});

	it("marks any other file by its extension", () => {
		expect(fileIcon("src/components/button.tsx")).toEqual({ kind: "mark", mark: siReact });
		expect(fileIcon("public/logo.png")).toEqual({ kind: "plain", name: "image" });
	});

	it("draws a blank page for a file none of them names", () => {
		expect(fileIcon("Makefile")).toEqual({ kind: "plain", name: "file" });
	});
});
