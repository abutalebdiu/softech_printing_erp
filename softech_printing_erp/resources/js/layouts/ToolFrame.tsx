import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, textLink, type SharedProps, type SiteChrome, type SiteLink } from './chrome';
import ShopLayout from './ShopLayout';

const navLink = 'inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const footerLink = 'inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function FooterList({ label, links }: { label: string; links: SiteLink[] }) {
    return (
        <nav aria-label={label}>
            <p className="font-semibold text-white">{label}</p>
            <ul className="mt-2">{links.map((link) => <li key={link.href}><a href={link.href} className={footerLink}>{link.label}</a></li>)}</ul>
        </nav>
    );
}

function PublicFooter({ site }: { site: SiteChrome }) {
    return (
        <footer className="mt-8 bg-slate-950 text-slate-300 print:hidden">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-12">
                <div className="md:col-span-5">
                    <p className="text-lg font-bold text-white">{site.brand}</p>
                    <p className="mt-2 max-w-sm">{site.tagline}</p>
                </div>
                <div className="md:col-span-4"><FooterList label={site.toolsLabel} links={site.tools} /></div>
                <div className="md:col-span-3"><FooterList label={site.linksLabel} links={site.links} /></div>
            </div>
            <p className="border-t border-white/10 px-4 py-4 text-center text-sm text-slate-400 sm:px-6">{site.copyright}</p>
        </footer>
    );
}

/**
 * The frame of a tool page (photo, ID copy, PDF and the like). The same tool is shown in two places: inside the shop,
 * where it gets the shop frame with the menu, and on the public free-tools site, where it gets the public site's own
 * header and footer (the links come from the server, already translated, so they match the Blade pages exactly).
 * The page keeps its own heading and content in both.
 */
export default function ToolFrame({ title, homeLabel, width = 'max-w-5xl', className = '', children }: {
    title: string;
    /** The public header link, for example "Home". */
    homeLabel: string;
    /** The widest the content grows, as a Tailwind max-width class. */
    width?: string;
    /** Spacing and print rules for the content. */
    className?: string;
    children: ReactNode;
}) {
    const { links, shopMenu, site } = usePage<SharedProps>().props;

    if (shopMenu) {
        return <ShopLayout title={title} showTitle={false}><div className={'mx-auto w-full ' + width + ' ' + className}>{children}</div></ShopLayout>;
    }

    return (
        <>
            <Head title={title} />
            {site && <a href="#main" className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{site.skip}</a>}
            <header className="border-b border-slate-200 bg-white print:hidden">
                {site ? (
                    <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-6">
                        <a href={site.home} className="inline-flex min-h-11 items-center text-lg font-bold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">{site.brand}</a>
                        <nav aria-label={site.navLabel} className="order-last flex w-full flex-wrap lg:order-none lg:w-auto">
                            <a href={site.home} className={navLink}>{homeLabel}</a>
                            {site.nav.map((link) => <a key={link.href} href={link.href} className={navLink}>{link.label}</a>)}
                        </nav>
                        <div className="flex flex-wrap items-center gap-x-2">
                            {site.account.map((link) => <a key={link.href} href={link.href} className={navLink}>{link.label}</a>)}
                            <LanguageSwitch />
                        </div>
                    </div>
                ) : (
                    <nav className={'mx-auto flex min-h-17 items-center justify-between gap-4 px-4 sm:px-6 ' + width}>
                        <a href={links.home} className={textLink}>{homeLabel}</a>
                        <LanguageSwitch />
                    </nav>
                )}
            </header>
            <main id="main" className={'mx-auto p-4 sm:p-6 lg:py-9 ' + width + ' ' + className}>{children}</main>
            {site && <PublicFooter site={site} />}
        </>
    );
}
