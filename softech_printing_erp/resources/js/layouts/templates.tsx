import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import roboto from '../../fonts/Roboto.woff2';
import solaimanLipi from '../../fonts/SolaimanLipi.woff2';
import tinosBold from '../../fonts/Tinos-700.woff2';
import tinos from '../../fonts/Tinos-400.woff2';
import { textLink, type SharedProps } from './AccountLayout';
import type { JobShop } from './jobs';
import ShopManagementLayout from './ShopManagementLayout';

export type Locale = 'bn' | 'en';
export type FieldType = 'text' | 'textarea' | 'date' | 'number';
export type PageSize = 'a4' | 'a5' | 'card';
export type TemplateType = 'application' | 'letter' | 'notice' | 'letterhead' | 'assignment_cover' | 'admit_card' | 'visiting_card' | 'custom';
export type TemplateField = { key: string; label: string; type: FieldType; required: boolean };
export type TemplateLayout = { page: PageSize; title: string; title_align: 'left' | 'center'; body: string };
export type Category = { id: number; name_bn: string; name_en: string | null };

export const templateCopy = {
    bn: {
        title: 'ডকুমেন্ট টেমপ্লেট', add: 'নতুন টেমপ্লেট', edit: 'টেমপ্লেট সম্পাদনা', use: 'ব্যবহার করুন', back: 'টেমপ্লেটের তালিকায় ফিরুন',
        current: 'চালু টেমপ্লেট', archived: 'সংরক্ষিত', archive: 'সংরক্ষণে পাঠান', restore: 'আবার চালু করুন',
        confirmArchive: 'এই টেমপ্লেটটি সংরক্ষিত তালিকায় পাঠাবেন?', confirmRestore: 'টেমপ্লেটটি আবার চালু করবেন?',
        empty: 'এই তালিকায় কোনো টেমপ্লেট নেই।', emptyStarters: 'আবেদনপত্র, চিঠি, নোটিশ ও কার্ডের তৈরি টেমপ্লেট দিয়ে শুরু করুন।',
        addStarters: 'তৈরি টেমপ্লেট যোগ করুন', category: 'ক্যাটাগরি', allCategories: 'সব ক্যাটাগরি',
        draft: 'খসড়া', published: 'প্রকাশিত', archivedState: 'সংরক্ষিত', newDraft: 'নতুন খসড়া আছে', version: 'সংস্করণ',
        language: 'ভাষা', languages: { bn: 'বাংলা', en: 'ইংরেজি' },
        types: {
            application: 'আবেদনপত্র', letter: 'চিঠি', notice: 'নোটিশ', letterhead: 'লেটারহেড', assignment_cover: 'অ্যাসাইনমেন্টের প্রচ্ছদ',
            admit_card: 'প্রবেশপত্র', visiting_card: 'ভিজিটিং কার্ড', custom: 'নিজের তৈরি',
        },
        pages: { a4: 'A4 পাতা', a5: 'A5 পাতা', card: 'কার্ড (A4 শিটে ১০টি)' },
        fieldTypes: { text: 'ছোট লেখা', textarea: 'বড় লেখা', date: 'তারিখ', number: 'সংখ্যা' },
        titleBn: 'বাংলা নাম', titleEn: 'ইংরেজি নাম (ঐচ্ছিক)', type: 'টেমপ্লেটের ধরন', docLanguage: 'ডকুমেন্টের ভাষা',
        fields: 'পূরণের ঘর', fieldsHelp: 'প্রতিটি ঘরের নাম লিখুন। ডকুমেন্ট ব্যবহারের সময় এই ঘরগুলো পূরণ করতে হবে।',
        addField: 'ঘর যোগ করুন', removeField: 'ঘর সরান', fieldLabel: 'ঘরের নাম', fieldKey: 'ঘরের কোড', fieldKeyHint: 'ইংরেজি ছোট অক্ষর, সংখ্যা ও _',
        fieldType: 'ঘরের ধরন', fieldRequired: 'আবশ্যিক', fieldNumber: 'ঘর',
        layout: 'ডকুমেন্টের বিন্যাস', page: 'পাতার মাপ', docTitle: 'শিরোনাম (ঐচ্ছিক)', align: 'শিরোনামের অবস্থান',
        alignLeft: 'বাম', alignCenter: 'মাঝখানে', body: 'ডকুমেন্টের লেখা',
        bodyHelp: 'ঘরের জায়গায় নিচের বোতাম চেপে ঘর বসান। অনুচ্ছেদ আলাদা করতে একটি ফাঁকা লাইন রাখুন।',
        insert: 'বসান', preview: 'নমুনা দেখুন', previewHint: 'নমুনায় প্রতিটি ঘর তার নামে দেখানো হয়েছে।',
        saveDraft: 'খসড়া সেভ করুন', publish: 'সেভ করে প্রকাশ করুন', saving: 'সেভ হচ্ছে…',
        newVersionNote: 'এটি প্রকাশিত টেমপ্লেট। সেভ করলে সংস্করণ {version} খসড়া হিসেবে তৈরি হবে। প্রকাশ না করা পর্যন্ত দোকানে আগের প্রকাশিত সংস্করণই চলবে।',
        fillTitle: 'ডকুমেন্ট পূরণ করুন', print: 'প্রিন্ট করুন', clear: 'ঘর খালি করুন',
        printHint: 'আবশ্যিক ঘর খালি রাখলে প্রিন্টে ফাঁকা দাগ থাকবে, হাতে লেখা যাবে। প্রিন্টের সময় কাগজের মাপ মিলিয়ে Actual size বা 100% বাছুন।',
        notStored: 'এই পাতায় লেখা তথ্য সেভ হয় না। পাতা বন্ধ করলে মুছে যাবে।',
        cardNote: 'এক A4 শিটে ১০টি কার্ড প্রিন্ট হবে।', sheetLabel: 'ডকুমেন্টের প্রিন্ট নমুনা',
    },
    en: {
        title: 'Document templates', add: 'New template', edit: 'Edit template', use: 'Use', back: 'Back to templates',
        current: 'Active templates', archived: 'Archived', archive: 'Archive', restore: 'Restore',
        confirmArchive: 'Archive this template?', confirmRestore: 'Restore this template?',
        empty: 'There are no templates in this list.', emptyStarters: 'Start with ready-made applications, letters, notices and cards.',
        addStarters: 'Add starter templates', category: 'Category', allCategories: 'All categories',
        draft: 'Draft', published: 'Published', archivedState: 'Archived', newDraft: 'New draft waiting', version: 'Version',
        language: 'Language', languages: { bn: 'Bangla', en: 'English' },
        types: {
            application: 'Application', letter: 'Letter', notice: 'Notice', letterhead: 'Letterhead', assignment_cover: 'Assignment cover',
            admit_card: 'Admit card', visiting_card: 'Visiting card', custom: 'Custom',
        },
        pages: { a4: 'A4 page', a5: 'A5 page', card: 'Card (10 on an A4 sheet)' },
        fieldTypes: { text: 'Short text', textarea: 'Long text', date: 'Date', number: 'Number' },
        titleBn: 'Bangla name', titleEn: 'English name (optional)', type: 'Template type', docLanguage: 'Document language',
        fields: 'Fields to fill in', fieldsHelp: 'Name each field. These are filled in when the document is used.',
        addField: 'Add field', removeField: 'Remove field', fieldLabel: 'Field name', fieldKey: 'Field code', fieldKeyHint: 'Lowercase English letters, digits and _',
        fieldType: 'Field type', fieldRequired: 'Required', fieldNumber: 'Field',
        layout: 'Document layout', page: 'Page size', docTitle: 'Heading (optional)', align: 'Heading alignment',
        alignLeft: 'Left', alignCenter: 'Center', body: 'Document text',
        bodyHelp: 'Use the buttons below to place a field in the text. Leave one blank line between paragraphs.',
        insert: 'Insert', preview: 'Sample preview', previewHint: 'Each field shows its own name in the sample.',
        saveDraft: 'Save draft', publish: 'Save and publish', saving: 'Saving…',
        newVersionNote: 'This template is published. Saving creates version {version} as a draft. The shop keeps using the published version until you publish.',
        fillTitle: 'Fill in the document', print: 'Print', clear: 'Clear fields',
        printHint: 'A required field left empty prints as a blank line to fill by hand. In the print dialog match the paper size and choose Actual size or 100%.',
        notStored: 'What you type here is not saved. It is gone when you close the page.',
        cardNote: 'Ten cards print on one A4 sheet.', sheetLabel: 'Document print preview',
    },
};

export type TemplateRow = {
    id: number; revision: number; code: string; type: TemplateType; title_bn: string; title_en: string | null; status: 'draft' | 'published' | 'archived';
    category_bn: string; category_en: string | null; locale: Locale; latest_version: number; live_version: number | null;
};

export function templateName(template: { title_bn: string; title_en: string | null }, locale: Locale): string {
    return locale === 'en' ? template.title_en ?? template.title_bn : template.title_bn;
}

export function TemplateShell({ shop, title, backUrl, error, children }: {
    shop: JobShop; title: string; backUrl?: string; error?: string; children: ReactNode;
}) {
    const { locale } = usePage<SharedProps>().props;

    return (
        <ShopManagementLayout title={title} shop={shop} error={error} wide>
            <div className="space-y-4">
                <div>
                    <p className="text-sm font-semibold text-slate-700">{locale === 'bn' ? shop.branch_bn : shop.branch_en ?? shop.branch_bn}</p>
                    {backUrl && <Link href={backUrl} className={textLink}>{templateCopy[locale].back}</Link>}
                </div>
                {children}
            </div>
        </ShopManagementLayout>
    );
}

/*
 * The document sheet. The same markup is shown on the page and copied into a hidden frame to print, so what
 * the person sees is what the printer gets. The look lives in this string because the frame has no page styles.
 */
const sheetBase = [
    ".doc-sheet{box-sizing:border-box;background:#fff;color:#0f172a;font-family:'Roboto','SolaimanLipi','Nirmala UI','Segoe UI',system-ui,sans-serif;font-size:12pt;line-height:1.8}",
    ".doc-sheet h2{font-family:'Times New Roman','Tinos','SolaimanLipi',serif;margin:0 0 5mm;font-size:1.35em;line-height:1.4;font-weight:700;overflow-wrap:anywhere}",
    '.doc-sheet p{margin:0 0 4mm;white-space:pre-line;overflow-wrap:anywhere}',
    '.doc-sheet .blank{display:inline-block;min-width:28mm;border-bottom:1px solid #0f172a}',
    '.doc-sheet .sample{background:#e2e8f0;border-radius:1mm;padding:0 1mm}',
    '.doc-a5{font-size:11pt}.doc-card{font-size:9pt;line-height:1.5}.doc-card h2{margin-bottom:2mm}.doc-card p{margin-bottom:2mm}',
].join('');

export const sheetScreenCss = sheetBase
    + '.doc-sheet{width:100%;max-width:210mm;margin:0 auto;padding:12mm;border:1px solid #cbd5e1}'
    + '.doc-a5{max-width:148mm;padding:10mm}.doc-card{max-width:90mm;min-height:50mm;padding:4mm}'
    + '@media (max-width:480px){.doc-sheet{padding:6mm}.doc-card{padding:4mm}}';

/* The print frame has no page styles, so it is given the app's own fonts here: the same faces as in app.css. */
const printFonts = [
    `@font-face{font-family:'Roboto';src:url('${roboto}') format('woff2');font-weight:100 900}`,
    `@font-face{font-family:'SolaimanLipi';src:url('${solaimanLipi}') format('woff2');size-adjust:106%}`,
    `@font-face{font-family:'Tinos';src:url('${tinos}') format('woff2');font-weight:400}`,
    `@font-face{font-family:'Tinos';src:url('${tinosBold}') format('woff2');font-weight:700}`,
].join('');

const placeholder = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/;

function formatValue(field: TemplateField, value: string, locale: Locale): string {
    if (field.type === 'date') {
        const date = new Date(value + 'T00:00:00Z');

        return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
    }
    if (field.type === 'number' && value !== '' && Number.isFinite(Number(value))) {
        return new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 }).format(Number(value));
    }

    return value;
}

export function DocumentSheet({ layout, fields, values, locale, sample = false }: {
    layout: TemplateLayout; fields: TemplateField[]; values: Record<string, string>; locale: Locale; sample?: boolean;
}) {
    const byKey = new Map(fields.map((field) => [field.key, field]));

    function inline(text: string, scope: string): ReactNode[] {
        return text.split(new RegExp(placeholder.source, 'g')).map((part, index) => {
            if (index % 2 === 0) return part;
            const field = byKey.get(part);
            const value = (values[part] ?? '').trim();
            if (!field) return null;
            if (value !== '') return <span key={scope + index}>{formatValue(field, value, locale)}</span>;
            if (sample) return <span key={scope + index} className="sample">{field.label}</span>;

            return field.required ? <span key={scope + index} className="blank">&nbsp;</span> : null;
        });
    }

    const paragraphs = layout.body.split(/\n{2,}/).map((paragraph) => paragraph.trim()).filter((paragraph) => paragraph !== '');

    return (
        <div id="document-sheet" className={'doc-sheet doc-' + layout.page} lang={locale}>
            {layout.title.trim() !== '' && <h2 style={{ textAlign: layout.title_align }}>{inline(layout.title, 't')}</h2>}
            {paragraphs.map((paragraph, index) => <p key={index}>{inline(paragraph, 'p' + index)}</p>)}
        </div>
    );
}

/** Prints the sheet shown on the page through a hidden frame, so the rest of the page never reaches the printer. */
export function printSheet(page: PageSize, locale: Locale, title: string): void {
    const sheet = document.getElementById('document-sheet');
    if (!sheet) return;

    document.querySelectorAll('iframe[data-print-frame]').forEach((old) => old.remove());
    const paper = page === 'a5' ? 'A5' : 'A4';
    const margin = page === 'a4' ? '15mm' : page === 'a5' ? '10mm' : '0';
    const css = printFonts + '*{box-sizing:border-box}@page{size:' + paper + ';margin:' + margin + '}html,body{margin:0;padding:0}' + sheetBase
        + (page === 'card'
            ? '.cards{display:grid;grid-template-columns:repeat(2,90mm);grid-auto-rows:50mm;justify-content:center;align-content:center;height:297mm}'
              + '.cards .doc-sheet{width:90mm;height:50mm;padding:4mm;overflow:hidden;border:.2mm dashed #94a3b8}'
            : '.doc-sheet{width:auto;padding:0;border:0}');
    const markup = page === 'card' ? '<div class="cards">' + sheet.outerHTML.repeat(10) + '</div>' : sheet.outerHTML;

    const frame = document.createElement('iframe');
    frame.title = title;
    frame.dataset.printFrame = '1';
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;inset:auto auto 0 0';
    frame.addEventListener('load', () => {
        const target = frame.contentWindow;
        if (!target) return;
        target.addEventListener('afterprint', () => frame.remove(), { once: true });
        // Printing before the fonts have arrived would put the paper in a fallback font.
        void Promise.allSettled(Array.from(target.document.fonts, (face) => face.load())).then(() => {
            target.focus();
            target.print();
        });
    }, { once: true });
    frame.srcdoc = '<!doctype html><html lang="' + locale + '"><head><meta charset="utf-8"><title>' + title.replace(/[<&>]/g, '') + '</title><style>' + css + '</style></head><body>' + markup + '</body></html>';
    document.body.append(frame);
}
