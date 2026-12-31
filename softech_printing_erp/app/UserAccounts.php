<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * What the platform owner may do to an account (admin/customers): let it in, take its email address as verified, send
 * the verification mail again, stop or restart it, and delete one that has no shop. Each is written to the audit history.
 */
final class UserAccounts
{
    public const ACTIONS = ['approve', 'verify-email', 'resend-verification', 'suspend', 'reactivate', 'delete'];

    /** @param  value-of<self::ACTIONS>  $action */
    public static function apply(User $user, string $action, User $actor): void
    {
        match ($action) {
            'approve' => self::approve($user, (int) $actor->getKey()),
            'verify-email' => self::verifyEmail($user, (int) $actor->getKey()),
            'resend-verification' => self::resendVerification($user, (int) $actor->getKey()),
            'suspend' => self::suspend($user, $actor),
            'reactivate' => self::reactivate($user, (int) $actor->getKey()),
            'delete' => self::delete($user, $actor),
        };
    }

    /** Lets a new account in. Also happens when a shop of theirs is approved. */
    public static function approve(User $user, int $actorId): void
    {
        DB::transaction(function () use ($user, $actorId): void {
            $changed = User::query()->whereKey($user->getKey())->where('awaiting_approval', true)->update(['awaiting_approval' => false]);
            if ($changed === 1) {
                self::audit('approved', $user, $actorId);
            }
        });
        $user->refresh();
        ShopLifecycle::openWaitingTrials($user);
    }

    private static function verifyEmail(User $user, int $actorId): void
    {
        if ($user->hasVerifiedEmail()) {
            return;
        }
        DB::transaction(function () use ($user, $actorId): void {
            // A stopped account keeps its state; a waiting one becomes active, as with its own link.
            if (! $user->markEmailAsVerified()) {
                $user->forceFill(['email_verified_at' => now()])->save();
            }
            self::audit('email_verified', $user, $actorId);
        });
        ShopLifecycle::openWaitingTrials($user);
    }

    private static function resendVerification(User $user, int $actorId): void
    {
        if ($user->hasVerifiedEmail() || ! $user->canSignIn()) {
            self::refuse('resend_verified');
        }
        try {
            $user->sendEmailVerificationNotification();
        } catch (Throwable $exception) {
            report($exception);
            self::refuse('resend_failed', $exception->getMessage());
        }
        if (MessageLog::mailGoesNowhere()) {
            self::refuse('resend_failed', __('messaging.mail_off'));
        }
        self::audit('verification_resent', $user, $actorId);
    }

    /** The platform's owner cannot be stopped, so that the platform is never left without one. */
    private static function suspend(User $user, User $actor): void
    {
        if ($user->is($actor) || $user->platform_super_admin) {
            self::refuse('cannot_suspend');
        }
        if ($user->status === 'suspended') {
            return;
        }
        DB::transaction(function () use ($user, $actor): void {
            // A new remember token, so that a "keep me signed in" cookie no longer works.
            $user->forceFill(['status' => 'suspended', 'remember_token' => null])->save();
            // Signed out wherever they are.
            if (config('session.driver') === 'database') {
                DB::table((string) config('session.table', 'sessions'))->where('user_id', $user->getKey())->delete();
            }
            self::audit('suspended', $user, (int) $actor->getKey());
        });
    }

    private static function reactivate(User $user, int $actorId): void
    {
        if ($user->status !== 'suspended') {
            return;
        }
        DB::transaction(function () use ($user, $actorId): void {
            $user->forceFill(['status' => $user->hasVerifiedEmail() ? 'active' : 'pending'])->save();
            self::audit('reactivated', $user, $actorId);
        });
        ShopLifecycle::openWaitingTrials($user);
    }

    /**
     * Removes accounts for good, with what points only at them. The rows of their shop must be gone already, or the
     * database refuses.
     *
     * @param  Collection<int, User>  $users
     */
    public static function erase(Collection $users): void
    {
        if ($users->isEmpty()) {
            return;
        }
        $ids = $users->modelKeys();
        // The history stays, without saying who.
        DB::table('audit_logs')->whereIn('user_id', $ids)->update(['user_id' => null]);
        DB::table('message_logs')->whereIn('user_id', $ids)->delete();
        DB::table((string) config('auth.passwords.users.table'))->whereIn('email', $users->pluck('email'))->delete();
        if (config('session.driver') === 'database') {
            DB::table((string) config('session.table', 'sessions'))->whereIn('user_id', $ids)->delete();
        }
        User::query()->whereKey($ids)->delete();
    }

    /** Only an account without a shop: a shop and its people are deleted together (App\ShopDeletion). */
    private static function delete(User $user, User $actor): void
    {
        if ($user->is($actor) || $user->isPlatformStaff()) {
            self::refuse('cannot_delete');
        }
        DB::transaction(function () use ($user, $actor): void {
            $account = User::query()->lockForUpdate()->findOrFail($user->getKey());
            if (DB::table('memberships')->where('user_id', $account->getKey())->exists()) {
                self::refuse('has_shop');
            }
            // Someone who once answered for the platform is named on those messages.
            if (DB::table('ticket_messages')->where('author_user_id', $account->getKey())->exists()
                || DB::table('support_tickets')->where('assigned_user_id', $account->getKey())->exists()) {
                self::refuse('cannot_delete');
            }
            self::erase(new Collection([$account]));
            AuditLog::append('user.deleted', 'user', (int) $account->getKey(), null, (int) $actor->getKey(), ['email' => $account->email]);
        });
    }

    private static function audit(string $event, User $user, int $actorId): void
    {
        AuditLog::append('user.'.$event, 'user', (int) $user->getKey(), null, $actorId, ['status' => $user->status]);
    }

    private static function refuse(string $key, string $reason = ''): never
    {
        throw ValidationException::withMessages(['account' => __('accounts.'.$key, ['reason' => $reason])]);
    }
}
