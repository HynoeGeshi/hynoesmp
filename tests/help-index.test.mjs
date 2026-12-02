import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildHelpIndex, DEFAULT_HELP_SOURCES } from '../scripts/build-help-index.mjs';
import { answerAskHynoe } from '../supabase/functions/_shared/ask-hynoe-engine.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Enderium directions and donations are answered by the public help index', async () => {
  const { chunks } = await buildHelpIndex({ rootDir });
  for (const [question, facts] of [
    ['How do I donate to the Enderium Observatory?', ['review and confirm', 'X −2260, Y 74, Z −3015']],
    ['Where is the Enderium Observatory plinth?', ['X −2260, Y 74, Z −3015']],
    ['How do I walk from the Christmas market tree to the Enderium Observatory?', ['turn left up the long, lit staircase', 'lake on your right']],
    ['Which way do I take to the Observatory plinth from Base?', ['broad west entrance', 'turn left up the long, lit staircase']],
    ['What does Guide me there do?', ['private teal lights']],
    ['Am I protected from mob attacks during Christmas on the Observatory path?', ['protected from mob attacks during Christmas']],
    ['How do I unlock full Enderium armor?', ['End gateway', 'X 96, Y 75, Z 0']],
    ['Where is the End gateway for Enderium armor?', ['X 96, Y 75, Z 0']],
  ]) {
    const result = await answerAskHynoe({ question, pagePath: '/progression.html', chunks });
    for (const fact of facts) assert.ok(result.answer.includes(fact), question);
    assert.ok(result.sources.some(({ url }) => url === '/progression.html'), question);
  }
});

test('Harvest boots explain the active Enderium mastery rule and independent Worldbreaker effects', async () => {
  const { chunks } = await buildHelpIndex({ rootDir });
  for (const question of ['Do Harvest Trailrunner Boots give Enderium set effects?',
    'Do I need Enderium mastery to use Worldbreaker with Harvest Trailrunner Boots?']) {
    const result = await answerAskHynoe({ question, pagePath: '/start.html', chunks });
    assert.match(result.answer, /once you have full Enderium armor power/);
    assert.match(result.answer, /Worldbreaker set effects work independently of Enderium mastery/);
    assert.ok(result.sources.some(({ url }) => url === '/start.html'));
  }
});

test('Christmas visitors find the spawn ride and the right-click target for each landmark', async () => {
  const { chunks } = await buildHelpIndex({ rootDir });
  for (const [question, instruction] of [
    ['How do I ride to the market from spawn?', /Ride to market.*five seconds/s],
    ['How do I start the green train at Parcel Railway?', /right-click the green train/i],
    ['How do I use Snowglass Skaters?', /right-click the ice exhibit to start the skating duet/i],
    ['What does Nutcracker Lookout do?', /right-click the red-coated sentry.*raise its staff/i],
    ['Where am I safe from hostile mobs at the Christmas market?', /hostile mobs can’t harm players in Survival or Adventure on the public market paths/i],
  ]) {
    const result = await answerAskHynoe({ question, pagePath: '/start.html', chunks });
    assert.match(result.answer, instruction, question);
    assert.ok(result.sources.some(({ url }) => url === '/start.html'), question);
  }
});

test('Thanksgiving quest and reward questions retrieve the complete requirement or benefit', async () => {
  const { chunks } = await buildHelpIndex({ rootDir });
  for (const [question, fact] of [
    ['When does Thanksgiving start?', /November 26/],
    ['How do I finish Kitchen Stock?', /16 baked potatoes, 8 bread, and 4 pumpkin pies/],
    ['What is the River Charm?', /River Charm.*breathe longer.*underwater/],
  ]) {
    const result = await answerAskHynoe({ question, pagePath: '/start.html', chunks });
    assert.match(result.answer, fact, question);
    assert.ok(result.sources.some(({ url }) => url === '/start.html'), question);
  }
});

test('help index uses an explicit approved Hynoe source allowlist', async () => {
  const index = await buildHelpIndex({ rootDir, sources: DEFAULT_HELP_SOURCES });
  const pages = new Set(index.chunks.map((chunk) => chunk.page));
  for (const page of ['index.html','join.html','start.html','progression.html','economy.html','bosses.html','modpack.html','modded-minecraft-server.html','updates.html','mca.html','llms.txt','data/server-profile.json']) {
    assert.ok(pages.has(page), `missing approved source ${page}`);
  }
  for (const blocked of ['site-admin.html','chat-admin.html','privacy.html','terms.html','relay/worker.mjs','docs/superpowers/specs/2026-10-06-site-help-global-chat-design.md']) {
    assert.equal(pages.has(blocked), false, `blocked source leaked: ${blocked}`);
  }
});

test('HTML indexing strips scripts styles navigation forms and preserves useful headings/URLs', async () => {
  const index = await buildHelpIndex({ rootDir, sources: ['join.html','watch.html'] });
  const all = index.chunks.map((chunk) => chunk.text).join('\n');
  assert.doesNotMatch(all, /Content-Security-Policy|site-social-panel|function\s*\(|<script|outpost-jumps/i);
  assert.ok(index.chunks.some((chunk) => chunk.page === 'join.html' && chunk.url === '/join.html' && chunk.heading));
  assert.ok(index.chunks.some((chunk) => /join|server|modpack/i.test(`${chunk.title} ${chunk.heading} ${chunk.text}`)));
});

test('generated chunks are bounded, structured, tokenized and stable for unchanged input', async () => {
  const first = await buildHelpIndex({ rootDir, sources: ['llms.txt','data/server-profile.json','progression.html'] });
  const second = await buildHelpIndex({ rootDir, sources: ['llms.txt','data/server-profile.json','progression.html'] });
  assert.deepEqual(first, second);
  assert.ok(first.chunks.length > 5);
  for (const chunk of first.chunks) {
    assert.match(chunk.id, /^[a-f0-9]{16}$/);
    assert.ok(chunk.text.length > 0 && chunk.text.length <= 1400, chunk.id);
    assert.ok(Array.isArray(chunk.tokens) && chunk.tokens.length > 0, chunk.id);
    assert.equal(typeof chunk.url, 'string');
    assert.equal(typeof chunk.heading, 'string');
  }
});

test('knowledge artifact contains no browser/public configuration secrets or admin instructions', async () => {
  const index = await buildHelpIndex({ rootDir, sources: DEFAULT_HELP_SOURCES });
  const raw = JSON.stringify(index);
  assert.doesNotMatch(raw, /sb_secret_|service_role|BRIDGE_AUTH_SECRET|Private admin token/i);
  assert.doesNotMatch(raw, /site-admin\.html|chat-admin\.html|relay\/worker/i);
});
