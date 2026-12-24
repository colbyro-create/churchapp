"use client";
import { Download } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ccliReportCsvAction } from "../live-actions";

export function CcliDownload({ from, to }: { from: string; to: string }) {
	const [pending, start] = useTransition();
	const [msg, setMsg] = useState<string | null>(null);
	return (
		<div className="flex items-center gap-2">
			<Button
				type="button"
				variant="outline"
				disabled={pending}
				onClick={() =>
					start(async () => {
						setMsg(null);
						const r = await ccliReportCsvAction({ from, to });
						if (!r.ok) return setMsg(r.error.message);
						const url = URL.createObjectURL(
							new Blob([r.data.csv], { type: "text/csv;charset=utf-8" }),
						);
						const a = document.createElement("a");
						a.href = url;
						a.download = r.data.filename;
						document.body.appendChild(a);
						a.click();
						a.remove();
						setTimeout(() => URL.revokeObjectURL(url), 10_000);
					})
				}
			>
				<Download className="size-4" aria-hidden="true" />
				Download (CSV)
			</Button>
			{msg ? <span className="text-destructive text-sm">{msg}</span> : null}
		</div>
	);
}
