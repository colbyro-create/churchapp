// A serve team's badge (docs/07 § 88): its uploaded logo, or a built-in
// icon on its colour, or its first letter. Icons are lucide (ISC).
import {
	Baby,
	BookOpen,
	Camera,
	Car,
	Coffee,
	DoorOpen,
	Drum,
	Globe,
	Guitar,
	Hand,
	HandHeart,
	HandHelping,
	HeartHandshake,
	Lightbulb,
	type LucideIcon,
	Mic,
	Monitor,
	Music,
	Palette,
	Puzzle,
	Shield,
	SlidersHorizontal,
	Smile,
	Sparkles,
	SprayCan,
	Users,
	Utensils,
	Video,
	Wrench,
} from "lucide-react";
import { type TeamIconKey, teamLook } from "../team-look";

export const TEAM_ICON_SVGS: Record<TeamIconKey, LucideIcon> = {
	kids: Puzzle,
	baby: Baby,
	ushers: DoorOpen,
	greeters: Hand,
	hospitality: HandHelping,
	coffee: Coffee,
	parking: Car,
	worship: Music,
	vocals: Mic,
	band: Guitar,
	drums: Drum,
	sound: SlidersHorizontal,
	lights: Lightbulb,
	slides: Monitor,
	camera: Camera,
	prayer: HandHeart,
	teaching: BookOpen,
	youth: Sparkles,
	safety: Shield,
	food: Utensils,
	cleaning: SprayCan,
	setup: Wrench,
	outreach: Globe,
	welcome: Smile,
	care: HeartHandshake,
	media: Video,
	art: Palette,
	team: Users,
};

export function TeamBadge({
	team,
	imageUrl,
	size = 54,
	className = "",
}: {
	team: { name: string; icon?: string | null; color?: string | null };
	/** Signed link to the team's uploaded logo, if any. */
	imageUrl?: string | null;
	size?: number;
	className?: string;
}) {
	const look = teamLook(team);
	const box = { width: size, height: size };
	if (imageUrl) {
		return (
			// biome-ignore lint/performance/noImgElement: signed storage link
			<img
				src={imageUrl}
				alt=""
				style={box}
				className={`shrink-0 rounded-2xl bg-white object-cover ${className}`}
			/>
		);
	}
	const Icon = look.icon ? TEAM_ICON_SVGS[look.icon] : null;
	return (
		<span
			aria-hidden="true"
			style={{ ...box, background: look.color.bg, color: look.color.fg }}
			className={`grid shrink-0 place-items-center rounded-2xl font-extrabold font-heading ${className}`}
		>
			{Icon ? (
				<Icon style={{ width: size * 0.5, height: size * 0.5 }} />
			) : (
				<span style={{ fontSize: size * 0.42 }}>{look.letter}</span>
			)}
		</span>
	);
}
