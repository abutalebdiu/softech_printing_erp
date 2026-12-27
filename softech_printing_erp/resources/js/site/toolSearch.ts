/**
 * Which tools the list beside the headline should show. Nothing typed: the ones listed at first. Otherwise every tool
 * whose name, in either language, holds what was typed.
 */
export function visibleTools(tools: { name: string; featured: boolean }[], typed: string): boolean[] {
    const term = typed.trim().toLowerCase().normalize();

    return tools.map((tool) => term === '' ? tool.featured : tool.name.toLowerCase().normalize().includes(term));
}

/** A number in the digits of the page's language. */
export function localDigits(value: number, locale: string): string {
    return new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(value);
}
