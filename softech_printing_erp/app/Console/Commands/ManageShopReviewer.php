<?php

namespace App\Console\Commands;

use App\AuditLog;
use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use PragmaRX\Google2FA\Google2FA;

#[Signature('platform:shop-review {action : grant, rotate, or revoke} {email : The existing reviewer account email}')]
#[Description('Manage shop review access and authenticator enrollment from a trusted console')]
class ManageShopReviewer extends Command
{
    protected const CAPABILITY = 'platform_shop_reviewer';

    protected const AUDIT_SCOPE = 'platform.shop_review';

    public function handle(Google2FA $authenticator): int
    {
        $action = $this->argument('action');
        $email = trim($this->argument('email'));

        if (! in_array($action, ['grant', 'rotate', 'revoke'], true)) {
            $this->error('Choose grant, rotate, or revoke.');

            return self::INVALID;
        }

        $result = DB::transaction(function () use ($action, $authenticator, $email): ?array {
            $user = User::query()->where('email', $email)->lockForUpdate()->first();

            if ($user === null) {
                $this->error('No account was found for that email.');

                return null;
            }

            $requiresExistingAccess = $action !== 'grant';
            if ($requiresExistingAccess !== $user->{static::CAPABILITY}) {
                $this->error($action === 'grant' ? 'This account already has this access.' : 'This account does not have this access.');

                return null;
            }

            if ($action !== 'revoke' && ($user->status !== 'active' || ! $user->hasVerifiedEmail())) {
                $this->error('Platform access requires an active account with verified email.');

                return null;
            }

            $enabled = $action !== 'revoke';
            $user->forceFill([static::CAPABILITY => $enabled]);
            $hasPlatformAccess = $user->platform_shop_reviewer || $user->platform_plan_manager || $user->platform_billing_reviewer || $user->platform_super_admin;
            $secret = null;
            if ($hasPlatformAccess && ($action === 'rotate' || $user->two_factor_secret === null)) {
                $secret = $authenticator->generateSecretKey();
            }
            if ($secret !== null || ! $hasPlatformAccess) {
                $user->forceFill([
                    'two_factor_secret' => $secret,
                    'two_factor_confirmed_at' => null,
                    'two_factor_last_used_step' => null,
                ]);
            }
            $user->save();

            $suffix = match ($action) {
                'grant' => 'granted',
                'rotate' => 'rotated',
                'revoke' => 'revoked',
            };
            AuditLog::append(static::AUDIT_SCOPE.'.'.$suffix, 'user', $user->getKey(), null, null, ['enabled' => $enabled]);

            return ['secret' => $secret];
        }, 3);

        if ($result === null) {
            return self::FAILURE;
        }

        if ($result['secret'] !== null) {
            $this->info('Add this setup key in your authenticator as a time-based account (6 digits, 30 seconds).');
            $this->line($result['secret']);
        } else {
            $this->info($action === 'revoke' ? 'Platform capability revoked.' : 'Platform capability granted with the current authenticator.');
        }

        return self::SUCCESS;
    }
}
