import { newUserId } from "@test/fixtures";
import { newVaultAccessId, newVaultTokenId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { type VaultAccess, VaultAccessRowSchema, VaultChangeSchema } from "@/schemas/vault";

/** An admin's reveal of production's DIGITALOCEAN_TOKEN, to change one field of in each test. */
const REVEAL: VaultAccess = {
	id: newVaultAccessId(),
	action: "reveal",
	userId: newUserId(),
	tokenId: null,
	env: "production",
	name: "DIGITALOCEAN_TOKEN",
	workspace: null,
	ip: "197.34.1.20",
	country: "EG",
	userAgent: "curl/8.7.1",
	ray: "8f1c2a3b4d5e6f70-CAI",
	createdAt: 1_794_499_200_000,
};

describe("VaultAccessRowSchema", () => {
	it("takes an admin's action with the admin, and a token's with no admin", () => {
		expect(VaultAccessRowSchema.parse(REVEAL)).toEqual(REVEAL);
		const pull = { ...REVEAL, action: "pull", userId: null, tokenId: newVaultTokenId() };
		expect(VaultAccessRowSchema.parse(pull)).toEqual(pull);
		const deny = { ...REVEAL, action: "deny", userId: null };
		expect(VaultAccessRowSchema.parse(deny)).toEqual(deny);
	});

	it("refuses an admin's action with no admin, and a token's with one", () => {
		const message = "A pull or a denial is a token's; every other action an admin's";
		expect(() => VaultAccessRowSchema.parse({ ...REVEAL, userId: null })).toThrow(message);
		expect(() =>
			VaultAccessRowSchema.parse({ ...REVEAL, action: "deny", tokenId: newVaultTokenId() }),
		).toThrow(message);
	});

	it("refuses a pull, or a token made or revoked, that names no token", () => {
		const message = "A pull, or a token made or revoked, names its token";
		expect(() => VaultAccessRowSchema.parse({ ...REVEAL, action: "create-token" })).toThrow(
			message,
		);
		expect(() => VaultAccessRowSchema.parse({ ...REVEAL, action: "pull", userId: null })).toThrow(
			message,
		);
	});

	it("refuses a workspace added or removed that names none", () => {
		const message = "A workspace added or removed is named";
		expect(() => VaultAccessRowSchema.parse({ ...REVEAL, action: "delete-workspace" })).toThrow(
			message,
		);
		const added = { ...REVEAL, action: "create-workspace", workspace: "web" };
		expect(VaultAccessRowSchema.parse(added)).toEqual(added);
	});

	it("refuses an action the vault does not know", () => {
		expect(() => VaultAccessRowSchema.parse({ ...REVEAL, action: "peek" })).toThrow();
	});
});

describe("VaultChangeSchema", () => {
	const id = "3f2a9c1e-5b7d-4e8f-a1c2-6d9b0e4f7a13";

	it("takes a new name alone", () => {
		expect(VaultChangeSchema.parse({ id, name: "DIGITALOCEAN_TOKEN" })).toEqual({
			id,
			name: "DIGITALOCEAN_TOKEN",
		});
	});

	it("refuses a name an env file could not hold", () => {
		expect(() => VaultChangeSchema.parse({ id, name: "digitalocean-token" })).toThrow();
	});
});
