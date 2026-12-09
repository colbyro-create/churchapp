// Share images (docs/07 § 27): Post 4×5, Story 9×16, Slide 16×9.
// Rendered by next/og (Satori): every element with several children
// needs display:flex, no CSS grid, inline styles only.

import { formatInCampusTz } from "@/lib/date/campus-tz";
import { inkOn } from "../colors";
import { monthGrid, monthTitle, type Ymd } from "../grid";
import { layoutWeek } from "../layout";
import { CHURCH_INFO, type ShareFormat } from "./church";
import { type ShareEvent, type SummaryLine, shortTime } from "./summary";

export const C = {
	deep: "#0B2E36",
	teal: "#0197B2",
	tealDark: "#016E82",
	sand: "#F5EFE6",
	sandShade: "#E6E7E2",
	line: "rgba(11,46,54,0.12)",
	muted: "#56676B",
	white: "#FFFFFF",
};

export type ShareInput = {
	format: ShareFormat;
	year: number;
	month: number;
	tz: string;
	events: ShareEvent[];
	lines: SummaryLine[];
	headline?: string;
	verse?: string;
	markSvg: string; // teal HC mark, data URI
	patternSvg: string; // pattern tile, data URI
};

export function Pattern({
	w,
	h,
	tile,
}: {
	w: number;
	h: number;
	tile: string;
}) {
	const tiles: React.ReactNode[] = [];
	for (let y = 0; y < h; y += 96) {
		for (let x = (y / 96) % 2 ? -60 : 0; x < w; x += 120) {
			tiles.push(
				// biome-ignore lint/performance/noImgElement: Satori renders plain <img>.
				<img
					key={`${x}-${y}`}
					src={tile}
					width={120}
					height={96}
					style={{ position: "absolute", left: x, top: y, opacity: 0.09 }}
					alt=""
				/>,
			);
		}
	}
	return (
		<div style={{ position: "absolute", inset: 0, display: "flex" }}>
			{tiles}
		</div>
	);
}

export function Logo({ mark, size }: { mark: string; size: number }) {
	return (
		<div style={{ display: "flex", alignItems: "center", gap: size * 0.35 }}>
			{/* biome-ignore lint/performance/noImgElement: Satori renders plain <img>. */}
			<img src={mark} width={size * 1.7} height={size} alt="" />
			<div
				style={{
					display: "flex",
					color: C.white,
					fontSize: size * 0.82,
					letterSpacing: -0.5,
				}}
			>
				<span style={{ fontFamily: "Montserrat", fontWeight: 800 }}>
					heart city
				</span>
				<span
					style={{
						fontFamily: "Montserrat",
						fontWeight: 700,
						marginLeft: size * 0.22,
						opacity: 0.95,
					}}
				>
					church
				</span>
			</div>
		</div>
	);
}

function MonthWord({ month, size }: { month: number; size: number }) {
	const name = monthTitle(2000, month).split(" ")[0];
	return (
		<div
			style={{
				display: "flex",
				fontFamily: "Montserrat",
				fontWeight: 800,
				color: C.white,
				fontSize: size,
				lineHeight: 1,
				letterSpacing: -size * 0.045,
			}}
		>
			{name}
		</div>
	);
}

// ─── Month grid card ───────────────────────────────────────────────────────

function GridCard(p: {
	width: number;
	height: number;
	year: number;
	month: number;
	tz: string;
	events: ShareEvent[];
	lines: SummaryLine[];
	headline?: string;
	verse?: string;
	showLegend: boolean;
}) {
	const weeks = monthGrid(p.year, p.month);
	// Weekly repeats ("Every Sunday") live in the legend, not the grid.
	const repeats = new Set(
		p.lines
			.filter((l) => l.when.startsWith("Every "))
			.map((l) => `${l.name}|${l.color}`),
	);
	const gridEvents = p.events.filter(
		(e) => !repeats.has(`${e.name}|${e.color}`),
	);
	const headH = Math.round(p.height * 0.068);
	const rowH = Math.floor((p.height - headH) / weeks.length);
	const colW = p.width / 7;
	const numSize = Math.round(rowH * 0.27);
	const barH = Math.max(20, Math.round(rowH * 0.17));
	const chipH = Math.round(barH * 1.7);
	const barTop = Math.round(rowH * 0.42);
	const inMonth = (d: Ymd) => Number(d.slice(5, 7)) === p.month;
	const leading = weeks[0].filter((d) => !inMonth(d)).length;
	const trailing = weeks[weeks.length - 1].filter((d) => !inMonth(d)).length;

	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				width: p.width,
				height: p.height,
				background: C.sand,
				borderRadius: 34,
				overflow: "hidden",
			}}
		>
			<div
				style={{
					display: "flex",
					height: headH,
					borderBottom: `2px solid ${C.line}`,
				}}
			>
				{["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d) => (
					<div
						key={d}
						style={{
							display: "flex",
							width: colW,
							alignItems: "center",
							justifyContent: "center",
							fontFamily: "Montserrat",
							fontWeight: 800,
							fontSize: headH * 0.3,
							letterSpacing: headH * 0.06,
							color: C.tealDark,
						}}
					>
						{d}
					</div>
				))}
			</div>
			{weeks.map((week, wi) => {
				const { segments } = layoutWeek(week, gridEvents, p.tz);
				// Lanes holding a two-line chip are taller.
				const laneTop = (segs: typeof segments, lane: number) => {
					let top = barTop;
					for (let l = 0; l < lane; l++) {
						top +=
							(segs.some((x) => x.lane === l && !x.filled) ? chipH : barH) + 4;
					}
					return top;
				};
				const isFirst = wi === 0;
				const isLast = wi === weeks.length - 1;
				return (
					<div
						key={week[0]}
						style={{
							display: "flex",
							position: "relative",
							height: rowH,
							borderTop: wi ? `2px solid ${C.line}` : "none",
						}}
					>
						{week.map((d, ci) => (
							<div
								key={d}
								style={{
									display: "flex",
									width: colW,
									height: rowH,
									background: ci === 0 ? C.sandShade : C.sand,
									borderLeft: ci ? `2px solid ${C.line}` : "none",
									padding: `${rowH * 0.1}px ${colW * 0.12}px`,
								}}
							>
								{inMonth(d) ? (
									ci === 0 ? (
										<div
											style={{
												display: "flex",
												alignItems: "center",
												justifyContent: "center",
												width: numSize * 1.5,
												height: numSize * 1.5,
												marginLeft: -colW * 0.06,
												marginTop: -numSize * 0.2,
												borderRadius: 999,
												background: C.teal,
												color: C.white,
												fontFamily: "Montserrat",
												fontWeight: 800,
												fontSize: numSize,
											}}
										>
											{Number(d.slice(8))}
										</div>
									) : (
										<div
											style={{
												display: "flex",
												fontFamily: "Montserrat",
												fontWeight: 800,
												fontSize: numSize,
												color: C.deep,
											}}
										>
											{Number(d.slice(8))}
										</div>
									)
								) : null}
							</div>
						))}
						{/* Headline sits in the empty start of the month. */}
						{isFirst && leading >= 3 && p.headline ? (
							<div
								style={{
									position: "absolute",
									left: 0,
									top: 0,
									width: colW * leading - 2,
									paddingLeft: colW * 0.2,
									height: rowH,
									display: "flex",
									flexDirection: "column",
									justifyContent: "center",
									background: C.sand,
								}}
							>
								<div
									style={{
										display: "flex",
										fontFamily: "Source Serif",
										fontStyle: "italic",
										fontWeight: 600,
										color: C.tealDark,
										fontSize: rowH * 0.26,
										lineHeight: 1.1,
									}}
								>
									{p.headline}
								</div>
								{p.verse ? (
									<div
										style={{
											display: "flex",
											marginTop: rowH * 0.06,
											fontFamily: "Inter",
											fontWeight: 600,
											color: C.muted,
											fontSize: rowH * 0.1,
											letterSpacing: 3,
											textTransform: "uppercase",
										}}
									>
										{p.verse}
									</div>
								) : null}
							</div>
						) : null}
						{/* Legend sits in the empty end of the month. */}
						{isLast && p.showLegend && trailing >= 4 ? (
							<Legend
								lines={p.lines}
								left={colW * (7 - trailing) + colW * 0.15}
								width={colW * trailing - colW * 0.3}
								height={rowH}
							/>
						) : null}
						{segments
							.filter(
								(s) =>
									laneTop(segments, s.lane) + (s.filled ? barH : chipH) <=
									rowH - 4,
							)
							.map((s) => {
								const bg = s.event.color;
								const fg = inkOn(bg);
								const r = barH / 2;
								const left = s.col * colW + (s.fromBefore ? 0 : 6);
								const width =
									s.span * colW -
									(s.fromBefore ? 0 : 6) -
									(s.intoAfter ? 0 : 6);
								const top = laneTop(segments, s.lane);
								const key = `${s.event.name}-${s.col}-${s.lane}`;
								if (!s.filled) {
									return (
										<div
											key={key}
											style={{
												position: "absolute",
												left,
												top,
												width,
												height: chipH,
												display: "flex",
												flexDirection: "column",
												justifyContent: "center",
												padding: `0 ${barH * 0.4}px`,
												background: bg,
												color: fg,
												borderRadius: barH * 0.4,
												overflow: "hidden",
											}}
										>
											<div
												style={{
													display: "flex",
													fontFamily: "Montserrat",
													fontWeight: 800,
													fontSize: barH * 0.5,
													lineHeight: 1.15,
													whiteSpace: "nowrap",
												}}
											>
												{s.event.name}
											</div>
											<div
												style={{
													display: "flex",
													fontFamily: "Inter",
													fontWeight: 400,
													fontSize: barH * 0.45,
												}}
											>
												{shortTime(
													formatInCampusTz(s.event.startsAt, p.tz, "time"),
												)}
											</div>
										</div>
									);
								}
								return (
									<div
										key={key}
										style={{
											position: "absolute",
											left,
											top,
											width,
											height: barH,
											display: "flex",
											alignItems: "center",
											paddingLeft: barH * 0.5,
											background: bg,
											color: fg,
											borderRadius: `${s.fromBefore ? 0 : r}px ${s.intoAfter ? 0 : r}px ${s.intoAfter ? 0 : r}px ${s.fromBefore ? 0 : r}px`,
											fontFamily: "Montserrat",
											fontWeight: 800,
											fontSize: barH * 0.52,
											letterSpacing: 1.5,
											textTransform: "uppercase",
											overflow: "hidden",
											whiteSpace: "nowrap",
										}}
									>
										{s.event.name}
									</div>
								);
							})}
					</div>
				);
			})}
			{p.showLegend && trailing < 4 ? (
				<div style={{ display: "flex", padding: 16 }}>
					<Legend
						lines={p.lines}
						left={0}
						width={p.width - 32}
						height={rowH * 0.8}
						inline
					/>
				</div>
			) : null}
		</div>
	);
}

function Legend(p: {
	lines: SummaryLine[];
	left: number;
	width: number;
	height: number;
	inline?: boolean;
}) {
	const items = p.lines.slice(0, 4);
	const fs = Math.min(26, p.height * 0.13);
	return (
		<div
			style={{
				position: p.inline ? "relative" : "absolute",
				left: p.inline ? 0 : p.left,
				top: 0,
				width: p.width,
				height: p.height,
				display: "flex",
				flexWrap: "wrap",
				alignContent: "center",
				background: C.sand,
				rowGap: fs * 0.6,
			}}
		>
			{items.map((l) => (
				<div
					key={l.name}
					style={{
						display: "flex",
						alignItems: "center",
						width: "50%",
						fontSize: fs,
						color: C.deep,
					}}
				>
					<div
						style={{
							display: "flex",
							width: fs * 0.85,
							height: fs * 0.85,
							borderRadius: 6,
							background: l.color,
							marginRight: fs * 0.5,
						}}
					/>
					<span style={{ fontFamily: "Inter", fontWeight: 600 }}>{l.name}</span>
					<span
						style={{
							fontFamily: "Inter",
							fontWeight: 400,
							color: C.muted,
							marginLeft: 8,
						}}
					>
						· {l.when.replace(/^Every /, "every ")}
					</span>
				</div>
			))}
		</div>
	);
}

// ─── Formats ───────────────────────────────────────────────────────────────

function Shell(p: {
	w: number;
	h: number;
	pattern: string;
	children: React.ReactNode;
}) {
	return (
		<div
			style={{
				display: "flex",
				position: "relative",
				width: p.w,
				height: p.h,
				background: C.deep,
				fontFamily: "Inter",
			}}
		>
			<Pattern w={p.w} h={p.h} tile={p.pattern} />
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					position: "relative",
					width: "100%",
					height: "100%",
				}}
			>
				{p.children}
			</div>
		</div>
	);
}

function Footer(p: { title: string; lines: string[]; size: number }) {
	return (
		<div style={{ display: "flex", flexDirection: "column", color: C.white }}>
			<div
				style={{
					display: "flex",
					fontFamily: "Montserrat",
					fontWeight: 800,
					fontSize: p.size * 1.5,
				}}
			>
				{p.title}
			</div>
			{p.lines.map((l, i) => (
				<div
					key={l}
					style={{
						display: "flex",
						fontSize: p.size,
						marginTop: 6,
						color: i === p.lines.length - 1 ? C.teal : C.white,
						fontWeight: i === p.lines.length - 1 ? 600 : 400,
					}}
				>
					{l}
				</div>
			))}
		</div>
	);
}

function Post(p: ShareInput) {
	return (
		<Shell w={1080} h={1350} pattern={p.patternSvg}>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					padding: "44px 52px 0",
				}}
			>
				<Logo mark={p.markSvg} size={34} />
				<div
					style={{
						display: "flex",
						color: "rgba(255,255,255,0.75)",
						fontFamily: "Montserrat",
						fontWeight: 700,
						fontSize: 20,
						letterSpacing: 5,
					}}
				>
					{CHURCH_INFO.city.toUpperCase()}
				</div>
			</div>
			<div
				style={{
					display: "flex",
					alignItems: "flex-end",
					justifyContent: "space-between",
					padding: "0 52px",
					marginTop: 18,
				}}
			>
				<MonthWord month={p.month} size={170} />
				<div
					style={{
						display: "flex",
						fontFamily: "Montserrat",
						fontWeight: 800,
						color: C.teal,
						fontSize: 76,
						marginBottom: 14,
					}}
				>
					{p.year}
				</div>
			</div>
			<div style={{ display: "flex", padding: "26px 48px 0" }}>
				<GridCard
					width={984}
					height={850}
					year={p.year}
					month={p.month}
					tz={p.tz}
					events={p.events}
					lines={p.lines}
					headline={p.headline}
					verse={p.verse}
					showLegend
				/>
			</div>
			<div style={{ display: "flex", padding: "30px 52px 0" }}>
				<Footer
					title="Save the dates."
					lines={[
						`${CHURCH_INFO.serviceTimes} · ${CHURCH_INFO.address}`,
						CHURCH_INFO.website,
					]}
					size={22}
				/>
			</div>
		</Shell>
	);
}

function Story(p: ShareInput) {
	const items = p.lines.slice(0, 5);
	const cardH = items.length > 4 ? 190 : 214;
	return (
		<Shell w={1080} h={1920} pattern={p.patternSvg}>
			<div style={{ display: "flex", padding: "130px 70px 0" }}>
				<Logo mark={p.markSvg} size={40} />
			</div>
			<div style={{ display: "flex", padding: "60px 64px 0" }}>
				<MonthWord month={p.month} size={210} />
			</div>
			<div
				style={{
					display: "flex",
					padding: "18px 72px 0",
					fontFamily: "Source Serif",
					fontStyle: "italic",
					fontWeight: 600,
					color: C.teal,
					fontSize: 52,
				}}
			>
				{p.headline || `at Heart City · ${p.year}`}
			</div>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					gap: 28,
					padding: "60px 64px 0",
				}}
			>
				{items.map((l) => (
					<div
						key={l.name}
						style={{
							display: "flex",
							height: cardH,
							borderRadius: 30,
							overflow: "hidden",
							background: C.sand,
						}}
					>
						<div
							style={{
								display: "flex",
								flexDirection: "column",
								justifyContent: "center",
								width: 290,
								padding: "0 32px",
								background: l.color,
								color: inkOn(l.color),
							}}
						>
							<div
								style={{
									display: "flex",
									fontFamily: "Montserrat",
									fontWeight: 800,
									fontSize: 38,
									lineHeight: 1.1,
								}}
							>
								{l.when.split(" · ")[0]}
							</div>
							<div style={{ display: "flex", fontSize: 26, marginTop: 8 }}>
								{l.when.split(" · ").slice(1).join(" · ")}
							</div>
						</div>
						<div
							style={{
								display: "flex",
								flexDirection: "column",
								justifyContent: "center",
								flex: 1,
								padding: "0 36px",
							}}
						>
							<div
								style={{
									display: "flex",
									fontFamily: "Montserrat",
									fontWeight: 800,
									fontSize: 44,
									color: C.deep,
									lineHeight: 1.1,
								}}
							>
								{l.name}
							</div>
							<div
								style={{
									display: "flex",
									fontSize: 27,
									color: C.muted,
									marginTop: 10,
								}}
							>
								{l.detail}
							</div>
						</div>
					</div>
				))}
				{items.length === 0 ? (
					<div style={{ display: "flex", color: C.white, fontSize: 36 }}>
						No events on the calendar yet.
					</div>
				) : null}
			</div>
			<div
				style={{ display: "flex", position: "absolute", left: 70, bottom: 120 }}
			>
				<Footer
					title="Join us."
					lines={[
						CHURCH_INFO.serviceTimes,
						CHURCH_INFO.address,
						CHURCH_INFO.website,
					]}
					size={30}
				/>
			</div>
		</Shell>
	);
}

function Slide(p: ShareInput) {
	const items = p.lines.slice(0, 5);
	return (
		<Shell w={1920} h={1080} pattern={p.patternSvg}>
			<div style={{ display: "flex", height: "100%" }}>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						width: 780,
						padding: "96px 0 0 100px",
					}}
				>
					<Logo mark={p.markSvg} size={36} />
					<div style={{ display: "flex", marginTop: 90 }}>
						<MonthWord month={p.month} size={150} />
					</div>
					<div
						style={{
							display: "flex",
							marginTop: 14,
							fontFamily: "Source Serif",
							fontStyle: "italic",
							fontWeight: 600,
							color: C.teal,
							fontSize: 44,
						}}
					>
						{p.headline || `at Heart City · ${p.year}`}
					</div>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							gap: 26,
							marginTop: 70,
						}}
					>
						{items.map((l) => (
							<div
								key={l.name}
								style={{ display: "flex", alignItems: "flex-start" }}
							>
								<div
									style={{
										display: "flex",
										width: 24,
										height: 24,
										borderRadius: 6,
										background: l.color,
										marginTop: 10,
										marginRight: 22,
									}}
								/>
								<div style={{ display: "flex", flexDirection: "column" }}>
									<div
										style={{
											display: "flex",
											fontFamily: "Montserrat",
											fontWeight: 800,
											color: C.white,
											fontSize: 34,
										}}
									>
										{l.name}
									</div>
									<div
										style={{
											display: "flex",
											color: "rgba(255,255,255,0.85)",
											fontSize: 24,
										}}
									>
										{l.when}
									</div>
								</div>
							</div>
						))}
					</div>
					<div
						style={{
							display: "flex",
							position: "absolute",
							left: 100,
							bottom: 50,
							fontSize: 24,
							color: C.white,
						}}
					>
						{CHURCH_INFO.serviceTimes} ·{" "}
						<span style={{ color: C.teal, fontWeight: 600, marginLeft: 8 }}>
							{CHURCH_INFO.website}
						</span>
					</div>
				</div>
				<div style={{ display: "flex", padding: "90px 0 0 30px" }}>
					<GridCard
						width={1060}
						height={900}
						year={p.year}
						month={p.month}
						tz={p.tz}
						events={p.events}
						lines={p.lines}
						showLegend={false}
					/>
				</div>
			</div>
		</Shell>
	);
}

export function ShareImage(p: ShareInput) {
	if (p.format === "story") return <Story {...p} />;
	if (p.format === "slide") return <Slide {...p} />;
	return <Post {...p} />;
}
