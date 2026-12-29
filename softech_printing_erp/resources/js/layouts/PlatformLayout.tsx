import { usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import AccountLayout, { type SharedProps } from './AccountLayout';
import ShopLayout from './ShopLayout';

/**
 * The frame of every platform screen: the same menu as everywhere else, with the platform's pages in a section of their
 * own. The two-step check comes before anything of the platform is shown, so it has no menu and is a plain card.
 */
export default function PlatformLayout({ title, children, ...frame }: { title: string; children: ReactNode; back?: string; backLabel?: string; actions?: ReactNode }) {
    const { shopMenu } = usePage<SharedProps>().props;
    const Frame = shopMenu ? ShopLayout : AccountLayout;

    return <Frame title={title} {...frame}>{children}</Frame>;
}
