<?php

namespace App\Notifications;

use App\Models\User;
use App\Money;
use App\PublicSite;
use Carbon\CarbonImmutable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** A shop's day in figures, for its owner, in the account's language. */
class DaySummaryReady extends Notification
{
    /** @param array{totals: array<string, mixed>, branches: list<array<string, mixed>>} $figures as DaySummary::figures() gives them */
    public function __construct(private string $shopBn, private ?string $shopEn, private string $date, private array $figures) {}

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(User $notifiable): MailMessage
    {
        $locale = app()->getLocale();
        $shop = $locale === 'en' ? $this->shopEn ?? $this->shopBn : $this->shopBn;
        $day = PublicSite::digits(CarbonImmutable::parse($this->date)->format('d-m-Y'), $locale);
        $totals = $this->figures['totals'];
        $taka = fn (string $amount): string => Money::taka($amount, $locale);

        $mail = (new MailMessage)->subject(__('day_summary.subject', ['shop' => $shop, 'date' => $day]))
            ->line(__('day_summary.heading', ['shop' => $shop, 'date' => $day]))
            ->line(__('day_summary.sales', ['amount' => $taka($totals['sales']), 'bills' => PublicSite::digits((string) $totals['bills'], $locale)]))
            ->line(__('day_summary.received', ['amount' => $taka($totals['received'])]))
            ->line(__('day_summary.due', ['amount' => $taka($totals['due'])]))
            ->line(__('day_summary.expenses', ['amount' => $taka($totals['expenses'])]))
            ->line(__('day_summary.owed', ['amount' => $taka($totals['owed'])]));
        if (count($this->figures['branches']) > 1) {
            foreach ($this->figures['branches'] as $branch) {
                $mail->line(__('day_summary.branch', [
                    'branch' => $locale === 'en' ? $branch['name_en'] ?? $branch['name_bn'] : $branch['name_bn'],
                    'sales' => $taka($branch['sales']), 'received' => $taka($branch['received']), 'due' => $taka($branch['due']),
                ]));
            }
        }

        return $mail->action(__('day_summary.action'), route('reports.day', ['date' => $this->date]))->line(__('day_summary.stop'));
    }
}
