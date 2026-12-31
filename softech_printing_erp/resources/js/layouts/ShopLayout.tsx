import { Head, Link, router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { shopCopy } from '../shop/copy';
import Icon from '../shop/Icon';
import { activeItem, barItems, itemIcons, resolveMenu, searchMenu, type LinkKey, type ResolvedSection } from '../shop/menu';
import { LanguageSwitch, type SharedProps } from './chrome';
import InstallApp from './InstallApp';
import { BackLink } from './page';
import PageTitle, { PageHeader } from './PageTitle';
import { BrandMark } from './PublicHeader';
import { WhatsAppMark } from './WhatsApp';

type Props = {
    title: string;
    /** False when the page draws its own heading (a card with a heading inside it, or a tool page). */
    showTitle?: boolean;
    /** The content takes all the width beside the menu, with no cap on a very wide screen. */
    fill?: boolean;
    /** Where an inner page was opened from: shown as a button above the heading. */
    back?: string;
    backLabel?: string;
    /** The page's main actions, beside the heading. */
    actions?: ReactNode;
    children: ReactNode;
};

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const headerButton = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control border border-line bg-white px-3 font-semibold text-ink hover:border-blue-700 ' + focus;
const menuRow = 'flex min-h-11 rounded-lg px-3 ' + focus;
const narrowRow = 'flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center text-xs font-semibold leading-tight ' + focus;
/** Where the desktop menu's width is remembered. Losing it only brings the wide menu back. */
const RAIL_KEY = 'shop.menu.rail';

function storedRail(): boolean {
    try {
        return window.localStorage.getItem(RAIL_KEY) === '1';
    } catch {
        return false;
    }
}

/**
 * The signed-in layout: a menu of at most two levels, a header with the shop's name and the page content. Every shop
 * page and every platform page uses it, so there is one menu and the language button and sign out are always in the
 * same place. On a platform page the header says so instead of naming a shop. The menu comes from the server (only
 * the pages this person may open). From 1024 px it stays beside the content and can be made narrow; only
 * one section is open at a time. Below 1024 px a bar at the bottom holds the everyday tasks, and its menu button
 * opens the whole menu over the page. Nothing but the page content is printed.
 */
export default function ShopLayout({ title, showTitle = true, fill = false, back, backLabel, actions, children }: Props) {
    const { props: { locale, links, shopMenu, supportWhatsApp }, url } = usePage<SharedProps>();
    const copy = shopCopy[locale];
    const urls = shopMenu?.urls ?? {};
    // Someone who has a shop, or runs the platform, finds "register a shop" with the account; a newcomer has it in the menu.
    const menu = resolveMenu(shopMenu?.heading || urls.platformHome ? { ...urls, newShop: null } : urls);
    const tasks = barItems(urls);
    // "Shop · branch", shown on two lines.
    const heading = shopMenu?.heading?.[locale] ?? null;
    const split = heading === null ? -1 : heading.lastIndexOf(' · ');
    const shopName = heading === null || split < 0 ? heading : heading.slice(0, split);
    const branchName = heading === null || split < 0 ? null : heading.slice(split + 3);
    const current = activeItem(menu, url);
    const platformPages = menu.find((section) => section.id === 'platform')?.items.map((item) => item.id) ?? [];
    const onPlatform = current !== null && platformPages.includes(current);
    // The owner's package: how long it lasts, one press from buying more.
    const plan = onPlatform ? null : shopMenu?.plan ?? null;
    const planEnding = plan !== null && (plan.state === 'none' || plan.daysLeft <= 3);
    // Leaving the platform's pages drops their encrypted history, so the back button cannot show them again unasked.
    const leaving = (id: LinkKey) => (onPlatform && !platformPages.includes(id) ? () => router.clearHistory() : undefined);
    // A section with one page is that page: a link with its name, not something to open first.
    const nameOf = (section: ResolvedSection) => (section.items.length === 1 && section.id !== 'home' ? copy.items[section.items[0].id] : copy.sections[section.id]);
    const [menuOpen, setMenuOpen] = useState(false);
    const [rail, setRail] = useState(storedRail);
    const [openSection, setOpenSection] = useState<string>(() => menu.find((section) => section.items.some((item) => item.id === current))?.id ?? '');
    const [find, setFind] = useState('');
    const finding = find.trim() !== '';
    const found = searchMenu(menu, find, [shopCopy.bn, shopCopy.en]);
    const narrow = rail && !menuOpen;
    const menuButton = useRef<HTMLButtonElement>(null);
    const closeButton = useRef<HTMLButtonElement>(null);
    const itemClass = (id: string) => menuRow + (id === current ? ' bg-blue-700 font-bold text-white' : ' text-ink hover:bg-blue-50');

    function setNarrow(value: boolean) {
        setRail(value);
        try {
            window.localStorage.setItem(RAIL_KEY, value ? '1' : '0');
        } catch {
            // A private window may refuse to store it.
        }
    }

    function closeMenu() {
        setMenuOpen(false);
        menuButton.current?.focus();
    }

    // The menu lying over the page takes the focus, closes with Escape and does not outlive a widened window.
    useEffect(() => {
        if (!menuOpen) return;
        closeButton.current?.focus();
        const wide = window.matchMedia('(min-width: 64rem)');
        const widened = () => {
            if (wide.matches) setMenuOpen(false);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            setMenuOpen(false);
            menuButton.current?.focus();
        };
        wide.addEventListener('change', widened);
        document.addEventListener('keydown', escape);

        return () => {
            wide.removeEventListener('change', widened);
            document.removeEventListener('keydown', escape);
        };
    }, [menuOpen]);

    return (
        <>
            <Head title={title} />
            <a href="#main" className="sr-only print:hidden rounded-lg bg-white px-4 py-3 font-semibold text-blue-800 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{copy.skip}</a>
            <div className="min-h-screen bg-carbon text-ink lg:flex print:block print:min-h-0 print:bg-transparent print:text-slate-950">
                <aside id="shop-menu"
                    className={(menuOpen ? 'fixed inset-0 z-40 block overflow-y-auto pb-24 ' : 'hidden ') + 'bg-white print:hidden lg:sticky lg:top-0 lg:z-auto lg:block lg:h-screen lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-line lg:pb-3 ' + (narrow ? 'lg:w-24' : 'lg:w-64')}>
                    <div className="flex min-h-16 items-center justify-between gap-2 px-3 pt-2">
                        <a href={links.dashboard} className={'inline-flex min-h-11 items-center gap-2 rounded-lg px-1 font-heading text-lg font-bold text-blue-700 ' + focus + (narrow ? ' mx-auto' : '')}>
                            <BrandMark className="rounded-lg bg-blue-50" />
                            <span className={narrow ? 'sr-only' : ''}>{copy.brand}</span>
                        </a>
                        {menuOpen && <button ref={closeButton} type="button" onClick={closeMenu} className={headerButton + ' lg:hidden'}>
                            <Icon name="close" />{copy.closeMenu}
                        </button>}
                    </div>
                    <nav aria-label={copy.nav} className="space-y-1 p-3">
                        {narrow ? (
                            <ul className="space-y-1">
                                {menu.map((section) => {
                                    const here = section.items.some((item) => item.id === current);
                                    const body = <><Icon name={section.icon} className={'size-6 ' + (here ? 'text-accent' : 'text-blue-700')} />{nameOf(section)}</>;
                                    const tone = narrowRow + (here ? ' bg-blue-700 text-white' : ' text-ink hover:bg-blue-50');

                                    return (
                                        <li key={section.id}>
                                            {section.items.length === 1
                                                ? <Link href={section.items[0].href} onBefore={leaving(section.items[0].id)} aria-current={here ? 'page' : undefined} className={tone}>{body}</Link>
                                                : <button type="button" className={tone} aria-expanded={false}
                                                    onClick={() => { setNarrow(false); setOpenSection(section.id); }}>{body}</button>}
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            <>
                                <div className="pb-1">
                                    <label htmlFor="menu-search" className="sr-only">{copy.findInMenu}</label>
                                    <input id="menu-search" type="search" value={find} placeholder={copy.findInMenu} autoComplete="off" enterKeyHint="go" maxLength={60}
                                        className="min-h-11 w-full rounded-control border border-field bg-white px-3 focus:border-blue-700 focus:outline-2 focus:outline-blue-700"
                                        onChange={(event) => setFind(event.currentTarget.value)}
                                        onKeyDown={(event) => {
                                            // Enter while a Bangla keyboard is still composing a letter must not leave the page.
                                            if (event.key === 'Enter' && !event.nativeEvent.isComposing && found[0]) router.visit(found[0].href);
                                            if (event.key === 'Escape' && find !== '') {
                                                event.preventDefault();
                                                setFind('');
                                            }
                                        }} />
                                </div>
                                {/* Always in the page, so that a screen reader hears the count change. */}
                                <p role="status" className={finding ? 'px-3 text-sm text-muted' : 'sr-only'}>
                                    {!finding ? '' : found.length === 0 ? copy.menuNothing : copy.menuFound.replace(':count', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(found.length))}
                                </p>
                                {finding && <ul>
                                    {found.map((item) => (
                                        <li key={item.id}>
                                            <Link href={item.href} onBefore={leaving(item.id)} aria-current={item.id === current ? 'page' : undefined} className={itemClass(item.id) + ' items-center gap-3 py-1'}>
                                                <Icon name={itemIcons[item.id]} className={'size-5 shrink-0 ' + (item.id === current ? 'text-accent' : 'text-blue-700')} />
                                                <span className="min-w-0">
                                                    <span className="block">{copy.items[item.id]}</span>
                                                    <span className={'block text-sm font-normal ' + (item.id === current ? 'text-blue-100' : 'text-muted')}>{copy.sections[item.section]}</span>
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>}
                                {!finding && menu.map((section) => {
                                    if (section.items.length === 1) {
                                        const only = section.items[0];
                                        const here = current === only.id;

                                        return (
                                            <Link key={section.id} href={only.href} onBefore={leaving(only.id)} aria-current={here ? 'page' : undefined} className={itemClass(only.id) + ' items-center gap-3 font-semibold'}>
                                                <Icon name={section.icon} className={'size-5 shrink-0 ' + (here ? 'text-accent' : 'text-blue-700')} />
                                                {nameOf(section)}
                                            </Link>
                                        );
                                    }
                                    const open = openSection === section.id;
                                    const here = section.items.some((item) => item.id === current);
                                    const panel = 'shop-menu-' + section.id;

                                    return (
                                        <div key={section.id}>
                                            <button type="button" onClick={() => setOpenSection(open ? '' : section.id)} aria-expanded={open} aria-controls={panel}
                                                className={'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left font-semibold hover:bg-blue-50 ' + focus + (here ? ' text-blue-700' : ' text-ink')}>
                                                <Icon name={section.icon} className="size-5 shrink-0 text-blue-700" />
                                                <span className="flex-1">{copy.sections[section.id]}</span>
                                                <Icon name="chevron" className={'size-4 shrink-0 text-muted motion-safe:transition-transform ' + (open ? 'rotate-180' : '')} />
                                            </button>
                                            <ul id={panel} hidden={!open} className="mb-1 ml-5 border-l-2 border-line pl-2">
                                                {section.items.map((item) => (
                                                    <li key={item.id}>
                                                        <Link href={item.href} onBefore={leaving(item.id)} aria-current={item.id === current ? 'page' : undefined} className={itemClass(item.id) + ' items-center gap-2.5'}>
                                                            <Icon name={itemIcons[item.id]} className={'size-4 shrink-0 ' + (item.id === current ? 'text-accent' : 'text-blue-700')} />
                                                            <span className="min-w-0">{copy.items[item.id]}</span>
                                                        </Link>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    );
                                })}
                            </>
                        )}
                        {!narrow && <InstallApp label={copy.installApp} iosHelp={copy.installIos} className={menuRow + ' w-full items-center gap-3 text-left font-semibold hover:bg-blue-50'}
                            wrapper={(row) => <div className="border-t border-line pt-2 lg:hidden">{row}</div>} />}
                        <div className="hidden border-t border-line pt-2 lg:block">
                            <button type="button" onClick={() => setNarrow(!narrow)}
                                className={(narrow ? narrowRow : 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left ' + focus) + ' text-muted hover:bg-blue-50'}>
                                <Icon name="menu" className="size-5 shrink-0" />{narrow ? copy.widenMenu : copy.narrowMenu}
                            </button>
                        </div>
                    </nav>
                </aside>
                <div className="min-w-0 flex-1" inert={menuOpen}>
                    {/* A navy edge and the words say this is the platform's side and not a shop's. */}
                    <header className={'sticky top-0 z-30 border-b border-line bg-white print:hidden' + (onPlatform ? ' border-t-4 border-t-ink' : '')}>
                        <div className="flex min-h-16 items-center gap-2 px-3 py-2 sm:px-6">
                            <p className="min-w-0 flex-1 leading-tight wrap-anywhere">
                                {onPlatform ? <span className="block text-sm font-bold sm:text-base">{copy.sections.platform}</span> : <>
                                    {shopName !== null && <span className="block text-sm font-bold sm:text-base">{shopName}</span>}
                                    {branchName !== null && <span className="block text-sm text-muted">{branchName}</span>}
                                </>}
                            </p>
                            {plan && (
                                <Link href={plan.url} className={'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control border-2 px-3 text-sm font-bold ' + focus + (planEnding ? ' border-accent bg-accent text-on-accent' : ' border-line bg-white text-blue-800 hover:border-blue-700') + (plan.state !== 'none' && plan.daysLeft > 7 ? ' max-sm:hidden' : '')}>
                                    <Icon name="calendar" className="size-5 shrink-0 max-sm:hidden" />
                                    {plan.state === 'none' ? copy.planBuy : <span>
                                        <span className="max-md:sr-only">{plan.state === 'trial' ? copy.planTrial : copy.planRunning} · </span>
                                        {new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(plan.daysLeft)} {copy.planDays}
                                    </span>}
                                </Link>
                            )}
                            {supportWhatsApp && !onPlatform && (
                                <a href={supportWhatsApp} target="_blank" rel="noopener" aria-label={copy.whatsApp + ' ' + copy.newTab} title={copy.whatsApp}
                                    className={'inline-flex size-11 shrink-0 items-center justify-center rounded-control bg-whatsapp text-white hover:bg-whatsapp-strong ' + focus}>
                                    <WhatsAppMark />
                                </a>
                            )}
                            <a href={links.help} target="_blank" rel="noopener" className={headerButton + ' max-sm:hidden'}>
                                <Icon name="help" />{copy.help}<span className="sr-only">{copy.newTab}</span>
                            </a>
                            <LanguageSwitch />
                            <button type="button" popoverTarget="shop-account" className={headerButton}>
                                <Icon name="users" className="size-5 shrink-0 text-blue-700" />
                                <span className="max-[399px]:sr-only">{copy.account}</span>
                                <Icon name="chevron" className="size-4 shrink-0 text-muted max-[399px]:hidden" />
                            </button>
                            {/* A popover: the browser closes it with Escape or a click elsewhere. */}
                            <div id="shop-account" popover="auto" className="fixed inset-auto top-16 right-3 m-0 w-64 max-w-[calc(100vw-1.5rem)] rounded-card border border-line bg-white p-2 text-ink shadow-lift">
                                <ul>
                                    {(['shopSettings', 'subscription', 'support', 'newShop'] as const).map((key) => {
                                        const href = urls[key];

                                        return href ? <li key={key}><Link href={href} onBefore={leaving(key)} className={menuRow + ' items-center gap-2 hover:bg-blue-50'}><Icon name={itemIcons[key]} className="size-5 shrink-0 text-blue-700" />{copy.items[key]}</Link></li> : null;
                                    })}
                                    <li className="sm:hidden">
                                        <a href={links.help} target="_blank" rel="noopener" className={menuRow + ' items-center gap-2 hover:bg-blue-50'}>
                                            <Icon name="help" />{copy.help}<span className="sr-only">{copy.newTab}</span>
                                        </a>
                                    </li>
                                    <InstallApp label={copy.installApp} iosHelp={copy.installIos} className={menuRow + ' w-full items-center gap-2 text-left hover:bg-blue-50'}
                                        wrapper={(row) => <li>{row}</li>} />
                                    <li>
                                        <Link href={links.password} className={menuRow + ' items-center gap-2 hover:bg-blue-50'}>
                                            <Icon name="lock" className="size-5 shrink-0 text-blue-700" />{copy.changePassword}
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href={links.logout} method="post" as="button" onBefore={() => router.clearHistory()}
                                            className={'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 font-semibold text-blue-700 hover:bg-blue-50 ' + focus}>
                                            <Icon name="logout" />{copy.signOut}
                                        </Link>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </header>
                    <main id="main" className={'mx-auto w-full min-w-0 px-3 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-28 lg:pb-8 print:max-w-none print:p-0' + (fill ? '' : ' max-w-[90rem]')}>
                        {back !== undefined && <BackLink href={back} label={backLabel} />}
                        {showTitle && (actions === undefined
                            ? <PageTitle className="mb-5">{title}</PageTitle>
                            : <div className="mb-5"><PageHeader title={title} actions={actions} /></div>)}
                        {children}
                    </main>
                </div>
                <nav aria-label={copy.mainTasks} className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
                    <ul className="mx-auto flex max-w-xl">
                        {tasks.map((task) => {
                            const here = task.id === current && !menuOpen;

                            return (
                                <li key={task.id} className="min-w-0 flex-1">
                                    <Link href={task.href} onBefore={leaving(task.id)} aria-current={here ? 'page' : undefined}
                                        className={'flex min-h-16 flex-col items-center justify-center gap-0.5 border-t-[3px] px-1 text-center text-xs leading-tight font-semibold ' + focus + (here ? ' border-accent bg-blue-50 text-blue-700' : ' border-transparent text-muted')}>
                                        <Icon name={task.icon} className="size-6 shrink-0" />
                                        {task.id === 'today' ? copy.sections.home : copy.bar[task.id] ?? copy.items[task.id]}
                                    </Link>
                                </li>
                            );
                        })}
                        <li className="min-w-0 flex-1">
                            <button ref={menuButton} type="button" onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))} aria-expanded={menuOpen} aria-controls="shop-menu"
                                className={'flex min-h-16 w-full flex-col items-center justify-center gap-0.5 border-t-[3px] px-1 text-center text-xs leading-tight font-semibold ' + focus + (menuOpen ? ' border-accent bg-blue-50 text-blue-700' : ' border-transparent text-muted')}>
                                <Icon name={menuOpen ? 'close' : 'menu'} className="size-6 shrink-0" />
                                {copy.menu}
                            </button>
                        </li>
                    </ul>
                </nav>
            </div>
        </>
    );
}
