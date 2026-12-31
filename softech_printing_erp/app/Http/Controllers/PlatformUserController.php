<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\UserAccounts;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/** The platform owner's buttons on an account. Back to the page they were pressed on. */
class PlatformUserController extends Controller
{
    public function __invoke(Request $request, User $user, string $action): RedirectResponse
    {
        UserAccounts::apply($user, $action, $request->user());

        return back()->with('status', __('accounts.done.'.$action));
    }
}
