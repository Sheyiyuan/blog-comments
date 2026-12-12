type SwupLike = { navigate?: (href: string) => void };

/**
 * Navigate inside the site, through Swup when it is available so the
 * persistent layout is not reloaded.
 */
export function navigateSite(href: string): void {
	const swup = (window as unknown as { swup?: SwupLike }).swup;

	// Firefox mishandles Swup visits to non-ASCII URLs (same workaround as in
	// Layout.astro), so those fall back to a normal navigation.
	const nonAscii =
		[...href].some((ch) => ch.charCodeAt(0) > 0x7f) ||
		/%[89A-Fa-f][0-9A-Fa-f]/.test(href);
	const hardNavigate = /firefox/i.test(navigator.userAgent) && nonAscii;

	if (swup?.navigate && !hardNavigate) swup.navigate(href);
	else window.location.assign(href);
}
