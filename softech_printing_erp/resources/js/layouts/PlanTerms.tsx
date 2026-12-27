import { taka } from './jobs';
export type Locale = 'bn' | 'en';
export type ModuleNames = Record<string, Record<Locale, string> & { soon?: boolean }>;
export type Terms = {
    code: string;
    name_bn: string;
    name_en: string;
    price: string;
    term_days: number;
    trial_days: number;
    branch_limit: number;
    staff_limit: number;
    storage_bytes: number;
    modules: string[];
};

export function PlanTerms({ plan, locale, moduleNames }: { plan: Terms; locale: Locale; moduleNames: ModuleNames }) {
    const bn = locale === 'bn';
    const numbers = new Intl.NumberFormat(bn ? 'bn-BD' : 'en-BD');
    const title = bn ? plan.name_bn : plan.name_en;
    const units = bn ? 'দিন' : 'days';
    const soon = bn ? 'শিগগির আসছে' : 'coming soon';

    return (
        <>
            <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
            <p className="mt-1 tabular-nums text-slate-800"><span className="font-medium">{taka(plan.price, locale)}</span> / {numbers.format(plan.term_days)} {units}</p>
            <p className="mt-2 text-sm text-slate-700">
                {bn ? 'শাখা' : 'Branches'} {numbers.format(plan.branch_limit)} · {bn ? 'কর্মী' : 'Staff'} {numbers.format(plan.staff_limit)}
                {plan.storage_bytes > 0 && ` · ${numbers.format(plan.storage_bytes / 1048576)} MB`}
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
                {plan.modules.filter((code) => moduleNames[code]).map((code) => (
                    <li className="rounded-md bg-slate-100 px-2.5 py-1 text-sm text-slate-700" key={code}>
                        {moduleNames[code][locale]}{moduleNames[code].soon && ` (${soon})`}
                    </li>
                ))}
            </ul>
        </>
    );
}

