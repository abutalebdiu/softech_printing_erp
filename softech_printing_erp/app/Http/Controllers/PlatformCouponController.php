<?php

namespace App\Http\Controllers;

use App\Coupons;
use App\Http\Requests\SaveCouponRequest;
use App\ListQuery;
use App\Money;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The platform team's coupons. Only plan managers reach it, after the second factor. */
class PlatformCouponController extends Controller
{
    public function index(Request $request): Response
    {
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['added' => 'desc', 'code' => 'asc'], 'added');
        $listing = ListQuery::contains(Coupons::platform(), $term, ['code']);
        if ($order['sort'] === 'code') {
            $listing->orderBy('code', $order['dir']);
        }
        $coupons = $listing->orderBy('id', $order['dir'])->paginate(20)->appends(ListQuery::carried($request, $term, $order));
        $uses = Coupons::useCounts($coupons->getCollection()->pluck('id')->all());
        $now = now()->toDateTimeString();

        return Inertia::render('PlatformCoupons', [
            'query' => ['q' => $term, ...$order],
            'coupons' => $coupons->through(fn (object $coupon): array => [
                'id' => $coupon->id, 'code' => $coupon->code, 'type' => $coupon->discount_type, 'value' => Money::decimal((string) $coupon->value),
                'max_uses' => $coupon->max_uses, 'pending' => $uses[$coupon->id]['pending'], 'paid' => $uses[$coupon->id]['paid'],
                'starts_on' => Coupons::day($coupon->starts_at), 'ends_on' => Coupons::day($coupon->ends_at),
                'state' => match (true) {
                    ! $coupon->active => 'off',
                    $coupon->starts_at > $now => 'scheduled',
                    $coupon->ends_at < $now => 'expired',
                    $coupon->max_uses !== null && $uses[$coupon->id]['pending'] + $uses[$coupon->id]['paid'] >= $coupon->max_uses => 'used_up',
                    default => 'on',
                },
                'editUrl' => route('admin.coupons.edit', $coupon->id),
            ]),
            'createUrl' => route('admin.coupons.create'),
            'remaining' => max(0, Coupons::LIMIT - Coupons::platform()->count()),
        ]);
    }

    public function form(Request $request): Response
    {
        $id = $request->route('coupon');
        $coupon = $id === null ? null : Coupons::platform()->where('id', $id)->first();
        abort_if($id !== null && $coupon === null, 404);
        $uses = $coupon === null ? null : Coupons::useCounts([$coupon->id])[$coupon->id];

        return Inertia::render('PlatformCouponForm', [
            'coupon' => $coupon === null ? null : [
                'code' => $coupon->code, 'type' => $coupon->discount_type, 'value' => Money::decimal((string) $coupon->value), 'max_uses' => $coupon->max_uses,
                'starts_on' => Coupons::day($coupon->starts_at), 'ends_on' => Coupons::day($coupon->ends_at), 'active' => (bool) $coupon->active,
                'pending' => $uses['pending'], 'paid' => $uses['paid'],
            ],
            'today' => Coupons::today(),
            'saveUrl' => $coupon === null ? route('admin.coupons.store') : route('admin.coupons.update', $coupon->id),
            'indexUrl' => route('admin.coupons.index'),
        ]);
    }

    public function save(SaveCouponRequest $request): RedirectResponse
    {
        $id = $request->route('coupon');
        $id = Coupons::save($request, $id === null ? null : (int) $id, $request->validated());

        return to_route('admin.coupons.edit', $id)->with('status', __('coupons.saved'));
    }
}
