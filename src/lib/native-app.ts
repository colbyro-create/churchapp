// Is this page open inside our App Store / Google Play app (docs/07 § 140)?
//
// The phone apps (not built yet) wrap the members app and add
// "HeartCityApp/<version>" to the browser's user-agent. Pages use this for
// the few things app stores treat differently — today only Giving: Apple
// (rule 3.2.2) wants church donations made in Safari, not inside the app,
// so in the app the Give button opens the browser instead of the in-app
// Planning Center window. The website keeps working as before.

/** The marker the phone apps add to their user-agent. */
export const NATIVE_APP_MARKER = "HeartCityApp";

/** True when the user-agent comes from our phone app. */
export function isNativeApp(userAgent: string | null | undefined): boolean {
	return new RegExp(`\\b${NATIVE_APP_MARKER}/`).test(userAgent ?? "");
}
