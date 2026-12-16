<?php
// Orbit Homestead leaderboards and accounts. One file, one SQLite database in ./data (closed to the web).
//   POST ?a=register {"name", "password", "email"?}        -> {"name", "token", "recovery"} or 409 if taken
//   POST ?a=login    {"name", "password"}                  -> {"name", "token"}
//   POST ?a=set_password {"token", "password", "email"?}   -> {"recovery"} (accounts made before passwords)
//   POST ?a=set_email {"token", "password", "email"}       -> {"ok": true}
//   POST ?a=forgot   {"name"}                              -> {"ok": true} (emails a code if the account has an email)
//   POST ?a=reset    {"name", "code", "password"}          -> {"name", "token", "recovery"?} (email code or recovery code)
//   POST ?a=logout   {"token"}                             -> {"ok": true}
//   GET  ?a=me&token=...                                    -> {"name", "hasPassword", "hasEmail", "ranks": {board: {rank, players}}}
//   POST ?a=join     {"name"}                              -> {"name", "token"} (older versions of the game)
//   POST ?a=submit   {"token", "stats": {board: value}}    -> {"ok": true}
//   GET  ?a=top&board=sector[&token=...]                   -> {"rows": [...], "me": {...}|null}
// Boards and their sanity caps are listed in BOARDS. Names are unique ignoring case. Reset emails go
// out through the site's own mail settings (the email block of ../core/config.php).

declare(strict_types=1);

const BOARDS = [
    'sector' => 1e6,   // furthest sector ever reached
    'credits' => 1e300, // credits earned in total
    'weapon' => 1000,  // strongest weapon rank owned
    'crops' => 1e9,    // crops harvested
];
const TOP = 50;
const SUBMIT_GAP = 20;        // seconds between submissions from one player
const JOINS_PER_HOUR = 5;     // new names per address per hour
const MIN_PASSWORD = 8;       // shortest password allowed
const CODE_MINUTES = 15;      // how long an emailed reset code lasts
const MAX_DEVICES = 2;        // devices signed in to one account at once
const LEASE = 90;             // seconds a device stays the one playing without checking in
const HANDOFF_WAIT = 10;      // seconds a device taking over waits for the other to save first
const SAVE_MAX = 262144;      // largest game save accepted, in bytes
// attempts allowed per window: [count, seconds]
const LIMITS = [
    'login_name' => [10, 900],  // wrong passwords for one account
    'login_addr' => [30, 900],  // wrong passwords from one address
    'forgot_name' => [3, 3600], // reset emails for one account
    'forgot_addr' => [10, 3600],
    'reset_name' => [10, 3600], // wrong reset codes for one account
];
// letters and digits for recovery codes, without ones that are easy to misread (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAIL_FROM_NAME = 'Orbit Homestead';
// Names holding any of these are refused, however they are spaced, cased, stretched
// ("fuuuck") or spelled with digits ("sh1t"). Keep entries lower-case letters only.
const BLOCKED = [
    'fuck', 'fuk', 'fck', 'phuck', 'shit', 'sht', 'bitch', 'biatch', 'cunt', 'kunt', 'dick', 'cock', 'penis', 'vagina',
    'pussy', 'puss', 'asshole', 'arsehole', 'bastard', 'wanker', 'wank', 'twat', 'prick', 'dildo', 'boob', 'tits',
    'titties', 'nipple', 'porn', 'sex', 'anal', 'anus', 'blowjob', 'handjob', 'jizz', 'semen', 'sperm', 'orgasm', 'horny',
    'whore', 'slut', 'skank', 'hooker', 'rape', 'rapist', 'molest', 'pedo', 'paedo', 'incest', 'nazi', 'hitler', 'kkk',
    'nigg', 'niga', 'nigr', 'negro', 'chink', 'gook', 'spic', 'kike', 'wetback', 'beaner', 'coon', 'paki', 'tranny',
    'fag', 'dyke', 'homo', 'retard', 'tard', 'spastic', 'cripple', 'suicide', 'killyourself', 'kys', 'piss', 'crap',
    'bollock', 'bugger', 'damn', 'douche', 'jackass', 'dumbass', 'badass', 'smartass', 'fatass', 'motherf', 'mofo',
    'stfu', 'gtfo', 'milf', 'thot', 'cum', 'fap', 'admin', 'moderator', 'official', 'developer', 'staff',
];
// Short words that sit inside harmless ones ("class", "shoe"): refused only as a whole word.
const BLOCKED_WORDS = ['ass', 'arse', 'hoe', 'tit', 'hell', 'gay', 'lesbo', 'nig', 'jew', 'mod', 'dev', 'god', 'sexy', 'butt'];
// Harmless words a blocked entry sits inside; they are taken out before the check.
const ALLOWED = [
    'cockpit', 'cocktail', 'peacock', 'hancock', 'cockatoo', 'scrap', 'scrape', 'grape', 'drape', 'trapeze', 'analog',
    'analy', 'canal', 'banal', 'essex', 'sussex', 'middlesex', 'sextant', 'sextet', 'unisex', 'document', 'cucumber',
    'circum', 'accum', 'vacuum', 'cumul', 'raccoon', 'cocoon', 'tycoon', 'pakist', 'custard', 'mustard', 'bastion',
    'homonym', 'homogen', 'homestead', 'homeo', 'staffor', 'dickens', 'dickson', 'pussycat', 'titan', 'title',
    'spicy', 'spice', 'despic', 'auspic', 'conspic', 'suspic', 'hospic', 'niger', 'scunthorpe', 'therapist',
];

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;

// Whether a lower-case name holds a blocked word.
function rude(string $key): bool
{
    // digits read as letters; 1 can stand for i or l
    foreach (['i', 'l'] as $one) {
        $spelled = strtr($key, ['0' => 'o', '1' => $one, '3' => 'e', '4' => 'a', '5' => 's', '7' => 't', '8' => 'b', '9' => 'g']);
        $words = preg_split('/[ _]+/', $spelled, -1, PREG_SPLIT_NO_EMPTY);
        $joined = implode('', $words);
        foreach (BLOCKED_WORDS as $b) {
            $whole = '/^' . stretchy($b) . '$/';
            if (preg_match($whole, $joined)) return true;
            foreach ($words as $w) if (preg_match($whole, $w)) return true;
        }
        $flat = str_replace(ALLOWED, ' ', $joined);
        foreach (BLOCKED as $b) if (preg_match('/' . stretchy($b) . '/', $flat)) return true;
    }
    return false;
}

// A pattern for a word with any of its letters held down: "fuck" also finds "fuuuck".
function stretchy(string $word): string
{
    return implode('+', str_split($word)) . '+';
}

function out(int $code, array $body): never {
    http_response_code($code);
    echo json_encode($body);
    exit;
}

function db(): PDO {
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) mkdir($dir, 0750, true);
    if (!file_exists("$dir/.htaccess")) file_put_contents("$dir/.htaccess", "Require all denied\n");
    $pdo = new PDO("sqlite:$dir/leaderboard.sqlite", null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $pdo->exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
    $pdo->exec('CREATE TABLE IF NOT EXISTS players (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL UNIQUE,
        created INTEGER NOT NULL, last_submit INTEGER NOT NULL DEFAULT 0)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS scores (
        player INTEGER NOT NULL, board TEXT NOT NULL, value REAL NOT NULL, updated INTEGER NOT NULL,
        PRIMARY KEY (player, board))');
    $pdo->exec('CREATE INDEX IF NOT EXISTS scores_rank ON scores (board, value DESC, updated)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS joins (addr TEXT NOT NULL, at INTEGER NOT NULL)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS tokens (token_hash TEXT PRIMARY KEY, player INTEGER NOT NULL, created INTEGER NOT NULL)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS attempts (kind TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL)');
    // account columns, added to databases made before accounts had passwords
    $have = array_column($pdo->query('PRAGMA table_info(players)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    foreach (['pass_hash TEXT', 'email TEXT', 'recovery_hash TEXT', 'reset_hash TEXT', 'reset_expires INTEGER NOT NULL DEFAULT 0',
        'active_hash TEXT', 'active_at INTEGER NOT NULL DEFAULT 0', 'handoff_hash TEXT', 'handoff_at INTEGER NOT NULL DEFAULT 0'] as $col) {
        if (!in_array(explode(' ', $col)[0], $have, true)) $pdo->exec("ALTER TABLE players ADD COLUMN $col");
    }
    // each sign-in key is one device: what it is and when it last checked in
    $have = array_column($pdo->query('PRAGMA table_info(tokens)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    foreach (["device TEXT NOT NULL DEFAULT ''", 'last_seen INTEGER NOT NULL DEFAULT 0'] as $col) {
        if (!in_array(explode(' ', $col)[0], $have, true)) $pdo->exec("ALTER TABLE tokens ADD COLUMN $col");
    }
    // one game save per account, with the one it replaced kept as a spare
    $pdo->exec('CREATE TABLE IF NOT EXISTS saves (
        player INTEGER PRIMARY KEY, data TEXT NOT NULL, summary TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL,
        prev_data TEXT, prev_updated INTEGER)');
    return $pdo;
}

function body(int $max = 4096): array {
    $raw = file_get_contents('php://input', false, null, 0, $max);
    $j = json_decode($raw ?: '', true);
    return is_array($j) ? $j : [];
}

function player(PDO $pdo, $token): ?array {
    if (!is_string($token) || !preg_match('/^[0-9a-f]{64}$/', $token)) return null;
    $h = hash('sha256', $token);
    $q = $pdo->prepare('SELECT p.* FROM tokens t JOIN players p ON p.id = t.player WHERE t.token_hash = ?');
    $q->execute([$h]);
    if ($p = $q->fetch(PDO::FETCH_ASSOC)) return $p;
    $q = $pdo->prepare('SELECT * FROM players WHERE token_hash = ?');
    $q->execute([$h]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

function by_name(PDO $pdo, $name): ?array {
    if (!is_string($name)) return null;
    $q = $pdo->prepare('SELECT * FROM players WHERE name_key = ?');
    $q->execute([strtolower(preg_replace('/\s+/', ' ', trim($name)))]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

function addr(): string {
    return hash('sha256', ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? '') . 'orbit');
}

// A fresh sign-in key for a player (one per device).
function new_token(PDO $pdo, int $player, string $device = ''): string {
    $token = bin2hex(random_bytes(32));
    $pdo->prepare('INSERT INTO tokens (token_hash, player, created, device, last_seen) VALUES (?, ?, ?, ?, ?)')
        ->execute([hash('sha256', $token), $player, time(), $device, time()]);
    return $token;
}

// What the device calls itself ("Android phone"), kept short and plain.
function device_label($raw): string {
    $d = is_string($raw) ? trim(preg_replace('/[^A-Za-z0-9 ()\-]/', '', $raw)) : '';
    return mb_substr($d, 0, 40);
}

// A device's id as other devices see it: the start of its key's hash.
function device_id(string $hash): string {
    return substr($hash, 0, 16);
}

// The devices signed in to an account, newest first.
function devices(PDO $pdo, int $player, string $mine = ''): array {
    $q = $pdo->prepare('SELECT token_hash, device, last_seen, created FROM tokens WHERE player = ? ORDER BY last_seen DESC');
    $q->execute([$player]);
    $out = [];
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $t) {
        $out[] = ['id' => device_id($t['token_hash']), 'device' => $t['device'] ?: 'Unknown device',
            'lastSeen' => (int)($t['last_seen'] ?: $t['created']), 'this' => $t['token_hash'] === $mine];
    }
    return $out;
}

// Signs a device in, keeping an account to MAX_DEVICES: past that, the player picks a device to
// sign out (sent back as `replace`), or gets the list to pick from.
function sign_in(PDO $pdo, int $player, array $b): string {
    $list = devices($pdo, $player);
    if (count($list) >= MAX_DEVICES) {
        $drop = is_string($b['replace'] ?? null) ? $b['replace'] : '';
        $hit = array_values(array_filter($list, fn($d) => $d['id'] === $drop));
        if (!$hit) out(409, ['error' => 'devices', 'devices' => $list]);
        $pdo->prepare("DELETE FROM tokens WHERE player = ? AND substr(token_hash, 1, 16) = ?")->execute([$player, $drop]);
    }
    return new_token($pdo, $player, device_label($b['device'] ?? ''));
}

// The player and their key's hash, or a 401.
function signed(PDO $pdo, $token): array {
    $p = player($pdo, $token);
    if (!$p) out(401, ['error' => 'unknown_player']);
    $h = hash('sha256', $token);
    $pdo->prepare('UPDATE tokens SET last_seen = ? WHERE token_hash = ?')->execute([time(), $h]);
    return [$p, $h];
}

// The account's save, without its data.
function save_info(PDO $pdo, int $player): array {
    $q = $pdo->prepare('SELECT summary, version, updated FROM saves WHERE player = ?');
    $q->execute([$player]);
    $s = $q->fetch(PDO::FETCH_ASSOC);
    return $s ? ['version' => (int)$s['version'], 'updated' => (int)$s['updated'], 'summary' => json_decode($s['summary'], true)]
        : ['version' => 0, 'updated' => 0, 'summary' => null];
}

// The label of the device holding an account's play, for "in use on your iPhone".
function holder_label(PDO $pdo, string $hash): string {
    $q = $pdo->prepare('SELECT device FROM tokens WHERE token_hash = ?');
    $q->execute([$hash]);
    return (string)($q->fetchColumn() ?: '') ?: 'another device';
}

// Counts attempts of a kind; refuses with 429 once the window's limit is reached.
function limited(PDO $pdo, string $kind, string $who): void {
    [$max, $secs] = LIMITS[$kind];
    $pdo->prepare('DELETE FROM attempts WHERE kind = ? AND at < ?')->execute([$kind, time() - $secs]);
    $q = $pdo->prepare('SELECT COUNT(*) FROM attempts WHERE kind = ? AND who = ?');
    $q->execute([$kind, $who]);
    if ((int)$q->fetchColumn() >= $max) out(429, ['error' => 'slow_down']);
}
function attempt(PDO $pdo, string $kind, string $who): void {
    $pdo->prepare('INSERT INTO attempts (kind, who, at) VALUES (?, ?, ?)')->execute([$kind, $who, time()]);
}

function good_password($pw): string {
    if (!is_string($pw) || mb_strlen($pw) < MIN_PASSWORD || strlen($pw) > 200) out(400, ['error' => 'bad_password']);
    return $pw;
}

// An email address, or '' for none; refuses one that isn't an address.
function good_email($email): string {
    $email = trim((string)($email ?? ''));
    if ($email === '') return '';
    if (strlen($email) > 200 || !filter_var($email, FILTER_VALIDATE_EMAIL)) out(400, ['error' => 'bad_email']);
    return strtolower($email);
}

// A new recovery code (shown to the player once), stored only as a hash.
function new_recovery(PDO $pdo, int $player): string {
    $c = '';
    for ($i = 0; $i < 12; $i++) $c .= CODE_CHARS[random_int(0, strlen(CODE_CHARS) - 1)];
    $pdo->prepare('UPDATE players SET recovery_hash = ? WHERE id = ?')->execute([password_hash($c, PASSWORD_DEFAULT), $player]);
    return implode('-', str_split($c, 4));
}

function send_code(string $to, string $name, string $code): bool {
    $site = dirname(__DIR__);
    $conf = (require "$site/core/config.php")['email'] ?? null;
    if (!$conf || !is_file("$site/vendor/autoload.php")) return false;
    require_once "$site/vendor/autoload.php";
    $m = new PHPMailer\PHPMailer\PHPMailer(true);
    try {
        $m->isSMTP();
        $m->Host = $conf['host'];
        $m->Port = (int)$conf['port'];
        $m->SMTPAuth = true;
        $m->SMTPSecure = PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        $m->Username = $conf['username'];
        $m->Password = $conf['password'];
        $m->CharSet = 'UTF-8';
        $m->setFrom($conf['email'], MAIL_FROM_NAME);
        $m->addAddress($to);
        $m->Subject = "Your Orbit Homestead reset code: $code";
        $m->Body = "Hi $name,\n\nYour code to reset your Orbit Homestead password is: $code\n\nIt works for " . CODE_MINUTES . " minutes. If you didn't ask for it, you can ignore this email.\n";
        $m->send();
        return true;
    } catch (Throwable $e) {
        error_log('orbit reset mail: ' . $e->getMessage());
        return false;
    }
}

function valid_name($raw): string {
    $name = preg_replace('/\s+/', ' ', trim((string)($raw ?? '')));
    if (!preg_match('/^[A-Za-z0-9_ ]{3,16}$/', $name)) out(400, ['error' => 'bad_name']);
    if (rude(strtolower($name))) out(400, ['error' => 'blocked_name']);
    return $name;
}

$a = $_GET['a'] ?? '';
try {
    $pdo = db();
    if ($a === 'join' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $name = trim((string)(body()['name'] ?? ''));
        $name = preg_replace('/\s+/', ' ', $name);
        if (!preg_match('/^[A-Za-z0-9_ ]{3,16}$/', $name)) out(400, ['error' => 'bad_name']);
        $key = strtolower($name);
        if (rude($key)) out(400, ['error' => 'blocked_name']);
        $addr = hash('sha256', ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? '') . 'orbit');
        $now = time();
        $pdo->prepare('DELETE FROM joins WHERE at < ?')->execute([$now - 3600]);
        $q = $pdo->prepare('SELECT COUNT(*) FROM joins WHERE addr = ?');
        $q->execute([$addr]);
        if ((int)$q->fetchColumn() >= JOINS_PER_HOUR) out(429, ['error' => 'slow_down']);
        $token = bin2hex(random_bytes(32));
        try {
            $pdo->prepare('INSERT INTO players (name, name_key, token_hash, created) VALUES (?, ?, ?, ?)')
                ->execute([$name, $key, hash('sha256', $token), $now]);
        } catch (PDOException $e) {
            out(409, ['error' => 'taken']);
        }
        $pdo->prepare('INSERT INTO joins (addr, at) VALUES (?, ?)')->execute([$addr, $now]);
        out(200, ['name' => $name, 'token' => $token]);
    }

    $post = $_SERVER['REQUEST_METHOD'] === 'POST';

    if ($a === 'register' && $post) {
        $b = body();
        $name = valid_name($b['name'] ?? '');
        $pw = good_password($b['password'] ?? null);
        $email = good_email($b['email'] ?? '');
        $addr = addr();
        $now = time();
        $pdo->prepare('DELETE FROM joins WHERE at < ?')->execute([$now - 3600]);
        $q = $pdo->prepare('SELECT COUNT(*) FROM joins WHERE addr = ?');
        $q->execute([$addr]);
        if ((int)$q->fetchColumn() >= JOINS_PER_HOUR) out(429, ['error' => 'slow_down']);
        try {
            $pdo->prepare('INSERT INTO players (name, name_key, token_hash, created, pass_hash, email) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$name, strtolower($name), hash('sha256', bin2hex(random_bytes(32))), $now, password_hash($pw, PASSWORD_DEFAULT), $email ?: null]);
        } catch (PDOException $e) {
            out(409, ['error' => 'taken']);
        }
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO joins (addr, at) VALUES (?, ?)')->execute([$addr, $now]);
        out(200, ['name' => $name, 'token' => new_token($pdo, $id, device_label($b['device'] ?? '')), 'recovery' => new_recovery($pdo, $id)]);
    }

    if ($a === 'login' && $post) {
        $b = body();
        $addr = addr();
        $p = by_name($pdo, $b['name'] ?? '');
        $nameKey = $p ? (string)$p['id'] : 'none';
        limited($pdo, 'login_addr', $addr);
        limited($pdo, 'login_name', $nameKey);
        $pw = $b['password'] ?? '';
        if (!$p || !$p['pass_hash'] || !is_string($pw) || !password_verify($pw, $p['pass_hash'])) {
            attempt($pdo, 'login_addr', $addr);
            attempt($pdo, 'login_name', $nameKey);
            out(401, ['error' => $p && !$p['pass_hash'] ? 'no_password' : 'wrong']);
        }
        out(200, ['name' => $p['name'], 'token' => sign_in($pdo, (int)$p['id'], $b)]);
    }

    if ($a === 'set_password' && $post) {
        $b = body();
        $p = player($pdo, $b['token'] ?? null);
        if (!$p) out(401, ['error' => 'unknown_player']);
        if ($p['pass_hash']) out(409, ['error' => 'has_password']);
        $pw = good_password($b['password'] ?? null);
        $email = good_email($b['email'] ?? '');
        $pdo->prepare('UPDATE players SET pass_hash = ?, email = COALESCE(?, email) WHERE id = ?')
            ->execute([password_hash($pw, PASSWORD_DEFAULT), $email ?: null, $p['id']]);
        out(200, ['recovery' => new_recovery($pdo, (int)$p['id'])]);
    }

    if ($a === 'set_email' && $post) {
        $b = body();
        $p = player($pdo, $b['token'] ?? null);
        if (!$p) out(401, ['error' => 'unknown_player']);
        $pw = $b['password'] ?? '';
        if (!$p['pass_hash'] || !is_string($pw) || !password_verify($pw, $p['pass_hash'])) out(401, ['error' => 'wrong']);
        $email = good_email($b['email'] ?? '');
        $pdo->prepare('UPDATE players SET email = ? WHERE id = ?')->execute([$email ?: null, $p['id']]);
        out(200, ['ok' => true]);
    }

    if ($a === 'forgot' && $post) {
        $addr = addr();
        limited($pdo, 'forgot_addr', $addr);
        attempt($pdo, 'forgot_addr', $addr);
        $p = by_name($pdo, body()['name'] ?? '');
        // the answer is the same whether or not the account exists or has an email
        if ($p && $p['email']) {
            limited($pdo, 'forgot_name', (string)$p['id']);
            attempt($pdo, 'forgot_name', (string)$p['id']);
            $code = (string)random_int(100000, 999999);
            $pdo->prepare('UPDATE players SET reset_hash = ?, reset_expires = ? WHERE id = ?')
                ->execute([password_hash($code, PASSWORD_DEFAULT), time() + CODE_MINUTES * 60, $p['id']]);
            if (!send_code($p['email'], $p['name'], $code)) out(502, ['error' => 'mail_failed']);
        }
        out(200, ['ok' => true]);
    }

    if ($a === 'reset' && $post) {
        $b = body();
        $p = by_name($pdo, $b['name'] ?? '');
        if (!$p) out(401, ['error' => 'wrong_code']);
        limited($pdo, 'reset_name', (string)$p['id']);
        $code = strtoupper(preg_replace('/[\s-]+/', '', (string)($b['code'] ?? '')));
        $byEmail = preg_match('/^\d{6}$/', $code) && $p['reset_hash'] && (int)$p['reset_expires'] >= time() && password_verify($code, $p['reset_hash']);
        $byRecovery = !$byEmail && strlen($code) === 12 && $p['recovery_hash'] && password_verify($code, $p['recovery_hash']);
        if (!$byEmail && !$byRecovery) {
            attempt($pdo, 'reset_name', (string)$p['id']);
            out(401, ['error' => 'wrong_code']);
        }
        $pw = good_password($b['password'] ?? null);
        // a reset signs every device out; the one resetting gets a fresh key
        $pdo->prepare('DELETE FROM tokens WHERE player = ?')->execute([$p['id']]);
        $pdo->prepare('UPDATE players SET pass_hash = ?, reset_hash = NULL, reset_expires = 0, token_hash = ? WHERE id = ?')
            ->execute([password_hash($pw, PASSWORD_DEFAULT), hash('sha256', bin2hex(random_bytes(32))), $p['id']]);
        $res = ['name' => $p['name'], 'token' => new_token($pdo, (int)$p['id'], device_label($b['device'] ?? ''))];
        // a used recovery code is spent: a new one replaces it
        if ($byRecovery) $res['recovery'] = new_recovery($pdo, (int)$p['id']);
        out(200, $res);
    }

    if ($a === 'logout' && $post) {
        $t = body()['token'] ?? '';
        if (is_string($t)) $pdo->prepare('DELETE FROM tokens WHERE token_hash = ?')->execute([hash('sha256', $t)]);
        out(200, ['ok' => true]);
    }

    // deletes the signed-in account: its name, password, email, sign-ins and scores
    if ($a === 'delete' && $post) {
        $p = player($pdo, body()['token'] ?? null);
        if (!$p) out(401, ['error' => 'unknown_player']);
        $pdo->beginTransaction();
        foreach (['DELETE FROM scores WHERE player = ?', 'DELETE FROM tokens WHERE player = ?', 'DELETE FROM saves WHERE player = ?', 'DELETE FROM players WHERE id = ?'] as $sql) {
            $pdo->prepare($sql)->execute([$p['id']]);
        }
        $pdo->commit();
        out(200, ['ok' => true]);
    }

    if ($a === 'me') {
        $p = player($pdo, $_GET['token'] ?? null);
        if (!$p) out(401, ['error' => 'unknown_player']);
        $ranks = [];
        foreach (array_keys(BOARDS) as $board) {
            $total = $pdo->prepare('SELECT COUNT(*) FROM scores WHERE board = ? AND value > 0');
            $total->execute([$board]);
            $q = $pdo->prepare('SELECT value, updated FROM scores WHERE player = ? AND board = ?');
            $q->execute([$p['id'], $board]);
            $rank = null;
            if (($s = $q->fetch(PDO::FETCH_ASSOC)) && $s['value'] > 0) {
                $q = $pdo->prepare('SELECT COUNT(*) FROM scores WHERE board = ? AND (value > ? OR (value = ? AND updated < ?))');
                $q->execute([$board, $s['value'], $s['value'], $s['updated']]);
                $rank = (int)$q->fetchColumn() + 1;
            }
            $ranks[$board] = ['rank' => $rank, 'players' => (int)$total->fetchColumn()];
        }
        out(200, ['name' => $p['name'], 'hasPassword' => (bool)$p['pass_hash'], 'hasEmail' => (bool)$p['email'], 'ranks' => $ranks]);
    }

    if ($a === 'submit' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $b = body();
        $p = player($pdo, $b['token'] ?? null);
        if (!$p) out(401, ['error' => 'unknown_player']);
        $now = time();
        if ($now - (int)$p['last_submit'] < SUBMIT_GAP) out(200, ['ok' => true, 'skipped' => true]);
        $stats = is_array($b['stats'] ?? null) ? $b['stats'] : [];
        $up = $pdo->prepare('INSERT INTO scores (player, board, value, updated) VALUES (?, ?, ?, ?)
            ON CONFLICT (player, board) DO UPDATE SET value = excluded.value, updated = excluded.updated
            WHERE excluded.value > scores.value');
        foreach (BOARDS as $board => $cap) {
            $v = $stats[$board] ?? null;
            if (!is_int($v) && !is_float($v)) continue;
            if (!is_finite((float)$v) || $v < 0 || $v > $cap) continue;
            $up->execute([$p['id'], $board, (float)$v, $now]);
        }
        $pdo->prepare('UPDATE players SET last_submit = ? WHERE id = ?')->execute([$now, $p['id']]);
        out(200, ['ok' => true]);
    }

    // ---- the game save and which device is playing
    // the devices signed in to the account
    if ($a === 'devices') {
        [$p, $h] = signed($pdo, $_GET['token'] ?? null);
        out(200, ['devices' => devices($pdo, (int)$p['id'], $h)]);
    }

    // signs another of the account's devices out
    if ($a === 'drop_device' && $post) {
        $b = body();
        [$p, $h] = signed($pdo, $b['token'] ?? null);
        $id = is_string($b['id'] ?? null) ? $b['id'] : '';
        if ($id === device_id($h)) out(400, ['error' => 'this_device']);
        $pdo->prepare('DELETE FROM tokens WHERE player = ? AND substr(token_hash, 1, 16) = ?')->execute([$p['id'], $id]);
        out(200, ['devices' => devices($pdo, (int)$p['id'], $h)]);
    }

    // Becomes the device playing. Held by another device that checked in lately: refused with
    // that device's name, or with `force`, that device is asked to save and let go, and this
    // one gets it once it does, or after HANDOFF_WAIT seconds.
    if ($a === 'claim' && $post) {
        $b = body();
        [$p, $h] = signed($pdo, $b['token'] ?? null);
        $now = time();
        $active = (string)($p['active_hash'] ?? '');
        $busy = $active !== '' && $active !== $h && $now - (int)$p['active_at'] < LEASE;
        if ($busy && empty($b['force'])) out(409, ['error' => 'in_use', 'device' => holder_label($pdo, $active)]);
        if ($busy) {
            if (($p['handoff_hash'] ?? '') !== $h) {
                $pdo->prepare('UPDATE players SET handoff_hash = ?, handoff_at = ? WHERE id = ?')->execute([$h, $now, $p['id']]);
                out(202, ['waiting' => true]);
            }
            if ($now - (int)$p['handoff_at'] < HANDOFF_WAIT) out(202, ['waiting' => true]);
        }
        $pdo->prepare('UPDATE players SET active_hash = ?, active_at = ?, handoff_hash = NULL, handoff_at = 0 WHERE id = ?')->execute([$h, $now, $p['id']]);
        out(200, save_info($pdo, (int)$p['id']));
    }

    // The playing device checking in. `handoff` asks it to save and let go; `held` false means
    // another device took over.
    if ($a === 'ping' && $post) {
        [$p, $h] = signed($pdo, body()['token'] ?? null);
        if (($p['active_hash'] ?? '') !== $h) out(200, ['held' => false, 'device' => $p['active_hash'] ? holder_label($pdo, $p['active_hash']) : '']);
        $pdo->prepare('UPDATE players SET active_at = ? WHERE id = ?')->execute([time(), $p['id']]);
        $hand = ($p['handoff_hash'] ?? '') !== '' && $p['handoff_hash'] !== $h;
        out(200, ['held' => true, 'handoff' => $hand, 'version' => save_info($pdo, (int)$p['id'])['version']]);
    }

    // the playing device stepping away (closed, or handing over)
    if ($a === 'release' && $post) {
        [$p, $h] = signed($pdo, body()['token'] ?? null);
        $pdo->prepare('UPDATE players SET active_hash = NULL, active_at = 0 WHERE id = ? AND active_hash = ?')->execute([$p['id'], $h]);
        out(200, ['ok' => true]);
    }

    if ($a === 'pull') {
        [$p] = signed($pdo, $_GET['token'] ?? null);
        $q = $pdo->prepare('SELECT data FROM saves WHERE player = ?');
        $q->execute([$p['id']]);
        $data = $q->fetchColumn();
        out(200, save_info($pdo, (int)$p['id']) + ['data' => $data === false ? null : $data]);
    }

    // Stores the game. Only the playing device may, and only over the version it last saw, so a
    // device that fell behind can't write an older game over a newer one.
    if ($a === 'push' && $post) {
        if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > SAVE_MAX + 4096) out(413, ['error' => 'too_big']);
        $b = body(SAVE_MAX + 4096);
        [$p, $h] = signed($pdo, $b['token'] ?? null);
        if (($p['active_hash'] ?? '') !== $h) out(409, ['error' => 'not_playing']);
        $data = $b['data'] ?? null;
        if (!is_string($data) || strlen($data) > SAVE_MAX || !is_array(json_decode($data, true))) out(400, ['error' => 'bad_save']);
        $sum = is_array($b['summary'] ?? null) ? $b['summary'] : [];
        $keep = [];
        foreach (['sector', 'coins', 'crystals', 'playtime'] as $k) if (is_int($sum[$k] ?? null) || is_float($sum[$k] ?? null)) $keep[$k] = $sum[$k];
        $info = save_info($pdo, (int)$p['id']);
        if ((int)($b['base'] ?? -1) !== $info['version']) out(409, ['error' => 'stale', 'version' => $info['version']]);
        $now = time();
        $pdo->prepare('INSERT INTO saves (player, data, summary, version, updated) VALUES (?, ?, ?, 1, ?)
            ON CONFLICT (player) DO UPDATE SET prev_data = saves.data, prev_updated = saves.updated,
            data = excluded.data, summary = excluded.summary, version = saves.version + 1, updated = excluded.updated')
            ->execute([$p['id'], $data, json_encode($keep), $now]);
        $pdo->prepare('UPDATE players SET active_at = ? WHERE id = ?')->execute([$now, $p['id']]);
        out(200, ['version' => $info['version'] + 1, 'updated' => $now]);
    }

    if ($a === 'top') {
        $board = (string)($_GET['board'] ?? '');
        if (!isset(BOARDS[$board])) out(400, ['error' => 'bad_board']);
        $q = $pdo->prepare('SELECT p.name, s.value FROM scores s JOIN players p ON p.id = s.player
            WHERE s.board = ? AND s.value > 0 ORDER BY s.value DESC, s.updated ASC LIMIT ' . TOP);
        $q->execute([$board]);
        $rows = [];
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $i => $r) $rows[] = ['rank' => $i + 1, 'name' => $r['name'], 'value' => (float)$r['value']];
        $me = null;
        $p = player($pdo, $_GET['token'] ?? null);
        if ($p) {
            $q = $pdo->prepare('SELECT value, updated FROM scores WHERE player = ? AND board = ?');
            $q->execute([$p['id'], $board]);
            if ($s = $q->fetch(PDO::FETCH_ASSOC)) {
                $q = $pdo->prepare('SELECT COUNT(*) FROM scores WHERE board = ? AND (value > ? OR (value = ? AND updated < ?))');
                $q->execute([$board, $s['value'], $s['value'], $s['updated']]);
                $me = ['rank' => (int)$q->fetchColumn() + 1, 'name' => $p['name'], 'value' => (float)$s['value']];
            } else $me = ['rank' => null, 'name' => $p['name'], 'value' => 0];
        }
        $total = $pdo->prepare('SELECT COUNT(*) FROM scores WHERE board = ? AND value > 0');
        $total->execute([$board]);
        out(200, ['rows' => $rows, 'me' => $me, 'players' => (int)$total->fetchColumn()]);
    }
    out(404, ['error' => 'unknown_action']);
} catch (Throwable $e) {
    error_log('orbit leaderboard: ' . $e->getMessage());
    out(500, ['error' => 'server']);
}
