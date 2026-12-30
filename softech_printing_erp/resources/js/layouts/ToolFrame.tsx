import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, textLink, type SharedProps } from './chrome';
import ShopLayout from './ShopLayout';
import SiteFrame from './SiteFrame';
import { IconLabel } from './ui';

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

    const main = <main id="main" className={'mx-auto p-4 sm:p-6 lg:py-9 ' + width + ' ' + className}>{children}</main>;

    return (
        <>
            <Head title={title} />
            {site ? <SiteFrame site={site} homeLabel={homeLabel}>{main}</SiteFrame> : (
                <>
                    <header className="border-b border-slate-200 bg-white print:hidden">
                        <nav className={'mx-auto flex min-h-17 items-center justify-between gap-4 px-4 sm:px-6 ' + width}>
                            <a href={links.home} className={textLink}><IconLabel icon="home">{homeLabel}</IconLabel></a>
                            <LanguageSwitch />
                        </nav>
                    </header>
                    {main}
                </>
            )}
        </>
    );
}
