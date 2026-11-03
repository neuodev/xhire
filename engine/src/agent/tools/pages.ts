import { CursorSchema } from "@xhire/db/node";

/**
 * How our agent's tools page a list, as every list in the product is paged: a page at a time,
 * the database filtering, ordering and starting each after the last (its models' cursors), each
 * ending with the cursor of the next (null after the last), which the model sends back as
 * `after` to read on.
 */

/** How a listing tool's `after` is told to the model. */
export const AFTER =
	"The next cursor of the page before, to read the page after it; left out for the first page.";

/** The `after` a listing tool takes: the cursor its last page gave; left out for the first. */
export const AfterInput = CursorSchema.optional().describe(AFTER);

/**
 * What the model is told of a cursor that is not its list's (a CursorError from the database):
 * forged, from another list, or from another sort of this one.
 */
export const STALE =
	"This cursor is not from this list, or the list changed; read it again from the first page.";
