/** The agents tests' database: a SQLite file built from the very migrations D1 runs. */

import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/** The schema D1 runs, as numbered SQL files. */
const MIGRATIONS = new URL("../../packages/db/migrations/", import.meta.url);

/**
 * A fresh SQLite file in a temporary folder, migrated as D1 is, ready to be D1_FILE as the web's
 * local database is in development: /tmp/agents-db-x1y2/db.sqlite.
 */
export function migratedFile(): string {
	const file = path.join(mkdtempSync(path.join(tmpdir(), "agents-db-")), "db.sqlite");
	const sqlite = new DatabaseSync(file);
	/** Every migration, in order: 0001_init.sql, 0002_egypt.sql, … */
	const migrations = readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort();
	for (const name of migrations) sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	sqlite.close();
	return file;
}
