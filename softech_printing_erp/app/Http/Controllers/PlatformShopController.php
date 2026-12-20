<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class PlatformShopController extends Controller
{
    public function index(): Response
    {
        $pending = DB::table('tenants')->where('status', 'pending')->orderBy('id')->paginate(20, [
            'slug', 'name_bn', 'name_en', 'business_type', 'created_at',
        ])->through(fn (object $shop): array => [
            'name_bn' => $shop->name_bn,
            'name_en' => $shop->name_en,
            'business_type' => $shop->business_type,
            'created_at' => $shop->created_at,
            'url' => route('admin.shops.show', $shop->slug),
        ]);

        return Inertia::render('PlatformShops', ['pending' => $pending, 'shop' => null]);
    }

    public function show(string $shop): Response
    {
        $details = DB::table('tenants')->where('tenants.slug', $shop)
            ->whereIn('tenants.status', ['pending', 'active'])
            ->leftJoin('branches', function (JoinClause $join): void {
                $join->on('branches.tenant_id', '=', 'tenants.id')->where('branches.code', 'MAIN');
            })
            ->first([
                'tenants.id', 'tenants.slug', 'tenants.name_bn', 'tenants.name_en', 'tenants.business_type',
                'tenants.status', 'tenants.verified_at', 'branches.name_bn as branch_bn', 'branches.name_en as branch_en',
            ]);
        abort_if($details === null, 404);

        $registrantEmail = DB::table('audit_logs')->join('users', 'users.id', '=', 'audit_logs.user_id')
            ->where('audit_logs.tenant_id', $details->id)->where('audit_logs.event_code', 'tenant.registered')
            ->orderBy('audit_logs.id')->value('users.email');

        return Inertia::render('PlatformShops', [
            'shop' => [
                'slug' => $details->slug,
                'name_bn' => $details->name_bn,
                'name_en' => $details->name_en,
                'business_type' => $details->business_type,
                'status' => $details->status,
                'verified_at' => $details->verified_at,
                'branch_bn' => $details->branch_bn,
                'branch_en' => $details->branch_en,
                'registrant_email' => $registrantEmail,
                'verifyUrl' => route('admin.shops.verify', $shop),
            ],
        ]);
    }

    public function verify(Request $request, string $shop): RedirectResponse
    {
        $request->validate(['reviewed' => ['accepted']]);
        $actorId = $request->user()->getKey();

        DB::transaction(function () use ($actorId, $request, $shop): void {
            $reviewer = User::query()->lockForUpdate()->findOrFail($actorId);
            abort_unless($reviewer->canReviewShops() && EnsurePlatformSecondFactor::confirmedFor($reviewer, $request->session()), 403);

            $tenant = DB::table('tenants')->where('slug', $shop)->lockForUpdate()->first(['id', 'status', 'verified_at']);
            abort_if($tenant === null, 404);

            if ($tenant->status === 'active' && $tenant->verified_at !== null) {
                return;
            }

            abort_unless($tenant->status === 'pending' && $tenant->verified_at === null, 409);

            $verifiedAt = now();
            $updated = DB::table('tenants')->where('id', $tenant->id)->where('status', 'pending')->whereNull('verified_at')
                ->update(['status' => 'active', 'verified_at' => $verifiedAt, 'updated_at' => $verifiedAt]);
            abort_unless($updated === 1, 409);

            AuditLog::append('tenant.verified', 'tenant', $tenant->id, $tenant->id, $reviewer->getKey(), [
                'previous_status' => 'pending',
                'status' => 'active',
                'verified_at' => $verifiedAt->toDateTimeString(),
            ]);
        }, 3);

        return to_route('admin.shops.show', $shop);
    }
}
