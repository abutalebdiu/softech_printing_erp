import { Head, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, type SharedProps } from './AccountLayout';
import ToolFrame from './ToolFrame';
import { transferCopy } from './TransferCopy';
import PageTitle from './PageTitle';

export type TransferShop = {
    name_bn: string;
    name_en: string | null;
    branch_bn: string;
    branch_en: string | null;
};

export const transferButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';

export default function TransferLayout({ shop, counterName, studio, languageAction, children }: {
    shop: TransferShop | null; counterName?: string | null; studio?: boolean; languageAction?: string; children: ReactNode;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const title = studio ? copy.inbox : copy.sendTitle;
    const shopName = locale === 'bn' ? shop?.name_bn : shop?.name_en ?? shop?.name_bn;
    const branchName = locale === 'bn' ? shop?.branch_bn : shop?.branch_en ?? shop?.branch_bn;

    const heading = (
        <div>
            <PageTitle>{title}</PageTitle>
            {shop && <p className="mt-1 font-medium text-blue-900">{shopName} · {branchName}{counterName && <> · <bdi>{counterName}</bdi></>}</p>}
        </div>
    );

    if (studio) {
        return <ToolFrame title={title} homeLabel={copy.back} className="space-y-5">{heading}{children}</ToolFrame>;
    }

    return (
        <>
            <Head title={title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
                    <span>{shopName}</span>
                    {languageAction && <LanguageSwitch action={languageAction} />}
                </nav>
            </header>
            <main className="mx-auto max-w-xl space-y-5 p-4 sm:p-6 lg:py-9">
                {heading}
                {children}
            </main>
        </>
    );
}
