"use client";

// Week / Day view (docs/07 § 29): hours down the side, a column per day.
// Drag an event to move it (hold on touch screens); tap an empty slot to
// add an event at that time. Positions are worked out on the server; this
// file only handles pointer gestures.

import { Repeat, Ticket } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { moveEventAction } from "../actions";
import { PENDING_STRIPES } from "../colors";

const HOUR = 48; // px
const PX_PER_MIN = HOUR / 60;
const SNAP = 15;
const HOLD_MS = 350;

export type GridEvent = {
	id: string;
	name: string;
	href: string;
	color: string;
	ink: string;
	timeLabel: string;
	location: string | null;
	draggable: boolean;
	repeats: boolean;
	pending: boolean;
	signups: boolean;
};

export type GridDay = {
	ymd: string;
	label: string;
	num: number;
	isToday: boolean;
	href: string;
};

export type TimeGridProps = {
	days: GridDay[];
	allDay: {
		ev: GridEvent;
		col: number;
		span: number;
		lane: number;
		fromBefore: boolean;
		intoAfter: boolean;
	}[];
	allDayLanes: number;
	timed: {
		ev: GridEvent;
		day: number;
		startMin: number;
		endMin: number;
		lane: number;
		lanes: number;
	}[];
	nowMin: number | null;
	canCreate: boolean;
};

type Drag = {
	id: string;
	pointerId: number;
	x0: number;
	y0: number;
	day0: number;
	start0: number;
	length: number;
	day: number;
	start: number;
	active: boolean;
	moved: boolean;
	timer?: ReturnType<typeof setTimeout>;
};

const snapMin = (m: number) =>
	Math.max(0, Math.min(24 * 60 - SNAP, Math.round(m / SNAP) * SNAP));
const hhmm = (m: number) =>
	`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const label = (m: number) => {
	const h = Math.floor(m / 60);
	const mm = m % 60;
	const ap = h < 12 ? "AM" : "PM";
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return mm ? `${h12}:${String(mm).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
};

export function TimeGrid(p: TimeGridProps) {
	const router = useRouter();
	const scroller = useRef<HTMLDivElement>(null);
	const cols = useRef<HTMLDivElement>(null);
	const [drag, setDrag] = useState<Drag | null>(null);
	const dragRef = useRef<Drag | null>(null);
	const suppressClick = useRef(false);
	const [overrides, setOverrides] = useState<
		Record<string, { day: number; start: number }>
	>({});
	const [error, setError] = useState<string | null>(null);
	const [, startTransition] = useTransition();

	// Start the day at 7 AM (or a bit before now).
	useEffect(() => {
		const el = scroller.current;
		if (!el) return;
		const startAt = p.nowMin !== null ? Math.max(0, p.nowMin - 120) : 7 * 60;
		el.scrollTop = Math.min(startAt, 7 * 60) * PX_PER_MIN - 12;
	}, [p.nowMin]);

	// While dragging on a touch screen, stop the page from scrolling.
	useEffect(() => {
		if (!drag?.active) return;
		const stop = (e: TouchEvent) => e.preventDefault();
		document.addEventListener("touchmove", stop, { passive: false });
		return () => document.removeEventListener("touchmove", stop);
	}, [drag?.active]);

	// Server data changed (after a move) → drop optimistic positions.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset when the server sends new positions.
	useEffect(() => setOverrides({}), [p.timed]);

	const update = (d: Drag | null) => {
		dragRef.current = d;
		setDrag(d);
	};

	function onPointerDown(
		e: React.PointerEvent,
		t: TimeGridProps["timed"][number],
	) {
		if (!t.ev.draggable || e.button !== 0) return;
		const o = overrides[t.ev.id];
		const d: Drag = {
			id: t.ev.id,
			pointerId: e.pointerId,
			x0: e.clientX,
			y0: e.clientY,
			day0: o?.day ?? t.day,
			start0: o?.start ?? t.startMin,
			length: t.endMin - t.startMin,
			day: o?.day ?? t.day,
			start: o?.start ?? t.startMin,
			active: e.pointerType === "mouse",
			moved: false,
		};
		if (e.pointerType !== "mouse") {
			d.timer = setTimeout(() => {
				const cur = dragRef.current;
				if (cur && cur.id === d.id) {
					update({ ...cur, active: true });
					navigator.vibrate?.(10);
				}
			}, HOLD_MS);
		}
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		update(d);
	}

	function onPointerMove(e: React.PointerEvent) {
		const d = dragRef.current;
		if (!d || e.pointerId !== d.pointerId) return;
		const dx = e.clientX - d.x0;
		const dy = e.clientY - d.y0;
		if (!d.active) {
			// Moving before the hold finishes means the person is scrolling.
			if (Math.hypot(dx, dy) > 8) {
				clearTimeout(d.timer);
				update(null);
			}
			return;
		}
		const width = (cols.current?.clientWidth ?? 1) / p.days.length;
		const day = Math.max(
			0,
			Math.min(p.days.length - 1, d.day0 + Math.round(dx / width)),
		);
		const start = snapMin(d.start0 + dy / PX_PER_MIN);
		if (day !== d.day || start !== d.start || Math.hypot(dx, dy) > 4) {
			update({ ...d, day, start, moved: d.moved || Math.hypot(dx, dy) > 4 });
		}
	}

	function onPointerUp(e: React.PointerEvent) {
		const d = dragRef.current;
		if (!d || e.pointerId !== d.pointerId) return;
		clearTimeout(d.timer);
		update(null);
		if (!d.active || !d.moved) return;
		suppressClick.current = true;
		setTimeout(() => {
			suppressClick.current = false;
		}, 0);
		if (d.day === d.day0 && d.start === d.start0) return;
		setOverrides((o) => ({ ...o, [d.id]: { day: d.day, start: d.start } }));
		setError(null);
		startTransition(async () => {
			const input = {
				id: d.id,
				date: p.days[d.day].ymd,
				time: hhmm(d.start),
			};
			let res = await moveEventAction(input);
			// A room is booked then: ask before double-booking.
			if (
				!res.ok &&
				res.conflict &&
				window.confirm(`${res.message}\n\nMove it anyway?`)
			) {
				res = await moveEventAction({ ...input, force: true });
			}
			if (!res.ok) {
				// Cancelled a double-booking: just snap back, no error.
				if (!res.conflict) setError(res.message ?? "Couldn't move that event.");
				setOverrides((o) => {
					const { [d.id]: _, ...rest } = o;
					return rest;
				});
			}
			router.refresh();
		});
	}

	function onSlotClick(e: React.MouseEvent<HTMLButtonElement>, day: string) {
		if (!p.canCreate) return;
		const rect = e.currentTarget.getBoundingClientRect();
		const min = Math.max(
			0,
			Math.min(
				23 * 60,
				Math.floor((e.clientY - rect.top) / PX_PER_MIN / 30) * 30,
			),
		);
		router.push(`/calendar/new?date=${day}&time=${hhmm(min)}`);
	}

	const n = p.days.length;
	const gridCols = { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` };

	return (
		<div className="overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-sm">
			{error ? (
				<p
					role="alert"
					className="bg-hc-coral/20 px-4 py-2 font-medium text-sm"
				>
					{error}
				</p>
			) : null}
			{/* Day headers */}
			<div className="flex border-border border-b">
				<div className="w-12 shrink-0 sm:w-16" />
				<div className="grid flex-1" style={gridCols}>
					{p.days.map((d) => (
						<Link
							key={d.ymd}
							href={d.href}
							className="flex flex-col items-center py-2 hover:bg-muted"
						>
							<span className="font-extrabold font-heading text-[11px] text-muted-foreground uppercase tracking-[0.18em]">
								{d.label}
							</span>
							<span
								className={`mt-0.5 flex size-9 items-center justify-center rounded-full font-extrabold font-heading text-lg ${d.isToday ? "bg-hc-teal-dark text-white" : ""}`}
							>
								{d.num}
							</span>
						</Link>
					))}
				</div>
			</div>
			{/* All-day row */}
			{p.allDay.length ? (
				<div className="flex border-border border-b py-1">
					<div className="flex w-12 shrink-0 items-start justify-end pt-1 pr-2 text-[10px] text-muted-foreground sm:w-16">
						all day
					</div>
					<div
						className="grid flex-1 gap-y-0.5"
						style={{
							...gridCols,
							gridTemplateRows: `repeat(${p.allDayLanes}, 1.375rem)`,
						}}
					>
						{p.allDay.map((s) => (
							<Link
								key={`${s.ev.id}-${s.col}`}
								href={s.ev.href}
								title={s.ev.name}
								style={{
									gridColumn: `${s.col + 1} / span ${s.span}`,
									gridRow: s.lane + 1,
									background: s.ev.color,
									backgroundImage: s.ev.pending ? PENDING_STRIPES : undefined,
									color: s.ev.ink,
								}}
								className={`mx-0.5 flex items-center truncate px-2 font-bold font-heading text-[10px] uppercase tracking-wide sm:text-[11px] ${s.fromBefore ? "rounded-l-none" : "rounded-l-full"} ${s.intoAfter ? "rounded-r-none" : "rounded-r-full"}`}
							>
								<span className="truncate">{s.ev.name}</span>
							</Link>
						))}
					</div>
				</div>
			) : null}
			{/* Hours */}
			<div
				ref={scroller}
				className="max-h-[68vh] overflow-y-auto overscroll-contain"
			>
				<div className="flex" style={{ height: 24 * HOUR }}>
					<div className="relative w-12 shrink-0 sm:w-16">
						{Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
							<span
								key={h}
								className="absolute right-2 -translate-y-1/2 text-[10px] text-muted-foreground sm:text-xs"
								style={{ top: h * HOUR }}
							>
								{label(h * 60)}
							</span>
						))}
					</div>
					<div
						ref={cols}
						className="relative grid flex-1"
						style={{
							...gridCols,
							backgroundImage: `repeating-linear-gradient(to bottom, rgb(11 46 54 / 0.10) 0 1px, transparent 1px ${HOUR}px)`,
						}}
					>
						{p.days.map((d) => (
							<button
								key={d.ymd}
								type="button"
								tabIndex={-1}
								aria-hidden="true"
								onClick={(e) => onSlotClick(e, d.ymd)}
								className={`relative h-full border-border border-l text-left ${p.canCreate ? "cursor-cell" : "cursor-default"}`}
							/>
						))}
						{p.timed.map((t) => {
							const live = drag?.id === t.ev.id && drag.active ? drag : null;
							const o = overrides[t.ev.id];
							const day = live?.day ?? o?.day ?? t.day;
							const start = live?.start ?? o?.start ?? t.startMin;
							const length = t.endMin - t.startMin;
							const moved = live || o;
							const lane = moved ? 0 : t.lane;
							const lanes = moved ? 1 : t.lanes;
							const colW = 100 / n;
							return (
								<Link
									key={t.ev.id}
									href={t.ev.href}
									draggable={false}
									onClick={(e) => {
										if (suppressClick.current) e.preventDefault();
									}}
									onPointerDown={(e) => onPointerDown(e, t)}
									onPointerMove={onPointerMove}
									onPointerUp={onPointerUp}
									onPointerCancel={onPointerUp}
									onContextMenu={(e) => t.ev.draggable && e.preventDefault()}
									title={`${t.ev.name} · ${t.ev.timeLabel}${t.ev.pending ? " · pending approval" : ""}`}
									className={`absolute overflow-hidden rounded-lg px-1.5 py-1 text-[11px] leading-tight shadow-sm ring-1 ring-card select-none sm:text-xs ${live ? "z-30 opacity-90 shadow-xl ring-2 ring-foreground" : "z-10 hover:brightness-105"} ${t.ev.draggable ? "touch-manipulation" : ""}`}
									style={{
										top: start * PX_PER_MIN + 1,
										height: Math.max(length * PX_PER_MIN - 2, 18),
										left: `calc(${day * colW + (lane * colW) / lanes}% + 2px)`,
										width: `calc(${colW / lanes}% - 4px)`,
										background: t.ev.color,
										backgroundImage: t.ev.pending ? PENDING_STRIPES : undefined,
										color: t.ev.ink,
										WebkitTouchCallout: "none",
									}}
								>
									<span className="flex items-center gap-1 font-bold font-heading">
										<span className="truncate">{t.ev.name}</span>
										{t.ev.repeats ? (
											<Repeat
												className="size-3 shrink-0 opacity-80"
												aria-label="Repeats"
											/>
										) : null}
										{t.ev.signups ? (
											<Ticket
												className="size-3 shrink-0 opacity-80"
												aria-label="Takes sign-ups"
											/>
										) : null}
									</span>
									{t.ev.pending ? (
										<span className="block font-semibold text-[10px] uppercase tracking-wide">
											Pending
										</span>
									) : null}
									<span className="block truncate opacity-90">
										{live || o
											? `${label(start)} – ${label(start + length)}`
											: t.ev.timeLabel}
									</span>
									{length >= 60 && t.ev.location ? (
										<span className="block truncate opacity-80">
											{t.ev.location}
										</span>
									) : null}
								</Link>
							);
						})}
						{p.nowMin !== null
							? p.days.map((d, i) =>
									d.isToday ? (
										<div
											key="now"
											aria-hidden="true"
											className="pointer-events-none absolute z-20 h-0.5 bg-hc-teal-dark dark:bg-hc-teal"
											style={{
												top: (p.nowMin ?? 0) * PX_PER_MIN,
												left: `${(i * 100) / n}%`,
												width: `${100 / n}%`,
											}}
										>
											<span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-hc-teal-dark dark:bg-hc-teal" />
										</div>
									) : null,
								)
							: null}
					</div>
				</div>
			</div>
		</div>
	);
}
