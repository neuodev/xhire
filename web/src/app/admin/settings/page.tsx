import { requireManagement } from "@/auth/management";
import { Preferences } from "@/components/preferences";
import { Settings } from "@/components/settings";

/** Management's settings, as on the platform's sides: the language and the theme. */
export default async function AdminSettingsPage() {
	await requireManagement();
	return (
		<Settings>
			<Preferences />
		</Settings>
	);
}
