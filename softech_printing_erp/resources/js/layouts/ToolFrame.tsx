import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, textLink, type SharedProps } from './chrome';
import ShopLayout from './ShopLayout';

/**
 * The frame of a tool page (photo, ID copy, PDF and the like). The same tool is shown in two places: inside the shop,
 * where it gets the shop frame with the menu, and on the public free-tools site, where it gets a plain header with a
 * link back to the site. The page keeps its own heading and content in both.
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
    const { links, shopMenu } = usePage<SharedProps>().props;

    if (shopMenu) {
        return <ShopLayout title={title} showTitle={false}><div className={'mx-auto w-full ' + width + ' ' + className}>{children}</div></ShopLayout>;
    }

    return (
        <>
            <Head title={title} />
            <header className="border-b border-slate-200 bg-white print:hidden">
                <nav className={'mx-auto flex min-h-17 items-center justify-between gap-4 px-4 sm:px-6 ' + width}>
                    <a href={links.home} className={textLink}>{homeLabel}</a>
                    <LanguageSwitch />
                </nav>
            </header>
            <main id="main" className={'mx-auto p-4 sm:p-6 lg:py-9 ' + width + ' ' + className}>{children}</main>
        </>
    );
}
