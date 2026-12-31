import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import PasswordInput from '../layouts/PasswordInput';
import type { Instructions } from '../layouts/PaymentInstructions';
import PlaceSelect from '../layouts/PlaceSelect';
import type { District } from '../layouts/places';
import {
    applicationCopy, emptyPayment, emptyShop, FormSection, PaymentFields, PlanChoice, ShopFields, startingPlan,
    type ApplicationData, type BusinessType, type Offer,
} from '../layouts/ShopApplicationFields';
import { buttonClass, chipLink, Field, fieldControl, Notice, IconLabel } from '../layouts/ui';

const copy = {
    bn: {
        login: 'লগইন করুন', register: 'রেজিস্ট্রেশন করুন', verify: 'ইমেইল যাচাই করুন',
        loginLead: 'নিজের দোকানের কাজের পাতায় ঢুকুন।', registerLead: 'এক পাতাতেই অ্যাকাউন্ট, দোকান ও প্যাকেজ।',
        district: 'জেলা', upazila: 'থানা/উপজেলা', address: 'ঠিকানা', choose: 'লিখে খুঁজুন বা বেছে নিন', chooseDistrict: 'আগে জেলা বেছে নিন', noPlace: 'এই নামে কিছু পাওয়া যায়নি',
        name: 'আপনার নাম', email: 'ইমেইল', password: 'পাসওয়ার্ড', confirm: 'পাসওয়ার্ড আবার লিখুন',
        logout: 'লগআউট', resend: 'আবার ইমেইল পাঠান', sent: 'যাচাইয়ের লিংক আবার পাঠানো হয়েছে।',
        verifyHelp: 'আপনার ইনবক্সে পাঠানো লিংকে চাপ দিন। তারপর দোকানের কাজের পাতায় যেতে পারবেন।',
        sentTo: 'লিংক পাঠানো হয়েছে এই ঠিকানায়:', wrongEmail: 'ঠিকানা ভুল লিখেছেন?', newEmail: 'সঠিক ইমেইল', yourPassword: 'আপনার পাসওয়ার্ড', changeEmail: 'ঠিকানা বদলে আবার পাঠান',
        forgot: 'পাসওয়ার্ড ভুলে গেছেন?', forgotHelp: 'আপনার ইমেইল লিখুন। সেই ঠিকানায় একটি লিংক যাবে, তাতে চেপে নতুন পাসওয়ার্ড দিন।',
        sendLink: 'লিংক পাঠান', linkSent: 'এই ইমেইল দিয়ে অ্যাকাউন্ট থাকলে একটি লিংক পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন। লিংকটি এক ঘণ্টা কাজ করবে।',
        reset: 'নতুন পাসওয়ার্ড দিন', newPassword: 'নতুন পাসওয়ার্ড', hint: 'কমপক্ষে ৬টি সংখ্যা বা অক্ষর।', change: 'পাসওয়ার্ড বদলান',
        phone: 'মোবাইল নম্বর', phoneHint: 'পাসওয়ার্ড ভুলে গেলে এই নম্বরে SMS যাবে।', where: 'কোথায় পাঠাব', byEmail: 'ইমেইলে', bySms: 'মোবাইলে SMS',
        smsHelp: 'অ্যাকাউন্টের মোবাইল নম্বর লিখুন। সেই নম্বরে ৬ সংখ্যার একটি কোড যাবে।', sendCode: 'কোড পাঠান',
        codeHelp: 'এই নম্বরে অ্যাকাউন্ট থাকলে একটি কোড পাঠানো হয়েছে। কোডটি ১০ মিনিট চলবে:', code: 'SMS-এর কোড', resendCode: 'আবার কোড পাঠান',
        changed: 'পাসওয়ার্ড বদলানো হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।', askNew: 'নতুন লিংক চান',
        you: 'আপনার তথ্য', home: 'প্রথম পাতা', afterNote: 'জমা দেওয়ার পর ইমেইল যাচাই করুন। প্ল্যাটফর্ম দল দেখে অনুমোদন দিলে দোকান চালু হবে।', autoNote: 'জমা দেওয়ার পর ইমেইল যাচাই করুন। যাচাই করলেই দোকান চালু হয়ে যাবে।',
        openNote: 'প্ল্যাটফর্ম দল দেখে অনুমোদন দিলে দোকান চালু হবে।', autoOpenNote: 'জমা দিলেই দোকান চালু হয়ে যাবে।',
        waiting: 'অনুমোদনের অপেক্ষায়', waitingHelp: 'আপনার অ্যাকাউন্ট খোলা হয়েছে। প্ল্যাটফর্ম দল দেখে অনুমোদন দিলে ভেতরে ঢুকতে পারবেন।', checkAgain: 'আবার দেখুন',
    },
    en: {
        login: 'Sign in', register: 'Sign up', verify: 'Verify your email',
        loginLead: 'Open your shop workspace.', registerLead: 'Account, shop and package on one page.',
        district: 'District', upazila: 'Thana/Upazila', address: 'Address', choose: 'Type to search or choose', chooseDistrict: 'Choose a district first', noPlace: 'Nothing found by that name',
        name: 'Your name', email: 'Email', password: 'Password', confirm: 'Confirm password',
        logout: 'Sign out', resend: 'Resend email', sent: 'A new verification link was sent.',
        verifyHelp: 'Open the link we sent to your inbox to continue to the shop workspace.',
        sentTo: 'The link was sent to:', wrongEmail: 'Typed the wrong address?', newEmail: 'Correct email address', yourPassword: 'Your password', changeEmail: 'Change it and send again',
        forgot: 'Forgot your password?', forgotHelp: 'Enter your email. We will send a link to that address where you can choose a new password.',
        sendLink: 'Send link', linkSent: 'If an account uses this email, we sent it a link. Check your inbox and spam folder. The link works for one hour.',
        reset: 'Choose a new password', newPassword: 'New password', hint: 'At least 6 digits or characters.', change: 'Change password',
        phone: 'Mobile number', phoneHint: 'A forgotten password can be sent to this number by SMS.', where: 'Send it by', byEmail: 'Email', bySms: 'SMS',
        smsHelp: 'Enter the mobile number on your account. A six digit code is sent to it.', sendCode: 'Send code',
        codeHelp: 'If an account uses this number, a code was sent to it. It works for 10 minutes:', code: 'Code from the SMS', resendCode: 'Send the code again',
        changed: 'Your password was changed. Sign in with the new password.', askNew: 'Ask for a new link',
        you: 'About you', home: 'Home', afterNote: 'After you send this, verify your email. The shop opens once the platform team approves it.', autoNote: 'After you send this, verify your email. The shop opens as soon as you do.',
        openNote: 'The shop opens once the platform team approves it.', autoOpenNote: 'The shop opens as soon as you send this.',
        waiting: 'Waiting for approval', waitingHelp: 'Your account was made. You can get in once the platform team approves it.', checkAgain: 'Check again',
    },
};

const inputClass = 'block ' + fieldControl;
const linkClass = 'inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4';
// The one main action of each of these pages.
const mainButton = buttonClass('accent');
const pair = 'grid items-start gap-4 sm:grid-cols-2';

type Mode = 'login' | 'register' | 'verify' | 'waiting' | 'forgot' | 'reset' | 'code';
type FormData = ApplicationData & {
    name: string; email: string; phone: string; code: string; password: string; password_confirmation: string; district_id: number | ''; upazila_id: number | ''; address: string;
};

type Props = {
    mode: Mode; token?: string; email?: string; verifyEmail?: string; changeEmailUrl?: string; locations?: District[];
    businessTypes?: BusinessType[]; offers?: Offer[]; instructions?: Instructions | null; plan?: string | null;
    sms?: boolean; phone?: string; smsUrl?: string; codeUrl?: string; autoTrial?: boolean; emailCheck?: boolean;
};

export default function Account({ mode, token = '', email = '', verifyEmail = '', changeEmailUrl = '', locations = [], businessTypes = [], offers = [], instructions = null, plan = null, sms = false, phone = '', smsUrl = '', codeUrl = '', autoTrial = false, emailCheck = true }: Props) {
    const { locale, links, status, errors: pageErrors } = usePage<SharedProps>().props;
    const [bySms, setBySms] = useState(false);
    const labels = copy[locale];
    const form = useForm<FormData>({
        ...emptyShop, ...emptyPayment, plan_code: startingPlan(offers, plan),
        name: '', email, phone, code: '', password: '', password_confirmation: '', district_id: '', upazila_id: '', address: '',
    });
    const registration = mode === 'register';
    const choosing = registration || mode === 'reset' || mode === 'code';
    const texting = mode === 'forgot' && sms && bySms;
    const areas = locations.find((district) => district.id === form.data.district_id)?.areas ?? [];
    const chosen = offers.find((offer) => offer.code === form.data.plan_code);
    const total = chosen?.kind === 'paid' ? chosen.price : '';
    const paying = registration && chosen?.kind === 'paid';
    const errors = form.errors as Partial<Record<string, string>>;

    function change(values: Partial<FormData>) {
        form.setData((data) => ({ ...data, ...values }));
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const target = texting ? smsUrl : { login: links.login, register: links.register, forgot: links.forgot, reset: links.reset, code: codeUrl }[mode as Exclude<Mode, 'verify' | 'waiting'>];
        form.transform((data) => {
            if (mode === 'login') return { email: data.email, password: data.password };
            if (mode === 'forgot') return texting ? { phone: data.phone } : { email: data.email };
            if (mode === 'code') return { code: data.code, password: data.password, password_confirmation: data.password_confirmation };
            if (mode === 'reset') return { token, email: data.email, password: data.password, password_confirmation: data.password_confirmation };
            return { ...data, expected_amount: total };
        });
        // A refused registration keeps what was typed; only the passwords are asked for again.
        form.post(target, { preserveScroll: 'errors', onError: () => form.reset('password', 'password_confirmation') });
    }

    if (mode === 'verify') {
        return (
            <AccountLayout title={labels.verify}>
                <p>{labels.verifyHelp}</p>
                <p className="mt-3">{labels.sentTo} <bdi className="wrap-anywhere font-bold">{verifyEmail}</bdi></p>
                {status === 'verification-sent' && <Notice tone="success" className="mt-3">{labels.sent}</Notice>}
                <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link href={links.resend} method="post" as="button" className={mainButton + ' inline-flex items-center justify-center'}><IconLabel icon="send">{labels.resend}</IconLabel></Link>
                    <Link href={links.logout} method="post" as="button" className={linkClass}><IconLabel icon="logout">{labels.logout}</IconLabel></Link>
                </div>
                <ChangeEmail url={changeEmailUrl} labels={labels} locale={locale} />
            </AccountLayout>
        );
    }

    if (mode === 'waiting') {
        return (
            <AccountLayout title={labels.waiting}>
                <p>{labels.waitingHelp}</p>
                <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Link href={links.dashboard} className={mainButton + ' inline-flex items-center justify-center'}><IconLabel icon="rotate">{labels.checkAgain}</IconLabel></Link>
                    <Link href={links.logout} method="post" as="button" className={linkClass}><IconLabel icon="logout">{labels.logout}</IconLabel></Link>
                </div>
            </AccountLayout>
        );
    }

    const title = { login: labels.login, register: labels.register, forgot: labels.forgot, reset: labels.reset, code: labels.reset }[mode];
    const submitLabel = { login: labels.login, register: labels.register, forgot: texting ? labels.sendCode : labels.sendLink, reset: labels.change, code: labels.change }[mode];
    const phoneField = (
        <Field id="phone" label={labels.phone} hint={registration ? labels.phoneHint : undefined} error={errors.phone}>
            <input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" required maxLength={20} placeholder="01XXXXXXXXX" value={form.data.phone} onChange={(event) => form.setData('phone', event.target.value)} className={inputClass} aria-invalid={!!errors.phone} aria-describedby={[registration ? 'phone-hint' : null, errors.phone ? 'phone-error' : null].filter(Boolean).join(' ') || undefined} />
        </Field>
    );
    const lead = mode === 'login' ? labels.loginLead : registration ? labels.registerLead : undefined;

    const emailField = (
        <Field id="email" label={labels.email} error={mode === 'reset' ? undefined : form.errors.email}>
            <input id="email" name="email" type="email" autoComplete="email" required readOnly={mode === 'reset'} maxLength={registration ? 191 : 255} value={form.data.email} onChange={(event) => form.setData('email', event.target.value)} className={inputClass} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email && mode !== 'reset' ? 'email-error' : undefined} />
        </Field>
    );
    const passwordField = mode !== 'forgot' && (
        <Field id="password" label={mode === 'reset' || mode === 'code' ? labels.newPassword : labels.password} hint={choosing ? labels.hint : undefined} error={form.errors.password}>
            <PasswordInput id="password" name="password" locale={locale} autoComplete={choosing ? 'new-password' : 'current-password'} minLength={choosing ? 6 : undefined} maxLength={choosing ? 72 : undefined} required value={form.data.password} onChange={(event) => form.setData('password', event.target.value)} className={inputClass} aria-invalid={!!form.errors.password} aria-describedby={[choosing ? 'password-hint' : null, form.errors.password ? 'password-error' : null].filter(Boolean).join(' ') || undefined} />
        </Field>
    );
    const confirmField = choosing && (
        <Field id="password_confirmation" label={labels.confirm}>
            <PasswordInput id="password_confirmation" name="password_confirmation" locale={locale} autoComplete="new-password" required value={form.data.password_confirmation} onChange={(event) => form.setData('password_confirmation', event.target.value)} className={inputClass} />
        </Field>
    );

    return (
        <AccountLayout title={title} lead={lead} size={registration ? 'medium' : 'small'}>
            {mode === 'login' && status === 'password-reset' && <Notice tone="success" spaced>{labels.changed}</Notice>}
            {mode === 'forgot' && sms && (
                <div role="group" aria-label={labels.where} className="mb-4 flex flex-wrap gap-2">
                    {[false, true].map((choice) => (
                        <button key={String(choice)} type="button" className={chipLink} aria-current={bySms === choice ? 'true' : undefined} onClick={() => { setBySms(choice); form.clearErrors(); }}>
                            {choice ? labels.bySms : labels.byEmail}
                        </button>
                    ))}
                </div>
            )}
            {mode === 'forgot' && <p className="mb-4">{texting ? labels.smsHelp : labels.forgotHelp}</p>}
            {mode === 'code' && <p className="mb-4">{labels.codeHelp} <bdi className="font-bold">{phone}</bdi></p>}
            {mode === 'code' && pageErrors?.phone && <Notice tone="error" spaced>{pageErrors.phone}</Notice>}
            {mode === 'forgot' && status === 'reset-link-sent' && <Notice tone="success" spaced>{labels.linkSent}</Notice>}
            {mode === 'reset' && form.errors.email && (
                <Notice tone="error" spaced>
                    {form.errors.email} <Link href={links.forgot} className="inline-flex min-h-11 items-center font-bold underline"><IconLabel icon="send">{labels.askNew}</IconLabel></Link>
                </Notice>
            )}
            <form onSubmit={submit} className="space-y-5">
                {(mode === 'login' || mode === 'reset') && <>{emailField}{passwordField}{confirmField}</>}
                {mode === 'forgot' && (texting ? phoneField : emailField)}
                {mode === 'code' && (
                    <>
                        <Field id="code" label={labels.code} error={errors.code}>
                            <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={form.data.code} onChange={(event) => form.setData('code', event.target.value)} className={inputClass} aria-invalid={!!errors.code} aria-describedby={errors.code ? 'code-error' : undefined} />
                        </Field>
                        {passwordField}
                        {confirmField}
                    </>
                )}
                {registration && (
                    <>
                        <FormSection title={labels.you}>
                            <div className={pair}>
                                <Field id="name" label={labels.name} error={form.errors.name}>
                                    <input id="name" name="name" autoComplete="name" required maxLength={120} value={form.data.name} onChange={(event) => form.setData('name', event.target.value)} className={inputClass} aria-invalid={!!form.errors.name} aria-describedby={form.errors.name ? 'name-error' : undefined} />
                                </Field>
                                {phoneField}
                                <div className="sm:col-span-2">{emailField}</div>
                                {passwordField}
                                {confirmField}
                                <Field id="district_id" label={labels.district} error={form.errors.district_id}>
                                    <PlaceSelect id="district_id" places={locations} value={form.data.district_id} locale={locale} required placeholder={labels.choose} empty={labels.noPlace} error={form.errors.district_id}
                                        onChange={(district_id) => change({ district_id, upazila_id: '' })} />
                                </Field>
                                <Field id="upazila_id" label={labels.upazila} error={form.errors.upazila_id}>
                                    <PlaceSelect key={form.data.district_id} id="upazila_id" places={areas} value={form.data.upazila_id} locale={locale} required disabled={areas.length === 0} placeholder={areas.length === 0 ? labels.chooseDistrict : labels.choose} empty={labels.noPlace} error={form.errors.upazila_id}
                                        onChange={(upazila_id) => form.setData('upazila_id', upazila_id)} />
                                </Field>
                            </div>
                            <Field id="address" label={labels.address} error={form.errors.address}>
                                <textarea id="address" name="address" autoComplete="street-address" required maxLength={500} rows={2} value={form.data.address} onChange={(event) => form.setData('address', event.target.value)} className={inputClass} aria-invalid={!!form.errors.address} aria-describedby={form.errors.address ? 'address-error' : undefined} />
                            </Field>
                        </FormSection>
                    </>
                )}
                {registration && (
                    <>
                        <FormSection title={applicationCopy[locale].shop}>
                            <ShopFields locale={locale} data={form.data} errors={errors} types={businessTypes} change={change} />
                        </FormSection>
                        {offers.length > 0 && (
                            <FormSection title={applicationCopy[locale].plan}>
                                <PlanChoice locale={locale} offers={offers} chosen={form.data.plan_code} error={errors.plan_code} change={(plan_code) => change({ plan_code })} />
                            </FormSection>
                        )}
                        {paying && (
                            <FormSection title={applicationCopy[locale].payment}>
                                <PaymentFields locale={locale} data={form.data} errors={errors} total={total} instructions={instructions} change={change} />
                            </FormSection>
                        )}
                        <p className="rounded-control bg-carbon p-3 text-sm">{autoTrial && chosen?.kind === 'trial'
                            ? (emailCheck ? labels.autoNote : labels.autoOpenNote)
                            : (emailCheck ? labels.afterNote : labels.openNote)}</p>
                    </>
                )}
                <button type="submit" className={`${mainButton} w-full`} disabled={form.processing}><IconLabel icon={registration ? 'userPlus' : mode === 'login' ? 'login' : mode === 'forgot' ? 'send' : 'lock'}>{submitLabel}</IconLabel></button>
            </form>
            {mode === 'code' && (
                <Link href={smsUrl} method="post" data={{ phone }} as="button" preserveScroll className={linkClass}><IconLabel icon="send">{labels.resendCode}</IconLabel></Link>
            )}
            <div className="mt-4 flex flex-wrap gap-x-6">
                {mode === 'login' && <Link href={links.forgot} className={linkClass}><IconLabel icon="help">{labels.forgot}</IconLabel></Link>}
                <Link href={mode === 'login' ? links.register : links.login} className={linkClass}><IconLabel icon={mode === 'login' ? 'userPlus' : 'login'}>
                    {mode === 'login' ? labels.register : labels.login}
                </IconLabel></Link>
            </div>
        </AccountLayout>
    );
}

/** For an address typed wrongly at registration: the link can never arrive there, so it can be put right here. */
function ChangeEmail({ url, labels, locale }: { url: string; labels: (typeof copy)['bn']; locale: 'bn' | 'en' }) {
    const form = useForm({ email: '', password: '' });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(url, { preserveScroll: true, onSuccess: () => form.reset(), onError: () => form.reset('password') });
    }

    return (
        <details className="mt-6 rounded-control border-2 border-dashed border-line px-3 py-1">
            <summary className="min-h-11 cursor-pointer py-2 font-bold text-blue-700"><IconLabel icon="pen">{labels.wrongEmail}</IconLabel></summary>
            <form onSubmit={submit} className="mt-2 space-y-4 pb-3">
                <Field id="new-email" label={labels.newEmail} error={form.errors.email}>
                    <input id="new-email" type="email" autoComplete="email" required maxLength={191} value={form.data.email} className={inputClass}
                        onChange={(event) => form.setData('email', event.target.value)} aria-invalid={!!form.errors.email} aria-describedby={form.errors.email ? 'new-email-error' : undefined} />
                </Field>
                <Field id="current-password" label={labels.yourPassword} error={form.errors.password}>
                    <PasswordInput id="current-password" locale={locale} autoComplete="current-password" required maxLength={72} value={form.data.password} className={inputClass}
                        onChange={(event) => form.setData('password', event.target.value)} aria-invalid={!!form.errors.password} aria-describedby={form.errors.password ? 'current-password-error' : undefined} />
                </Field>
                <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{labels.changeEmail}</IconLabel></button>
            </form>
        </details>
    );
}
