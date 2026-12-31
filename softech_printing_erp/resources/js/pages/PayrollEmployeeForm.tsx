import { router, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { jobButton, type JobShop } from '../layouts/jobs';
import { FormFooter } from '../layouts/page';
import { payrollCopy } from '../layouts/payroll';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Employee = { name: string; phone: string | null; designation: string | null; monthly_salary: string; joined_on: string | null; left: boolean };
type Props = { shop: JobShop; today: string; employee: Employee | null; saveUrl: string; stateUrl: string | null; indexUrl: string };

const words = { bn: { discard: 'সেভ না করে বের হবেন?' }, en: { discard: 'Leave without saving?' } };

export default function PayrollEmployeeForm({ shop, today, employee, saveUrl, stateUrl, indexUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];
    const form = useForm({
        name: employee?.name ?? '', designation: employee?.designation ?? '', phone: employee?.phone ?? '',
        monthly_salary: employee?.monthly_salary ?? '', joined_on: employee?.joined_on ?? '',
    });
    useDraftConfirmation(form.isDirty && !form.processing, words[locale].discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(employee ? 'put' : 'post', saveUrl, { onError: focusError });
    }

    async function changeState() {
        if (stateUrl === null || (!employee?.left && !(await askConfirm(copy.leftConfirm, { danger: true })))) return;
        router.post(stateUrl);
    }

    return (
        <SalesInvoiceLayout shop={shop} title={employee ? copy.editTitle : copy.newTitle} back={indexUrl} backLabel={copy.back}>
            <form onSubmit={submit} className="form-columns space-y-3">
                {([
                    ['name', copy.name, 'text', 120, true], ['designation', copy.designation, 'text', 80, false],
                    ['phone', copy.phone, 'tel', 20, false], ['monthly_salary', copy.salary, 'text', 19, true],
                ] as const).map(([id, label, type, max, required]) => (
                    <ManagementField key={id} id={id} label={label} error={form.errors[id]}>
                        <input id={id} type={type} required={required} maxLength={max} inputMode={id === 'monthly_salary' ? 'decimal' : undefined}
                            className={fieldControl} value={form.data[id]} {...fieldError(id, form.errors[id])}
                            onChange={(event) => form.setData(id, event.currentTarget.value)} />
                    </ManagementField>
                ))}
                <ManagementField id="joined_on" label={copy.joined} error={form.errors.joined_on}>
                    <input id="joined_on" type="date" max={today} className={fieldControl} value={form.data.joined_on}
                        {...fieldError('joined_on', form.errors.joined_on)} onChange={(event) => form.setData('joined_on', event.currentTarget.value)} />
                </ManagementField>
                <FormFooter cancel={indexUrl} saving={form.processing} />
            </form>
            {stateUrl !== null && (
                <button type="button" className={jobButton + ' mt-4'} onClick={() => void changeState()}>
                    <IconLabel icon={employee?.left ? 'restore' : 'logout'}>{employee?.left ? copy.takeBack : copy.markLeft}</IconLabel>
                </button>
            )}
        </SalesInvoiceLayout>
    );
}
