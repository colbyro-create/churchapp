// Shared bits for the plain-words Privacy and Support pages (docs/07 § 140).

export function LegalSection(p: { title: string; children: React.ReactNode }) {
	return (
		<section className="flex flex-col gap-2">
			<h2 className="font-bold font-heading text-xl">{p.title}</h2>
			<div className="flex flex-col gap-2 text-base leading-relaxed">
				{p.children}
			</div>
		</section>
	);
}

export function Bullets(p: { items: React.ReactNode[] }) {
	return (
		<ul className="flex list-disc flex-col gap-1.5 pl-5">
			{p.items.map((item, i) => (
				// Fixed lists written in the page; order never changes.
				// biome-ignore lint/suspicious/noArrayIndexKey: static content
				<li key={i}>{item}</li>
			))}
		</ul>
	);
}
