<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Tells a person that a shop has added them as staff, with the link where they choose the password of the account
 * made for them. Sent in the account's language.
 */
class StaffInvitation extends Notification
{
    public function __construct(private string $shopBn, private ?string $shopEn, private string $token) {}

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(User $notifiable): MailMessage
    {
        $shop = app()->getLocale() === 'en' ? $this->shopEn ?? $this->shopBn : $this->shopBn;

        return (new MailMessage)
            ->subject(__('shop_management.mail.subject', ['shop' => $shop]))
            ->line(__('shop_management.mail.added', ['shop' => $shop]))
            ->action(__('shop_management.mail.action'), route('password.reset', ['token' => $this->token, 'email' => $notifiable->email]))
            ->line(__('shop_management.mail.expires', ['count' => config('auth.passwords.users.expire')]))
            ->line(__('shop_management.mail.after'));
    }
}
