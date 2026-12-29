import { router, usePage } from '@inertiajs/react';
import { useEffect, useState, type FormEvent } from 'react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { Button, buttonClass, Card, Notice, StatusBadge, IconLabel } from '../layouts/ui';
import { orderCopy } from './orderCopy';

export type Agent = {
    id: number; name: string; connected: boolean; online: boolean; paused: boolean; mono: string | null; colour: string | null;
    codeUrl: string; revokeUrl: string;
};
type Code = { id: number; name: string; code: string; expiresAt: string };
export type Agents = {
    canManage: boolean; serverUrl: string; downloadUrl: string | null; guideUrl: string | null; createUrl: string; pauseUrl: string; maxAgents: number; code: Code | null; list: Agent[];
};

/** The shop PCs that print auto orders: connecting one, whether each is there, and the one button that stops them all. */
export default function AgentCard({ agents, onBusy }: { agents: Agents; onBusy: (busy: boolean) => void }) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = orderCopy[locale];
    const [name, setName] = useState(copy.agentDefault);
    const [saving, setSaving] = useState(false);
    // The server says a code once; the list is reloaded every few seconds and would take it away.
    const [code, setCode] = useState(agents.code);
    const paused = agents.list.some((agent) => agent.paused);
    const connected = agents.list.filter((agent) => agent.connected);
    const noColour = connected.length > 0 && connected.every((agent) => agent.colour === null);
    const waiting = code && agents.list.some((agent) => agent.id === code.id && !agent.connected) ? code : null;

    useEffect(() => {
        if (agents.code) setCode(agents.code);
    }, [agents.code?.code]);

    function post(url: string, data: Record<string, string | boolean> = {}) {
        onBusy(true);
        setSaving(true);
        router.post(url, data, {
            preserveScroll: true, preserveState: true,
            onFinish: () => {
                setSaving(false);
                onBusy(false);
            },
        });
    }

    const ask = (question: string, url: string) => void askConfirm(question, { danger: true }).then((yes) => yes && post(url));

    function add(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!saving) post(agents.createUrl, { name });
    }

    return (
        <Card title={copy.agentsTitle} actions={agents.list.length > 0
            && <Button variant={paused ? 'accent' : 'secondary'} disabled={saving} onClick={() => post(agents.pauseUrl, { paused: !paused })}><IconLabel icon={paused ? 'play' : 'pause'}>
                {paused ? copy.resumeAll : copy.stopAll}
            </IconLabel></Button>}>
            <div className="space-y-3" data-agents>
                {paused && <Notice tone="error">{copy.stopped}</Notice>}
                {agents.list.length === 0 && <p className="text-muted">{copy.agentsIntro}</p>}
                {(agents.downloadUrl || agents.guideUrl) && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {agents.downloadUrl && <a href={agents.downloadUrl} download="PrintAgent.exe"
                        className={'inline-flex items-center justify-center text-center ' + buttonClass('secondary')}><IconLabel icon="download">{copy.agentDownload}</IconLabel></a>}
                    {agents.guideUrl && <a href={agents.guideUrl} target="_blank" rel="noopener" className={textLink}><IconLabel icon="help">{copy.agentGuide}</IconLabel></a>}
                </div>}
                {agents.list.length > 0 && <ul className="space-y-2">
                    {agents.list.map((agent) => (
                        <li key={agent.id} data-agent={agent.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line p-3">
                            <div className="min-w-0 space-y-1">
                                <p className="flex flex-wrap items-center gap-2">
                                    <strong className="wrap-anywhere"><bdi>{agent.name}</bdi></strong>
                                    <StatusBadge tone={!agent.connected ? 'muted' : agent.online ? 'success' : 'warning'}>
                                        {!agent.connected ? copy.notConnected : agent.online ? copy.online : copy.offline}
                                    </StatusBadge>
                                </p>
                                {agent.connected && <p className="wrap-anywhere text-sm text-muted">
                                    {copy.monoPrinter}: <bdi>{agent.mono ?? copy.notChosen}</bdi> · {copy.colourPrinter}: <bdi>{agent.colour ?? copy.notChosen}</bdi>
                                </p>}
                            </div>
                            {agents.canManage && <div className="flex flex-wrap gap-2">
                                <Button variant="secondary" disabled={saving} onClick={() => agent.connected ? ask(copy.newCodeAsk, agent.codeUrl) : post(agent.codeUrl)}><IconLabel icon="rotate">{copy.newCode}</IconLabel></Button>
                                <Button variant="secondary" disabled={saving} onClick={() => ask(copy.removeAsk, agent.revokeUrl)}><IconLabel icon="trash">{copy.remove}</IconLabel></Button>
                            </div>}
                        </li>
                    ))}
                </ul>}
                {noColour && <p className="text-sm text-muted">{copy.monoShop}</p>}
                {waiting && <div role="status" className="space-y-2 rounded-card border-2 border-blue-700 bg-blue-50 p-3" data-agent-code>
                    <p className="font-bold">{copy.codeTitle} (<bdi>{waiting.name}</bdi>)</p>
                    <p>{copy.serverAddress}: <bdi dir="ltr" className="font-mono font-semibold wrap-anywhere">{agents.serverUrl}</bdi></p>
                    <p>{copy.codeWord}: <bdi dir="ltr" className="font-mono text-3xl font-bold tracking-widest">{waiting.code}</bdi></p>
                    <p className="text-sm">{copy.codeHint}</p>
                </div>}
                {errors.name && <Notice tone="error">{errors.name}</Notice>}
                {!agents.canManage ? agents.list.length === 0 && <p>{copy.agentAsk}</p>
                    : agents.list.length < agents.maxAgents && <form onSubmit={add} className="space-y-1">
                        <label htmlFor="agent-name" className="block font-semibold">{copy.agentName}</label>
                        <div className="flex flex-wrap gap-2">
                            <input id="agent-name" type="text" required maxLength={60} value={name} onChange={(event) => setName(event.currentTarget.value)}
                                className="min-h-11 rounded-control border border-field bg-white px-3" />
                            <Button type="submit" variant={agents.list.length === 0 ? 'primary' : 'secondary'} disabled={saving}><IconLabel icon="plus">{copy.agentAdd}</IconLabel></Button>
                        </div>
                    </form>}
            </div>
        </Card>
    );
}
