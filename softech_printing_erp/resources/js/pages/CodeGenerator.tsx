import { Head, Link, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { codeCopy } from '../codes/copy';
import { codeFormats, prepareCode, type CodeFormat, type CodeIssue } from '../codes/input';
import { renderCode } from '../codes/render';
import { LanguageSwitch, primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';

const control = 'block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
const secondaryButton = 'min-h-11 rounded-lg border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const emptyDraft = { qr: '', code128: '', ean13: '' };
const fileNames: Record<CodeFormat, string> = { qr: 'qr-code.png', code128: 'barcode-code128.png', ean13: 'barcode-ean13.png' };

export default function CodeGenerator({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = codeCopy[locale];
    const [format, setFormat] = useState<CodeFormat>('qr');
    const [draft, setDraft] = useState(emptyDraft);
    const [preview, setPreview] = useState<string | null>(null);
    const [issue, setIssue] = useState<CodeIssue | 'failed' | null>(null);
    const [working, setWorking] = useState(false);
    const operation = useRef(0);
    const value = draft[format];
    const leave = useDraftConfirmation(Object.values(draft).some(Boolean), copy.leave);

    function discardPreview() {
        operation.current++;
        setWorking(false);
        setIssue(null);
        setPreview(null);
    }

    useEffect(() => {
        function clearDraft() {
            discardPreview();
            setDraft(emptyDraft);
        }

        window.addEventListener('pagehide', clearDraft);
        return () => {
            operation.current++;
            window.removeEventListener('pagehide', clearDraft);
        };
    }, []);

    useEffect(() => {
        if (preview) return () => URL.revokeObjectURL(preview);
    }, [preview]);

    function edit(text: string) {
        discardPreview();
        setDraft((current) => ({ ...current, [format]: text }));
    }

    async function generate(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (working) return;
        const prepared = prepareCode(format, value);
        if ('issue' in prepared) {
            setIssue(prepared.issue);
            return;
        }

        const current = ++operation.current;
        setIssue(null);
        setWorking(true);
        try {
            const blob = await renderCode(format, prepared.text);
            if (current === operation.current) setPreview(URL.createObjectURL(blob));
        } catch {
            if (current === operation.current) {
                setPreview(null);
                setIssue('failed');
            }
        } finally {
            if (current === operation.current) setWorking(false);
        }
    }

    return (
        <>
            <Head title={copy.title} />
            <header className="border-b border-slate-200 bg-white">
                <nav className="mx-auto flex min-h-17 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
                    {shop ? <Link href={links.dashboard} onBefore={leave} className={textLink}>{copy.workspace}</Link> : <a href={links.home} className={textLink}>{copy.home}</a>}
                    <LanguageSwitch />
                </nav>
            </header>
            <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6 lg:py-9">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{copy.title}</h1>
                    {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
                    <p className="mt-2 text-slate-700">{copy.privacy}</p>
                </div>
                <div className="grid items-start gap-4 md:grid-cols-2">
                    <form onSubmit={generate} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                        <div className="space-y-1.5">
                            <label htmlFor="code-format" className="block font-semibold text-slate-900">{copy.format}</label>
                            <select id="code-format" value={format} className={control} onChange={(event) => {
                                discardPreview();
                                setFormat(event.currentTarget.value as CodeFormat);
                            }}>
                                {codeFormats.map((option) => <option key={option} value={option}>{copy.formats[option]}</option>)}
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor="code-input" className="block font-semibold text-slate-900">{copy.fields[format]}</label>
                            {format === 'qr' ? <textarea id="code-input" rows={4} value={value} dir="auto" spellCheck={false}
                                onChange={(event) => edit(event.currentTarget.value)} className={control}
                                aria-invalid={!!issue && issue !== 'failed'} aria-describedby={issue ? 'code-hint code-error' : 'code-hint'} />
                                : <input id="code-input" type="text" value={value} dir="auto" spellCheck={false} autoComplete="off"
                                    inputMode={format === 'ean13' ? 'numeric' : 'text'}
                                    onChange={(event) => edit(event.currentTarget.value)} className={control}
                                    aria-invalid={!!issue && issue !== 'failed'} aria-describedby={issue ? 'code-hint code-error' : 'code-hint'} />}
                            <p id="code-hint" className="text-sm text-slate-600">{copy.hints[format]}</p>
                            {issue && <p id="code-error" role="alert" className="text-sm font-medium text-red-800">{copy[issue]}</p>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button type="submit" className={primaryButton} disabled={working}>{working ? copy.generating : copy.generate}</button>
                            <button type="button" className={secondaryButton} disabled={!value} onClick={() => edit('')}>{copy.clear}</button>
                        </div>
                    </form>
                    {preview && <section aria-labelledby="code-preview" className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                        <h2 id="code-preview" className="text-lg font-semibold text-slate-950">{copy.preview}</h2>
                        <div className="grid place-items-center rounded-xl border border-slate-200 bg-white p-2">
                            <img src={preview} alt={copy.formats[format]} className="block h-auto max-h-96 w-auto max-w-full object-contain [image-rendering:pixelated]" />
                        </div>
                        <a href={preview} download={fileNames[format]} className={primaryButton + ' inline-flex items-center'}>{copy.download}</a>
                    </section>}
                </div>
                <p role="status" className="sr-only">{working ? copy.generating : preview ? copy.ready : ''}</p>
            </main>
        </>
    );
}
