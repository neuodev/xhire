import { requireAdmin } from "@/auth/admin";
import { Preferences } from "@/components/preferences";
import { Settings } from "@/components/settings";

/** The admin's settings, as on the platform's sides: the language and the theme. */
export default async function AdminSettingsPage() {
	await requireAdmin();
	return (
		<Settings>
			<Preferences />
		</Settings>
	);
}
