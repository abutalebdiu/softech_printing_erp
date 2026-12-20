<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Requests\RegisterShopRequest;
use App\Models\User;
use App\ShopLifecycle;
use App\TenantRoles;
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
        ]);
    }

    public function store(RegisterShopRequest $request): RedirectResponse
    {
        $details = $request->validated();
        $actorId = $request->user()->getKey();
        try {
            DB::transaction(function () use ($details, $actorId): void {
                $owner = User::query()->lockForUpdate()->findOrFail($actorId);
                abort_unless($owner->status === 'active' && $owner->hasVerifiedEmail(), 403);

                $timestamp = now();
                $tenantId = DB::table('tenants')->insertGetId([
                    'slug' => $details['slug'],
                    'name_bn' => $details['name_bn'],
                    'name_en' => $details['name_en'] ?? null,
                    'business_type' => $details['business_type'],
                    'status' => 'pending',
                    'created_at' => $timestamp,
                    'updated_at' => $timestamp,
                ]);
                $branchId = DB::table('branches')->insertGetId([
                    'tenant_id' => $tenantId,
                    'code' => 'MAIN',
                    'name_bn' => $details['branch_name_bn'],
                    'name_en' => $details['branch_name_en'] ?? null,
                    'created_at' => $timestamp,
                    'updated_at' => $timestamp,
                ]);
                $membershipId = DB::table('memberships')->insertGetId([
                    'tenant_id' => $tenantId,
                    'user_id' => $owner->getKey(),
                    'branch_id' => null,
                    'all_branches' => true,
                    'status' => 'active',
                    'created_at' => $timestamp,
                    'updated_at' => $timestamp,
                ]);

                TenantRoles::assign($owner, $tenantId, TenantRoles::OWNER);

                AuditLog::append('tenant.registered', 'tenant', $tenantId, $tenantId, $owner->getKey(), [
                    'status' => 'pending',
                    'branch_id' => $branchId,
                    'membership_id' => $membershipId,
                    'role' => TenantRoles::OWNER,
                ]);
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if (DB::table('tenants')->where('slug', $details['slug'])->exists()) {
                throw ValidationException::withMessages(['slug' => __('This shop link is already in use.')]);
            }

            throw $exception;
        }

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
                'tenants.name_bn', 'tenants.name_en', 'tenants.status',
                'branches.name_bn as branch_bn', 'branches.name_en as branch_en',
            ]);

        abort_if($registration === null, 404);

        return Inertia::render('ShopRegistration', ['shop' => $registration]);
    }
}
