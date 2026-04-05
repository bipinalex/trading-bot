import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { StrategyRuntime } from '../src/core/runtime/strategy-runtime.js';
import { SnapshotStore } from '../src/core/runtime/snapshot-store.js';
import { createDefaultStrategyRegistry } from '../src/strategies/index.js';

test('strategy runtime evaluates PREMARKET_CONTEXT', async () => {
  const baseDir = await mkdtemp(path.join(tmpdir(), 'tv-host-test-'));
  try {
    const runtime = new StrategyRuntime({
      registry: createDefaultStrategyRegistry(),
      snapshotStore: new SnapshotStore({ baseDir }),
    });

    const result = await runtime.evaluate({
      strategyId: 'sweep-reclaim-orb',
      stage: 'PREMARKET_CONTEXT',
      tradeDate: '2026-04-05',
      snapshot: {
        tradeDate: '2026-04-05',
        levels: {
          premarket_high: 530.1,
          premarket_low: 525.2,
          overnight_high: 531.0,
          overnight_low: 524.8,
          planned_trigger_level: 528.6,
        },
      },
    });

    assert.equal(result.decision.strategyId, 'sweep-reclaim-orb');
    assert.equal(result.decision.stage, 'PREMARKET_CONTEXT');
    assert.equal(result.decision.grade, 'IGNORE');
    assert.equal(result.decision.nextState, 'PREMARKET_CONTEXT_READY');
  } finally {
    await rm(baseDir, { recursive: true, force: true });
  }
});

test('strategy runtime evaluates EXECUTION_CHECK', async () => {
  const baseDir = await mkdtemp(path.join(tmpdir(), 'tv-host-test-'));
  try {
    const runtime = new StrategyRuntime({
      registry: createDefaultStrategyRegistry(),
      snapshotStore: new SnapshotStore({ baseDir }),
    });

    const result = await runtime.evaluate({
      strategyId: 'sweep-reclaim-orb',
      stage: 'EXECUTION_CHECK',
      tradeDate: '2026-04-05',
      snapshot: {
        tradeDate: '2026-04-05',
        first2mLong: {
          has_2m_confirmation: true,
          decision_basis: 'RULE_EVALUATION',
          confirmation_2m: {
            orb_high: 528.5,
            orb_low: 526.7,
            close_0947: 529.0,
            evaluated: true,
            result: true,
          },
        },
        first2mShort: {
          has_2m_confirmation: false,
        },
      },
    });

    assert.equal(result.decision.strategyId, 'sweep-reclaim-orb');
    assert.equal(result.decision.stage, 'EXECUTION_CHECK');
    assert.equal(result.decision.grade, 'A+');
    assert.equal(result.decision.side, 'LONG');
    assert.equal(result.decision.shouldAlert, true);
    assert.equal(result.decision.entryReady, true);
    assert.equal(result.decision.nextState, 'ENTRY_TRIGGERED');
  } finally {
    await rm(baseDir, { recursive: true, force: true });
  }
});
