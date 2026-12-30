<?php

namespace App\Http\Controllers;

use App\PlatformDashboard;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class PlatformDashboardController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $user = $request->user();

        return Inertia::render('PlatformDashboard', [
            'requests' => $user->isSuperAdmin() ? PlatformDashboard::requests() : null,
            'shops' => $user->canReviewShops() ? PlatformDashboard::shops() : null,
            'support' => $user->canReviewShops() ? PlatformDashboard::support() : null,
            'events' => $user->canReviewShops() ? PlatformDashboard::recentShopEvents() : null,
            'subscriptions' => $user->canManagePlans() ? PlatformDashboard::subscriptions() : null,
            'billing' => $user->canReviewBilling() ? PlatformDashboard::billing() : null,
        ]);
    }
}
