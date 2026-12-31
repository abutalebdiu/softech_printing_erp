<?php

namespace App\Models;

use App\MessageLog;
use App\PlatformOptions;
use Database\Factories\UserFactory;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Contracts\Translation\HasLocalePreference;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Spatie\Permission\Traits\HasRoles;

#[Fillable(['name', 'email', 'password', 'phone', 'district_id', 'upazila_id', 'address'])]
#[Hidden(['password', 'remember_token', 'two_factor_secret', 'two_factor_last_used_step'])]
class User extends Authenticatable implements HasLocalePreference, MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, HasRoles, Notifiable;

    protected $attributes = [
        'locale' => 'bn',
        'status' => 'pending',
        'platform_shop_reviewer' => false,
        'platform_plan_manager' => false,
        'platform_billing_reviewer' => false,
        'platform_super_admin' => false,
        'awaiting_approval' => false,
    ];

    public function canSignIn(): bool
    {
        return in_array($this->status, ['pending', 'active'], true);
    }

    public function preferredLocale(): string
    {
        return $this->locale === 'en' ? 'en' : 'bn';
    }

    /** The platform's own owner. Nothing on the platform side is closed to them, not even their own shop. */
    public function isSuperAdmin(): bool
    {
        return $this->platform_super_admin && $this->status === 'active' && $this->hasVerifiedEmail();
    }

    public function canReviewShops(): bool
    {
        return ($this->platform_shop_reviewer || $this->platform_super_admin) && $this->status === 'active' && $this->hasVerifiedEmail();
    }

    public function canManagePlans(): bool
    {
        return ($this->platform_plan_manager || $this->platform_super_admin) && $this->status === 'active' && $this->hasVerifiedEmail();
    }

    /** Whether this account was given any platform work, whatever state it is in. */
    public function isPlatformStaff(): bool
    {
        return $this->platform_super_admin || $this->platform_shop_reviewer || $this->platform_plan_manager || $this->platform_billing_reviewer;
    }

    public function canAccessPlatform(): bool
    {
        return $this->canReviewShops() || $this->canManagePlans() || $this->canReviewBilling();
    }

    public function canReviewBilling(): bool
    {
        return ($this->platform_billing_reviewer || $this->platform_super_admin) && $this->status === 'active' && $this->hasVerifiedEmail();
    }

    public function platformHomeRoute(): string
    {
        return match (true) {
            $this->canReviewShops() => 'admin.shops.index',
            $this->canManagePlans() => 'admin.plans.index',
            default => 'admin.billing.index',
        };
    }

    public function platformReviewCredential(): ?string
    {
        $ciphertext = $this->getRawOriginal('two_factor_secret');

        return $this->two_factor_confirmed_at !== null && is_string($ciphertext)
            ? hash('sha256', $ciphertext.'|'.(int) $this->platform_shop_reviewer.'|'.(int) $this->platform_plan_manager.'|'.(int) $this->platform_billing_reviewer.'|'.(int) $this->platform_super_admin)
            : null;
    }

    /** Registered while the platform owner asks for approval, and not let in yet. Off again, nobody is held. */
    public function isAwaitingApproval(): bool
    {
        return $this->awaiting_approval && PlatformOptions::requiresUserApproval();
    }

    public function sendEmailVerificationNotification(): void
    {
        MessageLog::mail('verify', $this->email, (int) $this->getKey(), null, fn () => $this->notify(new VerifyEmail));
    }

    /** @param  string  $token */
    public function sendPasswordResetNotification($token): void
    {
        MessageLog::mail('password_reset', $this->email, (int) $this->getKey(), null, fn () => $this->notify(new ResetPassword($token)));
    }

    public function markEmailAsVerified(): bool
    {
        $attributes = [
            'email_verified_at' => $this->freshTimestamp(),
            'status' => 'active',
        ];

        $verified = $this->newQuery()
            ->whereKey($this->getKey())
            ->where('email', $this->getEmailForVerification())
            ->where('status', 'pending')
            ->whereNull('email_verified_at')
            ->update($attributes) === 1;

        if ($verified) {
            $this->forceFill($attributes)->syncOriginalAttributes(array_keys($attributes));
        }

        return $verified;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'phone_verified_at' => 'datetime',
            'password' => 'hashed',
            'platform_shop_reviewer' => 'boolean',
            'platform_plan_manager' => 'boolean',
            'platform_billing_reviewer' => 'boolean',
            'platform_super_admin' => 'boolean',
            'awaiting_approval' => 'boolean',
            'two_factor_secret' => 'encrypted',
            'two_factor_confirmed_at' => 'datetime',
            'two_factor_last_used_step' => 'integer',
        ];
    }
}
