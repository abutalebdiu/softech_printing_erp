<?php

namespace App\Http\Controllers;

use App\BulkSms;
use App\PlatformOptions;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The platform owner's switches: approving trials by itself, and the WhatsApp number for support. */
class PlatformSettingsController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('PlatformSettings', [
            'autoTrial' => PlatformOptions::autoApprovesTrials(),
            'number' => PlatformOptions::whatsApp(),
            'saveUrl' => route('admin.settings.update'),
            'requestsUrl' => route('admin.requests.index'),
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        // A number typed with +88, spaces or Bangla digits is the same number.
        if (is_string($request->input('number'))) {
            $request->merge(['number' => BulkSms::mobile($request->input('number')) ?? $request->input('number')]);
        }
        $data = $request->validate([
            'auto_trial' => ['required', 'boolean'],
            'number' => ['present', 'nullable', 'string', 'regex:/\A01[3-9][0-9]{8}\z/'],
        ], ['number.regex' => __('messaging.phone_invalid')]);
        PlatformOptions::save((bool) $data['auto_trial'], (string) $data['number'], (int) $request->user()->getKey());

        return to_route('admin.settings.index')->with('status', __('messaging.saved'));
    }
}
