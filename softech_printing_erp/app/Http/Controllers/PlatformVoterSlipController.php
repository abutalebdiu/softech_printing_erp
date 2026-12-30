<?php

namespace App\Http\Controllers;

use App\Http\Requests\RecordVoterSlipAuthorizationRequest;
use App\ListQuery;
use App\ShopLifecycle;
use App\VoterSlips;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** A platform reviewer switches the voter slip work on or off for one shop (FR-09-01, 09-15). */
class PlatformVoterSlipController extends Controller
{
    /**
     * Every shop that can be authorized, or every shop that ever was, with where each one stands and how many slips
     * it has printed. Like the rest of the platform side, it holds no voter data.
     */
    public function index(Request $request): Response
    {
        $filters = $request->validate(['view' => ['sometimes', 'string', Rule::in(['all', 'authorized'])]]);
        $view = $filters['view'] ?? 'all';
        $search = ListQuery::term($request);
        $order = ListQuery::sort($request, ['name' => 'asc', 'registered' => 'desc'], 'name');

        $shops = DB::table('tenants')
            ->when($view === 'all', fn (Builder $query) => $query->where('status', 'active'))
            ->when($view === 'authorized', fn (Builder $query) => $query->whereExists(fn (Builder $record) => $record->from('audit_logs')
                ->whereColumn('audit_logs.tenant_id', 'tenants.id')->where('subject_type', VoterSlips::AUTHORIZATION)->where('event_code', VoterSlips::RECORDED)));
        ListQuery::contains($shops, $search, ['name_bn', 'name_en', 'slug']);

        $page = $shops->orderBy($order['sort'] === 'name' ? 'name_bn' : 'id', $order['dir'])->orderBy('id', $order['dir'])
            ->paginate(20, ['id', 'slug', 'name_bn', 'name_en', 'status'])->withQueryString();
        $ids = $page->getCollection()->pluck('id')->all();
        $authorizations = VoterSlips::authorizations($ids);
        $printed = DB::table('usage_logs')->whereIn('tenant_id', $ids)->where('metric', VoterSlips::METRIC)
            ->groupBy('tenant_id')->selectRaw('tenant_id, SUM(units) AS units')->pluck('units', 'tenant_id');

        return Inertia::render('PlatformVoterSlips', [
            'shops' => $page->through(fn (object $shop): array => [
                'name_bn' => $shop->name_bn,
                'name_en' => $shop->name_en,
                'status' => $shop->status,
                'state' => $authorizations[$shop->id]['state'] ?? null,
                'valid_to' => $authorizations[$shop->id]['valid_to'] ?? null,
                'printed' => (int) ($printed[$shop->id] ?? 0),
                'url' => route('admin.voter-slips.show', $shop->slug),
            ]),
            'view' => $view,
            'query' => ['q' => $search, ...$order],
        ]);
    }

    public function show(Request $request, string $shop): Response
    {
        $tenant = DB::table('tenants')->where('slug', $shop)->first(['id', 'slug', 'name_bn', 'name_en', 'status']);
        abort_if($tenant === null, 404);

        return Inertia::render('PlatformVoterSlip', [
            'shop' => ['slug' => $tenant->slug, 'name_bn' => $tenant->name_bn, 'name_en' => $tenant->name_en, 'status' => $tenant->status],
            'authorization' => VoterSlips::authorization($tenant->id),
            'insider' => ShopLifecycle::isInsider($request->user(), $tenant->id),
            'history' => VoterSlips::history($tenant->id),
            'batches' => VoterSlips::batches($tenant->id),
            'printed' => (int) DB::table('usage_logs')->where('tenant_id', $tenant->id)->where('metric', VoterSlips::METRIC)->sum('units'),
            'today' => VoterSlips::today(),
            'limits' => ['default' => VoterSlips::DEFAULT_DAYS, 'max' => VoterSlips::RETENTION_LIMIT],
            'recordUrl' => route('admin.voter-slips.record', $tenant->slug),
            'revokeUrl' => route('admin.voter-slips.revoke', $tenant->slug),
            'backUrl' => route('admin.shops.show', $tenant->slug),
        ]);
    }

    public function record(RecordVoterSlipAuthorizationRequest $request, string $shop): RedirectResponse
    {
        VoterSlips::record($request, $shop, $request->integer('days'));

        return to_route('admin.voter-slips.show', $shop);
    }

    public function revoke(Request $request, string $shop): RedirectResponse
    {
        abort_unless($request->user()->canReviewShops(), 403);
        $data = $request->validate(['reason' => ['required', 'string', 'min:5', 'max:500']], ['reason.*' => __('shop_lifecycle.reason')]);
        VoterSlips::revoke($request, $shop, $data['reason']);

        return to_route('admin.voter-slips.show', $shop);
    }
}
