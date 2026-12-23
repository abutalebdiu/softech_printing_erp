import { Head, router, usePage } from '@inertiajs/react';
import { useEffect } from 'react';
import type { ReactNode } from 'react';

export type SharedProps = {
    locale: 'bn' | 'en';
    status: string | null;
    canReviewShops: boolean;
    canManagePlans: boolean;
    canReviewBilling: boolean;
    links: Record<'home' | 'login' | 'register' | 'language' | 'logout' | 'resend' | 'workspace' | 'dashboard' | 'shopRegistration' | 'platformHome' | 'platformShops' | 'platformChallenge' | 'platformPlans' | 'platformBilling' | 'platformSupport' | 'platformPages' | 'platformCoupons' | 'subscription', string>;
};

export const primaryButton = 'min-h-11 rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60';
export const textLink = 'inline-flex min-h-11 min-w-11 items-center font-semibold text-blue-800 hover:underline';

export function useDraftConfirmation(dirty: boolean, message: string) {
    useEffect(() => {
        if (!dirty) return;

        function warn(event: BeforeUnloadEvent) {
            event.preventDefault();
        }
        window.addEventListener('beforeunload', warn);

        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    return () => !dirty || window.confirm(message);
}

export function LanguageSwitch({ action }: { action?: string } = {}) {
    const { props: { locale, links }, url } = usePage<SharedProps>();

    useEffect(() => {
        document.documentElement.lang = locale;
    }, [locale]);

    function changeLanguage() {
        const preferred = locale === 'bn' ? 'en' : 'bn';
        router.put(action ?? links.language, action ? { locale: preferred } : { locale: preferred, return_to: url }, {
            preserveState: true,
            preserveScroll: true,
        });
    }

    return (
        <button type="button" onClick={changeLanguage} lang={locale === 'bn' ? 'en' : 'bn'} className="min-h-11 rounded-lg border border-slate-300 px-4 font-medium hover:bg-slate-50">
            {locale === 'bn' ? 'English' : 'বাংলা'}
        </button>
    );
}

export default function AccountLayout({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
    const { locale, links } = usePage<SharedProps>().props;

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
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                    <h1 className="mb-5 text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
                    {children}
                </section>
            </main>
        </>
    );
}
