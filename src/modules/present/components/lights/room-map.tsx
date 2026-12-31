"use client";

// HC Lights room picture (docs/07 § 163): the stage seen from the seats, each
// light in its spot. Tap a light to pick it. In Edit layout, drag lights to
// move them, or tap one from the "not placed" tray and then tap the picture.

import { useRef, useState } from "react";
import {
	aimOf,
	type Fixture,
	hasColour,
	isMover,
	type Level,
	ROOM_H,
	ROOM_W,
} from "../../lighting";

type Props = {
	fixtures: Fixture[];
	live: Record<string, Level>;
	selected: Set<string>;
	onPick: (id: string) => void;
	edit: boolean;
	placing: string | null;
	onMove: (id: string, x: number, y: number) => void;
};

function shapeOf(f: Fixture): "circle" | "tall" | "wide" | "box" {
	if (f.kind === "haze") return "box";
	const g = f.group.toLowerCase();
	if (g.includes("strip")) return "tall";
	if (f.kind === "dimmer" && g.includes("house")) return "wide";
	return "circle";
}

/** Colour a light shows on the picture right now. */
function lightColour(f: Fixture, lv: Level | undefined): string {
	if (!lv || lv.i <= 0) return "#22343a";
	if (f.kind === "haze") return "#9fbcc3";
	return hasColour(f.kind) ? lv.c : "#fff3d6";
}

export function RoomMap({
	fixtures,
	live,
	selected,
	onPick,
	edit,
	placing,
	onMove,
}: Props) {
	const svg = useRef<SVGSVGElement>(null);
	const [drag, setDrag] = useState<string | null>(null);

	function toRoom(e: { clientX: number; clientY: number }) {
		const el = svg.current;
		const m = el?.getScreenCTM();
		if (!el || !m) return null;
		const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
		return {
			x: Math.round(Math.max(10, Math.min(ROOM_W - 10, pt.x))),
			y: Math.round(Math.max(10, Math.min(ROOM_H - 10, pt.y))),
		};
	}

	const placed = fixtures.filter((f) => f.x != null && f.y != null);

	return (
		<svg
			ref={svg}
			viewBox={`0 0 ${ROOM_W} ${ROOM_H}`}
			className={`h-full w-full touch-none select-none ${placing ? "cursor-crosshair" : ""}`}
			role="img"
			aria-label="The stage and every light"
			onPointerDown={(e) => {
				if (!edit || !placing) return;
				const p = toRoom(e);
				if (p) onMove(placing, p.x, p.y);
			}}
			onPointerMove={(e) => {
				if (!drag) return;
				const p = toRoom(e);
				if (p) onMove(drag, p.x, p.y);
			}}
			onPointerUp={() => setDrag(null)}
			onPointerCancel={() => setDrag(null)}
		>
			<defs>
				<linearGradient id="hc-beam" x1="0" y1="1" x2="0" y2="0">
					<stop offset="0" stopColor="#fff" stopOpacity=".5" />
					<stop offset="1" stopColor="#fff" stopOpacity="0" />
				</linearGradient>
			</defs>
			{/* The room */}
			<rect
				x="190"
				y="98"
				width="520"
				height="270"
				rx="10"
				fill="#05161b"
				stroke="#16404a"
			/>
			<rect
				x="262"
				y="120"
				width="376"
				height="215"
				rx="4"
				fill="#cfd9db"
				opacity=".85"
			/>
			<Label x={450} y={235} text="SCREEN" fill="#4a666d" size={13} />
			<rect
				x="726"
				y="470"
				width="86"
				height="58"
				rx="12"
				fill="none"
				stroke="#5f8790"
				strokeWidth="2"
				strokeDasharray="4 3"
			/>
			<Label x={769} y={503} text="DRUMS" fill="#5f8790" size={10} />
			<rect x="110" y="566" width="680" height="34" rx="6" fill="#c9a77c" />
			<Label x={450} y={588} text="STAGE" fill="#3a2a17" size={12} />
			<rect
				x="110"
				y="626"
				width="680"
				height="78"
				rx="14"
				fill="none"
				stroke="#1d4651"
				strokeDasharray="6 6"
			/>
			<Label
				x={130}
				y={644}
				text="HOUSE"
				fill="#5f8790"
				size={10}
				anchor="start"
			/>

			{/* Beams from moving lights */}
			{placed
				.filter((f) => isMover(f.kind) && (live[f.id]?.i ?? 0) > 0)
				.map((f) => {
					const lv = live[f.id];
					const a = aimOf(f, lv);
					const tx = 120 + a.ax * 6.6;
					const ty = 40 + a.ay * 5.2;
					const x = f.x ?? 0;
					const y = f.y ?? 0;
					return (
						<polygon
							key={`b-${f.id}`}
							points={`${x - 5},${y} ${x + 5},${y} ${tx + 16},${ty} ${tx - 16},${ty}`}
							fill="url(#hc-beam)"
							opacity={Math.max(0.15, (lv?.i ?? 0) / 100)}
							pointerEvents="none"
						/>
					);
				})}

			{/* Lights */}
			{placed.map((f) => {
				const lv = live[f.id];
				const col = lightColour(f, lv);
				const on = (lv?.i ?? 0) > 0;
				const sel = selected.has(f.id);
				const x = f.x ?? 0;
				const y = f.y ?? 0;
				const shape = shapeOf(f);
				const glow = on ? Math.min(0.55, 0.15 + (lv?.i ?? 0) / 220) : 0;
				const hit = {
					onPointerDown: (e: React.PointerEvent) => {
						e.stopPropagation();
						if (edit) {
							(e.target as Element).setPointerCapture?.(e.pointerId);
							setDrag(f.id);
						} else onPick(f.id);
					},
					style: { cursor: edit ? "grab" : "pointer" },
				};
				let body: React.ReactNode;
				let labelY = y + 30;
				if (shape === "tall") {
					body = (
						<>
							<rect
								x={x - 18}
								y={y - 26}
								width="36"
								height="52"
								rx="10"
								fill={col}
								opacity={glow}
							/>
							<rect
								x={x - 7}
								y={y - 20}
								width="14"
								height="40"
								rx="5"
								fill={col}
								stroke={sel ? "#fff" : "#04141a"}
								strokeWidth="3"
							/>
						</>
					);
					labelY = y + 36;
				} else if (shape === "wide") {
					body = (
						<rect
							x={x - 40}
							y={y - 5}
							width="80"
							height="10"
							rx="5"
							fill={on ? col : "#4b5d61"}
							stroke={sel ? "#fff" : "none"}
							strokeWidth="3"
						/>
					);
					labelY = y + 24;
				} else if (shape === "box") {
					body = (
						<rect
							x={x - 14}
							y={y - 14}
							width="28"
							height="28"
							rx="7"
							fill={on ? "#16404a" : "#0b2e36"}
							stroke={sel ? "#fff" : "#9fbcc3"}
							strokeWidth={sel ? 3 : 2}
						/>
					);
				} else {
					const r = isMover(f.kind) ? 12 : 14;
					body = (
						<>
							<circle cx={x} cy={y} r={r + 7} fill={col} opacity={glow} />
							<circle
								cx={x}
								cy={y}
								r={r}
								fill={col}
								stroke="#04141a"
								strokeWidth="3"
							/>
							{isMover(f.kind) ? (
								<circle
									cx={x}
									cy={y}
									r={r - 6}
									fill="none"
									stroke="#04141a"
									strokeWidth="2"
									opacity=".5"
								/>
							) : null}
							{sel ? (
								<circle
									cx={x}
									cy={y}
									r={r + 6}
									fill="none"
									stroke="#fff"
									strokeWidth="3"
								/>
							) : null}
						</>
					);
				}
				return (
					// biome-ignore lint/a11y/useSemanticElements: SVG has no <button>
					<g
						key={f.id}
						{...hit}
						role="button"
						aria-label={f.name}
						aria-pressed={sel}
					>
						{/* Bigger invisible target for fingers */}
						<circle cx={x} cy={y} r="24" fill="transparent" />
						{body}
						<Label
							x={x}
							y={labelY}
							text={f.name}
							fill={sel ? "#ffffff" : "#9fbcc3"}
							size={10.5}
						/>
					</g>
				);
			})}
		</svg>
	);
}

function Label({
	x,
	y,
	text,
	fill,
	size,
	anchor = "middle",
}: {
	x: number;
	y: number;
	text: string;
	fill: string;
	size: number;
	anchor?: "middle" | "start";
}) {
	return (
		<text
			x={x}
			y={y}
			textAnchor={anchor}
			fill={fill}
			fontSize={size}
			fontWeight={800}
			pointerEvents="none"
		>
			{text}
		</text>
	);
}
