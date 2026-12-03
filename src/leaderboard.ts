// Online leaderboards. A player joins with a unique username; the server hands back a key that
// is kept in the save and proves the scores are theirs. Scores go up when the board is opened
// and every few minutes while playing. Saves changed with the developer panel never post.
import type { Game } from './game';
import { fmt, say } from './format';

const API = 'https://cruelwinter.org/orbit-api/index.php';
const SUBMIT_EVERY = 5 * 60 * 1000;

type BoardId = 'sector' | 'credits' | 'weapon' | 'charts' | 'crops';
const BOARDS: { id: BoardId; tab: string; title: string; unit: (n: number) => string; spoken: (n: number) => string }[] = [
  { id: 'sector', tab: 'Sector', title: 'Furthest sector', unit: (n) => `Sector ${fmt(n)}`, spoken: (n) => `sector ${say(n)}` },
  { id: 'credits', tab: 'Credits', title: 'Credits earned', unit: (n) => fmt(n), spoken: (n) => `${say(n)} credits` },
  { id: 'weapon', tab: 'Weapon', title: 'Strongest weapon', unit: (n) => `Rank ${n}`, spoken: (n) => `weapon rank ${n}` },
  { id: 'charts', tab: 'Charts', title: 'Star Charts', unit: (n) => fmt(n), spoken: (n) => `${say(n)} Star Charts` },
  { id: 'crops', tab: 'Crops', title: 'Crops harvested', unit: (n) => fmt(n), spoken: (n) => `${say(n)} crops` },
];

interface Row { rank: number | null; name: string; value: number }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

async function call(action: string, init?: { body?: unknown; query?: Record<string, string> }) {
  const q = new URLSearchParams({ a: action, ...(init?.query ?? {}) });
  const res = await fetch(`${API}?${q}`, init?.body === undefined ? { cache: 'no-store' } : {
    method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

export function initLeaderboard(o: {
  game: Game;
  dlg: HTMLDialogElement;
  save: () => void;
  speak: (t: string) => void;
}) {
  const { game, dlg } = o;
  const body = dlg.querySelector<HTMLElement>('.sheet-body')!;
  let board: BoardId = 'sector';
  let lastSubmit = 0;

  const stats = () => {
    const s = game.s;
    const tiers = [...Object.keys(s.weapons).map(Number).filter((t) => s.weapons[t] > 0), ...s.slots.filter((t): t is number => t !== null)];
    return {
      sector: s.maxSector,
      credits: Math.floor(s.totalEarned),
      weapon: tiers.length ? Math.max(...tiers) + 1 : 0,
      charts: s.charts,
      crops: Object.values(s.home.grown).reduce((a, b) => a + b, 0),
    };
  };

  async function submit(force = false) {
    const b = game.s.board;
    if (!b.token || game.s.devUsed) return;
    if (!force && Date.now() - lastSubmit < SUBMIT_EVERY) return;
    lastSubmit = Date.now();
    try {
      const r = await call('submit', { body: { token: b.token, stats: stats() } });
      // the server doesn't know this key: drop it so the player can join again
      if (r.status === 401) {
        game.s.board = { name: '', token: '' };
        o.save();
      }
    } catch {
      // offline: try again next time
    }
  }

  function joinForm() {
    const wrap = el('div', 'lb-join');
    wrap.append(
      el('p', 'hint', 'Pick a username to compare your progress with other players. It is shown on the leaderboards and can’t be changed later.'),
    );
    const label = el('label', 'lb-label', 'Username');
    const input = el('input', 'lb-input');
    input.type = 'text';
    input.maxLength = 16;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.id = 'lb-name';
    label.htmlFor = 'lb-name';
    const rules = el('small', 'lb-rules', '3 to 16 letters, numbers, spaces or _');
    rules.id = 'lb-rules';
    input.setAttribute('aria-describedby', 'lb-rules lb-msg');
    const msg = el('p', 'lb-msg');
    msg.id = 'lb-msg';
    msg.setAttribute('role', 'status');
    const btn = el('button', 'primary lb-go', 'Join the leaderboards');
    btn.type = 'button';
    const go = async () => {
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z0-9_ ]{3,16}$/.test(name)) {
        msg.textContent = 'Use 3 to 16 letters, numbers, spaces or _.';
        input.focus();
        return;
      }
      btn.disabled = true;
      msg.textContent = 'Joining…';
      try {
        const r = await call('join', { body: { name } });
        if (r.status === 200 && r.data.token) {
          game.s.board = { name: r.data.name, token: r.data.token };
          o.save();
          o.speak(`Joined as ${r.data.name}.`);
          await submit(true);
          render();
          return;
        }
        msg.textContent = r.data.error === 'taken' ? `${name} is taken. Try another name.`
          : r.data.error === 'blocked_name' ? 'That name isn’t allowed. Try another.'
            : r.data.error === 'slow_down' ? 'Too many new names from here. Try again in an hour.'
              : 'Couldn’t join right now. Try again in a moment.';
      } catch {
        msg.textContent = 'Couldn’t reach the leaderboards. Check your connection and try again.';
      }
      btn.disabled = false;
      input.focus();
    };
    btn.onclick = go;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') go();
    };
    wrap.append(label, input, rules, btn, msg);
    if (game.s.devUsed) msg.textContent = 'This save was changed with developer tools, so its scores won’t be posted.';
    return wrap;
  }

  function tabs() {
    const t = el('div', 'tabs small lb-tabs');
    t.setAttribute('role', 'tablist');
    for (const b of BOARDS) {
      const k = el('button', 'tab', b.tab);
      k.type = 'button';
      k.setAttribute('role', 'tab');
      k.setAttribute('aria-label', b.title);
      k.setAttribute('aria-selected', String(board === b.id));
      k.onclick = () => {
        board = b.id;
        render();
        dlg.querySelector<HTMLElement>('.lb-tabs [aria-selected="true"]')?.focus();
      };
      t.append(k);
    }
    return t;
  }

  function rowEl(r: Row, b: (typeof BOARDS)[number], me: boolean) {
    const li = el('li', 'lb-row' + (me ? ' me' : ''));
    li.append(el('span', 'lb-rank', r.rank ? `#${r.rank}` : '–'), el('span', 'lb-name', r.name), el('span', 'lb-val', b.unit(r.value)));
    li.setAttribute('aria-label', `${r.rank ? `Rank ${r.rank}` : 'Not ranked yet'}, ${r.name}${me ? ' (you)' : ''}, ${b.spoken(r.value)}`);
    return li;
  }

  async function list(holder: HTMLElement) {
    const b = BOARDS.find((x) => x.id === board)!;
    holder.replaceChildren(el('p', 'hint lb-wait', 'Loading…'));
    try {
      const r = await call('top', { query: { board, ...(game.s.board.token ? { token: game.s.board.token } : {}) } });
      if (r.status !== 200 || !Array.isArray(r.data.rows)) throw new Error(String(r.status));
      if (board !== b.id) return;
      const rows = r.data.rows as Row[];
      const me = r.data.me as Row | null;
      const out: Node[] = [];
      // your own row on top when you're outside the top list
      if (me && !rows.some((x) => x.name === me.name)) {
        const mine = el('div', 'lb-you');
        mine.append(el('h4', '', 'You'), rowEl(me, b, true));
        out.push(mine);
      }
      if (!rows.length) out.push(el('p', 'hint', 'No scores here yet. Be the first!'));
      else {
        out.push(el('h4', 'lb-head', `Top ${rows.length === 1 ? 'player' : `${rows.length} players`}`));
        const ol = el('ol', 'lb-list');
        ol.setAttribute('aria-label', `${b.title}, top ${rows.length} of ${r.data.players} players`);
        for (const row of rows) ol.append(rowEl(row, b, !!me && row.name === me.name));
        out.push(ol);
      }
      holder.replaceChildren(...out);
    } catch {
      const p = el('p', 'lb-error', 'Couldn’t load the leaderboard. Check your connection and try again.');
      const again = el('button', 'mini', 'Try again');
      again.type = 'button';
      again.onclick = () => list(holder);
      holder.replaceChildren(p, again);
    }
  }

  function render() {
    body.replaceChildren();
    if (!game.s.board.token) {
      body.append(joinForm());
      return;
    }
    const who = el('p', 'hint lb-who', `Playing as ${game.s.board.name}`);
    if (game.s.devUsed) who.textContent += '. This save was changed with developer tools, so its scores aren’t posted.';
    const holder = el('div', 'lb-holder');
    body.append(who, tabs(), holder);
    list(holder);
  }

  dlg.querySelector('.sheet-close')!.addEventListener('click', () => dlg.close());
  setInterval(() => submit(), 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') submit(true);
  });

  return {
    async open() {
      if (game.s.board.token) {
        body.replaceChildren(el('p', 'hint lb-wait', 'Loading…'));
        dlg.showModal();
        await submit(true);
        render();
      } else {
        render();
        dlg.showModal();
      }
    },
  };
}
