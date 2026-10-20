/**
 * The vault's cryptography (models/vault.ts), on Web Crypto, which Workers and Node both have.
 *
 * Values are sealed with AES-256-GCM under VAULT_KEY, a fresh 12-byte IV each time, and bound to
 * their slot (environment and name) as additional data: a value copied into another row fails
 * to open, as a tampered one does.
 *
 *   await seal({ key, slot: { env: "local", name: "APP_URL" }, value: "http://localhost:3000" })
 *   → "q1w2e3r4t5y6u7i8.Zm9vYmFy…"   (base64 IV, a dot, base64 ciphertext and tag)
 *
 * Tokens are 32 random bytes in base64url after "xv_"; only their SHA-256 is kept.
 */

/** VAULT_KEY's length: 32 bytes, an AES-256 key, written as 64 hex characters. */
const KEY_BYTES = 32;

/** AES-GCM's recommended IV length, in bytes. */
const IV_BYTES = 12;

/** How many random bytes a token or a generated value carries: 256 bits. */
const RANDOM_BYTES = 32;

/** What every token starts with, so one is recognised wherever it turns up (a log, a paste). */
export const TOKEN_PREFIX = "xv_";

/** How many of a token's characters, after its prefix, its hint keeps. */
const HINT_CHARACTERS = 8;

/** Where a value lives, which it is bound to. */
export type Slot = { env: string; name: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * The key VAULT_KEY holds, as 64 hex characters (`openssl rand -hex 32`); throws when it is not
 * that, so a vault with a wrong key fails at once rather than sealing anything with it.
 */
export async function vaultKey(hex: string): Promise<CryptoKey> {
	if (!new RegExp(`^[0-9a-fA-F]{${KEY_BYTES * 2}}$`).test(hex))
		throw new Error(`VAULT_KEY must be ${KEY_BYTES * 2} hex characters (openssl rand -hex 32)`);
	const bytes = Uint8Array.from({ length: KEY_BYTES }, (_, index) =>
		Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16),
	);
	return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** The value, encrypted under the key and bound to its slot. */
export async function seal({
	key,
	slot,
	value,
}: {
	key: CryptoKey;
	slot: Slot;
	value: string;
}): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
	const sealed = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv, additionalData: bound(slot) },
		key,
		encoder.encode(value),
	);
	return `${toBase64(iv)}.${toBase64(new Uint8Array(sealed))}`;
}

/**
 * The value seal() made, back; throws when it was sealed under another key or for another slot,
 * or was changed since.
 */
export async function unseal({
	key,
	slot,
	sealed,
}: {
	key: CryptoKey;
	slot: Slot;
	sealed: string;
}): Promise<string> {
	const [iv, data, ...rest] = sealed.split(".");
	if (iv === undefined || data === undefined || rest.length > 0)
		throw new Error(`The vault's ${slot.env} ${slot.name} is not a sealed value`);
	const value = await crypto.subtle.decrypt(
		{ name: "AES-GCM", iv: fromBase64(iv), additionalData: bound(slot) },
		key,
		fromBase64(data),
	);
	return decoder.decode(value);
}

/** A fresh random value for a secret, as `openssl rand -hex 32` makes: 64 hex characters. */
export function randomValue(): string {
	return toHex(crypto.getRandomValues(new Uint8Array(RANDOM_BYTES)));
}

/**
 * A fresh token, and its hint:
 *   { token: "xv_3fA9kQ2z…" (46 characters), hint: "xv_3fA9kQ2z" }
 */
export function newToken(): { token: string; hint: string } {
	const bytes = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES));
	// base64url: safe in a header or an env file as it is.
	const body = toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
	const token = TOKEN_PREFIX + body;
	return { token, hint: token.slice(0, TOKEN_PREFIX.length + HINT_CHARACTERS) };
}

/**
 * The SHA-256 of a token, in hex: what the vault keeps of it. A token is 256 random bits, so a
 * plain hash is as safe as a slow one: there is nothing to guess.
 */
export async function hashToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
	return toHex(new Uint8Array(digest));
}

/** The slot as the additional data a value is bound to: "local/APP_URL". */
function bound({ env, name }: Slot): Uint8Array {
	return encoder.encode(`${env}/${name}`);
}

/** The bytes in hex, two characters each: [0x0f, 0xa0] → "0fa0". */
function toHex(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The bytes in base64: [0x66, 0x6f, 0x6f] → "Zm9v". */
function toBase64(bytes: Uint8Array): string {
	return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

/** Base64 back to its bytes: "Zm9v" → [0x66, 0x6f, 0x6f]; throws on anything but base64. */
function fromBase64(text: string): Uint8Array {
	return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}
