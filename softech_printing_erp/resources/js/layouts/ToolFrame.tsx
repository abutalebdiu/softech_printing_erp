import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import Icon from '../shop/Icon';
import { LanguageSwitch, textLink, type SharedProps, type SiteChrome, type SiteLink } from './chrome';
import PublicHeader, { BrandMark } from './PublicHeader';
import ShopLayout from './ShopLayout';
import { buttonClass, IconLabel } from './ui';

const navLink = 'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium hover:bg-white/10';
const menuLink = 'flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium hover:bg-blue-50';
const accountButton = 'inline-flex items-center justify-center gap-2 text-center ' + buttonClass('accent');
const secondButton = 'inline-flex items-center justify-center gap-2 text-center ' + buttonClass('secondary');
const footerLink = 'inline-flex min-h-11 min-w-11 items-center gap-2 hover:text-white hover:underline';

/** The same header as the website. The last account link (register, or the workspace) is the one marigold button. */
function ToolHeader({ site, homeLabel }: { site: SiteChrome; homeLabel: string }) {
    const links: SiteLink[] = [{ label: homeLabel, href: site.home, icon: 'home' }, ...site.nav];
    const main = site.account[site.account.length - 1];
    const others = site.account.slice(0, -1);

    return (
        <PublicHeader brand={site.brand} home={site.home}>
            <nav aria-label={site.navLabel} className="hidden items-center gap-1 lg:flex">
                {links.map((link) => <a key={link.href} href={link.href} className={navLink}><Icon name={link.icon} className="size-5 shrink-0" />{link.label}</a>)}
            </nav>
            <div className="flex items-center gap-2">
                <LanguageSwitch onDark />
                <div className="hidden items-center gap-2 lg:flex">
                    {others.map((link) => <a key={link.href} href={link.href} className={navLink}><Icon name={link.icon} className="size-5 shrink-0" />{link.label}</a>)}
                    <a href={main.href} className={accountButton}><Icon name={main.icon} className="size-5 shrink-0" />{main.label}</a>
                </div>
                <details className="group relative lg:hidden">
                    <summary className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-2 rounded-control border border-white/50 px-3 font-medium hover:bg-white/10 [&::-webkit-details-marker]:hidden">
                        <Icon name="menu" className="size-5 group-open:hidden" />
                        <Icon name="close" className="hidden size-5 group-open:block" />
                        {site.menu}
                    </summary>
                    <nav aria-label={site.navLabel} className="on-paper absolute top-full right-0 z-30 mt-2 w-64 rounded-card border border-line bg-white p-2 text-ink shadow-lift">
                        {links.map((link) => <a key={link.href} href={link.href} className={menuLink}><Icon name={link.icon} className="size-5 shrink-0" />{link.label}</a>)}
                        <div className="mt-2 grid gap-2 border-t-2 border-dashed border-line pt-3">
                            <a href={main.href} className={accountButton}><Icon name={main.icon} className="size-5 shrink-0" />{main.label}</a>
                            {others.map((link) => <a key={link.href} href={link.href} className={secondButton}><Icon name={link.icon} className="size-5 shrink-0" />{link.label}</a>)}
                        </div>
                    </nav>
                </details>
            </div>
        </PublicHeader>
    );
}

function FooterList({ label, links, className = '' }: { label: string; links: SiteLink[]; className?: string }) {
    return (
        <nav aria-label={label}>
            <p className="font-bold text-white">{label}</p>
            <ul className={'mt-2 ' + className}>{links.map((link) => <li key={link.href}><a href={link.href} className={footerLink}><Icon name={link.icon} className="size-4 shrink-0" />{link.label}</a></li>)}</ul>
        </nav>
    );
}

function PublicFooter({ site }: { site: SiteChrome }) {
    return (
        <footer className="site on-navy mt-8 bg-blue-900 text-blue-100 print:hidden">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-12">
                <div className="md:col-span-4">
                    <p className="flex items-center gap-2 font-heading text-xl font-bold text-white"><BrandMark />{site.brand}</p>
                    <p className="mt-3 max-w-sm">{site.tagline}</p>
                </div>
                <div className="md:col-span-5"><FooterList label={site.toolsLabel} links={site.tools} className="grid grid-cols-2 gap-x-4" /></div>
                <div className="md:col-span-3"><FooterList label={site.linksLabel} links={site.links} /></div>
            </div>
            <div className="border-t border-white/15">
                <p className="mx-auto max-w-6xl px-4 py-4 text-sm sm:px-6">{site.copyright}</p>
            </div>
        </footer>
    );
}

/**
 * The frame of a tool page (photo, ID copy, PDF and the like). The same tool is shown in two places: inside the shop,
 * where it gets the shop frame with the menu, and on the public free-tools site, where it gets the public site's own
 * header and footer (the links come from the server, already translated, so they match the Blade pages exactly).
 * The page keeps its own heading and content in both.
 */
export default function ToolFrame({ title, homeLabel, width = 'max-w-5xl', fill = false, className = '', children }: {
    title: string;
    /** The public header link, for example "Home". */
    homeLabel: string;
    /** The widest the content grows, as a Tailwind max-width class. */
    width?: string;
    /** Inside the shop the tool takes the whole width beside the menu. The public page keeps `width`. */
    fill?: boolean;
    /** Spacing and print rules for the content. */
    className?: string;
    children: ReactNode;
}) {
    const { links, shopMenu, site } = usePage<SharedProps>().props;

    if (shopMenu) {
        return <ShopLayout title={title} showTitle={false} fill={fill}><div className={'mx-auto w-full ' + (fill ? '' : width) + ' ' + className}>{children}</div></ShopLayout>;
    }

    return (
        <>
            <Head title={title} />
            {site && <a href="#main" className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{site.skip}</a>}
            {site ? <ToolHeader site={site} homeLabel={homeLabel} /> : (
                <header className="border-b border-slate-200 bg-white print:hidden">
                    <nav className={'mx-auto flex min-h-17 items-center justify-between gap-4 px-4 sm:px-6 ' + width}>
                        <a href={links.home} className={textLink}><IconLabel icon="home">{homeLabel}</IconLabel></a>
                        <LanguageSwitch />
                    </nav>
                </header>
            )}
            <main id="main" className={'mx-auto p-4 sm:p-6 lg:py-9 ' + width + ' ' + className}>{children}</main>
            {site && <PublicFooter site={site} />}
        </>
    );
}
