/**
 * `@xhire/db/node`: every model, for Node code outside the Workers runtime (the engine). It
 * plugs in no database itself; call setDb() once at start, with D1's REST API in
 * production or the web's local SQLite file in development:
 *
 *   const database = remote({ accountId, databaseId, token });  // or local(new DatabaseSync(file))
 *   setDb(() => database);
 */
export { CursorError, cutPage, decodeCursor, encodeCursor } from "@/cursor";
export { type Database, setDb } from "@/database";
export * from "@/models";
export { local, type Sqlite } from "@/node/local";
export { remote } from "@/node/remote";
export * from "@/schemas";
