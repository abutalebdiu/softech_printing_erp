import { Head, Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, textLink, type SharedProps } from './AccountLayout';
import { transferCopy } from './TransferCopy';

export type TransferShop = {
    name_bn: string;
    name_en: string | null;
    branch_bn: string;
    branch_en: string | null;
};

export const transferButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';

export default function TransferLayout({ shop, studio, languageAction, children }: {
    shop: TransferShop | null; studio?: boolean; languageAction?: string; children: ReactNode;
}) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const title = studio ? copy.inbox : copy.sendTitle;
    const shopName = locale === 'bn' ? shop?.name_bn : shop?.name_en ?? shop?.name_bn;
    const branchName = locale === 'bn' ? shop?.branch_bn : shop?.branch_en ?? shop?.branch_bn;

    return (
        <>
            <Head title={title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
                    {studio ? <Link href={links.dashboard} className={textLink}>{copy.back}</Link> : <span>{shopName}</span>}
                    {(studio || languageAction) && <LanguageSwitch action={languageAction} />}
                </nav>
            </header>
            <main className={'mx-auto space-y-5 p-4 sm:p-6 lg:py-9 ' + (studio ? 'max-w-5xl' : 'max-w-xl')}>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{title}</h1>
                    {shop && <p className="mt-1 font-medium text-blue-900">{shopName} · {branchName}</p>}
                </div>
                {children}
            </main>
        </>
    );
}
