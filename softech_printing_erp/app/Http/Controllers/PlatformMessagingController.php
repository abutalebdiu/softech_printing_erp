<?php

namespace App\Http\Controllers;

use App\BulkSms;
use App\MessageLog;
use App\Messaging;
use App\Money;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/** The platform owner's page for the mail server and the SMS gateway. Saved secrets are never sent back to it. */
class PlatformMessagingController extends Controller
{
    public function index(Request $request): Response
    {
        $mail = Messaging::mail();
        $sms = Messaging::sms();

        return Inertia::render('PlatformMessaging', [
            'mail' => [...Arr::except($mail, 'password'), 'hasPassword' => $mail['password'] !== ''],
            'sms' => [...Arr::except($sms, 'api_key'), 'hasKey' => $sms['api_key'] !== ''],
            'testEmail' => $request->user()->email,
            'urls' => [
                'mail' => route('admin.messaging.mail'), 'sms' => route('admin.messaging.sms'),
                'mailTest' => route('admin.messaging.mail-test'), 'smsTest' => route('admin.messaging.sms-test'),
            ],
        ]);
    }

    public function mail(Request $request): RedirectResponse
    {
        if (is_string($request->input('port'))) {
            $request->merge(['port' => Money::normalizeInput($request->input('port'))]);
        }
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            'host' => ['required', 'string', 'max:191'],
            'port' => ['required', 'integer', 'between:1,65535'],
            'username' => ['required', 'string', 'max:191'],
            'password' => [Messaging::mail()['password'] === '' ? 'required' : 'nullable', 'string', 'max:191'],
            'from' => ['nullable', 'string', 'email', 'max:191'],
        ], [], __('messaging.fields'));
        // Mail is sent from the user name unless another address is given, so one of the two has to be an address.
        if (($data['from'] ?? null) === null && filter_var($data['username'], FILTER_VALIDATE_EMAIL) === false) {
            throw ValidationException::withMessages(['from' => __('messaging.from_needed')]);
        }

        Messaging::save('mail', [...$data, 'enabled' => (bool) $data['enabled'], 'from' => $data['from'] ?? ''], (int) $request->user()->getKey());

        return to_route('admin.messaging.index')->with('status', __('messaging.saved'));
    }

    public function sms(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            'api_key' => [Messaging::sms()['api_key'] === '' ? 'required' : 'nullable', 'string', 'max:191'],
            'sender_id' => ['required', 'string', 'max:32'],
        ], [], __('messaging.fields'));

        Messaging::save('sms', [...$data, 'enabled' => (bool) $data['enabled']], (int) $request->user()->getKey());

        return to_route('admin.messaging.index')->with('status', __('messaging.saved'));
    }

    public function testMail(Request $request): RedirectResponse
    {
        $to = $request->validate(['to' => ['required', 'string', 'email', 'max:191']], [], __('messaging.fields'))['to'];
        if (! Messaging::mail()['enabled']) {
            throw ValidationException::withMessages(['to' => __('messaging.not_on')]);
        }

        Messaging::applyMail();
        Mail::purge('smtp');
        try {
            MessageLog::mail('test', $to, null, null, fn () => Mail::mailer('smtp')
                ->raw(__('messaging.test_mail'), fn ($message) => $message->to($to)->subject(__('messaging.test_subject'))));
        } catch (Throwable $exception) {
            // The owner is shown what the mail server said.
            throw ValidationException::withMessages(['to' => __('messaging.mail_failed', ['reason' => Str::limit($exception->getMessage(), 300)])]);
        }

        return to_route('admin.messaging.index')->with('status', __('messaging.mail_sent'));
    }

    public function testSms(Request $request): RedirectResponse
    {
        $mobile = BulkSms::mobile($request->validate(['to' => ['required', 'string', 'max:20']], [], __('messaging.fields'))['to']);
        if ($mobile === null) {
            throw ValidationException::withMessages(['to' => __('messaging.phone_invalid')]);
        }
        if (! Messaging::smsReady()) {
            throw ValidationException::withMessages(['to' => __('messaging.not_on')]);
        }

        $code = BulkSms::send($mobile, __('messaging.test_sms', [], 'bn'), 'test');
        if ($code !== BulkSms::SENT) {
            $reason = trans('messaging.sms_codes')[$code] ?? __('messaging.sms_code', ['code' => $code]);
            throw ValidationException::withMessages(['to' => __('messaging.sms_failed', ['reason' => $reason])]);
        }

        return to_route('admin.messaging.index')->with('status', __('messaging.sms_sent'));
    }
}
