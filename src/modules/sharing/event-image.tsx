// One event's share image (docs/07 § 32): Square 1:1 (1080×1080) and
// Story 9:16 (1080×1920). Drawn by next/og (Satori): flex only, inline
// styles. Same brand look as the month images (deep water, HC pattern).

import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn } from "@/modules/calendar/colors";
import { CHURCH_INFO } from "@/modules/calendar/share/church";
import { C, Logo, Pattern } from "@/modules/calendar/share/render";
import { describeTiming } from "@/modules/calendar/timing";

export const EVENT_IMAGE_FORMATS = {
	square: { width: 1080, height: 1080, label: "Square (1:1)", file: "Square" },
	story: { width: 1080, height: 1920, label: "Story (9:16)", file: "Story" },
} as const;
export type EventImageFormat = keyof typeof EVENT_IMAGE_FORMATS;

export function isEventImageFormat(v: string | null): v is EventImageFormat {
	return v === "square" || v === "story";
}

export type EventImageInput = {
	format: EventImageFormat;
	name: string;
	startsAt: Date;
	endsAt: Date | null;
	allDay: boolean;
	location: string | null;
	calendarName: string;
	color: string;
	tz: string;
	/** "Sign up at …" line when sign-ups are open. */
	signupLine?: string;
	markSvg: string;
	patternSvg: string;
};

/** Long names get smaller type so they fit in three lines or so. */
function titleSize(name: string, story: boolean): number {
	const n = name.length;
	const base = story ? 132 : 112;
	if (n <= 16) return base;
	if (n <= 28) return Math.round(base * 0.82);
	if (n <= 44) return Math.round(base * 0.66);
	return Math.round(base * 0.54);
}

export function EventShareImage(p: EventImageInput) {
	const size = EVENT_IMAGE_FORMATS[p.format];
	const story = p.format === "story";
	const pad = story ? 96 : 84;
	const weekday = formatInCampusTz(p.startsAt, p.tz, "long").split(",")[0];
	const month = formatInCampusTz(p.startsAt, p.tz, "date")
		.split(" ")[0]
		.toUpperCase();
	const day = formatInCampusTz(p.startsAt, p.tz, "date")
		.split(" ")[1]
		.replace(",", "");
	const timing = describeTiming(p, p.tz);
	const dateSize = story ? 300 : 230;

	return (
		<div
			style={{
				width: size.width,
				height: size.height,
				display: "flex",
				flexDirection: "column",
				position: "relative",
				background: C.deep,
				color: C.white,
				fontFamily: "Inter",
				padding: pad,
			}}
		>
			<Pattern w={size.width} h={size.height} tile={p.patternSvg} />
			{/* Color band in the event's calendar color. */}
			<div
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: size.width,
					height: 18,
					background: p.color,
				}}
			/>
			<div
				style={{
					display: "flex",
					flexDirection: story ? "column" : "row",
					justifyContent: "space-between",
					alignItems: story ? "flex-start" : "center",
					gap: 28,
				}}
			>
				<Logo mark={p.markSvg} size={story ? 52 : 44} />
				<div
					style={{
						display: "flex",
						alignItems: "center",
						padding: story ? "12px 28px" : "10px 24px",
						borderRadius: 999,
						background: p.color,
						color: inkOn(p.color),
						fontFamily: "Montserrat",
						fontWeight: 700,
						fontSize: story ? 30 : 26,
						letterSpacing: 2,
						textTransform: "uppercase",
						whiteSpace: "nowrap",
					}}
				>
					{p.calendarName}
				</div>
			</div>

			<div
				style={{
					display: "flex",
					flexDirection: "column",
					flex: 1,
					justifyContent: "center",
					gap: story ? 56 : 40,
				}}
			>
				<div style={{ display: "flex", alignItems: "flex-end", gap: 36 }}>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							background: C.sand,
							color: C.deep,
							borderRadius: 40,
							padding: story ? "28px 44px 20px" : "22px 36px 14px",
						}}
					>
						<div
							style={{
								display: "flex",
								fontFamily: "Montserrat",
								fontWeight: 800,
								fontSize: dateSize * 0.24,
								letterSpacing: 6,
								color: C.tealDark,
							}}
						>
							{month}
						</div>
						<div
							style={{
								display: "flex",
								fontFamily: "Montserrat",
								fontWeight: 800,
								fontSize: dateSize * 0.62,
								lineHeight: 1,
								letterSpacing: -4,
							}}
						>
							{day}
						</div>
					</div>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 8,
							paddingBottom: 12,
						}}
					>
						<div
							style={{
								display: "flex",
								fontFamily: "Montserrat",
								fontWeight: 700,
								fontSize: story ? 56 : 46,
							}}
						>
							{weekday}
						</div>
						<div
							style={{
								display: "flex",
								fontSize: story ? 42 : 36,
								fontWeight: 600,
								color: "#9FD9E3",
							}}
						>
							{timing}
						</div>
					</div>
				</div>

				<div
					style={{
						display: "flex",
						fontFamily: "Montserrat",
						fontWeight: 800,
						fontSize: titleSize(p.name, story),
						lineHeight: 1.02,
						letterSpacing: -2,
					}}
				>
					{p.name}
				</div>

				{p.location ? (
					<div
						style={{
							display: "flex",
							fontSize: story ? 40 : 34,
							color: "rgba(255,255,255,0.85)",
						}}
					>
						{p.location}
					</div>
				) : null}

				{p.signupLine ? (
					<div
						style={{
							display: "flex",
							alignSelf: "flex-start",
							padding: story ? "18px 34px" : "14px 28px",
							borderRadius: 999,
							background: "#F26B4F",
							color: C.deep,
							fontFamily: "Montserrat",
							fontWeight: 700,
							fontSize: story ? 36 : 30,
						}}
					>
						{p.signupLine}
					</div>
				) : null}
			</div>

			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					fontSize: story ? 30 : 26,
					color: "rgba(255,255,255,0.75)",
					borderTop: "2px solid rgba(255,255,255,0.18)",
					paddingTop: 28,
				}}
			>
				<span>{CHURCH_INFO.address}</span>
				<span style={{ fontWeight: 600, color: C.white }}>
					{CHURCH_INFO.website}
				</span>
			</div>
		</div>
	);
}
