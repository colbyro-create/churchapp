"use client";

// Order of service rows you can grab and drag (docs/07 § 113). Each row
// keeps its up/down arrows; the grip on the left drags it. Works with a
// finger on iPad (pointer events) and with a mouse. On letting go, the
// server renumbers the plan and the page refreshes with the new times.

import { GripVertical } from "lucide-react";
import { type ReactNode, useRef, useState, useTransition } from "react";
import { moveInOrder } from "../../plan-rules";
import { movePlanItemAction } from "../actions";

export type SortableRow = {
	id: string;
	title: string;
	className: string;
	content: ReactNode;
};

export function SortableOrder({ rows }: { rows: SortableRow[] }) {
	const [order, setOrder] = useState(() => rows.map((r) => r.id));
	const [dragId, setDragId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [pending, startTransition] = useTransition();
	const listRef = useRef<HTMLOListElement>(null);
	const startOrder = useRef<string[]>([]);
	const byId = new Map(rows.map((r) => [r.id, r]));

	function onDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
		if (pending) return;
		e.preventDefault();
		e.currentTarget.setPointerCapture(e.pointerId);
		startOrder.current = order;
		setError(null);
		setDragId(id);
	}

	function onMove(e: React.PointerEvent<HTMLButtonElement>) {
		if (!dragId || !listRef.current) return;
		const y = e.clientY;
		// Scroll the page when dragging near the top or bottom edge.
		if (y < 80) window.scrollBy(0, -12);
		else if (y > window.innerHeight - 80) window.scrollBy(0, 12);
		const others = [
			...listRef.current.querySelectorAll<HTMLLIElement>("li[data-id]"),
		].filter((li) => li.dataset.id !== dragId);
		let to = others.length;
		for (const [i, li] of others.entries()) {
			const r = li.getBoundingClientRect();
			if (y < r.top + r.height / 2) {
				to = i;
				break;
			}
		}
		const next = moveInOrder(order, dragId, to);
		if (next.join() !== order.join()) setOrder(next);
	}

	function onUp() {
		const id = dragId;
		setDragId(null);
		if (!id) return;
		const before = startOrder.current;
		if (order.join() === before.join()) return;
		const toIndex = order.indexOf(id);
		startTransition(async () => {
			const r = await movePlanItemAction({ id, toIndex });
			if (!r.ok) {
				setOrder(before);
				setError(r.message ?? "Couldn't move it. Try again.");
			}
		});
	}

	return (
		<>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			<ol
				ref={listRef}
				className={`flex flex-col gap-2 ${pending ? "opacity-70" : ""}`}
				aria-busy={pending}
			>
				{order.map((id) => {
					const row = byId.get(id);
					if (!row) return null;
					const dragging = dragId === id;
					return (
						<li
							key={id}
							data-id={id}
							className={`${row.className} ${
								dragging ? "relative z-10 shadow-lg ring-2 ring-hc-teal" : ""
							}`}
						>
							<button
								type="button"
								aria-label={`Drag ${row.title} to move it`}
								title="Drag to move"
								className="-ml-2 flex size-11 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-xl text-muted-foreground hover:bg-background/70 active:cursor-grabbing"
								onPointerDown={(e) => onDown(e, id)}
								onPointerMove={onMove}
								onPointerUp={onUp}
								onPointerCancel={onUp}
							>
								<GripVertical className="size-5" aria-hidden />
							</button>
							{row.content}
						</li>
					);
				})}
			</ol>
		</>
	);
}
