import type { ReactNode } from 'react';
import Icon from '../shop/Icon';
import { LanguageSwitch, type SiteChrome, type SiteLink } from './chrome';
import PublicHeader, { BrandMark } from './PublicHeader';
import { buttonClass } from './ui';
import { WhatsAppFloat } from './WhatsApp';

const navLink = 'inline-flex min-h-11 items-center gap-2 rounded-lg px-2.5 font-medium whitespace-nowrap hover:bg-white/10';
const menuLink = 'flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium hover:bg-blue-50';
const accountButton = 'inline-flex items-center justify-center gap-2 text-center ' + buttonClass('accent');
const secondButton = 'inline-flex items-center justify-center gap-2 text-center ' + buttonClass('secondary');
const footerLink = 'inline-flex min-h-11 min-w-11 items-center gap-2 hover:text-white hover:underline';

/**
 * The same header as the website: on a wide screen the name is the way home, and the menu of a narrow one says so in words.
 * The last account link (register, or the workspace) is the one amber button.
 */
function SiteHeader({ site, homeLabel }: { site: SiteChrome; homeLabel: string }) {
    const links: SiteLink[] = [{ label: homeLabel, href: site.home, icon: 'home' }, ...site.nav];
    const main = site.account[site.account.length - 1];
    const others = site.account.slice(0, -1);

    return (
        <PublicHeader brand={site.brand} home={site.home}>
            <nav aria-label={site.navLabel} className="hidden items-center gap-1 xl:flex">
                {site.nav.map((link) => <a key={link.href} href={link.href} className={navLink}><Icon name={link.icon} className="size-5 shrink-0" />{link.label}</a>)}
            </nav>
            <div className="flex items-center gap-2">
                <LanguageSwitch onDark />
                <div className="hidden items-center gap-2 whitespace-nowrap xl:flex">
                    {others.map((link) => <a key={link.href} href={link.href} className={navLink}><Icon name={link.icon} className="size-5 shrink-0" />{link.label}</a>)}
                    <a href={main.href} className={accountButton}><Icon name={main.icon} className="size-5 shrink-0" />{main.label}</a>
                </div>
                <details className="group relative xl:hidden">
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

function SiteFooter({ site }: { site: SiteChrome }) {
    return (
        <footer className="site on-navy mt-8 bg-blue-900 text-blue-100 print:hidden">
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-12">
                <div className="md:col-span-4">
                    <p className="flex items-center gap-2 font-heading text-xl font-bold text-white"><BrandMark />{site.brand}</p>
                    <p className="mt-3 max-w-sm">{site.tagline}</p>
                    <address className="mt-4 max-w-sm not-italic">{site.address}</address>
                    <ul className="mt-2">{site.contacts.map((link) => <li key={link.href}><a href={link.href} className={footerLink + ' break-all'}><Icon name={link.icon} className="size-4 shrink-0" />{link.label}</a></li>)}</ul>
                    <ul className="mt-2 text-sm">{site.hours.map((line) => <li key={line}>{line}</li>)}</ul>
                </div>
                <div className="md:col-span-5"><FooterList label={site.toolsLabel} links={site.tools} className="grid grid-cols-2 gap-x-4" /></div>
                <div className="md:col-span-3"><FooterList label={site.linksLabel} links={site.links} /></div>
            </div>
            <div className="border-t border-white/15">
                <p className="mx-auto max-w-6xl px-4 py-4 pr-20 text-sm sm:px-6 sm:pr-20">{site.copyright}</p>
            </div>
        </footer>
    );
}

/**
 * The website's own header and footer around a page drawn by React (the free tools and the pages for signing in), so
 * that they look like the pages around them. The links come from the server, already translated, and match the Blade
 * layout. The page brings its own `<main id="main">`.
 */
export default function SiteFrame({ site, homeLabel, children }: { site: SiteChrome; /** The header's link to the first page. */ homeLabel: string; children: ReactNode }) {
    return (
        <>
            <a href="#main" className="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{site.skip}</a>
            <SiteHeader site={site} homeLabel={homeLabel} />
            {children}
            <SiteFooter site={site} />
            {site.whatsApp && <WhatsAppFloat href={site.whatsApp.href} label={site.whatsApp.label} />}
        </>
    );
}
