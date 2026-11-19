import { describe, expect, it } from "vitest";

import {
	checkPassword,
	codeChallengeOf,
	hashPassword,
	hashToken,
	isSameHash,
	newToken,
	type Slot,
	seal,
	TOKEN_PREFIX,
	unseal,
	vaultKey,
} from "@/cipher";

/**
 * Our cryptography (src/cipher.ts): the vault's key, sealing and opening its values, the tokens
 * the vault and the blog are reached with, PKCE code challenges, and passwords.
 */

/** A VAULT_KEY, as `openssl rand -hex 32` makes one. */
const HEX_KEY = "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0";

/** Another one, which did not seal what the first did. */
const OTHER_HEX_KEY = "a".repeat(64);

/** Where every value here is sealed for. */
const slot: Slot = { env: "local", name: "APP_URL" };

describe("vaultKey", () => {
	it("loads 64 hex characters, in either case", async () => {
		await expect(vaultKey(HEX_KEY)).resolves.toBeDefined();
		await expect(vaultKey(HEX_KEY.toUpperCase())).resolves.toBeDefined();
	});

	it.each([
		["too short", "ab".repeat(31)],
		["too long", "ab".repeat(33)],
		["not hex", "zz".repeat(32)],
		["empty", ""],
	])("refuses a key that is %s", async (_, hex) => {
		await expect(vaultKey(hex)).rejects.toThrow("VAULT_KEY must be 64 hex characters");
	});
});

describe("seal and unseal", () => {
	it("give back what was sealed", async () => {
		const key = await vaultKey(HEX_KEY);
		const sealed = await seal({ key, slot, value: "http://localhost:3000" });
		expect(sealed).not.toContain("localhost");
		await expect(unseal({ key, slot, sealed })).resolves.toBe("http://localhost:3000");
	});

	it("seal the same value differently each time, with a fresh IV", async () => {
		const key = await vaultKey(HEX_KEY);
		const first = await seal({ key, slot, value: "same" });
		const second = await seal({ key, slot, value: "same" });
		expect(first).not.toBe(second);
	});

	it("keep values of any length and script", async () => {
		const key = await vaultKey(HEX_KEY);
		const value = `clé 🔑 ${"x".repeat(10_000)}`;
		const sealed = await seal({ key, slot, value });
		await expect(unseal({ key, slot, sealed })).resolves.toBe(value);
	});

	it("refuse to open under another key", async () => {
		const sealed = await seal({ key: await vaultKey(HEX_KEY), slot, value: "secret" });
		const other = await vaultKey(OTHER_HEX_KEY);
		await expect(unseal({ key: other, slot, sealed })).rejects.toThrow();
	});

	it.each([
		["environment", { env: "production", name: "APP_URL" }],
		["name", { env: "local", name: "GITHUB_TOKEN" }],
	])("refuse to open a value moved to another %s", async (_, moved) => {
		const key = await vaultKey(HEX_KEY);
		const sealed = await seal({ key, slot, value: "secret" });
		await expect(unseal({ key, slot: moved, sealed })).rejects.toThrow();
	});

	it("refuse to open a value changed since", async () => {
		const key = await vaultKey(HEX_KEY);
		const sealed = await seal({ key, slot, value: "secret" });
		const [iv, data] = sealed.split(".");
		const flipped = `${data?.startsWith("A") ? "B" : "A"}${data?.slice(1)}`;
		await expect(unseal({ key, slot, sealed: `${iv}.${flipped}` })).rejects.toThrow();
	});

	it.each([
		["no dot", "abc"],
		["two dots", "a.b.c"],
	])("refuse what is not a sealed value: %s", async (_, sealed) => {
		const key = await vaultKey(HEX_KEY);
		await expect(unseal({ key, slot, sealed })).rejects.toThrow(
			"The vault's local APP_URL is not a sealed value",
		);
	});
});

describe("newToken", () => {
	it("makes a base64url token after the prefix, and its hint", () => {
		const { token, hint } = newToken();
		expect(token).toMatch(/^xv_[A-Za-z0-9_-]{43}$/);
		expect(hint).toBe(token.slice(0, TOKEN_PREFIX.length + 8));
		expect(newToken().token).not.toBe(token);
	});

	it("takes another prefix, which its hint keeps too", () => {
		const { token, hint } = newToken("xb_");
		expect(token).toMatch(/^xb_[A-Za-z0-9_-]{43}$/);
		expect(hint).toBe(token.slice(0, "xb_".length + 8));
	});
});

describe("hashToken", () => {
	it("gives the token's SHA-256 in hex, the same every time", async () => {
		await expect(hashToken("abc")).resolves.toBe(
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
		);
		await expect(hashToken("abc")).resolves.toBe(await hashToken("abc"));
	});
});

describe("isSameHash", () => {
	it("tells the same hash from one a character off, or of another length", async () => {
		const hash = await hashToken("048213");

		expect(isSameHash(hash, await hashToken("048213"))).toBe(true);
		expect(isSameHash(hash, await hashToken("148213"))).toBe(false);
		expect(isSameHash(hash, `${hash.slice(0, -1)}${hash.endsWith("0") ? "1" : "0"}`)).toBe(false);
		expect(isSameHash(hash, hash.slice(1))).toBe(false);
	});
});

describe("codeChallengeOf", () => {
	it("gives the S256 code challenge of RFC 7636's example code verifier", async () => {
		await expect(codeChallengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).resolves.toBe(
			"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
		);
	});
});

describe("hashPassword", () => {
	it("hashes with PBKDF2-SHA256 under a fresh salt", async () => {
		const stored = await hashPassword("correct horse");
		const [, rounds, salt, hash] = stored.split("$");

		expect(stored).toMatch(/^pbkdf2\$100000\$[\w+/]{22}==\$[\w+/]{43}=$/);

		/** The same hash from Web Crypto's PBKDF2-SHA256, with the salt and rounds it keeps: 256 bits. */
		const password = new TextEncoder().encode("correct horse");
		const key = await crypto.subtle.importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
		const bits = await crypto.subtle.deriveBits(
			{
				name: "PBKDF2",
				hash: "SHA-256",
				salt: Uint8Array.from(atob(salt), (char) => char.charCodeAt(0)),
				iterations: Number(rounds),
			},
			key,
			256,
		);
		expect(hash).toBe(btoa(String.fromCharCode(...new Uint8Array(bits))));
		expect(await hashPassword("correct horse")).not.toBe(stored);
	});
});

/** An older hash's rounds, fewer than a new one's. */
const OLD_ITERATIONS = 1000;

/** "correct horse" as hashPassword keeps it, over `iterations` rounds, under a salt of zeros. */
async function hashOver(iterations: number): Promise<string> {
	const salt = new Uint8Array(16);
	const password = new TextEncoder().encode("correct horse");
	const key = await crypto.subtle.importKey("raw", password, "PBKDF2", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits(
		{ name: "PBKDF2", hash: "SHA-256", salt, iterations },
		key,
		256,
	);
	const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
	return `pbkdf2$${iterations}$${base64(salt)}$${base64(new Uint8Array(bits))}`;
}

describe("checkPassword", () => {
	it("tells the password a hash keeps from any other", async () => {
		const stored = await hashPassword("correct horse");

		await expect(checkPassword({ password: "correct horse", stored })).resolves.toBe(true);
		await expect(checkPassword({ password: "correct horse ", stored })).resolves.toBe(false);
	});

	it("checks an older hash under its own rounds", async () => {
		const stored = await hashOver(OLD_ITERATIONS);

		await expect(checkPassword({ password: "correct horse", stored })).resolves.toBe(true);
		await expect(checkPassword({ password: "wrong horse", stored })).resolves.toBe(false);
	});

	it.each(["bcrypt$100000$a$b", "pbkdf2$100000$a", "pbkdf2$$a$b", "pbkdf2$100000$a$b$c"])(
		"throws on %j, which hashPassword does not make",
		async (stored) => {
			await expect(checkPassword({ password: "correct horse", stored })).rejects.toThrow();
		},
	);
});
