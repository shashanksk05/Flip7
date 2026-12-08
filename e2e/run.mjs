/**
 * Browser end-to-end tests: real Chromium tabs playing over real WebSockets.
 *
 *   npm run build && npm run test:e2e
 *
 * Starts the production server on a free port (file store in a temp dir)
 * unless E2E_URL is set, in which case it tests that deployment instead.
 * Requires the `playwright` package and a Chromium (npx playwright install chromium).
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const shots = process.env.E2E_SHOTS ?? join(process.cwd(), 'test-results');
mkdirSync(shots, { recursive: true });
let base = process.env.E2E_URL;
let server;
if (!base) {
  const port = 4100 + Math.floor(Math.random() * 500);
  server = spawn('node', ['packages/server/dist/index.js'], {
    env: { ...process.env, PORT: String(port), DATA_DIR: mkdtempSync(join(tmpdir(), 'sv-e2e-')), DATABASE_URL: '' },
    stdio: 'inherit',
  });
  base = `http://localhost:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
}

const browser = await chromium.launch();
const errors = [];
const results = [];
async function page(viewport = { width: 1280, height: 860 }, opts = {}) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce', ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  return p;
}
async function test(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    console.log(`  ✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  ✗ ${name}\n    ${e.stack}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function createRoom(p, name) {
  await p.goto(base);
  await p.getByRole('button', { name: /create a room/i }).click();
  await p.getByLabel('Your nickname').fill(name);
  await p.getByRole('button', { name: 'Create room' }).click();
  await p.waitForSelector('[data-testid=room-code]');
  return (await p.textContent('[data-testid=room-code]')).trim();
}
async function joinViaLink(p, code, name) {
  await p.goto(`${base}/r/${code}`);
  await p.getByLabel('Your nickname').fill(name);
  await p.getByRole('button', { name: 'Join the table' }).click();
  await p.waitForSelector('[data-testid=lobby-players]');
}

/** One autonomous UI "player": clicks whatever its seat must do. */
async function autoplay(p, stopAt, deadline) {
  while (Date.now() < deadline) {
    if (await p.locator('[data-testid=final-results]').isVisible().catch(() => false)) return;
    if (stopAt && (await stopAt(p))) return;
    const target = p.locator('[data-testid=target-list] button').first();
    if (await target.isVisible().catch(() => false)) {
      await target.click().catch(() => {});
      await p.waitForTimeout(80);
      continue;
    }
    const cont = p.locator('[data-testid=continue]');
    if ((await cont.isVisible().catch(() => false)) && (await cont.isEnabled().catch(() => false))) {
      await cont.click().catch(() => {});
      await p.waitForTimeout(80);
      continue;
    }
    const hit = p.locator('[data-testid=hit]');
    if (await hit.isEnabled().catch(() => false)) {
      const stay = p.locator('[data-testid=stay]');
      const label = (await stay.textContent().catch(() => '')) ?? '';
      const bank = Number(label.match(/bank (\d+)/)?.[1] ?? 0);
      if ((await stay.isEnabled().catch(() => false)) && bank >= 22) await stay.click().catch(() => {});
      else await hit.click().catch(() => {});
      await p.waitForTimeout(80);
      continue;
    }
    await p.waitForTimeout(60);
  }
  throw new Error('autoplay timed out');
}

console.log(`E2E against ${base}`);

await test('home page renders with original branding and rules', async () => {
  const p = await page();
  await p.goto(base);
  assert(await p.getByRole('heading', { name: 'Seventh Vault' }).isVisible(), 'logo heading');
  await p.getByRole('button', { name: 'Game rules' }).click();
  assert(await p.getByText('The deck (94 cards)').isVisible(), 'rules modal');
  await p.screenshot({ path: join(shots, 'home-rules.png') });
  await p.context().close();
});

await test('invalid room code shows an error', async () => {
  const p = await page();
  await p.goto(base);
  await p.getByRole('button', { name: /join with a code/i }).click();
  await p.getByLabel('Room code').fill('ZZZZZZ');
  await p.getByLabel('Your nickname').fill('Lost');
  await p.getByRole('button', { name: 'Join room' }).click();
  await p.getByText('No room with that code.').waitFor();
  await p.context().close();
});

await test('two players (desktop + phone) play a full game to 200 through the UI', async () => {
  const a = await page({ width: 1366, height: 900 });
  const code = await createRoom(a, 'Ana');
  const b = await page(undefined, { ...(await import('playwright')).devices['iPhone 13'], reducedMotion: 'reduce' });
  await joinViaLink(b, code, 'Ben');
  await a.getByText('Ben').waitFor();
  await a.click('[data-testid=start-game]');
  await a.waitForSelector('[data-testid=status-line]');
  await b.waitForSelector('[data-testid=status-line]');
  await a.screenshot({ path: join(shots, 'game-desktop.png') });
  await b.screenshot({ path: join(shots, 'game-phone.png') });

  // Refresh one player mid-game: they must come back to the same seat.
  await b.reload();
  await b.waitForSelector('[data-testid=status-line]', { timeout: 15000 });
  assert(await b.getByText('(you)').first().isVisible(), 'reconnected to own seat');

  let roundShot = false;
  const deadline = Date.now() + 6 * 60_000;
  const snapRound = async (p) => {
    if (!roundShot && (await p.locator('[data-testid=round-results]').isVisible().catch(() => false))) {
      roundShot = true;
      await p.screenshot({ path: join(shots, 'round-results.png') });
    }
    return false;
  };
  await Promise.all([autoplay(a, snapRound, deadline), autoplay(b, null, deadline)]);
  await a.waitForSelector('[data-testid=winner-name]');
  await b.waitForSelector('[data-testid=winner-name]');
  await a.waitForTimeout(1500);
  await a.screenshot({ path: join(shots, 'final-desktop.png') });
  await b.screenshot({ path: join(shots, 'final-phone.png') });
  const winnerA = await a.textContent('[data-testid=winner-name]');
  const winnerB = await b.textContent('[data-testid=winner-name]');
  assert(/win/.test(winnerA) && /win/.test(winnerB), 'both see a winner');
  assert(winnerA.includes('You') !== winnerB.includes('You'), 'exactly one of them is the winner');
  // Leaderboard totals: winner >= 200
  const pts = await a.$$eval('[data-testid=final-results] tbody tr td:nth-child(3)', (tds) => tds.map((t) => Number(t.textContent)));
  assert(Math.max(...pts) >= 200, `top score ${Math.max(...pts)} >= 200`);
  // Play again returns everyone to the lobby.
  const host = a; // Ana created the room
  await host.click('[data-testid=play-again]');
  await b.waitForSelector('[data-testid=lobby-players]');
  await a.context().close();
  await b.context().close();
});

await test('ten players can join one room, an eleventh is refused, layout has no overlaps', async () => {
  const pages = [];
  const host = await page({ width: 1440, height: 900 });
  const code = await createRoom(host, 'P1');
  pages.push(host);
  for (let i = 2; i <= 10; i++) {
    const p = await page({ width: 800, height: 700 });
    await joinViaLink(p, code, `P${i}`);
    pages.push(p);
  }
  await host.getByText('10 / 10 players').waitFor();
  const extra = await page();
  await extra.goto(`${base}/r/${code}`);
  await extra.getByLabel('Your nickname').fill('P11');
  await extra.getByRole('button', { name: 'Join the table' }).click();
  await extra.getByText('That room is full (10 players).').waitFor();
  await host.click('[data-testid=start-game]');
  for (const p of pages) await p.waitForSelector('[data-testid=status-line]');
  // Play a little so cards are on the table.
  const deadline = Date.now() + 40_000;
  const stopAfterRound = async (p) => p.locator('[data-testid=round-results]').isVisible().catch(() => false);
  await Promise.all(pages.map((p) => autoplay(p, stopAfterRound, deadline).catch(() => {})));
  await host.screenshot({ path: join(shots, 'ten-players-round.png') });
  await host.keyboard.press('Escape');
  const phone = await page({ width: 375, height: 740 });
  // Check panels never overlap on the host's desktop view.
  const boxes = await host.$$eval('[data-testid^=player-]', (els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  assert(boxes.length === 10, `10 player panels (got ${boxes.length})`);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i], B = boxes[j];
      const overlap = A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1;
      // The sticky "you" panel may float over scrolled content on phones; on desktop nothing may overlap.
      assert(!overlap, `panels ${i} and ${j} overlap`);
    }
  await phone.context().close();
  for (const p of pages) await p.context().close();
  await extra.context().close();
});

await browser.close();
if (server) server.kill();
const failed = results.filter((r) => !r.ok);
const relevantErrors = errors.filter((e) => !/Failed to load resource|WebSocket/.test(e));
if (relevantErrors.length) console.log('Browser errors:\n' + relevantErrors.slice(0, 20).join('\n'));
console.log(`\n${results.length - failed.length}/${results.length} E2E tests passed${relevantErrors.length ? `, ${relevantErrors.length} browser errors` : ''}`);
process.exit(failed.length || relevantErrors.length ? 1 : 0);
