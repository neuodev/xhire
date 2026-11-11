import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";

/**
 * A table as Linear's editor draws one (DESIGN.md §8, measured): its text the editor's body, 15px at
 * 450 on a 24px line, so a row is 5 + 24 + 5 = 34px; a 0.5px frame with 8px corners, its header row
 * in the group fill (§2), 0.5px lines between its rows and columns. It scrolls sideways inside the
 * frame when its columns do not fit.
 *
 *   <Table head={<><HeadCell>Stage</HeadCell><HeadCell end>Cost</HeadCell></>}>
 *     <Row><RowHead>Interview</RowHead><Cell align="end">80.41 EGP</Cell></Row>
 *     <Row tone="total"><RowHead>Total</RowHead><Cell align="end">87.73 EGP</Cell></Row>
 *   </Table>
 */
export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
	return (
		<div className="overflow-x-auto rounded-[8px] border-[0.5px] border-card-ring">
			<table className="w-full border-collapse text-editor">
				<thead>
					<tr className="bg-group text-body">{head}</tr>
				</thead>
				<tbody>{children}</tbody>
			</table>
		</div>
	);
}

/** A cell: on one line, with the card's 0.5px divider (DESIGN.md §2) between it and the one before. */
const CELL = "whitespace-nowrap border-card-ring border-s-[0.5px] first:border-s-0";

/**
 * What a cell holds, built as Linear's: a box padded 5px above and below and 8px at its sides, then
 * the text in a paragraph, so the box is 5 + 24 + 5 = 34px tall and the paragraph 24px.
 */
function CellText({ children }: { children: ReactNode }) {
	return (
		<div className="px-2 py-[5px]">
			<p>{children}</p>
		</div>
	);
}

/** A column's heading, at the side its values sit: numbers' at the end (`end`). */
export function HeadCell({ end = false, children }: { end?: boolean; children: ReactNode }) {
	return (
		<th
			scope="col"
			data-end={end}
			className={`${CELL} text-start font-normal data-[end=true]:text-end`}
		>
			<CellText>{children}</CellText>
		</th>
	);
}

/**
 * A cell's side and figures: text at the start; numbers at the end, in figures of one width so
 * they line up down the column; or text whose figures still line up (a date, a count of tokens).
 */
const cell = cva(CELL, {
	variants: {
		align: { start: "text-start", end: "text-end tabular-nums" },
		figures: { tabular: "tabular-nums", proportional: "" },
	},
	defaultVariants: { align: "start", figures: "proportional" },
});

/** A cell of a row. */
export function Cell({
	align,
	figures,
	children,
}: { children: ReactNode } & VariantProps<typeof cell>) {
	return (
		<td className={cell({ align, figures })}>
			<CellText>{children}</CellText>
		</td>
	);
}

/**
 * A row, the card's 0.5px divider over it, in a tone: a row of values in the editor's body colour,
 * as Linear's table is (DESIGN.md §8), or a total, in the primary colour at weight 500.
 */
const row = cva("border-card-ring border-t-[0.5px]", {
	variants: { tone: { body: "text-body", total: "font-medium text-ink" } },
	defaultVariants: { tone: "body" },
});

/** One row of the table. */
export function Row({ tone, children }: { children: ReactNode } & VariantProps<typeof row>) {
	return <tr className={row({ tone })}>{children}</tr>;
}

/**
 * A row's heading, its first cell: what the row is ("Interview", "Total"), in the row's weight,
 * across `span` columns when the row leaves those empty (a total under columns it does not sum).
 */
export function RowHead({ span, children }: { span?: number; children: ReactNode }) {
	return (
		<th scope="row" colSpan={span} className={`${CELL} text-start [font-weight:inherit]`}>
			<CellText>{children}</CellText>
		</th>
	);
}
