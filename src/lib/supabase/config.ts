// Supabase Auth configuration.
//
// Sign-in switches to Supabase only when BOTH public values are present.
// Until then the app keeps its previous behaviour (Clerk, or the dev stub),
// so a deploy without these variables never locks anyone out.
//
// Both values are public by design (they ship to the browser). The anon /
// publishable key can't read any table: Row Level Security is on for every
// table with no policies, and the Data API is disabled.

export type SupabaseConfig = { url: string; anonKey: string };

export function getSupabaseConfig(
	env: { [key: string]: string | undefined } = process.env,
): SupabaseConfig | null {
	const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
	const anonKey = (
		env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
		env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
	)?.trim();
	if (!url || !anonKey || !URL.canParse(url)) return null;
	return { url, anonKey };
}

export function isSupabaseAuthEnabled(
	env: { [key: string]: string | undefined } = process.env,
): boolean {
	return getSupabaseConfig(env) !== null;
}
