import { Head, Link, router, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { LanguageSwitch, type SharedProps } from './AccountLayout';

export default function PlatformLayout({ title, children }: { title: string; children: ReactNode }) {
    const { locale, links, canReviewShops, canManagePlans, canReviewBilling } = usePage<SharedProps>().props;
    const bangla = locale === 'bn';

    return (
        <>
            <Head title={title} />
            <header className="border-b border-slate-200 bg-white">
                <nav aria-label={bangla ? 'প্ল্যাটফর্ম পরিচালনা' : 'Platform administration'} className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-3">
                    <Link href={links.platformHome} className="inline-flex min-h-11 items-center whitespace-nowrap text-lg font-bold text-blue-950">
                        {bangla ? 'প্ল্যাটফর্ম পরিচালনা' : 'Platform administration'}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <Link href={links.platformHome} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'ড্যাশবোর্ড' : 'Dashboard'}</Link>
                        {canManagePlans && <Link href={links.platformPlans} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'প্ল্যান' : 'Plans'}</Link>}
                        {canManagePlans && <Link href={links.platformCoupons} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'কুপন' : 'Coupons'}</Link>}
                        {canManagePlans && <Link href={links.platformPages} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'পাতা' : 'Pages'}</Link>}
                        {canReviewShops && <Link href={links.platformShops} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'দোকান' : 'Shops'}</Link>}
                        {canReviewShops && <Link href={links.platformSupport} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'সহায়তা' : 'Support'}</Link>}
                        {canReviewBilling && <Link href={links.platformBilling} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">{bangla ? 'পেমেন্ট যাচাই' : 'Payment review'}</Link>}
                        <Link href={links.dashboard} onBefore={() => router.clearHistory()} className="inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-semibold text-blue-800 hover:underline">
                            {bangla ? 'কাজের পাতা' : 'Workspace'}
                        </Link>
                        <LanguageSwitch />
                        <Link href={links.logout} method="post" as="button" onBefore={() => router.clearHistory()} className="min-h-11 font-semibold text-blue-800 hover:underline">
                            {bangla ? 'লগআউট' : 'Sign out'}
                        </Link>
                    </div>
                </nav>
            </header>
            <main className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
                <h1 className="mb-6 text-2xl font-bold tracking-tight text-slate-950">{title}</h1>
                {children}
            </main>
        </>
    );
}
