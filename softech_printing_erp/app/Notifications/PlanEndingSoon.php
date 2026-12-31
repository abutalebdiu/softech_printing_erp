<?php

namespace App\Notifications;

use App\Models\User;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Tells a shop's owner that its plan is about to end, with the way to renew it. Sent in the account's language. */
class PlanEndingSoon extends Notification
{
    public function __construct(private string $shopBn, private ?string $shopEn, private string $day) {}

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(User $notifiable): MailMessage
    {
        $shop = app()->getLocale() === 'en' ? $this->shopEn ?? $this->shopBn : $this->shopBn;

        return (new MailMessage)
            ->subject(__('reminders.subject', ['shop' => $shop, 'date' => $this->day]))
            ->line(__('reminders.ends', ['shop' => $shop, 'date' => $this->day]))
            ->line(__('reminders.after'))
            ->action(__('reminders.action'), route('subscription.show'));
    }
}
