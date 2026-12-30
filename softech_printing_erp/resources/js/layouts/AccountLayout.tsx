import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, type SharedProps } from './chrome';
import { BackLink } from './page';
import PageTitle, { PageHeader } from './PageTitle';
import PublicHeader from './PublicHeader';
import ShopLayout from './ShopLayout';
import SiteFrame from './SiteFrame';

export { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from './chrome';

/**
 * The page frame for signed-in forms and lists. Inside a shop it is the shop frame (menu, sign out, language), so a
 * person never has to go back to the first page to reach another one. Outside a shop (sign in, register, verify) it is
 * the website itself: its header and footer, the title on the navy band, and the page on a slip below it.
 */
export default function AccountLayout({ title, children, wide = false, plain = false, back, backLabel, actions, lead, size = 'small' }: {
    title: string; children: ReactNode; wide?: boolean;
    /** Outside a shop: a line under the title, and how wide the slip is. */
    lead?: string; size?: 'small' | 'medium';
    /** A list brings its own tables and cards, so inside a shop it is not put on a card of its own. */
    plain?: boolean;
    back?: string; backLabel?: string; actions?: ReactNode;
}) {
    const { locale, links, shopMenu, site } = usePage<SharedProps>().props;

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

    const width = wide ? 'max-w-5xl' : size === 'medium' ? 'max-w-3xl' : 'max-w-lg';
    const main = (
        <main id="main" className="flex-1">
            {/* The header's navy carries on behind the title and the top of the slip. */}
            <div className="on-navy bg-blue-700 text-white">
                <div className={'mx-auto w-full px-4 pt-6 pb-20 sm:px-6 lg:pt-8 ' + width}>
                    <h1 className="text-3xl font-bold break-words sm:text-4xl">{title}</h1>
                    {lead !== undefined && <p className="mt-2 text-lg text-blue-100">{lead}</p>}
                </div>
            </div>
            <div className={'mx-auto -mt-14 w-full px-4 pb-4 sm:px-6 ' + width}>
                <section className="on-paper rounded-card border border-line bg-white px-5 py-5 text-ink shadow-lift sm:px-8 sm:py-7">{children}</section>
            </div>
        </main>
    );

    return (
        <>
            <Head title={title} />
            <div className="site flex min-h-screen flex-col bg-carbon">
                {site ? <SiteFrame site={site} homeLabel={locale === 'bn' ? 'প্রথম পাতা' : 'Home'}>{main}</SiteFrame> : (
                    <>
                        <PublicHeader brand={locale === 'bn' ? 'জামান ডট কম' : 'Jaman Dot Com'} home={links.home}>
                            <LanguageSwitch onDark />
                        </PublicHeader>
                        {main}
                    </>
                )}
            </div>
        </>
    );
}
