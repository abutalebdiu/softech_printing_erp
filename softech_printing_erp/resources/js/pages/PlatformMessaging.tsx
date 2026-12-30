import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import PasswordInput from '../layouts/PasswordInput';
import ShopLayout from '../layouts/ShopLayout';
import { fieldError, focusError } from '../layouts/ShopManagementLayout';
import { Button, Card, Field, fieldControl, IconLabel, Notice, StatusBadge } from '../layouts/ui';

const words = {
    bn: {
        title: 'ইমেইল ও SMS সেটিং', lead: 'পাসওয়ার্ড ভুলে গেলে ইমেইল বা SMS এখান থেকে যায়।',
        mail: 'ইমেইল (SMTP)', sms: 'SMS গেটওয়ে (Bulk SMS BD)', on: 'চালু', off: 'বন্ধ', enable: 'চালু রাখুন',
        host: 'মেইল সার্ভার (Outgoing)', port: 'SMTP পোর্ট', username: 'ইউজারনেম', password: 'পাসওয়ার্ড', from: 'প্রেরকের ইমেইল (ঐচ্ছিক)',
        fromHint: 'খালি রাখলে ইউজারনেম থেকে যাবে।', apiKey: 'গেটওয়ের API key', senderId: 'প্রেরক আইডি (Sender ID)', saved: 'সেভ করা আছে। বদলাতে চাইলে নতুনটি লিখুন।',
        save: 'সেভ করুন', testMail: 'পরীক্ষার ইমেইল পাঠান', testSms: 'পরীক্ষার SMS পাঠান', testTo: 'কোন ঠিকানায়', testNumber: 'কোন নম্বরে', send: 'পাঠান',
        sending: 'পাঠানো হচ্ছে…', saveFirst: 'আগে সেভ করুন, তারপর পরীক্ষা করুন।',
    },
    en: {
        title: 'Email and SMS', lead: 'Forgotten passwords are sent from here, by email or SMS.',
        mail: 'Email (SMTP)', sms: 'SMS (Bulk SMS BD)', on: 'On', off: 'Off', enable: 'Keep it on',
        host: 'Mail server (outgoing)', port: 'SMTP port', username: 'User name', password: 'Password', from: 'Sender address (optional)',
        fromHint: 'Left empty, mail is sent from the user name.', apiKey: 'API key', senderId: 'Sender ID', saved: 'Saved. Type a new one to change it.',
        save: 'Save', testMail: 'Send a test email', testSms: 'Send a test SMS', testTo: 'To which address', testNumber: 'To which number', send: 'Send',
        sending: 'Sending…', saveFirst: 'Save first, then test.',
    },
};

type Props = {
    mail: { enabled: boolean; host: string; port: number; username: string; from: string; hasPassword: boolean };
    sms: { enabled: boolean; sender_id: string; hasKey: boolean };
    testEmail: string;
    urls: { mail: string; sms: string; mailTest: string; smsTest: string };
};

export default function PlatformMessaging({ mail, sms, testEmail, urls }: Props) {
    const { locale, status } = usePage<SharedProps>().props;
    const copy = words[locale];

    return (
        <ShopLayout title={copy.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <p className="mb-4 text-muted">{copy.lead}</p>
            <div className="grid max-w-6xl items-start gap-4 lg:grid-cols-2">
                <MailSettings mail={mail} testEmail={testEmail} urls={urls} />
                <SmsSettings sms={sms} urls={urls} />
            </div>
        </ShopLayout>
    );
}

type Copy = (typeof words)['bn'];

function useCopy(): { locale: 'bn' | 'en'; copy: Copy } {
    const { locale } = usePage<SharedProps>().props;

    return { locale, copy: words[locale] };
}

function State({ on, copy }: { on: boolean; copy: Copy }) {
    return <StatusBadge tone={on ? 'success' : 'neutral'}>{on ? copy.on : copy.off}</StatusBadge>;
}

function Enabled({ id, checked, label, change }: { id: string; checked: boolean; label: string; change: (value: boolean) => void }) {
    return (
        <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
            <input id={id} type="checkbox" checked={checked} onChange={(event) => change(event.target.checked)} className="size-5 accent-blue-700" />
            {label}
        </label>
    );
}

function MailSettings({ mail, testEmail, urls }: Pick<Props, 'mail' | 'testEmail' | 'urls'>) {
    const { locale, copy } = useCopy();
    const form = useForm({ enabled: mail.enabled || !mail.hasPassword, host: mail.host, port: String(mail.port), username: mail.username, password: '', from: mail.from });

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(urls.mail, { preserveScroll: true, onSuccess: () => form.setData('password', ''), onError: focusError });
    }

    const box = (name: 'host' | 'port' | 'username' | 'from', label: string, type = 'text', placeholder = '', hint?: string) => (
        <Field id={name} label={label} hint={hint} error={form.errors[name]}>
            <input id={name} name={name} type={type} placeholder={placeholder} autoComplete="off" required={name !== 'from'} className={fieldControl} value={form.data[name]}
                {...fieldError(name, form.errors[name], hint ? name + '-hint' : undefined)} onChange={(event) => form.setData(name, event.target.value)} />
        </Field>
    );

    return (
        <Card title={copy.mail} actions={<State on={mail.enabled} copy={copy} />}>
            <form onSubmit={save} className="space-y-4" noValidate>
                <Enabled id="mail-enabled" checked={form.data.enabled} label={copy.enable} change={(enabled) => form.setData('enabled', enabled)} />
                <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    {box('host', copy.host, 'text', 'mail.example.com')}
                    {box('port', copy.port, 'text', '465')}
                </div>
                {box('username', copy.username, 'text', 'no-reply@example.com')}
                <Field id="password" label={copy.password} hint={mail.hasPassword ? copy.saved : undefined} error={form.errors.password}>
                    <PasswordInput id="password" name="password" locale={locale} autoComplete="new-password" required={!mail.hasPassword} className={fieldControl} value={form.data.password}
                        {...fieldError('password', form.errors.password, mail.hasPassword ? 'password-hint' : undefined)} onChange={(event) => form.setData('password', event.target.value)} />
                </Field>
                {box('from', copy.from, 'email', '', copy.fromHint)}
                <Button type="submit" variant="accent" disabled={form.processing}><IconLabel icon="check">{copy.save}</IconLabel></Button>
            </form>
            <TestSend id="mail-to" title={copy.testMail} label={copy.testTo} type="email" first={testEmail} url={urls.mailTest} ready={mail.enabled} />
        </Card>
    );
}

function SmsSettings({ sms, urls }: Pick<Props, 'sms' | 'urls'>) {
    const { locale, copy } = useCopy();
    const form = useForm({ enabled: sms.enabled || !sms.hasKey, api_key: '', sender_id: sms.sender_id });

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(urls.sms, { preserveScroll: true, onSuccess: () => form.setData('api_key', ''), onError: focusError });
    }

    return (
        <Card title={copy.sms} actions={<State on={sms.enabled} copy={copy} />}>
            <form onSubmit={save} className="space-y-4" noValidate>
                <Enabled id="sms-enabled" checked={form.data.enabled} label={copy.enable} change={(enabled) => form.setData('enabled', enabled)} />
                <Field id="api_key" label={copy.apiKey} hint={sms.hasKey ? copy.saved : undefined} error={form.errors.api_key}>
                    <PasswordInput id="api_key" name="api_key" locale={locale} autoComplete="off" required={!sms.hasKey} className={fieldControl} value={form.data.api_key}
                        {...fieldError('api_key', form.errors.api_key, sms.hasKey ? 'api_key-hint' : undefined)} onChange={(event) => form.setData('api_key', event.target.value)} />
                </Field>
                <Field id="sender_id" label={copy.senderId} error={form.errors.sender_id}>
                    <input id="sender_id" name="sender_id" autoComplete="off" required className={fieldControl} value={form.data.sender_id}
                        {...fieldError('sender_id', form.errors.sender_id)} onChange={(event) => form.setData('sender_id', event.target.value)} />
                </Field>
                <Button type="submit" variant="accent" disabled={form.processing}><IconLabel icon="check">{copy.save}</IconLabel></Button>
            </form>
            <TestSend id="sms-to" title={copy.testSms} label={copy.testNumber} type="tel" first="" url={urls.smsTest} ready={sms.enabled} />
        </Card>
    );
}

/** Sends one message with what is saved, so a wrong setting shows here and not to someone who forgot a password. */
function TestSend({ id, title, label, type, first, url, ready }: { id: string; title: string; label: string; type: 'email' | 'tel'; first: string; url: string; ready: boolean }) {
    const { copy } = useCopy();
    const form = useForm({ to: first });

    function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(url, { preserveScroll: true });
    }

    return (
        <form onSubmit={send} className="mt-5 space-y-2 border-t-2 border-dashed border-line pt-4" noValidate>
            <h3 className="font-bold">{title}</h3>
            <Field id={id} label={label} error={form.errors.to}>
                <input id={id} type={type} inputMode={type === 'tel' ? 'numeric' : undefined} className={fieldControl} value={form.data.to}
                    {...fieldError(id, form.errors.to)} onChange={(event) => form.setData('to', event.target.value)} />
            </Field>
            {!ready && <p className="text-sm text-muted">{copy.saveFirst}</p>}
            <Button type="submit" variant="primary" disabled={!ready || form.processing}><IconLabel icon="send">{form.processing ? copy.sending : copy.send}</IconLabel></Button>
        </form>
    );
}
