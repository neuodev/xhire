import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { VaultSkeleton } from "@/components/vault/skeleton";

/**
 * The vault's page on its first load, in its shape: the navbar with its count and two buttons,
 * then the environments' chips and six rows, on the app's panel. Languages and themes come from
 * the toolbar.
 */
const meta = {
	title: "Admin/Vault/Skeleton",
	component: VaultSkeleton,
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof VaultSkeleton>;

export default meta;

/** A story of the skeleton. */
type Story = StoryObj<typeof meta>;

/** The page while its settings load. */
export const Loading: Story = {};
