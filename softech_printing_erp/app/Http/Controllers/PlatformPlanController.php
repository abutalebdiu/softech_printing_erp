<?php

namespace App\Http\Controllers;

use App\AuditLog;
use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Http\Requests\PublishPlanRequest;
use App\Models\User;
use App\Money;
use App\PlanCatalog;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class PlatformPlanController extends Controller
{
    public function index(): Response
    {
        $plans = DB::table('plans')->orderByDesc('id')->paginate(15);
        $modules = PlanCatalog::modulesForPlans($plans->getCollection()->pluck('id')->all());

        return Inertia::render('PlatformPlans', [
            'plans' => $plans->through(fn (object $plan): array => [
                ...PlanCatalog::terms($plan, $modules->get($plan->id, collect())),
                'status' => $plan->status,
                'retireUrl' => route('admin.plans.retire', $plan->code),
            ]),
            'moduleNames' => PlanCatalog::MODULES,
            'publishUrl' => route('admin.plans.store'),
        ]);
    }

    public function store(PublishPlanRequest $request): RedirectResponse
    {
        $details = $request->validated();

        try {
            DB::transaction(function () use ($request, $details): void {
                $actor = $this->authorizedManager($request);
                $timestamp = now();
                $planId = DB::table('plans')->insertGetId([
                    'code' => $details['code'],
                    'name_bn' => $details['name_bn'],
                    'name_en' => $details['name_en'],
                    'price' => Money::decimal($details['price']),
                    'term_days' => $details['term_days'],
                    'trial_days' => $details['trial_days'],
                    'branch_limit' => $details['branch_limit'],
                    'staff_limit' => $details['staff_limit'],
                    'storage_bytes' => $details['storage_mb'] * 1048576,
                    'status' => 'active',
                    'created_at' => $timestamp,
                    'updated_at' => $timestamp,
                ]);

                DB::table('plan_modules')->insert(array_map(fn (string $module): array => [
                    'plan_id' => $planId,
                    'module_code' => $module,
                    'created_at' => $timestamp,
                    'updated_at' => $timestamp,
                ], $details['modules']));

                AuditLog::append('plan.published', 'plan', $planId, null, $actor->getKey(), [
                    'code' => $details['code'],
                    'modules' => $details['modules'],
                ]);
            }, 3);
        } catch (UniqueConstraintViolationException $exception) {
            if (DB::table('plans')->where('code', $details['code'])->exists()) {
                throw ValidationException::withMessages(['code' => __('This plan code is already in use.')]);
            }

            throw $exception;
        }

        return to_route('admin.plans.index');
    }

    public function retire(Request $request, string $plan): RedirectResponse
    {
        DB::transaction(function () use ($request, $plan): void {
            $actor = $this->authorizedManager($request);
            $current = DB::table('plans')->where('code', $plan)->lockForUpdate()->firstOrFail();
            if ($current->status === 'retired') {
                return;
            }

            abort_unless($current->status === 'active', 409);
            DB::table('plans')->where('id', $current->id)->update(['status' => 'retired', 'updated_at' => now()]);
            AuditLog::append('plan.retired', 'plan', $current->id, null, $actor->getKey(), ['code' => $current->code]);
        }, 3);

        return to_route('admin.plans.index');
    }

    private function authorizedManager(Request $request): User
    {
        $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
        abort_unless($actor->canManagePlans() && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);

        return $actor;
    }
}
