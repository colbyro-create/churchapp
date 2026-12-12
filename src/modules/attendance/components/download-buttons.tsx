"use client";
// CSV downloads for the Attendance page (docs/07 § 68): the table as shown,
// or one row per counted session. Opens in Excel, Numbers or Google Sheets.

import { Download } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { downloadAttendanceCsvAction } from "../actions";

export function DownloadButtons({ query }: { query: Record<string, string> }) {
	const [pending, start] = useTransition();
	const [message, setMessage] = useState<string | null>(null);

	function download(kind: "summary" | "sessions") {
		setMessage(null);
		start(async () => {
			const res = await downloadAttendanceCsvAction(query, kind);
			if (!res.ok) {
				setMessage(res.error.message);
				return;
			}
			const blob = new Blob([res.data.csv], { type: "text/csv;charset=utf-8" });
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = res.data.filename;
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
		});
	}

	return (
		<div className="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={pending}
				onClick={() => download("summary")}
			>
				<Download className="size-4" aria-hidden="true" />
				Table (CSV)
			</Button>
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={pending}
				onClick={() => download("sessions")}
			>
				<Download className="size-4" aria-hidden="true" />
				Every session (CSV)
			</Button>
			{message ? (
				<span role="alert" className="text-destructive text-sm">
					{message}
				</span>
			) : null}
		</div>
	);
}
