<?php

namespace App\Http\Controllers;

use Inertia\Inertia;
use Inertia\Response;

/**
 * FR-36-03. Pictures are made smaller in the browser and never reach the server, which only serves the page. It is a
 * public tool of M36; no shop module owns it, so there is no studio page.
 */
class ImageCompressController extends Controller
{
    public function freeTool(): Response
    {
        return Inertia::render('ImageCompress');
    }
}
