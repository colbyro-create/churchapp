// One printed tag (docs/07 § 73): a child's name tag or the parent pick-up
// tag, laid out from the label settings. Used for printing and for the
// preview on the Labels page.
import {
	footerParts,
	type LabelSettings,
	type LabelStock,
} from "@/modules/attendance/label-rules";

export type TagChild = {
	firstName: string;
	lastName: string;
	room: string | null;
	medical: string | null;
};

const SMALL = (stock: LabelStock) => stock.heightMm < 40;

export function ChildTag({
	child,
	code,
	eventName,
	day,
	settings,
	stock,
}: {
	child: TagChild;
	code: string;
	eventName: string;
	day: string;
	settings: LabelSettings;
	stock: LabelStock;
}) {
	const small = SMALL(stock);
	const f = footerParts(settings, { room: child.room, eventName, day });
	const alert = settings.showAllergies && child.medical;
	return (
		<div className="hc-tag">
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<p
						className={`font-black leading-none ${small ? "text-[16pt]" : "text-[26pt]"}`}
					>
						{child.firstName}
					</p>
					{settings.showLastName ? (
						<p className={small ? "text-[9pt]" : "text-[12pt]"}>
							{child.lastName}
						</p>
					) : null}
				</div>
				<p
					className={`font-black leading-none tracking-wider ${small ? "text-[14pt]" : "text-[20pt]"}`}
				>
					{code}
				</p>
			</div>
			{alert ? (
				<p
					className={`rounded-[2mm] border-2 border-black px-[2mm] py-[1mm] font-bold leading-tight ${small ? "text-[7pt]" : "text-[10pt]"}`}
				>
					⚠ {child.medical}
				</p>
			) : null}
			{settings.message && !small ? (
				<p className="text-[10pt] italic">{settings.message}</p>
			) : null}
			<div
				className={`mt-auto flex items-end justify-between gap-2 ${small ? "text-[7pt]" : "text-[10pt]"}`}
			>
				<span className="font-bold">{f.left}</span>
				<span>{f.right}</span>
			</div>
		</div>
	);
}

export function ParentTag({
	childNames,
	familyName,
	code,
	eventName,
	day,
	settings,
	stock,
}: {
	childNames: string[];
	familyName: string | null;
	code: string;
	eventName: string;
	day: string;
	settings: LabelSettings;
	stock: LabelStock;
}) {
	const small = SMALL(stock);
	const f = footerParts(settings, { room: null, eventName, day });
	return (
		<div className="hc-tag">
			<div className="flex items-start justify-between gap-2">
				<p
					className={`font-bold uppercase tracking-wide ${small ? "text-[8pt]" : "text-[12pt]"}`}
				>
					Parent pick-up
				</p>
				<p
					className={`font-black leading-none tracking-wider ${small ? "text-[16pt]" : "text-[26pt]"}`}
				>
					{code}
				</p>
			</div>
			<p className={small ? "text-[8pt]" : "text-[11pt]"}>
				{childNames.join(", ")}
			</p>
			{settings.message && !small ? (
				<p className="text-[10pt] italic">{settings.message}</p>
			) : null}
			<div
				className={`mt-auto flex items-end justify-between gap-2 ${small ? "text-[7pt]" : "text-[10pt]"}`}
			>
				<span>{settings.showLastName ? (familyName ?? "") : ""}</span>
				<span>{f.right}</span>
			</div>
		</div>
	);
}
