import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, type SharedProps } from './chrome';
import PageTitle from './PageTitle';
import ShopLayout from './ShopLayout';

export { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from './chrome';

/**
 * The page frame for signed-in forms and lists. Inside a shop it is the shop frame (menu, sign out, language), so a
 * person never has to go back to the first page to reach another one. Outside a shop (sign in, register, verify) it is
 * the plain header with the language button.
 */
export default function AccountLayout({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
    const { locale, links, shopMenu } = usePage<SharedProps>().props;
    const card = (
        <section className={'rounded-2xl border border-slate-200 bg-white shadow-sm ' + (shopMenu && wide ? 'p-4 sm:p-6' : 'p-6 sm:p-8') + (shopMenu ? (wide ? '' : ' max-w-2xl') : '')}>
            <PageTitle className="mb-5">{title}</PageTitle>
            {children}
        </section>
    );

    if (shopMenu) {
        return <ShopLayout title={title} showTitle={false}>{card}</ShopLayout>;
    }

    return (
        <>
            <Head title={title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-18 max-w-5xl items-center justify-between gap-4 px-5">
                    <a href={links.home} className="py-3 text-lg font-bold text-blue-900">
                        {locale === 'bn' ? 'ডিজিটাল স্টুডিও' : 'Digital Studio'}
                    </a>
                    <LanguageSwitch />
                </nav>
            </header>
            <main className={'mx-auto mt-8 w-full px-4 pb-10 sm:mt-14 ' + (wide ? 'max-w-5xl' : 'max-w-lg')}>
                {card}
            </main>
        </>
    );
}
