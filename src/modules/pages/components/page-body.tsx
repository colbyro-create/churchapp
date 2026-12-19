// Announcements & pages (docs/07 § 110): the words of a page. Plain text
// with blank lines between paragraphs; web addresses become links.
import { parseBody } from "../rules";

export function PageBody({ body }: { body: string }) {
	const paras = parseBody(body);
	if (!paras.length) return null;
	return (
		<div className="flex flex-col gap-4 text-base leading-relaxed">
			{paras.map((lines, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: paragraphs have no id
				<p key={i}>
					{lines.map((segs, j) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: lines have no id
						<span key={j}>
							{j > 0 ? <br /> : null}
							{segs.map((s, k) =>
								s.href ? (
									<a
										// biome-ignore lint/suspicious/noArrayIndexKey: segments have no id
										key={k}
										href={s.href}
										target="_blank"
										rel="noopener noreferrer"
										className="break-words font-semibold text-hc-accent underline"
									>
										{s.text}
									</a>
								) : (
									// biome-ignore lint/suspicious/noArrayIndexKey: segments have no id
									<span key={k}>{s.text}</span>
								),
							)}
						</span>
					))}
				</p>
			))}
		</div>
	);
}
