<?php

namespace App\Http\Controllers;

use App\FileTransfers;
use App\JobTracking;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** The page a customer opens from the link the shop gave them. Read only, and no account is needed. */
class JobTrackingController extends Controller
{
    public function show(Request $request, string $token): Response
    {
        // Asked for in the address, so that the choice works without a form, a script or a saved setting.
        $locale = $request->query('lang');
        if ($locale === 'bn' || $locale === 'en') {
            app()->setLocale($locale);
        }
        $job = JobTracking::view($token);

        return response()->view('site.track', ['job' => $job, 'locale' => app()->getLocale()], $job === null ? 404 : 200)
            ->withHeaders(FileTransfers::PRIVATE_HEADERS);
    }
}
