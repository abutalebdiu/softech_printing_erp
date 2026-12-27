import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import PlatformLayout from '../layouts/PlatformLayout';
import { ManagementField, fieldControl, fieldError, focusError } from '../layouts/ShopManagementLayout';
import { Notice } from '../layouts/ui';

type Page = {
    slug: string; title_bn: string; title_en: string | null; body_bn: string; body_en: string | null; description_bn: string | null; description_en: string | null;
    published: boolean; viewUrl: string | null;
};

const copy = {
    bn: {
        add: 'নতুন পাতা', edit: 'পাতা সম্পাদনা', slug: 'পাতার ঠিকানা', slugHint: 'ইংরেজি ছোট অক্ষর, সংখ্যা ও মাঝে হাইফেন। সেভ করার পর বদলানো যায় না।', address: 'সাইটে ঠিকানা',
        titleBn: 'বাংলা শিরোনাম', titleEn: 'ইংরেজি শিরোনাম (ঐচ্ছিক)', bodyBn: 'বাংলা লেখা', bodyEn: 'ইংরেজি লেখা (ঐচ্ছিক)',
        bodyHint: 'ফাঁকা লাইন দিলে নতুন অনুচ্ছেদ হয়। "## " দিয়ে শুরু করা এক লাইন শিরোনাম হয়। অন্য কোনো চিহ্ন বা HTML কাজ করে না। ইংরেজি লেখা না দিলে ইংরেজি পাঠকও বাংলা লেখা দেখবেন।',
        descBn: 'বাংলা সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)', descEn: 'ইংরেজি সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)', descHint: 'সার্চ ইঞ্জিনে দেখানোর জন্য, ২০০ অক্ষরের মধ্যে। না দিলে লেখার শুরু থেকে নেওয়া হয়।',
        published: 'পাতাটি সাইটে প্রকাশ করুন', draftHint: 'টিক না দিলে পাতাটি খসড়া থাকে এবং কেউ দেখতে পায় না।', save: 'সেভ করুন', saving: 'সেভ হচ্ছে…', back: 'সব পাতা',
        view: 'সাইটে দেখুন', discard: 'সেভ না করে বের হবেন?',
    },
    en: {
        add: 'New page', edit: 'Edit page', slug: 'Page address', slugHint: 'Lowercase English letters, numbers and single hyphens. It cannot be changed after saving.', address: 'Address on the site',
        titleBn: 'Bangla title', titleEn: 'English title (optional)', bodyBn: 'Bangla text', bodyEn: 'English text (optional)',
        bodyHint: 'A blank line starts a new paragraph. A single line that begins with "## " becomes a heading. No other symbols or HTML work. If there is no English text, English readers see the Bangla text.',
        descBn: 'Bangla short description (optional)', descEn: 'English short description (optional)', descHint: 'Shown by search engines, up to 200 characters. If empty, the start of the text is used.',
        published: 'Publish this page on the site', draftHint: 'If this is not ticked, the page stays a draft and nobody can see it.', save: 'Save', saving: 'Saving…', back: 'All pages',
        view: 'View on the site', discard: 'Leave without saving?',
    },
};

export default function PlatformPageForm({ page, saveUrl, indexUrl, addressBase, suggestedSlug }: {
    page: Page | null; saveUrl: string; indexUrl: string; addressBase: string; suggestedSlug: string;
}) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({
        slug: suggestedSlug, title_bn: page?.title_bn ?? '', title_en: page?.title_en ?? '', body_bn: page?.body_bn ?? '', body_en: page?.body_en ?? '',
        description_bn: page?.description_bn ?? '', description_en: page?.description_en ?? '', published: page?.published ?? false,
    });
    useDraftConfirmation(form.isDirty && !form.processing, labels.discard);

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(page ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    const text = (id: 'title_bn' | 'title_en', label: string, required: boolean) => (
        <ManagementField id={id} label={label} error={form.errors[id]}>
            <input id={id} name={id} className={fieldControl} required={required} maxLength={180} value={form.data[id]} {...fieldError(id, form.errors[id])}
                onChange={(event) => form.setData(id, event.target.value)} />
        </ManagementField>
    );
    const area = (id: 'body_bn' | 'body_en' | 'description_bn' | 'description_en', label: string, rows: number, max: number, required = false, hint?: string) => (
        <ManagementField id={id} label={label} error={form.errors[id]}>
            <textarea id={id} name={id} rows={rows} maxLength={max} required={required} className={fieldControl + ' py-2'} value={form.data[id]}
                {...fieldError(id, form.errors[id], hint)} onChange={(event) => form.setData(id, event.target.value)} />
            {hint && <p className="mt-1 text-sm text-slate-600" id={hint}>{hint === 'body-hint' ? labels.bodyHint : labels.descHint}</p>}
        </ManagementField>
    );

    return (
        <PlatformLayout title={page ? labels.edit : labels.add}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <form onSubmit={save} className="form-columns max-w-4xl space-y-4 rounded-card border border-line bg-white p-4 sm:p-6" noValidate>
                {page ? (
                    <p className="text-slate-800">{labels.address} · <span dir="ltr" className="break-all font-medium">{addressBase}{page.slug}</span></p>
                ) : (
                    <ManagementField id="slug" label={labels.slug} error={form.errors.slug}>
                        <input id="slug" name="slug" dir="ltr" className={fieldControl} required maxLength={120} value={form.data.slug} {...fieldError('slug', form.errors.slug, 'slug-hint')}
                            onChange={(event) => form.setData('slug', event.target.value)} />
                        <p className="mt-1 text-sm text-slate-600" id="slug-hint">{labels.slugHint}</p>
                    </ManagementField>
                )}
                {text('title_bn', labels.titleBn, true)}
                {area('body_bn', labels.bodyBn, 12, 20000, true, 'body-hint')}
                {area('description_bn', labels.descBn, 2, 200, false, 'desc-hint')}
                {text('title_en', labels.titleEn, false)}
                {area('body_en', labels.bodyEn, 12, 20000)}
                {area('description_en', labels.descEn, 2, 200)}
                <div>
                    <label className="flex min-h-11 items-center gap-3 font-medium">
                        <input type="checkbox" id="published" name="published" className="size-5" checked={form.data.published} onChange={(event) => form.setData('published', event.target.checked)} />
                        {labels.published}
                    </label>
                    <p className="text-sm text-slate-600">{labels.draftHint}</p>
                </div>
                <button type="submit" className={primaryButton} disabled={form.processing}>{form.processing ? labels.saving : labels.save}</button>
            </form>
            <div className="mt-4 flex flex-wrap gap-x-4">
                <Link href={indexUrl} className={textLink}>{labels.back}</Link>
                {page?.viewUrl && <a href={page.viewUrl} className={textLink}>{labels.view}</a>}
            </div>
        </PlatformLayout>
    );
}
