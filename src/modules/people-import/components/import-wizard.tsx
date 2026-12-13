"use client";

// Planning Center import, four steps: choose the file → check the columns →
// preview (nothing saved) → import in batches with progress.

import { CheckCircle2, FileUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
	type ImportPreview,
	previewImportAction,
	runImportBatchAction,
} from "../actions";
import {
	autoMapColumns,
	type ColumnMapping,
	FIELD_LABEL,
	IMPORT_FIELDS,
	type ImportField,
} from "../columns";
import { parseCsv } from "../csv";
import { IMPORT_BATCH_SIZE, MAX_IMPORT_ROWS } from "../limits";
import { rowsToRecords } from "../records";

type Step = "file" | "columns" | "preview" | "running" | "done";

const card = "rounded-2xl border border-border bg-card p-4 sm:p-5";

export function ImportWizard() {
	const [step, setStep] = useState<Step>("file");
	const [fileName, setFileName] = useState("");
	const [headers, setHeaders] = useState<string[]>([]);
	const [rows, setRows] = useState<string[][]>([]);
	const [mapping, setMapping] = useState<ColumnMapping>({});
	const [skipInactive, setSkipInactive] = useState(true);
	const [preview, setPreview] = useState<ImportPreview | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [progress, setProgress] = useState({
		done: 0,
		created: 0,
		updated: 0,
		skipped: 0,
	});
	const [pending, startTransition] = useTransition();

	const parsed = useMemo(() => rowsToRecords(rows, mapping), [rows, mapping]);

	async function onFile(file: File | undefined) {
		if (!file) return;
		setError(null);
		const all = parseCsv(await file.text());
		if (all.length < 2) {
			setError(
				"That file has no rows. Export People from Planning Center as CSV and try again.",
			);
			return;
		}
		if (all.length - 1 > MAX_IMPORT_ROWS) {
			setError(
				`That file has ${all.length - 1} rows; the most at once is ${MAX_IMPORT_ROWS}.`,
			);
			return;
		}
		const [head = [], ...data] = all;
		setFileName(file.name);
		setHeaders(head);
		setRows(data);
		setMapping(autoMapColumns(head));
		setStep("columns");
	}

	function runPreview() {
		setError(null);
		startTransition(async () => {
			const result = await previewImportAction({
				records: parsed.records,
				skipInactive,
			});
			if (!result.ok) {
				setError(result.error.message);
				return;
			}
			setPreview(result.data);
			setStep("preview");
		});
	}

	function runImport() {
		setError(null);
		setStep("running");
		startTransition(async () => {
			const totals = { done: 0, created: 0, updated: 0, skipped: 0 };
			for (let i = 0; i < parsed.records.length; i += IMPORT_BATCH_SIZE) {
				const batch = parsed.records.slice(i, i + IMPORT_BATCH_SIZE);
				const result = await runImportBatchAction({
					records: batch,
					skipInactive,
				});
				if (!result.ok) {
					setError(
						`Stopped at row ${batch[0]?.row ?? "?"}: ${result.error.message} Everything before that was saved; running the import again is safe.`,
					);
					setProgress({ ...totals });
					setStep("done");
					return;
				}
				totals.done += batch.length;
				totals.created += result.data.created;
				totals.updated += result.data.updated;
				totals.skipped += result.data.skipped;
				setProgress({ ...totals });
			}
			setStep("done");
		});
	}

	const sample = (idx: number | undefined) =>
		idx === undefined
			? ""
			: (rows.find((r) => (r[idx] ?? "").trim())?.[idx] ?? "");

	return (
		<div className="flex flex-col gap-4">
			{error ? (
				<p
					role="alert"
					className="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-sm"
				>
					{error}
				</p>
			) : null}

			{step === "file" ? (
				<section className={card}>
					<h2 className="font-semibold">1. Choose your Planning Center file</h2>
					<p className="mt-1 text-muted-foreground text-sm">
						In Planning Center People, open a list with everyone (or &ldquo;All
						people&rdquo;), then export it as CSV. Nothing in Planning Center
						changes.
					</p>
					<label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-border border-dashed p-8 text-center hover:bg-muted/40">
						<FileUp className="size-8 text-primary" aria-hidden />
						<span className="font-medium">Tap to choose a .csv file</span>
						<input
							type="file"
							accept=".csv,text/csv"
							className="sr-only"
							onChange={(e) => onFile(e.target.files?.[0])}
						/>
					</label>
				</section>
			) : null}

			{step === "columns" ? (
				<section className={card}>
					<h2 className="font-semibold">2. Check the columns</h2>
					<p className="mt-1 text-muted-foreground text-sm">
						{fileName}: {rows.length} rows. We matched the columns we
						recognised; change any that look wrong. Medical notes are never
						imported.
					</p>
					<div className="mt-4 flex flex-col divide-y divide-border">
						{IMPORT_FIELDS.map((f: ImportField) => (
							<div
								key={f}
								className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[1fr_1fr] sm:items-center sm:gap-3"
							>
								<label htmlFor={`map-${f}`} className="font-medium text-sm">
									{FIELD_LABEL[f]}
								</label>
								<div className="flex flex-col gap-0.5">
									<select
										id={`map-${f}`}
										value={mapping[f] ?? ""}
										onChange={(e) =>
											setMapping((m) => {
												const next = { ...m };
												if (e.target.value === "") delete next[f];
												else next[f] = Number(e.target.value);
												return next;
											})
										}
										className="h-11 w-full rounded-xl border border-input bg-transparent px-2.5 text-base"
									>
										<option value="">— not used</option>
										{headers.map((h, i) => (
											// biome-ignore lint/suspicious/noArrayIndexKey: headers can repeat; position is the identity
											<option key={i} value={i}>
												{h || `(column ${i + 1})`}
											</option>
										))}
									</select>
									{mapping[f] !== undefined ? (
										<span className="truncate text-muted-foreground text-xs">
											e.g. {sample(mapping[f]) || "—"}
										</span>
									) : null}
								</div>
							</div>
						))}
					</div>
					<label className="mt-4 flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={skipInactive}
							onChange={(e) => setSkipInactive(e.target.checked)}
							className="size-4"
						/>
						Skip people marked inactive in Planning Center
					</label>
					<p className="mt-3 text-muted-foreground text-sm">
						{parsed.records.length} people ready
						{parsed.problems.length
							? ` · ${parsed.problems.length} notes about rows`
							: ""}
					</p>
					<div className="mt-4 flex gap-2">
						<Button
							onClick={runPreview}
							disabled={pending || parsed.records.length === 0}
							className="h-11 rounded-full px-6 font-semibold"
						>
							{pending ? "Checking…" : "Preview (nothing is saved)"}
						</Button>
						<Button
							variant="ghost"
							onClick={() => setStep("file")}
							className="h-11 rounded-full"
						>
							Choose another file
						</Button>
					</div>
				</section>
			) : null}

			{step === "preview" && preview ? (
				<section className={card}>
					<h2 className="font-semibold">3. Preview</h2>
					<p className="mt-1 text-muted-foreground text-sm">
						Nothing has been saved yet.
					</p>
					<dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
						{[
							["New people", preview.summary.create],
							["Updated", preview.summary.update],
							["Skipped", preview.summary.skip],
							["New households", preview.summary.newHouseholds],
						].map(([label, n]) => (
							<div
								key={label}
								className="rounded-xl bg-muted/50 p-3 text-center"
							>
								<dd className="font-bold text-2xl">{n}</dd>
								<dt className="text-muted-foreground text-xs">{label}</dt>
							</div>
						))}
					</dl>
					{Object.keys(preview.summary.unknownMemberships).length ? (
						<p className="mt-4 text-sm">
							<span className="font-medium">
								Membership values we don&rsquo;t recognise
							</span>{" "}
							(left blank; set them later):{" "}
							{Object.entries(preview.summary.unknownMemberships)
								.map(([v, n]) => `${v} (${n})`)
								.join(", ")}
						</p>
					) : null}
					<Details
						title={`Already here — will be updated (${preview.summary.update})`}
						items={preview.updates.map((u) => `Row ${u.row}: ${u.name}`)}
					/>
					<Details
						title={`Skipped (${preview.summary.skip})`}
						items={preview.skipped.map(
							(s) => `Row ${s.row}: ${s.name} — ${s.reason}`,
						)}
					/>
					<Details
						title={`Notes about rows (${parsed.problems.length})`}
						items={parsed.problems.map((p) => `Row ${p.row}: ${p.message}`)}
					/>
					<div className="mt-4 flex gap-2">
						<Button
							onClick={runImport}
							disabled={pending}
							className="h-11 rounded-full px-6 font-semibold"
						>
							Import {preview.summary.create + preview.summary.update} people
						</Button>
						<Button
							variant="ghost"
							onClick={() => setStep("columns")}
							className="h-11 rounded-full"
						>
							Back
						</Button>
					</div>
				</section>
			) : null}

			{step === "running" ? (
				<section className={card}>
					<h2 className="font-semibold">Importing…</h2>
					<p className="mt-1 text-muted-foreground text-sm">
						Keep this page open.
					</p>
					<div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
						<div
							className="h-full bg-primary transition-all"
							style={{
								width: `${Math.round((progress.done / Math.max(1, parsed.records.length)) * 100)}%`,
							}}
						/>
					</div>
					<p className="mt-2 text-sm">
						{progress.done} of {parsed.records.length} rows
					</p>
				</section>
			) : null}

			{step === "done" ? (
				<section className={card}>
					<div className="flex items-center gap-2">
						<CheckCircle2 className="size-5 text-primary" aria-hidden />
						<h2 className="font-semibold">
							{error ? "Import stopped" : "Import finished"}
						</h2>
					</div>
					<p className="mt-2 text-sm">
						{progress.created} added · {progress.updated} updated ·{" "}
						{progress.skipped} skipped
					</p>
					<Button asChild className="mt-4 h-11 rounded-full px-6 font-semibold">
						<Link href="/people">Go to People</Link>
					</Button>
				</section>
			) : null}
		</div>
	);
}

function Details({ title, items }: { title: string; items: string[] }) {
	if (items.length === 0) return null;
	return (
		<details className="mt-3 rounded-xl border border-border px-3 py-2 text-sm">
			<summary className="cursor-pointer font-medium">{title}</summary>
			<ul className="mt-2 max-h-60 space-y-1 overflow-y-auto text-muted-foreground">
				{items.slice(0, 200).map((t) => (
					<li key={t}>{t}</li>
				))}
				{items.length > 200 ? <li>…and {items.length - 200} more</li> : null}
			</ul>
		</details>
	);
}
