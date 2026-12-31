import { router, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, type JobShop } from '../layouts/jobs';
import { FormFooter } from '../layouts/page';
import { attendanceStates, monthName, payrollCopy, type AttendanceDays, type AttendanceState } from '../layouts/payroll';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl } from '../layouts/ShopManagementLayout';
import { EmptyState, IconLabel } from '../layouts/ui';

type Row = { id: number; name: string; designation: string | null; state: AttendanceState | null; days: AttendanceDays };
type Props = { shop: JobShop; date: string; today: string; month: string; marks: Row[]; indexUrl: string; attendanceUrl: string; saveUrl: string };

const words = { bn: { discard: 'সেভ না করে বের হবেন?' }, en: { discard: 'Leave without saving?' } };

function Sheet({ date, month, marks, saveUrl }: Pick<Props, 'date' | 'month' | 'marks' | 'saveUrl'>) {
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const form = useForm({ date, marks: Object.fromEntries(marks.map((row) => [row.id, row.state ?? ''])) as Record<string, string> });
    useDraftConfirmation(form.isDirty && !form.processing, words[locale].discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(saveUrl, { preserveScroll: true });
    }

    return (
        <form onSubmit={submit} className="space-y-3">
            <button type="button" className={jobButton} onClick={() => form.setData('marks', Object.fromEntries(marks.map((row) => [row.id, 'present'])))}>
                <IconLabel icon="check">{copy.allPresent}</IconLabel>
            </button>
            <ul className="divide-y divide-slate-200 rounded-card border border-line bg-white">
                {marks.map((row) => (
                    <li key={row.id} className="p-3">
                        <fieldset>
                            <legend className="float-left w-full font-semibold">{row.name}{row.designation && <span className="font-normal text-slate-700"> · {row.designation}</span>}</legend>
                            <div className="clear-both flex flex-wrap gap-2 pt-2">
                                {[...attendanceStates, '' as const].map((state) => (
                                    <label key={state} className={'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 '
                                        + (form.data.marks[row.id] === state ? 'border-blue-700 bg-blue-50 font-semibold' : 'border-slate-300')}>
                                        <input type="radio" className="size-5 accent-blue-700" name={'mark-' + row.id} value={state} checked={form.data.marks[row.id] === state}
                                            onChange={() => form.setData('marks', { ...form.data.marks, [row.id]: state })} />
                                        {state === '' ? copy.none : copy[state]}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <p className="mt-2 text-sm text-slate-700">
                            {copy.inMonth} ({monthName(month, locale)}): {attendanceStates.map((state) => `${copy[state]} ${number.format(row.days[state])}`).join(' · ')}
                        </p>
                    </li>
                ))}
            </ul>
            <FormFooter saving={form.processing} label={copy.save} />
        </form>
    );
}

export default function PayrollAttendance({ shop, date, today, month, marks, indexUrl, attendanceUrl, saveUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = payrollCopy[locale];
    const [day, setDay] = useState(date);

    function show(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        router.get(attendanceUrl, { date: day });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.attendance} back={indexUrl} backLabel={copy.back} error={errors.date ?? Object.values(errors)[0]}>
            <form onSubmit={show} className="my-3 flex flex-wrap items-end gap-2">
                <div>
                    <label htmlFor="day" className="block font-medium">{copy.date}</label>
                    <input id="day" type="date" required max={today} className={fieldControl} value={day} onChange={(event) => setDay(event.currentTarget.value)} />
                </div>
                <button type="submit" className={jobButton}><IconLabel icon="calendar">{copy.showDay}</IconLabel></button>
            </form>
            {marks.length === 0 ? <EmptyState message={copy.noWorkers} /> : <Sheet key={date} date={date} month={month} marks={marks} saveUrl={saveUrl} />}
        </SalesInvoiceLayout>
    );
}
