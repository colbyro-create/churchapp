// A registration's QR ticket (docs/07 § 114), drawn on the server.

import { showTicket } from "../options-rules";
import type { TicketQr } from "../tickets";

const QUIET = 2;

export function TicketCard({
	qr,
	code,
	number,
	names,
	awaiting,
}: {
	qr: TicketQr;
	code: string;
	number: number;
	names: string[];
	awaiting?: boolean;
}) {
	const box = qr.size + QUIET * 2;
	return (
		<div className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-white p-5 text-center text-black">
			<p className="font-semibold text-sm">
				Registration #{number} · {names.join(", ")}
			</p>
			{awaiting ? (
				<p className="rounded-2xl bg-amber-100 px-4 py-3 text-sm">
					Waiting for a leader to approve it. Your ticket shows here once it's
					approved.
				</p>
			) : (
				<>
					<svg
						viewBox={`0 0 ${box} ${box}`}
						className="aspect-square w-full max-w-[14rem]"
						shapeRendering="crispEdges"
						role="img"
					>
						<title>Ticket QR code</title>
						<path
							d={qr.path}
							fill="#000"
							transform={`translate(${QUIET} ${QUIET})`}
						/>
					</svg>
					<p className="font-bold font-heading text-2xl tracking-widest tabular-nums">
						{showTicket(code)}
					</p>
					<p className="text-neutral-600 text-xs">
						Show this at check-in, or say the code.
					</p>
				</>
			)}
		</div>
	);
}
