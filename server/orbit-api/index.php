<?php
// Orbit Homestead leaderboards and accounts. One file, one SQLite database in ./data (closed to the web).
//   POST ?a=register {"name", "password", "email"}         -> {"name", "token", "recovery"} or 409 if taken
//   POST ?a=login    {"name", "password"}                  -> {"name", "token"}
//   POST ?a=set_password {"token", "password", "email"}    -> {"recovery"} (accounts made before passwords)
//   POST ?a=set_email {"token", "password", "email"}       -> {"ok": true}
//   POST ?a=forgot   {"name"}                              -> {"ok": true} (emails a code if the account has an email)
//   POST ?a=reset    {"name", "code", "password"}          -> {"name", "token", "recovery"?} (email code or recovery code)
//   POST ?a=logout   {"token"}                             -> {"ok": true}
//   GET  ?a=me&token=...                                    -> {"name", "hasPassword", "hasEmail", "ranks": {board: {rank, players}}}
//   POST ?a=join     {"name"}                              -> {"name", "token"} (older versions of the game)
//   POST ?a=submit   {"token", "stats": {board: value}}    -> {"ok": true}
//   GET  ?a=top&board=sector[&week=1][&token=...]          -> {"rows": [...], "me": {...}|null}
//   GET  ?a=card&name=...                                   -> a player's colony card
//   POST ?a=colony   {"token", "name", "fort", "green", "civ", "stage", "sector", "power", "fleet", "rate"} -> {"name"}
//   GET  ?a=outposts&token=...                              -> {"outposts": [...], "left", "limit", "nextAt"}
//   POST ?a=raid_start {"token", "target"}                 -> {"raid", "target": {...}}
//   POST ?a=raid_end {"token", "raid", "won"}              -> {"ok": true, "won": total, "haul"}
//   POST ?a=inbox    {"token"}                             -> {"raids": [...]} (raids lost since last asked)
//   GET  ?a=providers                                      -> {"providers": ["google", "apple"]} (the ones set up here)
//   POST ?a=oauth_begin {"provider", "back"}              -> {"url", "secret"} (back: app, web or delete)
//   GET  back.php                                          -> where Google and Apple send the player afterwards
//   POST ?a=oauth_finish {"code", "secret", "device"}     -> {"name", "token"} or {"new": true} for a player without an account
//        with "name": makes the account. With "token": links to the account signed in here
//   POST ?a=oauth_unlink {"token", "provider"}            -> {"linked": [...]}
//   POST ?a=delete_web {"name", "password"} or {"code", "secret"} -> {"ok": true}
//   POST ?a=perf     {"id", "v", "samples": [...]}        -> {"ok": true} (performance reports, kept in data/perf.jsonl)
// Boards and their sanity caps are listed in BOARDS. Names are unique ignoring case. Reset emails go
// out through the site's own mail settings (the email block of ../core/config.php).

declare(strict_types=1);

// Signing in with Google or Apple happens in the player's own browser. The keys are in
// data/signin.php, which returns ['google' => ['id', 'secret'], 'apple' => ['id', 'team', 'key', 'pem']];
// a provider without keys there is not offered. Only the provider's own id for the player is asked for
// and kept: no name and no email address.
const PROVIDERS = [
    'google' => ['auth' => 'https://accounts.google.com/o/oauth2/v2/auth', 'token' => 'https://oauth2.googleapis.com/token',
        'iss' => ['https://accounts.google.com', 'accounts.google.com'], 'scope' => 'openid', 'more' => ['prompt' => 'select_account']],
    'apple' => ['auth' => 'https://appleid.apple.com/auth/authorize', 'token' => 'https://appleid.apple.com/auth/token',
        'iss' => ['https://appleid.apple.com'], 'scope' => '', 'more' => ['response_mode' => 'query'], 'revoke' => 'https://appleid.apple.com/auth/revoke'],
];
const SIGNIN_MINUTES = 15;    // how long a player has to finish signing in with Google or Apple
const SIGNIN_BACK = 'https://cruelwinter.org/orbit-api/back.php';
// where a finished sign-in goes: the phone app, the web version, or the page for deleting an account
const RETURNS = [
    'app' => 'orbithomestead://signin?',
    'web' => 'https://cruelwinter.org/orbit/#signin&',
    'delete' => 'https://cruelwinter.org/orbit-app/delete-account.html#signin&',
];

const BOARDS = [
    'sector' => 1e6,   // furthest sector ever reached
    'credits' => 1e300, // credits earned in total
    'weapon' => 1000,  // strongest weapon rank owned
    'crops' => 1e9,    // crops harvested
    'fortitude' => 50, // Fortitude level
    'raids' => 1e7,    // raids won, counted here as they are reported
];
const SERVER_BOARDS = ['raids'];        // boards the game can't post to
const WEEKLY = ['sector', 'raids'];     // boards that also rank this week's gain
const RAIDS_PER_DAY = 3;      // raids one colony may fly a day, before its stage's extra
const STAGE_RAIDS = [0, 0, 2, 5];
const RAID_MIN = 6;           // a raid reported sooner than this many seconds after it began is refused
const RAID_MAX = 180;
// The weekly dreadnought: its hull holds DREAD_HULL for each colony played in the last week, a
// colony may strike it once a day (UTC), and no strike scores more than DREAD_STRIKE_MAX.
const DREAD_HULL = 300;
const DREAD_STRIKE_MAX = 120;
const DREAD_NAMES = ['Black Meridian', 'Iron Vesper', 'Grave Lantern', 'Hollow Crown', 'Ashen Tide', 'Night Anvil', 'Cinder Maw', 'Pale Leviathan'];
const TACTICS = ['aggressor', 'defender', 'medic'];
const PROTECT = 8 * 3600;     // seconds a beaten colony is left alone
// The game's coin scale (ECON in balance.ts). Every request says which one its game counts in
// (`econ`); without it, it is scale 1. SCALE_1 to SCALE_2 are what a sector's pay and a Cargo level multiply
// coins by on each, and CARGO_USUAL is the Cargo level a sector for accounts with no save here.
const ECON = 2;
const SCALE_1 = ['reward' => 1.18, 'cargo' => 1.15];
const SCALE_2 = ['reward' => 1.086, 'cargo' => 1.072];
const CARGO_USUAL = 0.6;
const COLONY_RENAME_DAYS = 7; // days between changes of a colony's name
const CLASS_WIDTH = 300;      // Fleet Power in one strength class; rivals come from the raider's own class
// The duel's numbers, as the game's DUEL and COMMAND have them, for how hard a raid's fight is
const FORT_HP = 0.01;         // fleet health a Fortitude level
const FORT_RESIST = 0.004;    // damage shrugged off a Fortitude level, up to RESIST_CAP
const RESIST_CAP = 0.2;
const GAP_HALF = 150;         // Fleet Power lead that doubles a fleet's damage, up to MAX_EDGE times
const MAX_EDGE = 2.5;
const STAGE_HEALTH = [1, 1, 1.1, 1.25];
const EVEN_BAND = 1.5;       // a raider this many times faster at stripping the rival's health has an easy fight, kept off the Raids board
const HAUL_SHARE = 0.1;       // share of what a colony earned while away that a winning raider takes
const HAUL_MAX = 12 * 3600;   // longest time away a haul is counted over, in seconds
const FIRE_METHODS = ['single', 'twin', 'triple', 'laser'];
const OUTPOSTS = 5;
const COLONY_NAME_MAX = 16;   // letters in a colony's name
const RAID_DRONES = 2;        // drones a fleet must fly to be offered as a rival
const OUTPOST_WINDOW = 6 * 3600; // how often the drifting outposts change
const COMMAND_SECTOR = 100;
const DRIFT_A = ['Amber', 'Cobalt', 'Drift', 'Ember', 'Frost', 'Halo', 'Iron', 'Jade', 'Lumen', 'Nova', 'Onyx', 'Quartz', 'Rust', 'Solar', 'Tidal', 'Umbra', 'Vesper', 'Zephyr'];
const DRIFT_B = ['Haven', 'Reach', 'Hollow', 'Station', 'Outpost', 'Landing', 'Rest', 'Harbor', 'Point', 'Ridge', 'Works', 'Garden'];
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
    'signin_addr' => [60, 3600], // Google and Apple sign-ins begun from one address
    'perf' => [120, 3600],      // performance reports from one address
];
const PERF_BODY_BYTES = 32768;        // largest performance report taken
const PERF_MAX_BYTES = 8 * 1024 * 1024; // size at which data/perf.jsonl starts over
// letters and digits for recovery codes, without ones that are easy to misread (0/O, 1/I/L)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAIL_FROM_NAME = 'Orbit Homestead';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;

// The lists names are checked against: names.json, which the game reads too (src/names.ts works
// the same way). A `blocked` entry is refused anywhere inside a word; split over several words it
// is refused when it starts or ends on a word ("pen island"), so two plain words that only happen
// to meet ("mars explorer") pass. `words` are refused only as a whole word (or several that spell
// one), with an s or z or without. `allowed` are harmless words a blocked entry sits inside
// ("cockpit"), and `numbers` are rude as they stand.
function name_lists(): array
{
    static $l = null;
    if ($l === null) {
        $l = json_decode((string)@file_get_contents(__DIR__ . '/names.json'), true);
        if (!is_array($l) || empty($l['blocked']) || empty($l['words'])) throw new RuntimeException('names.json is missing or unreadable');
        // one letter held down ("fuuuck"), and one that may run on into the next word ("_" stands between words)
        $held = fn(string $w) => implode('+', str_split($w)) . '+';
        $split = fn(string $w) => implode('_?', array_map(fn($c) => "$c+(?:_$c+)*", str_split($w)));
        // one short pattern an entry: a single long one is more than the pattern engine will take
        $l['part'] = array_map(fn($w) => '/' . $held($w) . '|(?:^|_)(?:' . $split($w) . ')|(?:' . $split($w) . ')(?=_|$)/', $l['blocked']);
        $l['word'] = array_map(fn($w) => '/(?:^|_)(?:' . $split($w) . ')[sz]?(?=_|$)/', $l['words']);
    }
    return $l;
}

// Whether a name holds a blocked word, however it is cased, stretched ("fuuuck"), spelled with
// digits ("sh1t") or split up ("f u c k").
function rude(string $name): bool
{
    $l = name_lists();
    // a capital inside a word starts a new one: "PineGrove" is read as "pine grove"
    $key = strtolower(preg_replace('/([a-z]{2})(?=[A-Z][a-z]{2})/', '$1 ', $name));
    $key = preg_replace('/[^a-z0-9 _]/', '', strtr($key, ['@' => 'a', '$' => 's', '!' => 'i', '+' => 't']));
    // numbers that are rude as they stand
    preg_match_all('/\d+/', preg_replace('/[ _]+/', '', $key), $runs);
    foreach ($runs[0] as $run) if (in_array($run, $l['numbers'], true)) return true;
    // four digits or more at the start or end of a word are a number ("Ryan1996"), not letters
    $plain = preg_replace('/^\d{4,}|\d{4,}$/', '', preg_split('/[ _]+/', $key, -1, PREG_SPLIT_NO_EMPTY));
    // digits and signs read as letters; 1 can stand for i or l
    foreach (['i', 'l'] as $one) {
        $words = array_filter(array_map(fn($w) => strtr($w, ['0' => 'o', '1' => $one, '2' => 'z', '3' => 'e', '4' => 'a', '5' => 's', '6' => 'g', '7' => 't', '8' => 'b', '9' => 'g']), $plain), 'strlen');
        // harmless words a blocked entry sits inside are taken out of each word first
        $text = implode('_', array_map(fn($w) => str_replace($l['allowed'], ' ', $w), $words));
        // v can stand for u
        foreach ([$text, str_replace('v', 'u', $text)] as $t) {
            foreach ([...$l['word'], ...$l['part']] as $pattern) if (preg_match($pattern, $t)) return true;
        }
    }
    return false;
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
    // the Google and Apple sign-ins linked to accounts, and the ones under way
    $pdo->exec('CREATE TABLE IF NOT EXISTS identities (
        provider TEXT NOT NULL, subject TEXT NOT NULL, player INTEGER NOT NULL, created INTEGER NOT NULL, refresh TEXT,
        PRIMARY KEY (provider, subject), UNIQUE (player, provider))');
    $pdo->exec('CREATE TABLE IF NOT EXISTS signins (
        state_hash TEXT PRIMARY KEY, provider TEXT NOT NULL, nonce TEXT NOT NULL, secret_hash TEXT NOT NULL, back TEXT NOT NULL,
        created INTEGER NOT NULL, code_hash TEXT UNIQUE, subject TEXT, refresh TEXT)');
    // each sign-in key is one device: what it is and when it last checked in
    $have = array_column($pdo->query('PRAGMA table_info(tokens)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    foreach (["device TEXT NOT NULL DEFAULT ''", 'last_seen INTEGER NOT NULL DEFAULT 0'] as $col) {
        if (!in_array(explode(' ', $col)[0], $have, true)) $pdo->exec("ALTER TABLE tokens ADD COLUMN $col");
    }
    // one game save per account, with the one it replaced kept as a spare
    $pdo->exec('CREATE TABLE IF NOT EXISTS saves (
        player INTEGER PRIMARY KEY, data TEXT NOT NULL, summary TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL,
        prev_data TEXT, prev_updated INTEGER)');
    // each player's colony as others see it, and the raids flown between them
    $pdo->exec('CREATE TABLE IF NOT EXISTS colonies (
        player INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT \'\', fort INTEGER NOT NULL DEFAULT 0, green INTEGER NOT NULL DEFAULT 0,
        civ INTEGER NOT NULL DEFAULT 0, stage INTEGER NOT NULL DEFAULT 1, sector INTEGER NOT NULL DEFAULT 1,
        updated INTEGER NOT NULL DEFAULT 0, safe_until INTEGER NOT NULL DEFAULT 0, won INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS colonies_sector ON colonies (sector)');
    // the fleet a colony duels with, what it earns a second while away, and when raiders last emptied its rovers
    $have = array_column($pdo->query('PRAGMA table_info(colonies)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    foreach (['power INTEGER NOT NULL DEFAULT 0', "fleet TEXT NOT NULL DEFAULT ''", 'rate REAL NOT NULL DEFAULT 0', 'hauled INTEGER NOT NULL DEFAULT 0', "tactic TEXT NOT NULL DEFAULT ''", 'renamed INTEGER NOT NULL DEFAULT 0'] as $col) {
        if (!in_array(explode(' ', $col)[0], $have, true)) $pdo->exec("ALTER TABLE colonies ADD COLUMN $col");
    }
    $pdo->exec('CREATE INDEX IF NOT EXISTS colonies_power ON colonies (power)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS raids (
        id INTEGER PRIMARY KEY, attacker INTEGER NOT NULL, target INTEGER, target_key TEXT NOT NULL, fort INTEGER NOT NULL DEFAULT 0,
        started INTEGER NOT NULL, ended INTEGER NOT NULL DEFAULT 0, won INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0)');
    $have = array_column($pdo->query('PRAGMA table_info(raids)')->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array('haul', $have, true)) $pdo->exec('ALTER TABLE raids ADD COLUMN haul REAL NOT NULL DEFAULT 0');
    if (!in_array('lead', $have, true)) $pdo->exec('ALTER TABLE raids ADD COLUMN lead REAL NOT NULL DEFAULT 1');
    $pdo->exec('CREATE INDEX IF NOT EXISTS raids_attacker ON raids (attacker, started)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS raids_target ON raids (target, seen)');
    // this week's gain on the weekly boards; `base` is where the player stood when the week began
    $pdo->exec('CREATE TABLE IF NOT EXISTS week_scores (
        player INTEGER NOT NULL, board TEXT NOT NULL, week TEXT NOT NULL, value REAL NOT NULL, base REAL NOT NULL DEFAULT 0,
        updated INTEGER NOT NULL, PRIMARY KEY (player, board, week))');
    // the weekly dreadnought: one shared hull a week, each strike flown at it, and bounties paid
    $pdo->exec('CREATE TABLE IF NOT EXISTS dreads (week TEXT PRIMARY KEY, hull REAL NOT NULL, damage REAL NOT NULL DEFAULT 0, felled INTEGER NOT NULL DEFAULT 0)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS dread_strikes (
        id INTEGER PRIMARY KEY, player INTEGER NOT NULL, week TEXT NOT NULL, started INTEGER NOT NULL,
        ended INTEGER NOT NULL DEFAULT 0, damage REAL NOT NULL DEFAULT 0)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS dread_strikes_player ON dread_strikes (player, week)');
    // one strike a player a day (UTC)
    $pdo->exec('CREATE UNIQUE INDEX IF NOT EXISTS dread_strikes_day ON dread_strikes (player, started / 86400)');
    $pdo->exec('CREATE TABLE IF NOT EXISTS dread_claims (player INTEGER NOT NULL, week TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player, week))');
    if ((int)$pdo->query('PRAGMA user_version')->fetchColumn() < ECON) rescale_scores($pdo);
    return $pdo;
}

// Brings the Coins board to today's coin scale, once: each score keeps how many asteroids' pay
// it is worth at its player's sector and Cargo level. `user_version` marks it done.
function rescale_scores(PDO $pdo): void {
    $pdo->exec('BEGIN IMMEDIATE');
    if ((int)$pdo->query('PRAGMA user_version')->fetchColumn() < ECON) {
        $rows = $pdo->query("SELECT s.player, s.value, v.data, (SELECT value FROM scores WHERE player = s.player AND board = 'sector') AS sector
            FROM scores s LEFT JOIN saves v ON v.player = s.player WHERE s.board = 'credits'")->fetchAll(PDO::FETCH_ASSOC);
        $up = $pdo->prepare("UPDATE scores SET value = ? WHERE player = ? AND board = 'credits'");
        foreach ($rows as $r) {
            $save = json_decode((string)$r['data'], true) ?: [];
            $sector = max(1, (int)($save['maxSector'] ?? 0), (int)$r['sector']);
            $cargo = (float)($save['levels']['cargo'] ?? $sector * CARGO_USUAL);
            $k = (SCALE_2['reward'] / SCALE_1['reward']) ** ($sector - 1) * (SCALE_2['cargo'] / SCALE_1['cargo']) ** $cargo;
            $up->execute([floor((float)$r['value'] * $k), $r['player']]);
        }
        $pdo->exec('PRAGMA user_version = ' . ECON);
    }
    $pdo->exec('COMMIT');
}

// Whether the game asking counts coins on today's scale.
function econ_now(): bool {
    return (int)($_GET['econ'] ?? 1) >= ECON;
}

// The week the weekly boards are counting, Monday to Sunday (UTC).
function week(): string {
    return gmdate('o-W');
}

// This week's dreadnought, made the first time anyone asks after it.
function dread_of(PDO $pdo, string $week): array {
    $q = $pdo->prepare('SELECT * FROM dreads WHERE week = ?');
    $q->execute([$week]);
    $d = $q->fetch(PDO::FETCH_ASSOC);
    if ($d) return $d;
    $n = $pdo->prepare('SELECT COUNT(*) FROM colonies WHERE hidden = 0 AND updated > ?');
    $n->execute([time() - 7 * 86400]);
    $pdo->prepare('INSERT OR IGNORE INTO dreads (week, hull) VALUES (?, ?)')->execute([$week, DREAD_HULL * max(1, (int)$n->fetchColumn())]);
    $q->execute([$week]);
    return $q->fetch(PDO::FETCH_ASSOC);
}

// A felled dreadnought this player struck and hasn't been paid for: this week's, else last week's.
function dread_owed(PDO $pdo, int $player): string {
    $q = $pdo->prepare('SELECT d.week FROM dreads d WHERE d.week IN (?, ?) AND d.felled > 0
        AND EXISTS (SELECT 1 FROM dread_strikes s WHERE s.player = ? AND s.week = d.week AND s.damage > 0)
        AND NOT EXISTS (SELECT 1 FROM dread_claims c WHERE c.player = ? AND c.week = d.week) ORDER BY d.week LIMIT 1');
    $q->execute([gmdate('o-W', time() - 7 * 86400), week(), $player, $player]);
    return (string)($q->fetchColumn() ?: '');
}

// The dreadnought as one player sees it: the hull left, their own part in it and what they may do.
function dread_state(PDO $pdo, int $player): array {
    $w = week();
    $d = dread_of($pdo, $w);
    $now = time();
    $day = intdiv($now, 86400) * 86400;
    $q = $pdo->prepare('SELECT COALESCE(SUM(damage), 0) AS dealt, COUNT(*) AS strikes, COALESCE(SUM(started >= ?), 0) AS today FROM dread_strikes WHERE player = ? AND week = ?');
    $q->execute([$day, $player, $w]);
    $mine = $q->fetch(PDO::FETCH_ASSOC);
    $crew = $pdo->prepare('SELECT COUNT(DISTINCT player) FROM dread_strikes WHERE week = ? AND damage > 0');
    $crew->execute([$w]);
    $owed = dread_owed($pdo, $player);
    $paid = $pdo->prepare('SELECT week FROM dread_claims WHERE player = ? AND week IN (?, ?) ORDER BY week');
    $paid->execute([$player, gmdate('o-W', $now - 7 * 86400), $w]);
    // weeks begin on Monday (UTC), so the ship leaves at the next one
    $ends = $day + (8 - (int)gmdate('N', $now)) * 86400;
    return ['name' => DREAD_NAMES[crc32($w) % count(DREAD_NAMES)], 'max' => (float)$d['hull'], 'hull' => max(0.0, (float)$d['hull'] - (float)$d['damage']),
        'mine' => (float)$mine['dealt'], 'strikes' => (int)$mine['strikes'], 'struckToday' => (int)$mine['today'] > 0, 'nextAt' => $day + 86400,
        'endsAt' => $ends, 'felled' => (int)$d['felled'], 'crew' => (int)$crew->fetchColumn(), 'bounty' => $owed !== '',
        'bountyName' => $owed === '' ? '' : DREAD_NAMES[crc32($owed) % count(DREAD_NAMES)], 'claimed' => $paid->fetchAll(PDO::FETCH_COLUMN)];
}

function colony_of(PDO $pdo, int $player): ?array {
    $q = $pdo->prepare('SELECT * FROM colonies WHERE player = ?');
    $q->execute([$player]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

// The name a colony goes by: its own, or "<owner>'s Colony" where that fits a name's length,
// or else the owner's name alone.
function colony_name(?array $c, string $owner): string {
    if ($c && $c['name'] !== '') return $c['name'];
    return strlen("$owner's Colony") <= COLONY_NAME_MAX ? "$owner's Colony" : $owner;
}

// A drifting outpost nobody owns: fills the list when there are too few colonies in a player's
// class. Its name is the same for everyone in one window; its Fleet Power and Fortitude sit
// close to the asking player's own, so it is always a fair fight.
function drifter(int $window, int $slot, int $power, int $fort): array {
    mt_srand(crc32("$window:$slot"));
    // the slot steps the first word on, so no two outposts in one window share a name
    $name = DRIFT_A[(crc32("w$window") + $slot * 5) % count(DRIFT_A)] . ' ' . DRIFT_B[mt_rand(0, count(DRIFT_B) - 1)];
    $p = max(1, $power + mt_rand(-70, 50));
    $f = max(0, min(50, $fort + mt_rand(-3, 3)));
    $stage = [1, 1, 1, 2, 2, 3][mt_rand(0, 5)];
    mt_srand();
    return ['id' => "npc-$window-$slot", 'name' => $name, 'owner' => '', 'fort' => $f, 'stage' => $stage, 'power' => $p, 'fleet' => null, 'haul' => null];
}

// A fleet as the game reported it, kept only if every part of it is well formed.
function fleet_clean($f): string {
    if (!is_array($f)) return '';
    $id = fn($v) => is_string($v) && preg_match('/^[a-z0-9_-]{1,24}$/', $v) ? $v : null;
    $skin = $id($f['skin'] ?? null);
    $pilot = $id($f['pilot'] ?? null);
    $drone = $id($f['drone'] ?? null);
    if ($skin === null || $pilot === null || $drone === null) return '';
    $drones = max(0, min(2, (int)($f['drones'] ?? 0)));
    $methods = [];
    foreach (array_slice(is_array($f['methods'] ?? null) ? $f['methods'] : [], 0, 1 + $drones) as $m) {
        $methods[] = in_array($m, FIRE_METHODS, true) ? $m : 'single';
    }
    return json_encode(['skin' => $skin, 'pilot' => $pilot, 'drone' => $drone, 'drones' => $drones, 'methods' => $methods]);
}

// Whether a stored fleet flies its ship with RAID_DRONES drones: only such fleets raid, strike
// or are raided.
function fleet_full($fleet): bool {
    $f = json_decode((string)$fleet, true);
    return is_array($f) && (int)($f['drones'] ?? 0) >= RAID_DRONES;
}

// What a colony's rovers are carrying: HAUL_SHARE of what it has earned since it was last
// played or last robbed, over HAUL_MAX at most.
function haul_of(array $c, int $now): float {
    $away = max(0, min(HAUL_MAX, $now - max((int)$c['updated'], (int)$c['hauled'])));
    return (float)$c['rate'] * $away * HAUL_SHARE;
}

// A colony as a raider meets it.
function rival(array $c, int $now): array {
    return ['id' => 'p' . $c['player'], 'name' => colony_name($c, $c['owner']), 'owner' => $c['owner'], 'fort' => (int)$c['fort'],
        'stage' => (int)$c['stage'], 'power' => (int)$c['power'], 'fleet' => json_decode((string)$c['fleet'], true) ?: null, 'haul' => haul_of($c, $now),
        'tactic' => in_array($c['tactic'] ?? '', TACTICS, true) ? $c['tactic'] : null];
}

// Raids a player has begun today, and when the count starts over. A raid day runs from
// midnight to midnight UTC, the same for every player.
function raids_flown(PDO $pdo, int $player): array {
    $day = intdiv(time(), 86400) * 86400;
    $q = $pdo->prepare('SELECT COUNT(*) FROM raids WHERE attacker = ? AND started >= ?');
    $q->execute([$player, $day]);
    return [(int)$q->fetchColumn(), $day + 86400];
}

// How many times faster the raider's fleet would strip the rival's health than the rival strips
// its own, with Fleet Power, Fortitude and stage counted on both sides, as the duel does.
function fight_lead(array $mine, array $t): float {
    $edge = fn(float $gap) => max(1 / MAX_EDGE, min(MAX_EDGE, 2 ** ($gap / GAP_HALF)));
    $body = function (int $fort, int $stage) {
        return [(1 + FORT_HP * $fort) * (STAGE_HEALTH[max(1, min(3, $stage))]), min(RESIST_CAP, FORT_RESIST * $fort)];
    };
    $gap = (float)$mine['power'] - (float)$t['power'];
    [$myHp, $myRes] = $body((int)$mine['fort'], (int)$mine['stage']);
    [$theirHp, $theirRes] = $body((int)$t['fort'], (int)$t['stage']);
    return ($myHp / ($edge(-$gap) * (1 - $myRes))) / ($theirHp / ($edge($gap) * (1 - $theirRes)));
}

function raid_limit(?array $colony): int {
    return RAIDS_PER_DAY + (STAGE_RAIDS[(int)($colony['stage'] ?? 1)] ?? 0);
}

// Adds to a weekly board. With `$total` the value is that total's gain since the week began.
function week_add(PDO $pdo, int $player, string $board, float $by, ?float $total = null): void {
    $w = week();
    $now = time();
    if ($total === null) {
        $pdo->prepare('INSERT INTO week_scores (player, board, week, value, updated) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT (player, board, week) DO UPDATE SET value = week_scores.value + excluded.value, updated = excluded.updated')
            ->execute([$player, $board, $w, $by, $now]);
        return;
    }
    // the first report of a week sets the base: the last total reported before it
    $pdo->prepare('INSERT OR IGNORE INTO week_scores (player, board, week, value, base, updated) VALUES (?, ?, ?, 0, ?, ?)')
        ->execute([$player, $board, $w, $by, $now]);
    $pdo->prepare('UPDATE week_scores SET value = ? - base, updated = ? WHERE player = ? AND board = ? AND week = ? AND ? - base > value')
        ->execute([$total, $now, $player, $board, $w, $total]);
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

// The providers set up on this server, each with its keys and addresses.
function providers(): array {
    $f = __DIR__ . '/data/signin.php';
    $keys = is_file($f) ? require $f : [];
    $out = [];
    foreach (PROVIDERS as $k => $p) if (!empty($keys[$k]['id'])) $out[$k] = $keys[$k] + $p;
    return $out;
}

function b64url(string $s): string {
    return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
}

// Google has a fixed secret. Apple's is a short-lived note signed with the developer key.
function client_secret(array $p): string {
    if (isset($p['secret'])) return $p['secret'];
    $head = b64url(json_encode(['alg' => 'ES256', 'kid' => $p['key']]));
    $body = b64url(json_encode(['iss' => $p['team'], 'iat' => time(), 'exp' => time() + 300, 'aud' => 'https://appleid.apple.com', 'sub' => $p['id']]));
    openssl_sign("$head.$body", $der, $p['pem'], OPENSSL_ALGO_SHA256);
    // openssl wraps the signature's two numbers; the note wants them bare, 32 bytes each
    $at = 3;
    $sig = '';
    for ($i = 0; $i < 2; $i++) {
        $len = ord($der[$at]);
        $sig .= str_pad(ltrim(substr($der, $at + 1, $len), "\0"), 32, "\0", STR_PAD_LEFT);
        $at += $len + 2;
    }
    return "$head.$body." . b64url($sig);
}

function ask(string $url, array $fields): array {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query($fields), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12,
        CURLOPT_HTTPHEADER => ['Accept: application/json']]);
    $raw = curl_exec($c);
    $code = curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    $j = json_decode((string)$raw, true);
    if ($code !== 200) error_log('orbit sign-in: ' . parse_url($url, PHP_URL_HOST) . " answered $code " . (is_array($j) ? (string)($j['error'] ?? '') : ''));
    return $code === 200 && is_array($j) ? $j : [];
}

// Trades the provider's code for who the player is: [their id there, a key for ending the link], or
// null. The answer comes straight from the provider over HTTPS, so its claims are checked, not its signature.
function who(array $p, string $code, string $nonce): ?array {
    $r = ask($p['token'], ['grant_type' => 'authorization_code', 'code' => $code, 'client_id' => $p['id'], 'client_secret' => client_secret($p), 'redirect_uri' => SIGNIN_BACK]);
    $part = explode('.', (string)($r['id_token'] ?? ''))[1] ?? '';
    $c = json_decode((string)base64_decode(strtr($part, '-_', '+/')), true);
    if (!is_array($c) || !in_array($c['iss'] ?? '', $p['iss'], true) || ($c['aud'] ?? '') !== $p['id'] || (int)($c['exp'] ?? 0) < time()
        || !hash_equals($nonce, (string)($c['nonce'] ?? '')) || !is_string($c['sub'] ?? null) || $c['sub'] === '') return null;
    return [$c['sub'], isset($p['revoke']) ? ($r['refresh_token'] ?? null) : null];
}

// The sign-in a player came back from, or a refusal. The code came back through their browser and
// the secret never left the game that began it, so a sign-in finishes only where it started.
function signin_of(PDO $pdo, array $b): array {
    $q = $pdo->prepare('SELECT * FROM signins WHERE code_hash = ? AND created > ?');
    $q->execute([hash('sha256', (string)(is_string($b['code'] ?? null) ? $b['code'] : '')), time() - SIGNIN_MINUTES * 60]);
    $s = $q->fetch(PDO::FETCH_ASSOC);
    if (!$s || !is_string($b['secret'] ?? null) || !hash_equals($s['secret_hash'], hash('sha256', $b['secret']))) out(401, ['error' => 'signin_expired']);
    return $s;
}

function signin_done(PDO $pdo, array $s): void {
    $pdo->prepare('DELETE FROM signins WHERE state_hash = ?')->execute([$s['state_hash']]);
}

function link_identity(PDO $pdo, array $s, int $player): void {
    $pdo->prepare('INSERT INTO identities (provider, subject, player, created, refresh) VALUES (?, ?, ?, ?, ?)')
        ->execute([$s['provider'], $s['subject'], $player, time(), $s['refresh']]);
}

function owner_of(PDO $pdo, array $s): ?array {
    $q = $pdo->prepare('SELECT p.* FROM identities i JOIN players p ON p.id = i.player WHERE i.provider = ? AND i.subject = ?');
    $q->execute([$s['provider'], $s['subject']]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

function linked(PDO $pdo, int $player): array {
    $q = $pdo->prepare('SELECT provider FROM identities WHERE player = ? ORDER BY provider DESC');
    $q->execute([$player]);
    return $q->fetchAll(PDO::FETCH_COLUMN);
}

// Tells the provider a link is over, where it asks to be told.
function end_links(PDO $pdo, int $player, string $only = ''): void {
    $q = $pdo->prepare("SELECT * FROM identities WHERE player = ? AND (? = '' OR provider = ?)");
    $q->execute([$player, $only, $only]);
    $all = providers();
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $i) {
        $p = $all[$i['provider']] ?? null;
        if ($p && isset($p['revoke']) && $i['refresh']) ask($p['revoke'], ['client_id' => $p['id'], 'client_secret' => client_secret($p), 'token' => $i['refresh'], 'token_type_hint' => 'refresh_token']);
        $pdo->prepare('DELETE FROM identities WHERE provider = ? AND subject = ?')->execute([$i['provider'], $i['subject']]);
    }
}

// Deletes an account and everything kept with it.
function delete_player(PDO $pdo, int $id): void {
    end_links($pdo, $id);
    $pdo->beginTransaction();
    foreach (['DELETE FROM scores WHERE player = ?', 'DELETE FROM tokens WHERE player = ?', 'DELETE FROM saves WHERE player = ?',
        'DELETE FROM colonies WHERE player = ?', 'DELETE FROM raids WHERE attacker = ?', 'UPDATE raids SET target = NULL WHERE target = ?',
        'DELETE FROM week_scores WHERE player = ?', 'DELETE FROM dread_strikes WHERE player = ?', 'DELETE FROM dread_claims WHERE player = ?',
        'DELETE FROM players WHERE id = ?'] as $sql) {
        $pdo->prepare($sql)->execute([$id]);
    }
    $pdo->commit();
}

// Refuses once an address has made its share of new accounts this hour.
function join_limit(PDO $pdo): void {
    $pdo->prepare('DELETE FROM joins WHERE at < ?')->execute([time() - 3600]);
    $q = $pdo->prepare('SELECT COUNT(*) FROM joins WHERE addr = ?');
    $q->execute([addr()]);
    if ((int)$q->fetchColumn() >= JOINS_PER_HOUR) out(429, ['error' => 'slow_down']);
}

// Sends the player's browser back to the game. The app is opened by a link, with a button in case
// the browser won't follow it by itself.
function go_back(string $back, array $q): never {
    $url = (RETURNS[$back] ?? RETURNS['web']) . http_build_query($q);
    header('Referrer-Policy: no-referrer');
    if ($back !== 'app') {
        header("Location: $url", true, 303);
        exit;
    }
    page('Almost There', 'Taking you back to Orbit Homestead. If nothing happens, use the button.', $url);
}

function page(string $title, string $line, string $url = ''): never {
    header('Content-Type: text/html; charset=utf-8');
    $h = fn(string $s) => htmlspecialchars($s, ENT_QUOTES);
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . $h($title) . '</title>'
        . '<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;box-sizing:border-box;background:#5a44c8;color:#fff;font:600 1.1rem/1.5 system-ui,sans-serif;text-align:center}'
        . 'h1{margin:0;font-size:1.7rem}p{margin:0;max-width:26em}a{justify-self:center;background:#ffc93c;color:#2b1650;padding:14px 22px;border-radius:14px;text-decoration:none}</style></head><body>'
        . '<h1>' . $h($title) . '</h1><p>' . $h($line) . '</p>' . ($url ? '<a href="' . $h($url) . '">Back to Orbit Homestead</a><script>location.href=' . json_encode($url, JSON_HEX_TAG) . '</script>' : '') . '</body></html>';
    exit;
}

function good_password($pw): string {
    if (!is_string($pw) || mb_strlen($pw) < MIN_PASSWORD || strlen($pw) > 200) out(400, ['error' => 'bad_password']);
    return $pw;
}

// An email address, or '' for none; refuses one that isn't an address, and refuses none at
// all when $needed.
function good_email($email, bool $needed = false): string {
    $email = trim((string)($email ?? ''));
    if ($email === '') {
        if ($needed) out(400, ['error' => 'no_email']);
        return '';
    }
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
    if (rude($name)) out(400, ['error' => 'blocked_name']);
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
        if (rude($name)) out(400, ['error' => 'blocked_name']);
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
        $email = good_email($b['email'] ?? '', true);
        $addr = addr();
        $now = time();
        join_limit($pdo);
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
        $email = good_email($b['email'] ?? '', true);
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
        $email = good_email($b['email'] ?? '', true);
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

    // deletes the signed-in account: its name, password, email, linked sign-ins, devices, save and scores
    if ($a === 'delete' && $post) {
        $p = player($pdo, body()['token'] ?? null);
        if (!$p) out(401, ['error' => 'unknown_player']);
        delete_player($pdo, (int)$p['id']);
        out(200, ['ok' => true]);
    }

    // the same from the web page, for a player who no longer has the game
    if ($a === 'delete_web' && $post) {
        $b = body();
        if (isset($b['code'])) {
            $s = signin_of($pdo, $b);
            $p = owner_of($pdo, $s);
            signin_done($pdo, $s);
            if (!$p) out(404, ['error' => 'no_account']);
        } else {
            limited($pdo, 'login_addr', addr());
            $p = by_name($pdo, $b['name'] ?? '');
            $who = $p ? (string)$p['id'] : 'none';
            limited($pdo, 'login_name', $who);
            if (!$p || !$p['pass_hash'] || !is_string($b['password'] ?? null) || !password_verify($b['password'], $p['pass_hash'])) {
                attempt($pdo, 'login_addr', addr());
                attempt($pdo, 'login_name', $who);
                out(401, ['error' => 'wrong']);
            }
        }
        delete_player($pdo, (int)$p['id']);
        out(200, ['ok' => true]);
    }

    if ($a === 'providers') out(200, ['providers' => array_keys(providers())]);

    if ($a === 'oauth_begin' && $post) {
        $b = body();
        $name = is_string($b['provider'] ?? null) ? $b['provider'] : '';
        $p = providers()[$name] ?? null;
        $back = is_string($b['back'] ?? null) ? $b['back'] : '';
        if (!$p || !isset(RETURNS[$back])) out(400, ['error' => 'no_provider']);
        limited($pdo, 'signin_addr', addr());
        attempt($pdo, 'signin_addr', addr());
        $pdo->prepare('DELETE FROM signins WHERE created < ?')->execute([time() - SIGNIN_MINUTES * 60]);
        [$state, $nonce, $secret] = [bin2hex(random_bytes(24)), bin2hex(random_bytes(16)), bin2hex(random_bytes(32))];
        $pdo->prepare('INSERT INTO signins (state_hash, provider, nonce, secret_hash, back, created) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([hash('sha256', $state), $name, $nonce, hash('sha256', $secret), $back, time()]);
        $q = ['client_id' => $p['id'], 'redirect_uri' => SIGNIN_BACK, 'response_type' => 'code', 'state' => $state, 'nonce' => $nonce] + ($p['scope'] ? ['scope' => $p['scope']] : []) + $p['more'];
        out(200, ['url' => $p['auth'] . '?' . http_build_query($q), 'secret' => $secret]);
    }

    if ($a === 'oauth_back') {
        $q = $pdo->prepare('SELECT * FROM signins WHERE state_hash = ? AND created > ? AND code_hash IS NULL');
        $q->execute([hash('sha256', is_string($_GET['state'] ?? null) ? $_GET['state'] : ''), time() - SIGNIN_MINUTES * 60]);
        $s = $q->fetch(PDO::FETCH_ASSOC);
        if (!$s) page('That Sign-In Has Expired', 'Go back to Orbit Homestead and try again.');
        $p = providers()[$s['provider']] ?? null;
        if (isset($_GET['error']) || !$p) {
            signin_done($pdo, $s);
            go_back($s['back'], ['error' => in_array($_GET['error'] ?? '', ['access_denied', 'user_cancelled_authorize'], true) ? 'signin_cancelled' : 'signin_failed']);
        }
        $who = who($p, is_string($_GET['code'] ?? null) ? $_GET['code'] : '', $s['nonce']);
        if (!$who) {
            signin_done($pdo, $s);
            go_back($s['back'], ['error' => 'signin_failed']);
        }
        $code = bin2hex(random_bytes(24));
        $pdo->prepare('UPDATE signins SET code_hash = ?, subject = ?, refresh = ? WHERE state_hash = ?')->execute([hash('sha256', $code), $who[0], $who[1], $s['state_hash']]);
        go_back($s['back'], ['code' => $code]);
    }

    if ($a === 'oauth_finish' && $post) {
        $b = body();
        $s = signin_of($pdo, $b);
        $own = owner_of($pdo, $s);
        // signed in already: link it to this account
        if (isset($b['token'])) {
            [$p] = signed($pdo, $b['token']);
            if ($own && (int)$own['id'] !== (int)$p['id']) {
                signin_done($pdo, $s);
                out(409, ['error' => 'linked_elsewhere']);
            }
            if (!$own) {
                if (in_array($s['provider'], linked($pdo, (int)$p['id']), true)) out(409, ['error' => 'has_link']);
                link_identity($pdo, $s, (int)$p['id']);
            }
            signin_done($pdo, $s);
            out(200, ['linked' => linked($pdo, (int)$p['id'])]);
        }
        if ($own) {
            $token = sign_in($pdo, (int)$own['id'], $b);
            signin_done($pdo, $s);
            out(200, ['name' => $own['name'], 'token' => $token]);
        }
        if (!isset($b['name'])) out(200, ['new' => true]);
        $name = valid_name($b['name']);
        join_limit($pdo);
        $pdo->beginTransaction();
        try {
            $pdo->prepare('INSERT INTO players (name, name_key, token_hash, created) VALUES (?, ?, ?, ?)')
                ->execute([$name, strtolower($name), hash('sha256', bin2hex(random_bytes(32))), time()]);
        } catch (PDOException $e) {
            $pdo->rollBack();
            out(409, ['error' => 'taken']);
        }
        $id = (int)$pdo->lastInsertId();
        link_identity($pdo, $s, $id);
        $pdo->prepare('INSERT INTO joins (addr, at) VALUES (?, ?)')->execute([addr(), time()]);
        $token = new_token($pdo, $id, device_label($b['device'] ?? ''));
        signin_done($pdo, $s);
        $pdo->commit();
        out(200, ['name' => $name, 'token' => $token]);
    }

    if ($a === 'oauth_unlink' && $post) {
        $b = body();
        [$p] = signed($pdo, $b['token'] ?? null);
        $has = linked($pdo, (int)$p['id']);
        $one = is_string($b['provider'] ?? null) ? $b['provider'] : '';
        // the last way into an account can't be taken off it
        if (in_array($one, $has, true) && count($has) === 1 && !$p['pass_hash']) out(409, ['error' => 'last_way']);
        if ($one !== '') end_links($pdo, (int)$p['id'], $one);
        out(200, ['linked' => linked($pdo, (int)$p['id'])]);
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
        out(200, ['name' => $p['name'], 'hasPassword' => (bool)$p['pass_hash'], 'hasEmail' => (bool)$p['email'], 'linked' => linked($pdo, (int)$p['id']), 'ranks' => $ranks]);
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
        $had = $pdo->prepare('SELECT value FROM scores WHERE player = ? AND board = ?');
        foreach (BOARDS as $board => $cap) {
            if (in_array($board, SERVER_BOARDS, true)) continue;
            if ($board === 'credits' && !econ_now()) continue;
            $v = $stats[$board] ?? null;
            if (!is_int($v) && !is_float($v)) continue;
            if (!is_finite((float)$v) || $v < 0 || $v > $cap) continue;
            if (in_array($board, WEEKLY, true)) {
                $had->execute([$p['id'], $board]);
                $before = $had->fetchColumn();
                week_add($pdo, (int)$p['id'], $board, $before === false ? (float)$v : (float)$before, (float)$v);
            }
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

    // Performance reports from a device that has them switched on in the Developer panel. Each
    // one is kept as a line in data/perf.jsonl; at PERF_MAX_BYTES the file starts over, with the
    // full one kept beside it as perf.old.jsonl.
    if ($a === 'perf' && $post) {
        $b = body(PERF_BODY_BYTES);
        $id = (string)($b['id'] ?? '');
        if (!preg_match('/^[0-9a-f]{8}$/', $id) || !is_array($b['samples'] ?? null) || count($b['samples']) > 40) out(400, ['error' => 'bad_report']);
        limited($pdo, 'perf', addr());
        attempt($pdo, 'perf', addr());
        $file = __DIR__ . '/data/perf.jsonl';
        if (is_file($file) && filesize($file) > PERF_MAX_BYTES) rename($file, __DIR__ . '/data/perf.old.jsonl');
        file_put_contents($file, json_encode(['at' => gmdate('Y-m-d H:i:s'), 'report' => $b]) . "\n", FILE_APPEND | LOCK_EX);
        out(200, ['ok' => true]);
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
        // a game on scale 1 can't read a save on today's
        if ($data !== false && !econ_now() && (int)(json_decode($data, true)['ev'] ?? 1) >= ECON) out(426, ['error' => 'update_needed']);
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
        if (!econ_now()) {
            $q = $pdo->prepare('SELECT data FROM saves WHERE player = ?');
            $q->execute([$p['id']]);
            if ((int)(json_decode((string)$q->fetchColumn(), true)['ev'] ?? 1) >= ECON) out(426, ['error' => 'update_needed']);
        }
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
        $weekly = !empty($_GET['week']) && in_array($board, WEEKLY, true);
        // the weekly boards read this week's rows of week_scores in place of the all-time scores
        $from = $weekly ? 'week_scores s' : 'scores s';
        $where = $weekly ? 's.board = ? AND s.week = ? AND s.value > 0' : 's.board = ? AND s.value > 0';
        $args = $weekly ? [$board, week()] : [$board];
        $q = $pdo->prepare("SELECT p.name, s.value, c.name AS colony FROM $from JOIN players p ON p.id = s.player
            LEFT JOIN colonies c ON c.player = s.player WHERE $where ORDER BY s.value DESC, s.updated ASC LIMIT " . TOP);
        $q->execute($args);
        $rows = [];
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $i => $r) {
            $rows[] = ['rank' => $i + 1, 'name' => $r['name'], 'value' => (float)$r['value'], 'colony' => (string)($r['colony'] ?? '')];
        }
        $me = null;
        $p = player($pdo, $_GET['token'] ?? null);
        if ($p) {
            $q = $pdo->prepare("SELECT s.value, s.updated FROM $from WHERE s.player = ? AND $where");
            $q->execute(array_merge([$p['id']], $args));
            if ($s = $q->fetch(PDO::FETCH_ASSOC)) {
                $q = $pdo->prepare("SELECT COUNT(*) FROM $from WHERE $where AND (s.value > ? OR (s.value = ? AND s.updated < ?))");
                $q->execute(array_merge($args, [$s['value'], $s['value'], $s['updated']]));
                $me = ['rank' => (int)$q->fetchColumn() + 1, 'name' => $p['name'], 'value' => (float)$s['value']];
            } else $me = ['rank' => null, 'name' => $p['name'], 'value' => 0];
        }
        $total = $pdo->prepare("SELECT COUNT(*) FROM $from WHERE $where");
        $total->execute($args);
        out(200, ['rows' => $rows, 'me' => $me, 'players' => (int)$total->fetchColumn()]);
    }

    // ---- colonies and raids
    // a player's colony card, for anyone to read
    if ($a === 'card') {
        $p = by_name($pdo, $_GET['name'] ?? null);
        if (!$p) out(404, ['error' => 'unknown_player']);
        $c = colony_of($pdo, (int)$p['id']);
        $q = $pdo->prepare('SELECT board, value FROM scores WHERE player = ?');
        $q->execute([$p['id']]);
        $sc = $q->fetchAll(PDO::FETCH_KEY_PAIR);
        out(200, [
            'name' => $p['name'], 'colony' => colony_name($c, $p['name']), 'since' => (int)$p['created'],
            'sector' => max((int)($sc['sector'] ?? 0), $c && !(int)$c['hidden'] ? (int)$c['sector'] : 0), 'weapon' => (int)($sc['weapon'] ?? 0), 'crops' => (float)($sc['crops'] ?? 0),
            'built' => (bool)$c, 'stage' => (int)($c['stage'] ?? 0), 'fort' => (int)($c['fort'] ?? 0), 'green' => (int)($c['green'] ?? 0),
            'civ' => (int)($c['civ'] ?? 0), 'won' => (int)($c['won'] ?? 0), 'safe' => $c && (int)$c['safe_until'] > time(),
        ]);
    }

    // The game reporting its colony. Until it is named it goes by its owner (colony_name); a name
    // once given is never blanked, and changes at most once every COLONY_RENAME_DAYS days.
    if ($a === 'colony' && $post) {
        $b = body();
        [$p] = signed($pdo, $b['token'] ?? null);
        $name = preg_replace('/\s+/', ' ', trim((string)($b['name'] ?? '')));
        if ($name !== '') {
            if (!preg_match('/^[A-Za-z0-9_\' ]{3,' . COLONY_NAME_MAX . '}$/', $name)) out(400, ['error' => 'bad_name']);
            if (rude($name)) out(400, ['error' => 'blocked_name']);
        }
        $q = $pdo->prepare('SELECT name, renamed FROM colonies WHERE player = ?');
        $q->execute([$p['id']]);
        $was = $q->fetch(PDO::FETCH_ASSOC) ?: ['name' => '', 'renamed' => 0];
        $renamed = (int)$was['renamed'];
        if ($name === '') $name = $was['name'];
        elseif ($was['name'] !== '' && $name !== $was['name']) {
            $wait = $renamed + COLONY_RENAME_DAYS * 86400 - time();
            if ($wait > 0) out(400, ['error' => 'rename_wait', 'wait' => $wait]);
            $renamed = time();
        }
        $n = fn(string $k, int $max) => max(0, min($max, (int)($b[$k] ?? 0)));
        // a hidden colony (a save changed with the game's testing tools) meets only drifting
        // outposts, is never listed for others and stays off the boards
        $rate = is_int($b['rate'] ?? null) || is_float($b['rate'] ?? null) ? (float)$b['rate'] : 0.0;
        if (!is_finite($rate) || $rate < 0) $rate = 0.0;
        // how the colony's fleet fights when it is raided
        $tactic = in_array($b['tactic'] ?? null, TACTICS, true) ? $b['tactic'] : '';
        $pdo->prepare('INSERT INTO colonies (player, name, fort, green, civ, stage, sector, updated, hidden, power, fleet, rate, tactic, renamed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (player) DO UPDATE SET name = excluded.name, renamed = excluded.renamed, fort = excluded.fort, green = excluded.green, civ = excluded.civ,
            stage = excluded.stage, sector = excluded.sector, updated = excluded.updated, hidden = excluded.hidden,
            power = excluded.power, fleet = excluded.fleet, rate = excluded.rate, tactic = excluded.tactic')
            ->execute([$p['id'], $name, $n('fort', 50), $n('green', 50), $n('civ', 50), max(1, $n('stage', 3)), max(1, $n('sector', 1000000)), time(), empty($b['hidden']) ? 0 : 1,
                $n('power', 100000), fleet_clean($b['fleet'] ?? null), min($rate, 1e300), $tactic, $renamed]);
        out(200, ['name' => $name, 'colony' => colony_name(['name' => $name], $p['name'])]);
    }

    // Colonies to raid: those in the player's own strength class, closest in Fleet Power first,
    // that aren't being left alone and that this player hasn't raided in the last day, topped up
    // with drifting outposts.
    if ($a === 'outposts') {
        [$p] = signed($pdo, $_GET['token'] ?? null);
        $mine = colony_of($pdo, (int)$p['id']);
        if (!$mine) out(409, ['error' => 'no_colony']);
        $now = time();
        $q = $pdo->prepare('SELECT target_key FROM raids WHERE attacker = ? AND started > ?');
        $q->execute([$p['id'], $now - 86400]);
        $done = array_flip($q->fetchAll(PDO::FETCH_COLUMN));
        $q = $pdo->prepare('SELECT c.*, p.name AS owner FROM colonies c JOIN players p ON p.id = c.player
            WHERE c.player != ? AND c.safe_until < ? AND c.updated > ? AND c.hidden = 0 AND c.power >= ? AND c.power < ?
            AND c.fleet LIKE ? ORDER BY ABS(c.power - ?) LIMIT 20');
        $from = intdiv((int)$mine['power'], CLASS_WIDTH) * CLASS_WIDTH;
        $q->execute([$p['id'], $now, $now - 30 * 86400, $from, $from + CLASS_WIDTH, '%"drones":' . RAID_DRONES . '%', $mine['power']]);
        $list = [];
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $c) {
            if (count($list) >= OUTPOSTS || (int)$mine['hidden']) break;
            if (isset($done['p' . $c['player']])) continue;
            $list[] = rival($c, $now);
        }
        $window = intdiv($now, OUTPOST_WINDOW);
        for ($slot = 0; count($list) < OUTPOSTS && $slot < OUTPOSTS * 3; $slot++) {
            $d = drifter($window, $slot, (int)$mine['power'], (int)$mine['fort']);
            if (!isset($done[$d['id']])) $list[] = $d;
        }
        [$flown, $next] = raids_flown($pdo, (int)$p['id']);
        $limit = raid_limit($mine);
        out(200, ['outposts' => $list, 'left' => max(0, $limit - $flown), 'limit' => $limit, 'nextAt' => $flown >= $limit ? $next : 0, 'resetAt' => $next,
            'changeAt' => ($window + 1) * OUTPOST_WINDOW, 'won' => (int)$mine['won']]);
    }

    // Begins a raid and hands back the fleet to fight and what its rovers carry, as they stand now.
    if ($a === 'raid_start' && $post) {
        $b = body();
        [$p] = signed($pdo, $b['token'] ?? null);
        $mine = colony_of($pdo, (int)$p['id']);
        if (!$mine) out(409, ['error' => 'no_colony']);
        $key = is_string($b['target'] ?? null) ? $b['target'] : '';
        $now = time();
        if (!fleet_full($mine['fleet'])) out(409, ['error' => 'fleet_short']);
        [$flown] = raids_flown($pdo, (int)$p['id']);
        if ($flown >= raid_limit($mine)) out(429, ['error' => 'no_raids_left']);
        $q = $pdo->prepare('SELECT COUNT(*) FROM raids WHERE attacker = ? AND target_key = ? AND started > ?');
        $q->execute([$p['id'], $key, $now - 86400]);
        if ((int)$q->fetchColumn() > 0) out(409, ['error' => 'raided_today']);
        $target = null;
        if (preg_match('/^npc-(\d+)-(\d+)$/', $key, $m)) {
            $window = intdiv($now, OUTPOST_WINDOW);
            if ((int)$m[1] < $window - 1 || (int)$m[1] > $window || (int)$m[2] >= OUTPOSTS * 3) out(404, ['error' => 'gone']);
            $t = drifter((int)$m[1], (int)$m[2], (int)$mine['power'], (int)$mine['fort']);
        } elseif (preg_match('/^p(\d+)$/', $key, $m) && (int)$m[1] !== (int)$p['id']) {
            $q = $pdo->prepare('SELECT c.*, p.name AS owner FROM colonies c JOIN players p ON p.id = c.player WHERE c.player = ?');
            $q->execute([(int)$m[1]]);
            $c = $q->fetch(PDO::FETCH_ASSOC);
            if (!$c || (int)$c['hidden'] || (int)$mine['hidden'] || !fleet_full($c['fleet'])) out(404, ['error' => 'gone']);
            if ((int)$c['safe_until'] > $now) out(409, ['error' => 'protected', 'until' => (int)$c['safe_until']]);
            $target = (int)$c['player'];
            $t = rival($c, $now);
        } else out(400, ['error' => 'bad_target']);
        $pdo->prepare('INSERT INTO raids (attacker, target, target_key, fort, started, haul, lead) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$p['id'], $target, $key, $t['fort'], $now, (float)($t['haul'] ?? 0), fight_lead($mine, $t)]);
        out(200, ['raid' => (int)$pdo->lastInsertId(), 'target' => $t]);
    }

    // The raid's result. A win empties the beaten colony's rovers, leaves it alone for a while
    // and goes on the boards.
    if ($a === 'raid_end' && $post) {
        $b = body();
        [$p] = signed($pdo, $b['token'] ?? null);
        $q = $pdo->prepare('SELECT * FROM raids WHERE id = ? AND attacker = ? AND ended = 0');
        $q->execute([(int)($b['raid'] ?? 0), $p['id']]);
        $r = $q->fetch(PDO::FETCH_ASSOC);
        if (!$r) out(404, ['error' => 'unknown_raid']);
        $now = time();
        $took = $now - (int)$r['started'];
        $won = !empty($b['won']) && $took >= RAID_MIN && $took <= RAID_MAX;
        $mine = colony_of($pdo, (int)$p['id']);
        $counts = $won && empty($mine['hidden']);
        // an easy win still robs the rival, but stays off the Raids board
        $board = $counts && (float)$r['lead'] < EVEN_BAND;
        $pdo->beginTransaction();
        // only the first answer for a raid counts
        $end = $pdo->prepare('UPDATE raids SET ended = ?, won = ? WHERE id = ? AND ended = 0');
        $end->execute([$now, $won ? 1 : 0, $r['id']]);
        if ($end->rowCount() < 1) {
            $pdo->rollBack();
            out(404, ['error' => 'unknown_raid']);
        }
        if ($counts && $r['target'] !== null) $pdo->prepare('UPDATE colonies SET safe_until = ?, hauled = ? WHERE player = ?')->execute([$now + PROTECT, $now, $r['target']]);
        if ($board) {
            $pdo->prepare('UPDATE colonies SET won = won + 1 WHERE player = ?')->execute([$p['id']]);
            $pdo->prepare('INSERT INTO scores (player, board, value, updated) VALUES (?, \'raids\', 1, ?)
                ON CONFLICT (player, board) DO UPDATE SET value = scores.value + 1, updated = excluded.updated')->execute([$p['id'], $now]);
            week_add($pdo, (int)$p['id'], 'raids', 1);
        }
        $pdo->commit();
        $mine = colony_of($pdo, (int)$p['id']);
        out(200, ['ok' => true, 'counted' => $won, 'board' => $board, 'won' => (int)($mine['won'] ?? 0), 'haul' => $counts ? (float)$r['haul'] : 0]);
    }

    // Raids this colony has lost since the game last asked, oldest first.
    if ($a === 'inbox' && $post) {
        [$p] = signed($pdo, body()['token'] ?? null);
        $q = $pdo->prepare('SELECT r.id, r.attacker, r.ended, r.haul, p.name AS by, c.name AS colony FROM raids r JOIN players p ON p.id = r.attacker
            LEFT JOIN colonies c ON c.player = r.attacker WHERE r.target = ? AND r.won = 1 AND r.seen = 0 ORDER BY r.ended LIMIT 10');
        $q->execute([$p['id']]);
        $rows = [];
        foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $rows[] = ['by' => $r['by'], 'colony' => colony_name(['name' => (string)($r['colony'] ?? '')], $r['by']), 'at' => (int)$r['ended'], 'id' => 'p' . $r['attacker'], 'took' => (float)$r['haul']];
        }
        $pdo->prepare('UPDATE raids SET seen = 1 WHERE target = ? AND won = 1 AND seen = 0')->execute([$p['id']]);
        $mine = colony_of($pdo, (int)$p['id']);
        out(200, ['raids' => $rows, 'safeUntil' => (int)($mine['safe_until'] ?? 0)]);
    }

    // The weekly dreadnought as this player sees it.
    if ($a === 'dread') {
        [$p] = signed($pdo, $_GET['token'] ?? null);
        out(200, dread_state($pdo, (int)$p['id']));
    }

    // Begins the day's strike on the dreadnought.
    if ($a === 'dread_start' && $post) {
        [$p] = signed($pdo, body()['token'] ?? null);
        $mine = colony_of($pdo, (int)$p['id']);
        if (!$mine) out(409, ['error' => 'no_colony']);
        if (!fleet_full($mine['fleet'])) out(409, ['error' => 'fleet_short']);
        $s = dread_state($pdo, (int)$p['id']);
        if ($s['felled']) out(409, ['error' => 'felled']);
        if ($s['struckToday']) out(429, ['error' => 'struck_today', 'nextAt' => $s['nextAt']]);
        $ins = $pdo->prepare('INSERT OR IGNORE INTO dread_strikes (player, week, started) VALUES (?, ?, ?)');
        $ins->execute([$p['id'], week(), time()]);
        if ($ins->rowCount() < 1) out(429, ['error' => 'struck_today', 'nextAt' => $s['nextAt']]);
        out(200, ['strike' => (int)$pdo->lastInsertId()]);
    }

    // The strike's result: its Hull Damage comes off the shared hull. A colony changed with the
    // game's testing tools leaves the hull as it was.
    if ($a === 'dread_end' && $post) {
        $b = body();
        [$p] = signed($pdo, $b['token'] ?? null);
        $q = $pdo->prepare('SELECT * FROM dread_strikes WHERE id = ? AND player = ? AND ended = 0');
        $q->execute([(int)($b['strike'] ?? 0), $p['id']]);
        $r = $q->fetch(PDO::FETCH_ASSOC);
        $q->closeCursor();
        if (!$r) out(404, ['error' => 'unknown_strike']);
        $now = time();
        $took = $now - (int)$r['started'];
        $mine = colony_of($pdo, (int)$p['id']);
        $raw = is_int($b['damage'] ?? null) || is_float($b['damage'] ?? null) ? (float)$b['damage'] : 0.0;
        $counts = $took >= RAID_MIN && $took <= RAID_MAX && empty($mine['hidden']) && is_finite($raw);
        $dealt = $counts ? max(0.0, min(DREAD_STRIKE_MAX, $raw)) : 0.0;
        $pdo->beginTransaction();
        // only the first answer for a strike counts
        $end = $pdo->prepare('UPDATE dread_strikes SET ended = ?, damage = ? WHERE id = ? AND ended = 0');
        $end->execute([$now, $dealt, $r['id']]);
        if ($end->rowCount() < 1) {
            $pdo->rollBack();
            out(404, ['error' => 'unknown_strike']);
        }
        $pdo->prepare('UPDATE dreads SET damage = MIN(hull, damage + ?) WHERE week = ?')->execute([$dealt, $r['week']]);
        $pdo->prepare('UPDATE dreads SET felled = ? WHERE week = ? AND felled = 0 AND damage >= hull')->execute([$now, $r['week']]);
        $pdo->commit();
        out(200, ['scored' => $dealt] + dread_state($pdo, (int)$p['id']));
    }

    // Marks a felled dreadnought's bounty as claimed by this player. The answer lists the weeks
    // claimed (`claimed`), and the game pays each one once, so asking again is safe.
    if ($a === 'dread_claim' && $post) {
        [$p] = signed($pdo, body()['token'] ?? null);
        $week = dread_owed($pdo, (int)$p['id']);
        if ($week !== '') $pdo->prepare('INSERT OR IGNORE INTO dread_claims (player, week, at) VALUES (?, ?, ?)')->execute([$p['id'], $week, time()]);
        $s = dread_state($pdo, (int)$p['id']);
        if (!$s['claimed']) out(409, ['error' => 'nothing_owed']);
        out(200, ['ok' => true] + $s);
    }
    out(404, ['error' => 'unknown_action']);
} catch (Throwable $e) {
    error_log('orbit leaderboard: ' . $e->getMessage());
    out(500, ['error' => 'server']);
}
