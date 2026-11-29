import { Menu } from "@base-ui/react/menu";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UserMinus } from "lucide-react";
import { useTranslations } from "next-intl";
import { userEvent } from "storybook/test";

import { menuItem } from "@/components/common/select";
import { RolePicker } from "@/components/members/role";

/** Opens the picker's menu, as a click on its trigger does. */
async function openMenu({ canvasElement }: { canvasElement: HTMLElement }): Promise<void> {
	const trigger = canvasElement.querySelector<HTMLElement>('[data-track="member-role"]');
	if (trigger === null) throw new Error("The role's trigger is not drawn");
	await userEvent.click(trigger);
}

/** Remove from company in red, as the members' list hands the picker under the roles. */
function RemoveItem() {
	const t = useTranslations("settings.company");
	return (
		<Menu.Item
			data-track="remove-member"
			className={menuItem({ columns: "icon", className: "text-error" })}
		>
			<UserMinus className="size-3.5" aria-hidden />
			<span>{t("remove")}</span>
		</Menu.Item>
	);
}

/** The role picker: its trigger, and its menu, with or without other actions under the roles. */
const meta = {
	title: "Settings/Role",
	component: RolePicker,
	args: { role: "member", onPick: () => {}, track: "member-role" },
	decorators: [
		(Story) => (
			<div className="flex h-80 justify-center p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RolePicker>;

export default meta;

/** A story of the picker. */
type Story = StoryObj<typeof meta>;

/** A member. */
export const Member: Story = {};

/** An admin. */
export const Admin: Story = { args: { role: "admin" } };

/** Open: Admin and Member, each with what it can do, Member checked. */
export const Open: Story = { play: openMenu };

/** Open with another action handed in: Remove from company, under a line. */
export const WithActions: Story = { args: { children: <RemoveItem /> }, play: openMenu };
