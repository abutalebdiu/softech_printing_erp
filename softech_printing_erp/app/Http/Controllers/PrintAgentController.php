<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\PrintAgents;
use App\PrintOrders;
use App\TransferCounter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/** The staff side of the connected PCs, on the print-order page. */
class PrintAgentController extends Controller
{
    private const NAME_LENGTH = 60;

    public function store(Request $request): RedirectResponse
    {
        $workspace = $this->manager($request);
        $name = $request->input('name');
        if (is_string($name)) {
            $request->merge(['name' => TransferCounter::cleanName($name) ?: null]);
        }
        $name = $request->validate(['name' => ['required', 'string', 'max:'.self::NAME_LENGTH]], [
            'name.required' => __('orders.agent_name'),
            'name.max' => __('orders.agent_name'),
        ])['name'];

        return $this->shown($request, PrintAgents::connect($workspace, $name, $request->user()->getKey()));
    }

    public function code(Request $request, int $agent): RedirectResponse
    {
        return $this->shown($request, PrintAgents::renewCode($this->manager($request), $agent, $request->user()->getKey()));
    }

    public function revoke(Request $request, int $agent): RedirectResponse
    {
        PrintAgents::revoke($this->manager($request), $agent, $request->user()->getKey());

        return $this->back();
    }

    /** Anyone who can work with the orders can stop the PCs: paper may be running out. */
    public function pause(Request $request): RedirectResponse
    {
        $workspace = PrintOrders::workspace($request);
        $paused = $request->validate(['paused' => ['required', 'boolean']])['paused'];
        PrintAgents::pause($workspace, (bool) $paused, $request->user()->getKey());

        return $this->back();
    }

    private function manager(Request $request): object
    {
        $workspace = PrintOrders::workspace($request);
        abort_unless(TransferCounter::canManage($request->user(), $workspace->tenant_id), 403);

        return $workspace;
    }

    /**
     * The code is shown with this answer and is nowhere else: only its hash is kept.
     *
     * @param  array{id: int, branch: int, name: string, code: string, expiresAt: string}  $code
     */
    private function shown(Request $request, array $code): RedirectResponse
    {
        $request->session()->flash('print.agent_code', $code);

        return $this->back();
    }

    private function back(): RedirectResponse
    {
        return to_route('orders.index')->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }
}
