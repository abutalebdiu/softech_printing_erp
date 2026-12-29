import AccountLayout from '../layouts/AccountLayout';
import type { IconName } from '../shop/Icon';
import { buttonClass, IconLabel } from '../layouts/ui';

type ErrorAction = { label: string; href: string; icon: IconName; primary: boolean };

/**
 * The error page for a visit made from inside the app (a link or a form). The words and buttons come from the server,
 * already in the person's language, so this page has no copy of its own. The status code of the response stays the
 * real one (403, 404 and so on); only what is drawn changes.
 */
export default function Error({ code, title, text, actions }: { code: string; title: string; text: string; actions: ErrorAction[] }) {
    return (
        <AccountLayout title={title}>
            <p><span className="inline-block rounded-md border-2 border-current px-2 text-sm font-bold text-muted">{code}</span></p>
            <p className="mt-3 text-lg">{text}</p>
            <div className="mt-6 flex flex-wrap gap-3">
                {actions.map((action) => <a key={action.href} href={action.href} className={'inline-flex items-center justify-center text-center ' + buttonClass(action.primary ? 'accent' : 'secondary')}><IconLabel icon={action.icon}>{action.label}</IconLabel></a>)}
            </div>
        </AccountLayout>
    );
}
