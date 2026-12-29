import { useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { textLink, type SharedProps } from './AccountLayout';
import { jobButton, type CustomerChoice } from './jobs';
import { fieldControl, IconLabel } from './ui';

const copy = {
    bn: {
        open: 'নতুন গ্রাহক', name: 'নাম', phone: 'মোবাইল (ঐচ্ছিক)', save: 'যোগ করুন', cancel: 'বাদ দিন', saving: 'সেভ হচ্ছে…',
        failed: 'যোগ করা যায়নি। আবার চেষ্টা করুন।', exists: 'এই নম্বরে ":name" আছেন।', choose: 'তাঁকেই বাছুন', anyway: 'তবুও নতুন যোগ করুন',
    },
    en: {
        open: 'New customer', name: 'Name', phone: 'Mobile (optional)', save: 'Add', cancel: 'Cancel', saving: 'Saving…',
        failed: 'Could not add. Please try again.', exists: '":name" already has this number.', choose: 'Choose them', anyway: 'Add a new one anyway',
    },
};

type Answer = { customer?: CustomerChoice; existing?: { name: string; customer: CustomerChoice | null } };

/** Adds a customer while a job is taken or a bill made: a name and, if there is one, a mobile number. */
export default function NewCustomer({ url, select }: { url: string; select: (customer: CustomerChoice) => void }) {
    const { locale } = usePage<SharedProps>().props;
    const words = copy[locale];
    const form = useHttp<{ name: string; phone: string; confirm_duplicate: boolean }, Answer>({ name: '', phone: '', confirm_duplicate: false });
    const [open, setOpen] = useState(false);
    const [existing, setExisting] = useState<Answer['existing']>(undefined);
    const [failed, setFailed] = useState(false);

    function close() {
        setOpen(false);
        setExisting(undefined);
        setFailed(false);
        form.reset();
        form.clearErrors();
    }

    function done(customer: CustomerChoice) {
        select(customer);
        close();
    }

    async function save(anyway: boolean) {
        setFailed(false);
        setExisting(undefined);
        form.transform((data) => ({ ...data, confirm_duplicate: anyway }));
        try {
            const answer = await form.post(url);
            if (answer?.customer) done(answer.customer);
            else setExisting(answer?.existing);
        } catch {
            setFailed(true);
        }
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing) void save(false);
    }

    if (!open) return <button type="button" className={textLink} onClick={() => setOpen(true)}><IconLabel icon="userPlus">{words.open}</IconLabel></button>;

    return <form onSubmit={submit} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3" data-new-customer>
        <label className="block text-sm">{words.name}
            <input name="name" className={'block ' + fieldControl} required maxLength={160} autoComplete="off" autoFocus
                value={form.data.name} aria-invalid={!!form.errors.name} onChange={(event) => form.setData('name', event.currentTarget.value)} />
        </label>
        {form.errors.name && <p role="alert" className="text-sm text-red-800">{form.errors.name}</p>}
        <label className="block text-sm">{words.phone}
            <input name="phone" className={'block ' + fieldControl} inputMode="tel" maxLength={20} autoComplete="off"
                value={form.data.phone} aria-invalid={!!form.errors.phone} onChange={(event) => { setExisting(undefined); form.setData('phone', event.currentTarget.value); }} />
        </label>
        {form.errors.phone && <p role="alert" className="text-sm text-red-800">{form.errors.phone}</p>}
        {existing && <div role="status" className="space-y-2 text-sm">
            <p className="font-semibold">{words.exists.replace(':name', existing.name)}</p>
            <div className="flex flex-wrap gap-2">
                {existing.customer && <button type="button" className={jobButton} onClick={() => done(existing.customer!)}><IconLabel icon="check">{words.choose}</IconLabel></button>}
                <button type="button" className={jobButton} disabled={form.processing} onClick={() => void save(true)}><IconLabel icon="check">{words.anyway}</IconLabel></button>
            </div>
        </div>}
        {failed && <p role="alert" className="text-sm text-red-800">{words.failed}</p>}
        <div className="flex flex-wrap gap-2">
            <button type="submit" className={jobButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? words.saving : words.save}</IconLabel></button>
            <button type="button" className={textLink} onClick={close}><IconLabel icon="close">{words.cancel}</IconLabel></button>
        </div>
    </form>;
}
