<?php

use App\Http\Controllers\AgentApiController;
use App\Http\Middleware\AuthenticatePrintAgent;
use Illuminate\Support\Facades\Route;

/*
 * The shop PC's print program. No session, no cookie and so no CSRF token: a PC is known by its own token.
 * Registered in bootstrap/app.php under /agent with the route names agent.*.
 */

Route::post('/pair', [AgentApiController::class, 'pair'])->middleware('throttle:10,1,agent-pair:')->name('pair');

Route::middleware([AuthenticatePrintAgent::class, 'throttle:print-agent'])->where(['job' => '[1-9][0-9]{0,17}'])->group(function (): void {
    Route::post('/poll', [AgentApiController::class, 'poll'])->name('poll');
    Route::post('/ping', [AgentApiController::class, 'ping'])->name('ping');
    Route::get('/jobs/{job}/file', [AgentApiController::class, 'file'])->name('file');
    Route::post('/jobs/{job}/result', [AgentApiController::class, 'result'])->name('result');
});
