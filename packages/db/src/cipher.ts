/**
 * Our cryptography, on Web Crypto, which Workers and Node both have: the vault's sealed values
 * (models/vault.ts), and the tokens the vault and the blog are reached with (models/blog.ts).
 *
 * Values are sealed with AES-256-GCM under VAULT_KEY, a fresh 12-byte IV each time, and bound to
 * their slot (environment and name) as additional data: a value copied into another setting's row
 * fails to open, as a tampered one does.
 *
 *   await seal({ key, slot: { env: "local", name: "APP_URL" }, value: "http://localhost:3000" })
 *   → "q1w2e3r4t5y6u7i8.Zm9vYmFy…"   (base64 IV, a dot, base64 ciphertext and tag)
 *
 * Tokens are 32 random bytes in base64url after their prefix ("xv_" the vault's, "xb_" the
 * blog's); only their SHA-256 is kept, and compared with a guess in constant time (isSameHash). An
 * app's PKCE code verifier is checked against its code challenge, the verifier's SHA-256
 * (codeChallengeOf). Passwords are kept as PBKDF2-SHA256 under a random salt.
 */

import { sumBy, zip } from "remeda";

/** VAULT_KEY's length: 32 bytes, an AES-256 key, written as 64 hex characters. */
const KEY_BYTES = 32;

/** AES-GCM's recommended IV length, in bytes. */
const IV_BYTES = 12;

/** How many random bytes a token carries: 256 bits. */
const RANDOM_BYTES = 32;

/**
 * What every vault token starts with, so one is recognised wherever it turns up (a log, a paste).
 * Other tokens name their own (BLOG_TOKEN_PREFIX).
 */
export const TOKEN_PREFIX = "xv_";

/** How many of a token's characters, after its prefix, its hint keeps. */
const HINT_CHARACTERS = 8;

/** Where a value lives, which it is bound to. */
export type Slot = { env: string; name: string };

/** Text to the bytes Web Crypto takes, as UTF-8. */
const encoder = new TextEncoder();

/** The bytes Web Crypto gives back to text, as UTF-8. */
const decoder = new TextDecoder();

/**
 * The key VAULT_KEY holds, as 64 hex characters (`openssl rand -hex 32`); throws when it is not
 * that, so a vault with a wrong key fails at once rather than sealing anything with it.
 */
export async function vaultKey(hex: string): Promise<CryptoKey> {
	/** Exactly 64 hex characters, in either case; "zz…", 62 characters → throws. */
	if (!new RegExp(`^[0-9a-fA-F]{${KEY_BYTES * 2}}$`).test(hex))
		throw new Error(`VAULT_KEY must be ${KEY_BYTES * 2} hex characters (openssl rand -hex 32)`);

	/** Every two characters, one byte: "0f1e…" → [0x0f, 0x1e, …], 32 of them. */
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
	/** A fresh IV for every value, so the same value seals differently each time. */
	const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));

	/** The ciphertext with its 16-byte tag, bound to the slot: "local/APP_URL". */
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
	/** Its two halves, the IV and the ciphertext: "q1w2….Zm9v…"; "abc", "a.b.c" → throws. */
	const [iv, data, ...rest] = sealed.split(".");
	if (iv === undefined || data === undefined || rest.length > 0)
		throw new Error(`The vault's ${slot.env} ${slot.name} is not a sealed value`);

	/** Opened under the key, for the slot; another key, slot or a changed byte → throws. */
	const value = await crypto.subtle.decrypt(
		{ name: "AES-GCM", iv: fromBase64(iv), additionalData: bound(slot) },
		key,
		fromBase64(data),
	);

	return decoder.decode(value);
}

/**
 * A fresh token after the prefix, the vault's unless another is given, and its hint:
 *   newToken()      → { token: "xv_3fA9kQ2z…" (46 characters), hint: "xv_3fA9kQ2z" }
 *   newToken("xb_") → { token: "xb_Lr7Wq0aP…" (46 characters), hint: "xb_Lr7Wq0aP" }
 */
export function newToken(prefix: string = TOKEN_PREFIX): { token: string; hint: string } {
	/** 256 random bits, in base64url: safe in a header or an env file as it is, 43 characters. */
	const body = toBase64Url(crypto.getRandomValues(new Uint8Array(RANDOM_BYTES)));

	/** The whole token, 3 + 43 = 46 characters, and its first 3 + 8 = 11 as the hint. */
	const token = prefix + body;
	return { token, hint: token.slice(0, prefix.length + HINT_CHARACTERS) };
}

/**
 * The PKCE code challenge an app's code verifier makes under S256 (RFC 7636): its SHA-256, in
 * base64url. An app sends the challenge when it asks for an authorization code and the verifier
 * when it exchanges the code, so a code stolen on the way back is useless without the verifier,
 * which never left the app:
 *   "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk" → "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
 */
export async function codeChallengeOf(codeVerifier: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(codeVerifier));
	return toBase64Url(new Uint8Array(digest));
}

/**
 * The SHA-256 of a token, in hex: what we keep of it. A token is 256 random bits, so a plain hash
 * is as safe as a slow one: there is nothing to guess.
 *   "xv_3fA9…" → "9b1e4c…" (64 hex characters)
 */
export async function hashToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
	return toHex(new Uint8Array(digest));
}

/**
 * Whether two hashes are the same, compared in a time that does not depend on where they first
 * differ, so timing a wrong guess tells nothing about the right one. Workers' own
 * crypto.subtle.timingSafeEqual is not in Node, which runs this package too, so it is done here.
 * Hashes of different lengths differ at once, as a length is no secret (SHA-256 in hex is always 64):
 *   ("9b1e…", "9b1e…") → true;  ("9b1e…", "0b1e…") → false;  ("9b1e…", "9b") → false
 */
export function isSameHash(a: string, b: string): boolean {
	if (a.length !== b.length) return false;

	/**
	 * Every pair of characters' codes XORed, then summed, with no early exit: 0 only when every
	 * pair is equal. "ab" against "ac" → (97 ^ 97) + (98 ^ 99) = 0 + 1 = 1 → false.
	 */
	const difference = sumBy(zip([...a], [...b]), ([x, y]) => x.charCodeAt(0) ^ y.charCodeAt(0));
	return difference === 0;
}

/**
 * PBKDF2's rounds for a new password: 100,000, the most Workers' Web Crypto takes, as deriveBits
 * throws above it there (Node has no such cap, so only a Worker shows it). It is a limit of the
 * runtime, not a budget of CPU time we chose. Each hash keeps its own count, so it can rise if
 * Workers ever take more, without breaking older hashes.
 */
const PASSWORD_ITERATIONS = 100_000;

/** A password hash's random salt, in bytes. */
const SALT_BYTES = 16;

/** A password hash's length, in bits: SHA-256's. */
const HASH_BITS = 256;

/**
 * A password as we keep it, PBKDF2-SHA256 under a fresh salt, so the same password never hashes
 * the same twice:
 *   "correct horse" → "pbkdf2$100000$Q2h4…$9b1e…"
 */
export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const hash = await derivePassword({ password, salt, iterations: PASSWORD_ITERATIONS });
	return `pbkdf2$${PASSWORD_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

/**
 * Whether the password is the one hashPassword kept, hashed again under that hash's own salt and
 * rounds, so hashes made with fewer rounds still check. Comparing in plain time leaks nothing, as
 * the hash is salted. Throws on anything hashPassword does not make.
 *   ("correct horse", "pbkdf2$100000$Q2h4…$9b1e…") → true;  ("wrong horse", …) → false
 */
export async function checkPassword({
	password,
	stored,
}: {
	password: string;
	stored: string;
}): Promise<boolean> {
	const [scheme, iterations, salt, hash, ...rest] = stored.split("$");
	if (scheme !== "pbkdf2" || !iterations || !salt || !hash || rest.length > 0)
		throw new Error("The stored password is not a hash of ours");

	const typedHash = await derivePassword({
		password,
		salt: fromBase64(salt),
		iterations: Number(iterations),
	});
	return toBase64(typedHash) === hash;
}

/** PBKDF2-SHA256 of the password, under the salt, over that many rounds. */
async function derivePassword({
	password,
	salt,
	iterations,
}: {
	password: string;
	salt: Uint8Array;
	iterations: number;
}): Promise<Uint8Array> {
	const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
		"deriveBits",
	]);
	const bits = await crypto.subtle.deriveBits(
		{ name: "PBKDF2", hash: "SHA-256", salt, iterations },
		key,
		HASH_BITS,
	);
	return new Uint8Array(bits);
}

/**
 * The slot as the additional data a value is bound to: its env and name, not its workspaces, which
 * can change without the value being sealed again.
 *   { env: "local", name: "APP_URL" } → "local/APP_URL"
 */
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

/**
 * The bytes in base64url, safe in a URL or a header: base64 with "+" → "-", "/" → "_" and no "="
 * padding. 32 bytes → 43 characters; [0xfb, 0xff] → "-_8".
 */
function toBase64Url(bytes: Uint8Array): string {
	return toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Base64 back to its bytes: "Zm9v" → [0x66, 0x6f, 0x6f]; throws on anything but base64. */
function fromBase64(text: string): Uint8Array {
	return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}
