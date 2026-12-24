"use client";
// Apple Pencil marks over the preacher's notes (docs/07 § 127). The Pencil
// draws; a finger scrolls (unless "Draw with finger" is on). Points are kept
// as fractions of the box width so marks stay put if the iPad turns.

import { useEffect, useRef } from "react";
import type { AnnotationStroke } from "../live-rules";

export type InkTool = "pen" | "highlight";

function draw(
	ctx: CanvasRenderingContext2D,
	s: AnnotationStroke,
	w: number,
	dpr: number,
) {
	if (!s.pts.length) return;
	ctx.save();
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.strokeStyle = s.color;
	ctx.globalAlpha = s.tool === "highlight" ? 0.35 : 1;
	ctx.lineWidth = (s.tool === "highlight" ? 0.022 : 0.0035) * w * dpr;
	ctx.beginPath();
	const [x0, y0] = s.pts[0];
	ctx.moveTo(x0 * w * dpr, y0 * w * dpr);
	for (const [x, y] of s.pts.slice(1)) ctx.lineTo(x * w * dpr, y * w * dpr);
	if (s.pts.length === 1) ctx.lineTo(x0 * w * dpr + 0.5, y0 * w * dpr);
	ctx.stroke();
	ctx.restore();
}

export function InkLayer({
	at,
	strokes,
	tool,
	color,
	finger,
	scroller,
	onStroke,
}: {
	/** Which step these marks belong to. */
	at: string;
	strokes: AnnotationStroke[];
	tool: InkTool;
	color: string;
	finger: boolean;
	/** The scrolling notes box (a finger drag scrolls it). */
	scroller: React.RefObject<HTMLDivElement | null>;
	onStroke: (s: AnnotationStroke) => void;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const cur = useRef<AnnotationStroke | null>(null);
	const lastY = useRef<number | null>(null);

	const redraw = () => {
		const c = ref.current;
		const box = c?.parentElement;
		if (!c || !box) return;
		const dpr = window.devicePixelRatio || 1;
		const w = box.clientWidth;
		const h = box.scrollHeight;
		if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
			c.width = Math.round(w * dpr);
			c.height = Math.round(h * dpr);
			c.style.width = `${w}px`;
			c.style.height = `${h}px`;
		}
		const ctx = c.getContext("2d");
		if (!ctx) return;
		ctx.clearRect(0, 0, c.width, c.height);
		for (const s of strokes) if (s.at === at) draw(ctx, s, w, dpr);
		if (cur.current) draw(ctx, cur.current, w, dpr);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: redraw reads the latest props
	useEffect(() => {
		redraw();
		const box = ref.current?.parentElement;
		if (!box) return;
		const ro = new ResizeObserver(() => redraw());
		ro.observe(box);
		return () => ro.disconnect();
	}, [strokes, at]);

	const point = (e: React.PointerEvent): [number, number] => {
		const c = ref.current as HTMLCanvasElement;
		const r = c.getBoundingClientRect();
		const w = r.width || 1;
		return [(e.clientX - r.left) / w, (e.clientY - r.top) / w];
	};
	// Pencil always draws; a mouse draws (testing on a computer); a finger
	// only when "Draw with finger" is on — otherwise it scrolls.
	const draws = (e: React.PointerEvent) =>
		e.pointerType === "pen" ||
		e.pointerType === "mouse" ||
		(finger && e.pointerType === "touch");

	return (
		<canvas
			ref={ref}
			aria-label="Pencil drawing area"
			className="absolute top-0 left-0"
			style={{ touchAction: "none" }}
			onPointerDown={(e) => {
				if (!draws(e)) {
					lastY.current = e.clientY;
					return;
				}
				e.currentTarget.setPointerCapture(e.pointerId);
				cur.current = { at, tool, color, pts: [point(e)] };
				redraw();
			}}
			onPointerMove={(e) => {
				if (cur.current) {
					const evts = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
					for (const ev of evts)
						cur.current.pts.push(point(ev as unknown as React.PointerEvent));
					redraw();
				} else if (lastY.current !== null && scroller.current) {
					scroller.current.scrollTop -= e.clientY - lastY.current;
					lastY.current = e.clientY;
				}
			}}
			onPointerUp={() => {
				lastY.current = null;
				const s = cur.current;
				cur.current = null;
				if (s?.pts.length) onStroke(s);
			}}
			onPointerCancel={() => {
				lastY.current = null;
				cur.current = null;
				redraw();
			}}
		/>
	);
}
