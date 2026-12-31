import { Link, router, useForm, usePage } from '@inertiajs/react';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ShopManagementLayout, { ManagementField, fieldControl, fieldError, shopName, type Names } from '../layouts/ShopManagementLayout';
import { shopCopy } from '../shop/copy';
import { colorClasses, days, settingsCopy, shopColors, type Day, type ShopColor } from '../shop/settingsCopy';
import { askConfirm } from '../layouts/confirm';
import FilePicker from '../layouts/FilePicker';
import { IconLabel } from '../layouts/ui';
import Icon from '../shop/Icon';

type Hours = Record<Day, { closed: boolean; open: string; close: string }>;
type Settings = {
    name_bn: string;
    name_en: string | null;
    business_type: string;
    phone: string | null;
    email: string | null;
    address_bn: string | null;
    address_en: string | null;
    color: ShopColor;
    show_hours: boolean;
    hours: Hours;
    cards: string[];
    day_summary: boolean;
};
type Starter = { code: string; name_bn: string; name_en: string; exists: boolean };
type Props = {
    shop: Names;
    settings: Settings;
    suggestedCards: Record<string, string[]>;
    logoUrl: string | null;
    logoSaveUrl: string;
    dataUrl: string;
    logoRemoveUrl: string;
    starter: Starter[];
    starterUrl: string;
    saveUrl: string;
    branchUrl: string;
    catalogUrl: string;
};

const allCards = ['photoStudio', 'idCopy', 'signatureResize', 'pdfTools', 'newJob', 'counter'];
const businessTypes = ['studio', 'computer_shop', 'photocopy_shop', 'printing_press'] as const;
const typeKeys = { studio: 'typeStudio', computer_shop: 'typeComputerShop', photocopy_shop: 'typePhotocopyShop', printing_press: 'typePrintingPress' } as const;
const colorKeys = { blue: 'colorBlue', green: 'colorGreen', red: 'colorRed', purple: 'colorPurple', orange: 'colorOrange', slate: 'colorSlate' } as const;
const dayKeys = { sat: 'daySat', sun: 'daySun', mon: 'dayMon', tue: 'dayTue', wed: 'dayWed', thu: 'dayThu', fri: 'dayFri' } as const;

/** The six cards in the owner's order first, then the hidden ones. */
function fullOrder(visible: string[]): string[] {
    return [...visible, ...allCards.filter((card) => !visible.includes(card))];
}

function focusFirst(errors: Record<string, string>) {
    const id = Object.keys(errors)[0]?.replace(/\./g, '-');
    (document.getElementById(id) ?? document.getElementById(id.split('-')[0]))?.focus();
}

export default function ShopSettings({ shop, settings, suggestedCards, logoUrl, logoSaveUrl, logoRemoveUrl, starter, starterUrl, saveUrl, branchUrl, catalogUrl, dataUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = settingsCopy[locale];
    const items = shopCopy[locale].items as Record<string, string>;
    const form = useForm({
        name_bn: settings.name_bn, name_en: settings.name_en ?? '', business_type: settings.business_type, phone: settings.phone ?? '', email: settings.email ?? '',
        address_bn: settings.address_bn ?? '', address_en: settings.address_en ?? '', color: settings.color, show_hours: settings.show_hours, hours: settings.hours,
        cards: settings.cards, day_summary: settings.day_summary,
    });
    const [order, setOrder] = useState<string[]>(() => fullOrder(settings.cards));
    const logoForm = useForm<{ logo: File | null }>({ logo: null });
    const logoInput = useRef<HTMLInputElement>(null);
    useDraftConfirmation(form.isDirty && !form.processing, copy.discard);
    const missing = starter.filter((row) => !row.exists).length;

    function setCards(next: string[], visible: string[]) {
        setOrder(next);
        form.setData('cards', next.filter((card) => visible.includes(card)));
    }

    function toggleCard(card: string) {
        const visible = form.data.cards.includes(card) ? form.data.cards.filter((id) => id !== card) : [...form.data.cards, card];
        setCards(order, visible);
    }

    function moveCard(card: string, step: -1 | 1) {
        const index = order.indexOf(card);
        const target = index + step;
        if (target < 0 || target >= order.length) {
            return;
        }
        const next = [...order];
        [next[index], next[target]] = [next[target], next[index]];
        setCards(next, form.data.cards);
    }

    function setHour(day: Day, field: 'closed' | 'open' | 'close', value: boolean | string) {
        form.setData('hours', { ...form.data.hours, [day]: { ...form.data.hours[day], [field]: value } });
    }

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(saveUrl, { onError: focusFirst });
    }

    function sendLogo(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        logoForm.post(logoSaveUrl, {
            forceFormData: true,
            onSuccess: () => {
                logoForm.reset();
                if (logoInput.current) {
                    logoInput.current.value = '';
                }
            },
        });
    }

    // A fieldset's legend is floated so it sits inside the box instead of cutting its top line.
    const section = 'min-w-0 space-y-3 rounded-card border border-line bg-white p-4 [&>legend]:float-left [&>legend]:w-full [&>legend+*]:clear-both';
    const timeBox = 'min-h-11 rounded-lg border border-slate-300 bg-white px-3';
    const heading = 'text-lg font-semibold text-slate-900';

    return (
        <ShopManagementLayout title={copy.title} shop={shop} wide>
            <p className="mb-4 text-slate-700">{copy.intro}</p>
            <div className="space-y-6">
                <section className={section} aria-labelledby="logo-heading">
                    <h2 id="logo-heading" className={heading}>{copy.logoTitle}</h2>
                    <p className="text-sm text-slate-700" id="logo-help">{copy.logoHelp}</p>
                    {logoUrl ? <img src={logoUrl} alt={copy.logoAlt + ' ' + shopName(shop, locale)} className="size-24 rounded-lg border border-slate-200 bg-white object-contain" />
                        : <p className="text-slate-700">{copy.logoNone}</p>}
                    <form onSubmit={sendLogo} className="space-y-2">
                        <label htmlFor="logo" className="block font-medium">{copy.logoFile}</label>
                        <FilePicker inputRef={logoInput} id="logo" names={logoForm.data.logo ? [logoForm.data.logo.name] : []} accept="image/jpeg,image/png,image/webp"
                            describedBy={'logo-help' + (logoForm.errors.logo ? ' logo-error' : '')} invalid={!!logoForm.errors.logo}
                            onChange={(event) => logoForm.setData('logo', event.target.files?.[0] ?? null)} />
                        {logoForm.errors.logo && <p id="logo-error" className="text-sm text-red-700" role="alert">{logoForm.errors.logo}</p>}
                        <button type="submit" className={primaryButton} disabled={logoForm.processing || logoForm.data.logo === null}><IconLabel icon="upload">{logoForm.processing ? copy.logoUploading : copy.logoUpload}</IconLabel></button>
                    </form>
                    {logoUrl && <button type="button" className={textLink} onClick={() => void askConfirm(copy.logoConfirmRemove, { danger: true }).then((yes) => yes && router.delete(logoRemoveUrl))}><IconLabel icon="trash">{copy.logoRemove}</IconLabel></button>}
                </section>

                <form onSubmit={save} className="space-y-6" noValidate>
                    <section className={section + ' form-columns'} aria-labelledby="profile-heading">
                        <h2 id="profile-heading" className={heading + ' col-span-full'}>{copy.profileTitle}</h2>
                        {([
                            ['name_bn', copy.nameBn, 'text', 160, true], ['name_en', copy.nameEn, 'text', 160, false], ['phone', copy.phone, 'tel', 20, false],
                            ['email', copy.email, 'email', 120, false],
                        ] as const).map(([id, label, type, max, required]) => (
                            <ManagementField key={id} id={id} label={label} error={form.errors[id]}>
                                <input id={id} name={id} type={type} className={fieldControl} required={required} maxLength={max} value={form.data[id]}
                                    {...fieldError(id, form.errors[id])} onChange={(event) => form.setData(id, event.target.value)} />
                            </ManagementField>
                        ))}
                        <ManagementField id="business_type" label={copy.type} error={form.errors.business_type}>
                            <select id="business_type" name="business_type" className={fieldControl} value={form.data.business_type}
                                {...fieldError('business_type', form.errors.business_type)} onChange={(event) => form.setData('business_type', event.target.value)}>
                                {businessTypes.map((type) => <option key={type} value={type}>{copy[typeKeys[type]]}</option>)}
                            </select>
                        </ManagementField>
                        {(['address_bn', 'address_en'] as const).map((id) => (
                            <ManagementField key={id} id={id} label={id === 'address_bn' ? copy.addressBn : copy.addressEn} error={form.errors[id]}>
                                <textarea id={id} name={id} className={fieldControl + ' py-2'} rows={2} maxLength={500} value={form.data[id]}
                                    {...fieldError(id, form.errors[id])} onChange={(event) => form.setData(id, event.target.value)} />
                            </ManagementField>
                        ))}
                    </section>

                    <fieldset className={section} id="color" tabIndex={-1}>
                        <legend className={heading}>{copy.colorTitle}</legend>
                        <p className="text-sm text-slate-700">{copy.colorHelp}</p>
                        <div className="flex flex-wrap gap-2">
                            {shopColors.map((color) => (
                                <label key={color} className={'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 ' + (form.data.color === color ? 'border-blue-700 bg-blue-50 font-semibold' : 'border-slate-300')}>
                                    <input type="radio" name="color" value={color} checked={form.data.color === color} onChange={() => form.setData('color', color)} className="size-5" />
                                    <span aria-hidden="true" className={'size-5 rounded-full ' + colorClasses[color].swatch} />
                                    {copy[colorKeys[color]]}
                                </label>
                            ))}
                        </div>
                        {form.errors.color && <p className="text-sm text-red-700" role="alert">{form.errors.color}</p>}
                    </fieldset>

                    <fieldset className={section} id="hours" tabIndex={-1}>
                        <legend className={heading}>{copy.hoursTitle}</legend>
                        <p className="text-sm text-slate-700">{copy.hoursHelp}</p>
                        <label className="flex min-h-11 items-center gap-3 font-medium">
                            <input type="checkbox" id="show_hours" name="show_hours" className="size-5" checked={form.data.show_hours} onChange={(event) => form.setData('show_hours', event.target.checked)} />
                            {copy.showHours}
                        </label>
                        {form.errors.hours && <p className="text-sm text-red-700" role="alert">{form.errors.hours}</p>}
                        {form.data.show_hours && (
                            <ul className="divide-y divide-slate-200">
                                {days.map((day) => {
                                    const row = form.data.hours[day];
                                    const errors = form.errors as Record<string, string | undefined>;
                                    const error = errors[`hours.${day}.open`] ?? errors[`hours.${day}.close`] ?? errors[`hours.${day}.closed`] ?? errors[`hours.${day}`];

                                    return (
                                        <li key={day} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                                            <span className="w-28 font-semibold">{copy[dayKeys[day]]}</span>
                                            <label className="flex min-h-11 items-center gap-2">
                                                <input type="checkbox" id={`hours-${day}-closed`} className="size-5" checked={row.closed} onChange={(event) => setHour(day, 'closed', event.target.checked)} />
                                                {copy.closed}
                                            </label>
                                            {!row.closed && (
                                                <div className="flex flex-wrap items-center gap-3">
                                                    <label className="flex items-center gap-2">
                                                        <span className="text-sm">{copy.opens}</span>
                                                        <input id={`hours-${day}-open`} type="time" className={timeBox} value={row.open} required
                                                            aria-invalid={!!error} onChange={(event) => setHour(day, 'open', event.target.value)} />
                                                    </label>
                                                    <label className="flex items-center gap-2">
                                                        <span className="text-sm">{copy.closes}</span>
                                                        <input id={`hours-${day}-close`} type="time" className={timeBox} value={row.close} required
                                                            aria-invalid={!!error} onChange={(event) => setHour(day, 'close', event.target.value)} />
                                                    </label>
                                                </div>
                                            )}
                                            {error && <p className="w-full text-sm text-red-700" role="alert">{error}</p>}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </fieldset>

                    <fieldset className={section} id="day_summary-section">
                        <legend className={heading}>{copy.dayTitle}</legend>
                        <p className="text-sm text-slate-700">{copy.dayHelp}</p>
                        <label className="flex min-h-11 items-center gap-3 font-medium">
                            <input type="checkbox" id="day_summary" name="day_summary" className="size-5" checked={form.data.day_summary} onChange={(event) => form.setData('day_summary', event.target.checked)} />
                            {copy.daySend}
                        </label>
                    </fieldset>

                    <fieldset className={section} id="cards" tabIndex={-1}>
                        <legend className={heading}>{copy.cardsTitle}</legend>
                        <p className="text-sm text-slate-700">{copy.cardsHelp}</p>
                        <ul className="divide-y divide-slate-200">
                            {order.map((card, index) => (
                                <li key={card} className="flex flex-wrap items-center justify-between gap-2 py-2">
                                    <label className="flex min-h-11 items-center gap-3 font-medium">
                                        <input type="checkbox" className="size-5" checked={form.data.cards.includes(card)} onChange={() => toggleCard(card)} />
                                        <span>{items[card]}<span className="sr-only"> · {copy.show}</span></span>
                                    </label>
                                    <span className="flex gap-1">
                                        <button type="button" className={textLink + ' justify-center rounded-lg border border-slate-300 px-3 disabled:opacity-40'} disabled={index === 0}
                                            onClick={() => moveCard(card, -1)} aria-label={copy.moveUp + ' · ' + items[card]}><Icon name="up" /></button>
                                        <button type="button" className={textLink + ' justify-center rounded-lg border border-slate-300 px-3 disabled:opacity-40'} disabled={index === order.length - 1}
                                            onClick={() => moveCard(card, 1)} aria-label={copy.moveDown + ' · ' + items[card]}><Icon name="down" /></button>
                                    </span>
                                </li>
                            ))}
                        </ul>
                        {form.errors.cards && <p className="text-sm text-red-700" role="alert">{form.errors.cards}</p>}
                        <button type="button" className={textLink} onClick={() => setCards(fullOrder(suggestedCards[form.data.business_type] ?? allCards), allCards)}><IconLabel icon="restore">{copy.resetCards}</IconLabel></button>
                    </fieldset>

                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.saving : copy.save}</IconLabel></button>
                </form>

                <section className={section} aria-labelledby="starter-heading">
                    <h2 id="starter-heading" className={heading}>{copy.starterTitle}</h2>
                    <p className="text-sm text-slate-700">{copy.starterHelp}</p>
                    <ul className="divide-y divide-slate-200">
                        {starter.map((row) => (
                            <li key={row.code} className="flex flex-wrap items-center justify-between gap-2 py-2">
                                <span className="font-medium">{locale === 'bn' ? row.name_bn : row.name_en}</span>
                                {row.exists && <span className="text-sm text-slate-700">{copy.starterHave}</span>}
                            </li>
                        ))}
                    </ul>
                    {form.isDirty && <p className="text-sm text-slate-700">{copy.starterChangeType}</p>}
                    {missing === 0 ? <p className="text-slate-700">{copy.starterAllDone}</p>
                        : <Link href={starterUrl} method="post" as="button" className={primaryButton + ' inline-flex items-center justify-center'} disabled={form.isDirty}><IconLabel icon="plus">{copy.starterAdd}</IconLabel></Link>}
                    <div><Link href={catalogUrl} className={textLink}><IconLabel icon="tag">{copy.catalog}</IconLabel></Link></div>
                </section>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-4">
                <Link href={branchUrl} className={textLink}><IconLabel icon="store">{copy.branches}</IconLabel></Link>
                <a href={dataUrl} className={textLink}><IconLabel icon="download">{copy.dataDownload}</IconLabel></a>
            </div>
        </ShopManagementLayout>
    );
}
