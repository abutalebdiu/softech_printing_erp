import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, type SharedProps } from './chrome';
import { BackLink } from './page';
import PageTitle, { PageHeader } from './PageTitle';
import PublicHeader from './PublicHeader';
import ShopLayout from './ShopLayout';

export { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from './chrome';

/**
 * The page frame for signed-in forms and lists. Inside a shop it is the shop frame (menu, sign out, language), so a
 * person never has to go back to the first page to reach another one. Outside a shop (sign in, register, verify) it is
 * the website's navy header with the language button, and the page on a slip below it.
 */
export default function AccountLayout({ title, children, wide = false, plain = false, back, backLabel, actions }: {
    title: string; children: ReactNode; wide?: boolean;
    /** A list brings its own tables and cards, so inside a shop it is not put on a card of its own. */
    plain?: boolean;
    back?: string; backLabel?: string; actions?: ReactNode;
}) {
    const { locale, links, shopMenu } = usePage<SharedProps>().props;

    if (shopMenu) {
        return (
            <ShopLayout title={title} showTitle={false}>
                {/* On screen the title sits above the card. On paper both stay in one box, as printed pages always have. */}
                <div className={(wide ? 'print:p-4 sm:print:p-6' : 'max-w-4xl print:max-w-2xl print:p-6 sm:print:p-8') + ' print:rounded-2xl print:border print:border-slate-200 print:bg-white print:shadow-sm'}>
                    {back !== undefined && <BackLink href={back} label={backLabel} />}
                    <div className="mb-4 print:mb-5">
                        {actions === undefined ? <PageTitle>{title}</PageTitle> : <PageHeader title={title} actions={actions} />}
                    </div>
                    <section className={plain ? 'min-w-0 space-y-4' : 'rounded-card border border-line bg-white p-4 sm:p-6 print:rounded-none print:border-0 print:bg-transparent print:p-0 sm:print:p-0'}>{children}</section>
                </div>
            </ShopLayout>
        );
    }

    return (
        <>
            <Head title={title} />
            <div className="site flex min-h-screen flex-col bg-carbon">
                <PublicHeader brand={locale === 'bn' ? 'ডিজিটাল স্টুডিও' : 'Digital Studio'} home={links.home}>
                    <LanguageSwitch onDark />
                </PublicHeader>
                {/* The header's navy carries on behind the top of the slip. */}
                <div className="h-20 bg-blue-700 sm:h-28" aria-hidden="true" />
                <main className={'mx-auto -mt-14 w-full px-4 pb-12 sm:-mt-20 ' + (wide ? 'max-w-5xl' : 'max-w-lg')}>
                    <section className="rounded-card border border-line bg-white text-ink shadow-lift">
                        <div className="border-b-2 border-dashed border-line px-5 py-4 sm:px-8 sm:py-5">
                            <PageTitle>{title}</PageTitle>
                        </div>
                        <div className="px-5 py-5 sm:px-8 sm:py-6">{children}</div>
                    </section>
                </main>
            </div>
        </>
    );
}
