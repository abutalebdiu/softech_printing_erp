<?php

namespace App\Http\Controllers;

use App\BulkSms;
use App\Messaging;
use App\PlatformOptions;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The platform owner's switches: email verification, approval of new accounts, approving trials by itself, the
 * WhatsApp number for support, the reminder that a plan is about to end, and the account of the day sent to owners.
 */
class PlatformSettingsController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('PlatformSettings', [
            'autoTrial' => PlatformOptions::autoApprovesTrials(),
            'emailCheck' => PlatformOptions::requiresEmailVerification(),
            'userApproval' => PlatformOptions::requiresUserApproval(),
            'number' => PlatformOptions::whatsApp(),
            'saveUrl' => route('admin.settings.update'),
            'requestsUrl' => route('admin.requests.index'),
            'reminder' => [
                'on' => PlatformOptions::remindsEndingPlans(),
                'days' => PlatformOptions::reminderDays(),
                'sms' => PlatformOptions::remindsBySms(),
                'smsReady' => Messaging::smsReady(),
                'lastRun' => PlatformOptions::reminderLastRun(),
                'saveUrl' => route('admin.settings.reminders'),
            ],
            'summary' => [
                'on' => PlatformOptions::sendsDaySummaries(),
                'sms' => PlatformOptions::sendsDaySummarySms(),
                'lastRun' => PlatformOptions::summaryLastRun(),
                'saveUrl' => route('admin.settings.summary'),
            ],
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
            'email_check' => ['required', 'boolean'],
            'user_approval' => ['required', 'boolean'],
            'number' => ['present', 'nullable', 'string', 'regex:/\A01[3-9][0-9]{8}\z/'],
        ], ['number.regex' => __('messaging.phone_invalid')]);
        PlatformOptions::save(
            autoTrial: (bool) $data['auto_trial'],
            emailVerification: (bool) $data['email_check'],
            userApproval: (bool) $data['user_approval'],
            whatsApp: (string) $data['number'],
            actorId: (int) $request->user()->getKey(),
        );

        return to_route('admin.settings.index')->with('status', __('messaging.saved'));
    }

    public function summary(Request $request): RedirectResponse
    {
        $data = $request->validate(['on' => ['required', 'boolean'], 'sms' => ['required', 'boolean']]);
        PlatformOptions::saveSummaries((bool) $data['on'], (bool) $data['sms'], (int) $request->user()->getKey());

        return to_route('admin.settings.index')->with('status', __('messaging.saved'));
    }

    public function reminders(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'on' => ['required', 'boolean'],
            'days' => ['required', 'integer', 'min:1', 'max:14'],
            'sms' => ['required', 'boolean'],
        ]);
        PlatformOptions::saveReminders((bool) $data['on'], (int) $data['days'], (bool) $data['sms'], (int) $request->user()->getKey());

        return to_route('admin.settings.index')->with('status', __('messaging.saved'));
    }
}
