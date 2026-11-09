"use client";

/**
 * The display menu of a list or board, as Linear's: a sliders button opening its settings, each a
 * row of a label and its control (applicants/menu.tsx, applications/views.tsx).
 */

import { Popover } from "@base-ui/react/popover";
import { cx } from "class-variance-authority";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";

import { Button } from "@/components/common/button";
import { menuSurface } from "@/components/common/select";
import { Switch } from "@/components/common/switch";
import { Tooltip } from "@/components/common/tooltip";

/** The button and the settings it opens; `track` is the button's analytics id. */
export function DisplayPopover({ track, children }: { track: string; children: ReactNode }) {
	const t = useTranslations("views");
	return (
		<Popover.Root>
			<Tooltip content={t("display")}>
				<Popover.Trigger
					render={<Button variant="ghost" size="icon" track={track} aria-label={t("display")} />}
				>
					<SlidersHorizontal className="size-4" aria-hidden />
				</Popover.Trigger>
			</Tooltip>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={6} className="z-50">
					<Popover.Popup className={cx(menuSurface, "w-76 p-2")}>{children}</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** A choice's row: its label, then its control at the row's end. */
export function Setting({
	id,
	label,
	children,
}: {
	id: string;
	label: string;
	children: ReactNode;
}) {
	return (
		<div className="flex h-9 items-center justify-between gap-3 px-1">
			<label htmlFor={id} className="text-body-sm text-body">
				{label}
			</label>
			{children}
		</div>
	);
}

/** The switch for whether stages no one is at still show. */
export function ShowEmpty({
	checked,
	onChange,
	track,
}: {
	checked: boolean;
	onChange(checked: boolean): void;
	track: string;
}) {
	const t = useTranslations("views");
	const id = useId();
	return (
		<Setting id={id} label={t("empty")}>
			<Switch id={id} checked={checked} onChange={onChange} track={track} />
		</Setting>
	);
}
