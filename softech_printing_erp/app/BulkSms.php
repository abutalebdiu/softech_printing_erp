<?php

namespace App;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/** Sends SMS through Bulk SMS BD (bulksmsbd.net), with the key and sender ID saved on screen. */
final class BulkSms
{
    public const SENT = 202;

    private const URL = 'https://bulksmsbd.net/api/smsapi';

    /** A Bangladeshi mobile number as 01XXXXXXXXX, from the ways people type it; null when it is not one. */
    public static function mobile(string $typed): ?string
    {
        $number = (string) preg_replace('/\A\+?88(?=01)/', '', str_replace([' ', '-'], '', Money::normalizeInput($typed)));

        return preg_match('/\A01[3-9][0-9]{8}\z/', $number) === 1 ? $number : null;
    }

    /**
     * Every SMS goes through here, so every one is in the record (App\MessageLog).
     *
     * @param  string  $mobile  as {@see self::mobile()} gives it
     * @param  string  $kind  what the message is for, as the record names it
     * @return int the gateway's response code: {@see self::SENT} when it took the message, 0 when it gave no answer
     */
    public static function send(string $mobile, string $message, string $kind, ?int $userId = null, ?int $tenantId = null): int
    {
        $code = self::post($mobile, $message);
        MessageLog::record(MessageLog::SMS, $kind, $mobile, $userId, $tenantId, $code === self::SENT ? null : 'sms:'.$code);

        return $code;
    }

    private static function post(string $mobile, string $message): int
    {
        $sms = Messaging::sms();

        try {
            // Posted, so that the key is not part of an address that ends up in a log.
            $response = Http::asForm()->timeout(15)->post(self::URL, [
                'api_key' => $sms['api_key'], 'senderid' => $sms['sender_id'], 'type' => 'text',
                'number' => '88'.$mobile, 'message' => $message,
            ]);
        } catch (ConnectionException $exception) {
            report($exception);

            return 0;
        }
        $code = $response->json('response_code') ?? trim($response->body());

        return is_numeric($code) ? (int) $code : 0;
    }
}
