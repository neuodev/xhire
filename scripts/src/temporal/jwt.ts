/**
 * The JWTs a Temporal server's built-in claim mapper takes: an RSA key pair to sign them with, its
 * public half as the JWKS the server checks them against, and a token signed with the private half.
 */
import { createPrivateKey, generateKeyPairSync, type JsonWebKey, sign } from "node:crypto";

/** The algorithm tokens are signed with: RS256, as Temporal's default key provider loads only RSA and ECDSA keys. */
const ALGORITHM = "RS256";

/** The RSA key's size, in bits: 2,048, the least RS256 is safe with. */
const KEY_BITS = 2048;

/** A key pair to sign tokens with. */
export type SigningKey = {
	/** The private half, which signs, as PKCS #8 PEM. */
	pem: string;
	/** The public half, which checks, as the JWKS a server loads: one key, under its id. */
	jwks: { keys: JsonWebKey[] };
};

/**
 * A new RSA key pair under the id, which a token names as its `kid` for the server to find the key:
 *   createSigningKey("local") → { pem: "-----BEGIN PRIVATE KEY-----…", jwks: { keys: [{ kid: "local", … }] } }
 */
export function createSigningKey(kid: string): SigningKey {
	const pair = generateKeyPairSync("rsa", { modulusLength: KEY_BITS });
	const jwk = { ...pair.publicKey.export({ format: "jwk" }), use: "sig", alg: ALGORITHM, kid };
	return {
		pem: pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
		jwks: { keys: [jwk] },
	};
}

/**
 * The claims as a JWT signed with the private key, its header naming the key's id:
 *   { pem, kid: "local", claims: { sub: "local" } } → "eyJhbGciOiJSUzI1NiIs….eyJzdWIiOiJsb2NhbCJ9.…"
 */
export function signJwt({
	pem,
	kid,
	claims,
}: {
	pem: string;
	kid: string;
	claims: Record<string, unknown>;
}): string {
	const unsigned = `${encode({ alg: ALGORITHM, typ: "JWT", kid })}.${encode(claims)}`;
	const signature = sign("sha256", Buffer.from(unsigned), createPrivateKey(pem));
	return `${unsigned}.${signature.toString("base64url")}`;
}

/** A JWT's part: the value's JSON in base64url, `{"sub":"local"}` → `eyJzdWIiOiJsb2NhbCJ9`. */
function encode(value: unknown): string {
	return Buffer.from(JSON.stringify(value)).toString("base64url");
}
