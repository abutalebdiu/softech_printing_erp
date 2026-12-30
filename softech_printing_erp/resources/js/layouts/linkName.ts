/** The link name an English shop name would have: small letters and numbers with single hyphens between. */
export function linkName(name: string): string {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 100).replace(/^-+|-+$/g, '');
}
