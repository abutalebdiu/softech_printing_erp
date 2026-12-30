<?php

namespace App\Http\Controllers;

use App\Http\Requests\RegisterShopRequest;
use App\Models\User;
use App\ShopApplication;
use App\ShopLifecycle;
use App\WorkspaceAccess;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ShopOnboardingController extends Controller
{
    public function create(Request $request): Response
    {
        $pendingShops = WorkspaceAccess::ownedShops($request->user())
            ->where('tenants.status', 'pending')
            ->orderByDesc('tenants.id')
            ->limit(10)
            ->get(['tenants.slug', 'tenants.name_bn', 'tenants.name_en'])
            ->map(fn (object $shop): array => [
                'name_bn' => $shop->name_bn,
                'name_en' => $shop->name_en,
                'url' => route('shops.registration.show', $shop->slug),
            ]);

        return Inertia::render('ShopRegistration', [
            'shop' => null,
            'businessTypes' => RegisterShopRequest::BUSINESS_TYPES,
            'pendingShops' => $pendingShops,
            ...ShopApplication::formProps(),
            'plan' => is_string($request->query('plan')) ? $request->query('plan') : null,
        ]);
    }

    public function store(RegisterShopRequest $request): RedirectResponse
    {
        $details = $request->validated();
        ShopApplication::checkAmount($details);
        $actorId = $request->user()->getKey();
        try {
            DB::transaction(function () use ($details, $actorId): void {
                $owner = User::query()->lockForUpdate()->findOrFail($actorId);
                abort_unless($owner->status === 'active' && $owner->hasVerifiedEmail(), 403);

                ShopApplication::open($owner, $details);
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if (DB::table('tenants')->where('slug', $details['slug'])->exists()) {
                throw ValidationException::withMessages(['slug' => __('This shop link is already in use.')]);
            }

            throw $exception;
        }
        ShopLifecycle::openWaitingTrials($request->user());

        return to_route('shops.registration.show', $details['slug']);
    }

    public function show(Request $request, string $shop): Response
    {
        $registration = WorkspaceAccess::ownedShops($request->user())
            ->where('tenants.slug', $shop)
            ->whereIn('tenants.status', ShopLifecycle::STATUSES)
            ->leftJoin('branches', function (JoinClause $join): void {
                $join->on('branches.tenant_id', '=', 'tenants.id')->where('branches.code', 'MAIN');
            })
            ->first([
                'tenants.id', 'tenants.name_bn', 'tenants.name_en', 'tenants.status',
                'branches.name_bn as branch_bn', 'branches.name_en as branch_en',
            ]);

        abort_if($registration === null, 404);
        // What was asked for matters while the shop is waiting, or once it has been turned down.
        $asked = in_array($registration->status, ['pending', 'archived'], true) ? ShopApplication::asked((int) $registration->id) : null;
        unset($registration->id);

        return Inertia::render('ShopRegistration', ['shop' => $registration, 'asked' => $asked]);
    }
}
