/**
 * The bindings this package reads from `env` (cloudflare:workers). Every Worker using it
 * binds its D1 database as `DB`.
 */
declare namespace Cloudflare {
	interface Env {
		DB: D1Database;
	}
}
