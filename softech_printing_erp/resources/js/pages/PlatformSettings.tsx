import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import ShopLayout from '../layouts/ShopLayout';
import { fieldError, focusError } from '../layouts/ShopManagementLayout';
import { Button, Card, Field, fieldControl, IconLabel, Notice, StatusBadge } from '../layouts/ui';

const words = {
    bn: {
        title: 'প্ল্যাটফর্ম সেটিং',
        trial: 'ট্রায়াল অনুমোদন', auto: 'ট্রায়াল নিজে থেকে অনুমোদন করুন (Auto approve)', on: 'চালু', off: 'বন্ধ',
        autoOn: 'চালু থাকলে: ফ্রি ট্রায়াল বেছে নেওয়া দোকান ইমেইল যাচাই করলেই চালু হয়ে যাবে, আপনাকে অনুমোদন দিতে হবে না।',
        autoOff: 'বন্ধ থাকলে: প্রতিটি দোকান আপনি অনুমোদন দিলে চালু হবে।',
        paid: 'প্রিমিয়াম আবেদন সব সময় টাকা মিলিয়ে অনুমোদন দিতে হয়।', requests: 'আবেদন অনুমোদন পাতা',
        support: 'সাপোর্ট WhatsApp', number: 'WhatsApp নম্বর',
        numberHint: 'ওয়েবসাইট আর দোকানের পাতার WhatsApp আইকনে চাপলে এই নম্বরে চ্যাট খুলবে। খালি রাখলে আইকন দেখাবে না।',
        save: 'সেভ করুন',
    },
    en: {
        title: 'Platform settings',
        trial: 'Trial approval', auto: 'Approve free trials automatically', on: 'On', off: 'Off',
        autoOn: 'When on: a shop that chose the free trial opens as soon as its email is verified, without your approval.',
        autoOff: 'When off: each shop opens once you approve it.',
        paid: 'A premium application is always approved by you, after checking the money.', requests: 'Approve requests page',
        support: 'Support WhatsApp', number: 'WhatsApp number',
        numberHint: 'The WhatsApp icon on the website and in the shop opens a chat with this number. Leave it empty to hide the icon.',
        save: 'Save',
    },
};

type Props = { autoTrial: boolean; number: string; saveUrl: string; requestsUrl: string };

export default function PlatformSettings({ autoTrial, number, saveUrl, requestsUrl }: Props) {
    const { locale, status } = usePage<SharedProps>().props;
    const copy = words[locale];
    const form = useForm({ auto_trial: autoTrial, number });

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(saveUrl, { preserveScroll: true, onError: focusError });
    }

    return (
        <ShopLayout title={copy.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <form onSubmit={save} className="max-w-3xl space-y-4" noValidate>
                <Card title={copy.trial} actions={<StatusBadge tone={autoTrial ? 'success' : 'neutral'}>{autoTrial ? copy.on : copy.off}</StatusBadge>}>
                    <label htmlFor="auto_trial" className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="auto_trial" type="checkbox" role="switch" checked={form.data.auto_trial} onChange={(event) => form.setData('auto_trial', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.auto}
                    </label>
                    <ul className="mt-2 space-y-1 text-muted">
                        <li>{copy.autoOn}</li>
                        <li>{copy.autoOff}</li>
                        <li>{copy.paid}</li>
                    </ul>
                    <p className="mt-2"><Link href={requestsUrl} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline"><IconLabel icon="check">{copy.requests}</IconLabel></Link></p>
                </Card>
                <Card title={copy.support}>
                    <Field id="number" label={copy.number} hint={copy.numberHint} error={form.errors.number}>
                        <input id="number" name="number" type="tel" inputMode="numeric" autoComplete="off" maxLength={20} placeholder="01XXXXXXXXX" className={'max-w-xs ' + fieldControl} value={form.data.number}
                            {...fieldError('number', form.errors.number, 'number-hint')} onChange={(event) => form.setData('number', event.target.value)} />
                    </Field>
                </Card>
                <Button type="submit" variant="accent" disabled={form.processing}><IconLabel icon="check">{copy.save}</IconLabel></Button>
            </form>
        </ShopLayout>
    );
}
