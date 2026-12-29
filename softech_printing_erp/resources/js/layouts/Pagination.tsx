import { Link } from '@inertiajs/react';
import { textLink } from './AccountLayout';
import { IconLabel } from './ui';

export type Page<T> = { data: T[]; prev_page_url: string | null; next_page_url: string | null; total?: number };

export default function Pagination({ page, locale }: { page: Page<unknown>; locale: 'bn' | 'en' }) {
    if (!page.prev_page_url && !page.next_page_url) return null;

    return (
        <nav className="mt-3 flex gap-4" aria-label={locale === 'bn' ? 'তালিকার পাতা' : 'Pages'}>
            {page.prev_page_url && <Link className={textLink} href={page.prev_page_url}><IconLabel icon="back">{locale === 'bn' ? 'আগের পাতা' : 'Previous page'}</IconLabel></Link>}
            {page.next_page_url && <Link className={textLink} href={page.next_page_url}><IconLabel icon="forward">{locale === 'bn' ? 'পরের পাতা' : 'Next page'}</IconLabel></Link>}
        </nav>
    );
}
