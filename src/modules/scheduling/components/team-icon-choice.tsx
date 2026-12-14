// One tile in the team icon picker (docs/07 § 88): a radio that shows the
// icon on the team's colour.
import { TeamBadge } from "./team-badge";

export function TeamIconChoice({
	team,
	value,
	label,
	checked,
}: {
	team: { name: string; color: string | null };
	value: string;
	label: string;
	checked: boolean;
}) {
	return (
		<label className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border border-border p-2 text-center has-[:checked]:border-foreground has-[:checked]:ring-2 has-[:checked]:ring-foreground/20">
			<input
				type="radio"
				name="icon"
				value={value}
				defaultChecked={checked}
				className="sr-only"
			/>
			<TeamBadge
				team={{ name: team.name, color: team.color, icon: value || null }}
				size={44}
			/>
			<span className="text-xs">{label}</span>
		</label>
	);
}
