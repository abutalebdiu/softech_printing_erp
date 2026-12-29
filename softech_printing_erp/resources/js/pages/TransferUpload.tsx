import { useForm, usePage } from '@inertiajs/react';
import { useRef, useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import FilePicker from '../layouts/FilePicker';
import { transferCopy } from '../layouts/TransferCopy';
import TransferLayout, { transferButton, type TransferShop } from '../layouts/TransferLayout';
import { Notice, IconLabel } from '../layouts/ui';
import { ColourChoice, Copies } from '../transfer/PrintChoice';

type Props = { shop: TransferShop | null; action: string | null; remaining: number; maxMiB: number; maxTotalMiB: number; received: boolean; available: boolean; counter: boolean; counterName: string | null; orders: boolean; colour: boolean; ticket: { number: number; files: number; at: string } | null };

/** How one file of a print order is wanted; the files and these are in the same order. */
type Choice = { colour: boolean; copies: number };

/** As the shop would take it if nothing were said: a picture in colour where it prints it, a document in black and white, once. */
const usual = (file: File, colour: boolean): Choice => ({ colour: colour && (file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name)), copies: 1 });

function batchId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * One form for both ways in. A temporary link asks for its PIN and the files. The counter QR asks for a name, a mobile
 * number if wanted, the files and then today's PIN.
 */
export default function TransferUpload({ shop, action, remaining, maxMiB, maxTotalMiB, received, available, counter, counterName, orders, colour, ticket }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const form = useForm<{ upload_pin: string; upload_code: string; customer_name: string; customer_mobile: string; documents: File[]; print: Choice[]; batch: string }>({
        upload_pin: '', upload_code: '', customer_name: '', customer_mobile: '', documents: [], print: [], batch: '',
    });
    const choose = (at: number, part: Partial<Choice>) => form.setData((current) => ({
        ...current, print: current.print.map((choice, index) => (index === at ? { ...choice, ...part } : choice)),
    }));
    const secret = counter ? 'upload_code' : 'upload_pin';
    const left = counter ? copy.atOnce : copy.remaining;
    const picker = useRef<HTMLInputElement>(null);
    // After an order the token stands alone, so that the customer does not think the files still have to be sent.
    const [again, setAgain] = useState(false);
    const showTicket = ticket !== null && !again;
    const errors = Object.values(form.errors).flat();
    const overLimit = form.data.documents.length > remaining;
    // Said before sending: a phone would otherwise upload for minutes only to be refused.
    const sizeProblem = form.data.documents.some((file) => file.size > maxMiB * 1_048_576)
        ? copy.tooBig.replace(':mib', numbers.format(maxMiB))
        : form.data.documents.reduce((sum, file) => sum + file.size, 0) > maxTotalMiB * 1_048_576
            ? copy.tooMuch.replace(':mib', numbers.format(maxTotalMiB))
            : null;

    function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!action || !available || overLimit || sizeProblem || form.processing) return;
        // The offer of colour may have gone since the files were chosen; what is not shown is not asked for.
        form.transform((data) => ({ ...data, print: data.print.map((choice) => ({ ...choice, colour: colour && choice.colour })) }));
        form.post(action, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                setAgain(false);
                form.reset();
                if (picker.current) picker.current.value = '';
            },
        });
    }

    const secretField = (
        <div className="space-y-1">
            <label htmlFor="upload-pin" className="block font-semibold">{counter ? copy.todayCode : copy.pin}</label>
            {/* The counter's PIN is on the shop's screen for anyone there to read, so it is typed in the open. */}
            <input id="upload-pin" type={counter ? 'text' : 'password'} inputMode="numeric" autoComplete="off" maxLength={6} required
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3" aria-describedby={counter ? 'upload-pin-hint' : undefined}
                value={form.data[secret]} onChange={(event) => form.setData(secret, event.currentTarget.value)} />
            {counter && <p id="upload-pin-hint" className="text-sm text-slate-600">{copy.todayCodeHint}</p>}
        </div>
    );

    return (
        <TransferLayout shop={shop} counterName={counterName} languageAction={action ?? undefined}>
            {received && <p role="status" className="rounded-lg bg-green-50 p-3 font-medium text-green-900">{copy.success}</p>}
            {showTicket && <section className="space-y-3 rounded-2xl border-2 border-dashed border-blue-700 bg-white p-5 text-center" aria-label={copy.yourToken}>
                <p className="font-semibold">{copy.yourToken}</p>
                <p className="text-7xl font-bold tabular-nums" data-token>{new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { minimumIntegerDigits: 3, useGrouping: false }).format(ticket.number)}</p>
                <p className="text-slate-600">{counterName && <><bdi>{counterName}</bdi> · </>}{numbers.format(ticket.files)} {copy.tokenFiles} · {new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(ticket.at))}</p>
                <p className="font-semibold">{copy.tellToken}<br /><span className="font-normal text-slate-600">{copy.keepToken}</span></p>
                <button type="button" className={transferButton} onClick={() => setAgain(true)}><IconLabel icon="plus">{copy.sendMore}</IconLabel></button>
            </section>}
            {showTicket ? null : !action ? <Notice tone="neutral">{counter ? copy.counterUnavailable : copy.unavailable}</Notice>
                : !remaining ? <Notice tone="neutral">{counter ? copy.counterFull : copy.full}</Notice>
                : !available ? <Notice tone="neutral">{copy.scanUnavailable}</Notice>
                : <form onSubmit={send} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <p className="text-slate-700">{copy.privacy}</p>
                    {!counter && secretField}
                    {counter && <>
                        <div className="space-y-1">
                            <label htmlFor="upload-name" className="block font-semibold">{copy.yourName}</label>
                            <input id="upload-name" type="text" autoComplete="name" maxLength={40} required
                                className="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                                value={form.data.customer_name} onChange={(event) => form.setData('customer_name', event.currentTarget.value)} />
                        </div>
                        <div className="space-y-1">
                            <label htmlFor="upload-mobile" className="block font-semibold">{copy.yourMobile}</label>
                            <input id="upload-mobile" type="tel" autoComplete="tel" maxLength={20}
                                className="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                                value={form.data.customer_mobile} onChange={(event) => form.setData('customer_mobile', event.currentTarget.value)} />
                        </div>
                    </>}
                    <div className="space-y-1">
                        <label htmlFor="upload-files" className="block font-semibold">{copy.files}</label>
                        <FilePicker inputRef={picker} id="upload-files" multiple required describedBy="transfer-limits" names={form.data.documents.map((file) => file.name)}
                            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                            onChange={(event) => {
                                const documents = Array.from(event.currentTarget.files ?? []);
                                form.setData((current) => ({ ...current, documents, print: orders ? documents.map((file) => usual(file, colour)) : [], batch: batchId() }));
                                form.clearErrors();
                            }} />
                        <p id="transfer-limits" className="text-sm text-slate-600">
                            {copy.formatHint} {numbers.format(maxMiB)} MB. {left} {numbers.format(remaining)}.
                        </p>
                        {overLimit && <p role="alert" className="text-sm text-red-800">{left} {numbers.format(remaining)}.</p>}
                        {sizeProblem && <p role="alert" className="text-sm text-red-800">{sizeProblem}</p>}
                    </div>
                    {orders && form.data.print.length > 0 && <fieldset className="space-y-2">
                        <legend className="mb-1 font-semibold">{colour ? copy.chooseTitle : copy.copiesTitle}</legend>
                        {!colour && <p className="text-sm text-slate-600">{copy.monoOnly}</p>}
                        {form.data.print.map((choice, index) => (
                            <div key={`${form.data.batch}-${index}`} className="space-y-2 rounded-lg border border-slate-300 p-3" data-choice>
                                <p className="font-semibold wrap-anywhere"><bdi>{form.data.documents[index]?.name}</bdi></p>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                    {colour && <ColourChoice colour={choice.colour} labels={copy} onChange={(wanted) => choose(index, { colour: wanted })} />}
                                    <Copies value={choice.copies} labels={copy} onChange={(copies) => choose(index, { copies })} />
                                </div>
                            </div>
                        ))}
                    </fieldset>}
                    {counter && secretField}
                    {errors.length > 0 && <ul role="alert" className="list-disc space-y-1 ps-5 text-sm text-red-800">
                        {errors.map((error, index) => <li key={index}>{error}</li>)}
                    </ul>}
                    <button type="submit" disabled={form.processing || overLimit || sizeProblem !== null} className={primaryButton}><IconLabel icon="send">
                        {form.processing ? copy.sending : copy.send}
                    </IconLabel></button>
                </form>}
        </TransferLayout>
    );
}
