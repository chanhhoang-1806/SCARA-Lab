import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCodeSnippets, selectCodeStage } from '../dist/code-progress.mjs';
import { createSimulation } from '../dist/simulation.mjs';

test('the code viewer resolves highlighted lines from the actual simulation source', () => {
  const source = readFileSync(new URL('../dist/simulation.mjs', import.meta.url), 'utf8');
  const lines = source.split(/\r?\n/);
  const snippets = buildCodeSnippets(source);

  for (const key of ['idle', 'feed', 'vision', 'gate', 'singleGate', 'plan', 'tracking', 'pick', 'place', 'reject', 'manual', 'safety']) {
    const snippet = snippets[key];
    assert.ok(snippet, `Missing source excerpt for ${key}`);
    assert.ok(snippet.lines.some(({ number, highlighted }) => number === snippet.anchorLine && highlighted));
    for (const { number, text } of snippet.lines) assert.equal(text, lines[number - 1]);
  }

  assert.ok(snippets.pick.lines.some(({ highlighted, text }) => highlighted && text.includes('state.captureError < 0.004')));
});

test('the code viewer follows the running simulation through capture, placement, and rejection', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  assert.equal(selectCodeStage(state), 'idle');
  assert.ok(sim.moveTcp([0.285, -0.13, 0.225, 0]));
  assert.equal(selectCodeStage(state), 'manual');

  assert.ok(sim.startProduction(12, { defects: true }));
  const visited = new Set();
  for (let i = 0; i < 1500 && state.running; i += 1) {
    sim.tick(0.02);
    visited.add(selectCodeStage(state));
  }
  for (const step of ['tracking', 'pick', 'place', 'reject']) {
    assert.ok(visited.has(step), `Unobserved stage: ${step}`);
  }
  assert.equal(state.rejectEjected, 1);
  assert.equal(state.batchComplete, true);
  assert.ok(sim.reset());
  assert.ok(sim.inject('estop'));
  assert.equal(selectCodeStage(state), 'safety');
});
