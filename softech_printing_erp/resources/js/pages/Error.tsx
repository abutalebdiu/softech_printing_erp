import AccountLayout from '../layouts/AccountLayout';

type ErrorAction = { label: string; href: string; primary: boolean };

const base = 'inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const primary = base + ' border-blue-700 bg-blue-700 text-white hover:bg-blue-800';
const secondary = base + ' border-blue-700 bg-white text-blue-800 hover:bg-blue-50';

/**
 * The error page for a visit made from inside the app (a link or a form). The words and buttons come from the server,
 * already in the person's language, so this page has no copy of its own. The status code of the response stays the
 * real one (403, 404 and so on); only what is drawn changes.
 */
export default function Error({ code, title, text, actions }: { code: string; title: string; text: string; actions: ErrorAction[] }) {
    return (
        <AccountLayout title={title}>
            <p className="text-sm text-slate-600">{code}</p>
            <p className="mt-2 text-slate-800">{text}</p>
            <div className="mt-6 flex flex-wrap gap-3">
                {actions.map((action) => <a key={action.href} href={action.href} className={action.primary ? primary : secondary}>{action.label}</a>)}
            </div>
        </AccountLayout>
    );
}
