<?php
// Where Google and Apple send a player's browser after signing in. A plain address, as both ask for.
$_GET['a'] = 'oauth_back';
require __DIR__ . '/index.php';
