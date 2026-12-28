// Calendar share graphic (docs/07 § 27, redone in § 136): one Facebook-
// sized month calendar (1080 × 1350) showing every event, with our logo.
// Rendered by next/og (Satori): every element with several children
// needs display:flex, no CSS grid, inline styles only.

import { inkOn } from "../colors";
import { monthTitle } from "../grid";
import { CHURCH_INFO } from "./church";
import { type PlanDims, planShareMonth, tint } from "./month-plan";
import type { ShareEvent } from "./summary";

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
	year: number;
	month: number;
	tz: string;
	events: ShareEvent[];
	markSvg: string; // teal HC mark, data URI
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

const W = 1080;
const H = 1350;
const PAD = 48;
const CARD_TOP = 262;
const CARD_H = 990;
const HEAD_H = 54;
const CARD_W = W - PAD * 2;

export function ShareImage(p: ShareInput) {
	const name = monthTitle(p.year, p.month).split(" ")[0];
	const weeks0 = planShareMonth(p.year, p.month, [], p.tz, dims(6));
	const rows = weeks0.length;
	const d = dims(rows);
	const weeks = planShareMonth(p.year, p.month, p.events, p.tz, d);
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				position: "relative",
				width: W,
				height: H,
				background: `linear-gradient(165deg, #10505E 0%, ${C.deep} 38%, ${C.deep} 100%)`,
				fontFamily: "Inter",
			}}
		>
			<div
				style={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					padding: `40px ${PAD + 4}px 0`,
					height: 96,
				}}
			>
				<Logo mark={p.markSvg} size={34} />
				<div
					style={{
						display: "flex",
						color: "rgba(255,255,255,0.8)",
						fontFamily: "Montserrat",
						fontWeight: 700,
						fontSize: 20,
						letterSpacing: 4,
					}}
				>
					{CHURCH_INFO.city.toUpperCase()}
				</div>
			</div>
			{/* Month + year in their own box: tall enough for descenders
			    (the "y" in January), so nothing tucks behind the calendar. */}
			<div
				style={{
					display: "flex",
					alignItems: "flex-end",
					height: CARD_TOP - 96 - 22,
					padding: `0 ${PAD + 2}px`,
					fontFamily: "Montserrat",
					fontWeight: 800,
					fontSize: 104,
					lineHeight: 1.25,
					letterSpacing: -3,
				}}
			>
				<span style={{ color: C.white }}>{name}</span>
				<span style={{ color: C.teal, marginLeft: 26 }}>{p.year}</span>
			</div>
			<div
				style={{
					position: "absolute",
					left: PAD,
					top: CARD_TOP,
					width: CARD_W,
					height: CARD_H,
					display: "flex",
					flexDirection: "column",
					background: C.sand,
					borderRadius: 30,
					overflow: "hidden",
				}}
			>
				<div
					style={{
						display: "flex",
						height: HEAD_H,
						background: C.white,
						borderBottom: `2px solid ${C.line}`,
					}}
				>
					{["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((x) => (
						<div
							key={x}
							style={{
								display: "flex",
								width: d.colW,
								alignItems: "center",
								justifyContent: "center",
								fontFamily: "Montserrat",
								fontWeight: 800,
								fontSize: 17,
								letterSpacing: 3,
								color: C.tealDark,
							}}
						>
							{x}
						</div>
					))}
				</div>
				{weeks.map((wk, wi) => (
					<div
						key={wk.days[0].ymd}
						style={{
							display: "flex",
							position: "relative",
							height: d.rowH,
							borderTop: wi ? `2px solid ${C.line}` : "none",
						}}
					>
						{wk.days.map((day, ci) => (
							<div
								key={day.ymd}
								style={{
									display: "flex",
									flexDirection: "column",
									width: d.colW,
									height: d.rowH,
									background: day.inMonth ? C.sand : C.sandShade,
									borderLeft: ci ? `2px solid ${C.line}` : "none",
									padding: "8px 4px 0",
								}}
							>
								<div
									style={{
										display: "flex",
										height: d.numH - 8,
										paddingLeft: 6,
										fontFamily: "Montserrat",
										fontWeight: 800,
										fontSize: 22,
										color: day.inMonth ? C.deep : "transparent",
									}}
								>
									{day.inMonth ? Number(day.ymd.slice(8)) : ""}
								</div>
								<div
									style={{
										display: "flex",
										height: wk.barLanes * (d.barH + d.gap),
									}}
								/>
								{day.chips.map((c) => (
									<div
										key={`${c.time}-${c.name}`}
										style={{
											display: "flex",
											flexDirection: "column",
											justifyContent: "center",
											height: c.height,
											marginBottom: d.gap,
											padding: `0 ${d.chipPad + 2}px`,
											background: tint(c.color, 0.2),
											borderLeft: `5px solid ${c.color}`,
											borderRadius: 7,
											color: C.deep,
											overflow: "hidden",
										}}
									>
										<div
											style={{
												display: "flex",
												height: d.timeH,
												fontSize: 12,
												lineHeight: `${d.timeH}px`,
												fontWeight: 600,
												color: C.muted,
											}}
										>
											{c.time}
										</div>
										<div
											style={{
												display: "flex",
												fontSize: d.chipFont,
												lineHeight: `${d.chipLineH}px`,
												fontWeight: 600,
											}}
										>
											{c.name}
										</div>
									</div>
								))}
								{day.more > 0 ? (
									<div
										style={{
											display: "flex",
											height: d.moreH,
											paddingLeft: 6,
											fontSize: 14,
											fontWeight: 600,
											color: C.tealDark,
										}}
									>
										+{day.more} more
									</div>
								) : null}
							</div>
						))}
						{wk.bars.map((b) => {
							const r = 8;
							const left = b.col * d.colW + (b.fromBefore ? 0 : 5);
							const width =
								b.span * d.colW -
								(b.fromBefore ? 0 : 5) -
								(b.intoAfter ? 0 : 5);
							return (
								<div
									key={`${b.name}-${b.col}-${b.lane}`}
									style={{
										position: "absolute",
										left,
										top: d.numH + b.lane * (d.barH + d.gap),
										width,
										height: d.barH,
										display: "flex",
										alignItems: "center",
										paddingLeft: 10,
										background: b.color,
										color: inkOn(b.color),
										borderRadius: `${b.fromBefore ? 0 : r}px ${b.intoAfter ? 0 : r}px ${b.intoAfter ? 0 : r}px ${b.fromBefore ? 0 : r}px`,
										fontWeight: 600,
										fontSize: 15,
										overflow: "hidden",
										whiteSpace: "nowrap",
										textOverflow: "ellipsis",
									}}
								>
									{b.name}
								</div>
							);
						})}
					</div>
				))}
			</div>
			<div
				style={{
					position: "absolute",
					left: PAD + 4,
					right: PAD + 4,
					top: CARD_TOP + CARD_H + 32,
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					color: C.white,
					fontSize: 24,
				}}
			>
				<div style={{ display: "flex" }}>
					<span style={{ fontWeight: 600 }}>{CHURCH_INFO.serviceTimes}</span>
					<span style={{ opacity: 0.8, marginLeft: 12 }}>
						· {CHURCH_INFO.address}
					</span>
				</div>
				<div style={{ display: "flex", color: C.teal, fontWeight: 600 }}>
					{CHURCH_INFO.website}
				</div>
			</div>
		</div>
	);
}

function dims(rows: number): PlanDims {
	return {
		colW: CARD_W / 7,
		rowH: Math.floor((CARD_H - HEAD_H) / rows) - 1,
		numH: 35,
		barH: 24,
		gap: 4,
		chipFont: 14,
		chipLineH: 15,
		timeH: 13,
		chipPad: 2,
		moreH: 18,
		maxBarLanes: 3,
	};
}
