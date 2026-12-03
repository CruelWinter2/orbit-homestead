<?php
// Orbit Homestead leaderboard. One file, one SQLite database in ./data (closed to the web).
//   POST ?a=join    {"name": "..."}                      -> {"name", "token"} or 409 if taken
//   POST ?a=submit  {"token", "stats": {board: value}}    -> {"ok": true}
//   GET  ?a=top&board=sector[&token=...]                 -> {"rows": [...], "me": {...}|null}
// Boards and their sanity caps are listed in BOARDS. Names are unique ignoring case.

declare(strict_types=1);

const BOARDS = [
    'sector' => 1e6,   // furthest sector ever reached
    'credits' => 1e300, // credits earned in total
    'weapon' => 1000,  // strongest weapon rank owned
    'charts' => 1e9,   // Star Charts
    'crops' => 1e9,    // crops harvested
];
const TOP = 50;
const SUBMIT_GAP = 20;        // seconds between submissions from one player
const JOINS_PER_HOUR = 5;     // new names per address per hour
const BLOCKED = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'rape', 'nazi', 'hitler', 'whore', 'slut', 'retard', 'admin', 'moderator', 'official'];

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;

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
    return $pdo;
}

function body(): array {
    $raw = file_get_contents('php://input', false, null, 0, 4096);
    $j = json_decode($raw ?: '', true);
    return is_array($j) ? $j : [];
}

function player(PDO $pdo, $token): ?array {
    if (!is_string($token) || !preg_match('/^[0-9a-f]{64}$/', $token)) return null;
    $q = $pdo->prepare('SELECT * FROM players WHERE token_hash = ?');
    $q->execute([hash('sha256', $token)]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}

$a = $_GET['a'] ?? '';
try {
    $pdo = db();
    if ($a === 'join' && $_SERVER['REQUEST_METHOD'] === 'POST') {
        $name = trim((string)(body()['name'] ?? ''));
        $name = preg_replace('/\s+/', ' ', $name);
        if (!preg_match('/^[A-Za-z0-9_ ]{3,16}$/', $name)) out(400, ['error' => 'bad_name']);
        $key = strtolower($name);
        $flat = str_replace([' ', '_'], '', strtr($key, '013457', 'oieast'));
        foreach (BLOCKED as $w) if (str_contains($flat, $w)) out(400, ['error' => 'blocked_name']);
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
