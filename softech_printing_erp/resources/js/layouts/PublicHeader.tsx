import type { ReactNode } from 'react';

/** The delivery-slip mark: the same drawing as views/components/site/brand-mark.blade.php. */
export function BrandMark({ className = '' }: { className?: string }) {
    return (
        <svg viewBox="0 0 36 36" aria-hidden="true" focusable="false" className={'size-8 shrink-0 sm:size-9 ' + className}>
            <rect x="4" y="3" width="28" height="30" rx="4" fill="#fff" />
            <path d="M4 23h28" stroke="#0f6e56" strokeWidth="2" strokeDasharray="3 3" />
            <path d="M10 11h16M10 17h10" stroke="#0f6e56" strokeWidth="2.6" strokeLinecap="round" />
            <rect x="10" y="26" width="10" height="3.5" rx="1.5" fill="#f59e0b" />
        </svg>
    );
}

/**
 * The navy bar of the public pages drawn by React (the free tools and the pages for signing in), matching the header of
 * the Blade pages in views/site/layout.blade.php.
 */
export default function PublicHeader({ brand, home, children }: { brand: string; home: string; children: ReactNode }) {
    return (
        <header className="site on-navy bg-blue-700 text-white print:hidden">
            <div className="mx-auto flex min-h-17 max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
                <a href={home} className="inline-flex min-h-11 min-w-0 items-center gap-2 font-heading text-lg leading-tight font-bold sm:text-xl sm:whitespace-nowrap">
                    <BrandMark className="max-[399px]:hidden" />
                    {brand}
                </a>
                {children}
            </div>
        </header>
    );
}
