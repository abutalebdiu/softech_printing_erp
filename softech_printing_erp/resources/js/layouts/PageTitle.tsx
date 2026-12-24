import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import Icon, { type IconName } from '../shop/Icon';
import { activeSectionIcon, resolveMenu } from '../shop/menu';
import type { SharedProps } from './chrome';

/**
 * The heading of a shop page. Every shop page draws it the same way: the icon of the menu section the page belongs to,
 * then the title. The icon is only a picture (the title carries the meaning), so it is hidden from screen readers.
 */
export default function PageTitle({ children, className = '', icon: given }: { children: ReactNode; className?: string; /** Overrides the icon taken from the shop menu (the platform screens have no shop menu). */ icon?: IconName }) {
    const { props: { shopMenu }, url } = usePage<SharedProps>();
    const icon = given ?? (shopMenu ? activeSectionIcon(resolveMenu(shopMenu.urls), url) : null);

    return (
        <h1 className={'flex items-center gap-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl ' + className}>
            {icon && <Icon name={icon} className="size-7 shrink-0 text-blue-800 sm:size-8" />}
            <span className="min-w-0 break-words">{children}</span>
        </h1>
    );
}
