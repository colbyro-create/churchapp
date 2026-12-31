"use client";

// HC Lights aim picture (docs/07 § 163): the room from the inside, unfolded —
// back wall in the middle, ceiling above, side walls left and right, stage
// and crowd below. Drag a dot (or tap anywhere) and the moving lights follow.

import { useRef, useState } from "react";
import { aimOf, type Fixture, type Level } from "../../lighting";

const W = 430;
const H = 340;
const PAD = 10;
const toX = (ax: number) => PAD + (ax / 100) * (W - 2 * PAD);
const toY = (ay: number) => PAD + (ay / 100) * (H - 2 * PAD);

export function AimPad({
	movers,
	levels,
	onAim,
}: {
	movers: Fixture[];
	levels: Record<string, Level>;
	/** A light was dragged to this spot (0–100 across and down). */
	onAim: (id: string, ax: number, ay: number) => void;
}) {
	const svg = useRef<SVGSVGElement>(null);
	const [drag, setDrag] = useState<string | null>(null);

	function toAim(e: { clientX: number; clientY: number }) {
		const m = svg.current?.getScreenCTM();
		if (!m) return null;
		const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
		const clamp = (v: number) => Math.max(0, Math.min(100, v));
		return {
			ax: clamp(((p.x - PAD) / (W - 2 * PAD)) * 100),
			ay: clamp(((p.y - PAD) / (H - 2 * PAD)) * 100),
		};
	}

	function nearest(ax: number, ay: number): string | null {
		let best: string | null = null;
		let d = Number.POSITIVE_INFINITY;
		for (const f of movers) {
			const a = aimOf(f, levels[f.id]);
			const dd = (a.ax - ax) ** 2 + (a.ay - ay) ** 2;
			if (dd < d) {
				d = dd;
				best = f.id;
			}
		}
		return best;
	}

	return (
		<svg
			ref={svg}
			viewBox={`0 0 ${W} ${H}`}
			className="block w-full touch-none select-none rounded-2xl bg-[#0b2e36]"
			role="application"
			aria-label="Where the moving lights point. Drag a dot to move them."
			onPointerDown={(e) => {
				const a = toAim(e);
				if (!a) return;
				const id = nearest(a.ax, a.ay);
				if (!id) return;
				(e.currentTarget as Element).setPointerCapture?.(e.pointerId);
				setDrag(id);
				onAim(id, a.ax, a.ay);
			}}
			onPointerMove={(e) => {
				if (!drag) return;
				const a = toAim(e);
				if (a) onAim(drag, a.ax, a.ay);
			}}
			onPointerUp={() => setDrag(null)}
			onPointerCancel={() => setDrag(null)}
		>
			<polygon points="10,10 420,10 300,92 130,92" fill="#123c47" />
			<polygon points="10,10 130,92 130,212 10,330" fill="#0f333c" />
			<polygon points="420,10 300,92 300,212 420,330" fill="#0f333c" />
			<polygon points="130,212 300,212 340,242 90,242" fill="#c9a77c" />
			<polygon points="90,242 340,242 420,330 10,330" fill="#153f49" />
			<rect x="130" y="92" width="170" height="120" fill="#081f25" />
			<rect
				x="150"
				y="146"
				width="130"
				height="58"
				rx="3"
				fill="#cfd9db"
				opacity=".8"
			/>
			<g
				fontSize="11"
				fontWeight="800"
				fill="#7fa3ab"
				textAnchor="middle"
				pointerEvents="none"
			>
				<text x="215" y="50">
					CEILING
				</text>
				<text x="215" y="134">
					BACK WALL
				</text>
				<text x="215" y="180" fill="#3b555c">
					SCREEN
				</text>
				<text x="66" y="175" transform="rotate(-90 66 175)">
					LEFT WALL
				</text>
				<text x="364" y="175" transform="rotate(90 364 175)">
					RIGHT WALL
				</text>
				<text x="215" y="231" fill="#3a2a17">
					STAGE
				</text>
				<text x="215" y="300">
					CROWD
				</text>
			</g>
			{movers.map((f) => {
				const lv = levels[f.id];
				const a = aimOf(f, lv);
				const x = toX(a.ax);
				const y = toY(a.ay);
				const on = drag === f.id;
				return (
					<g key={f.id} pointerEvents="none">
						<circle cx={x} cy={y} r="17" fill="#fff" opacity=".18" />
						<circle
							cx={x}
							cy={y}
							r="12"
							fill={lv && lv.i > 0 ? lv.c : "#ffffff"}
							stroke="#04141a"
							strokeWidth="3"
						/>
						{on ? (
							<circle
								cx={x}
								cy={y}
								r="18"
								fill="none"
								stroke="#2fd38a"
								strokeWidth="3"
							/>
						) : null}
						<text
							x={x}
							y={y + 30}
							textAnchor="middle"
							fontSize="10"
							fontWeight="800"
							fill="#ffffff"
						>
							{f.name}
						</text>
					</g>
				);
			})}
		</svg>
	);
}
