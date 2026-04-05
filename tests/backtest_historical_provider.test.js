import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { mkdtemp, mkdir, writeFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { createOutputsHistoricalDataProvider } from '../src/core/backtest/historical-data-provider.js';
import { sweepReclaimOrbStrategy } from '../src/strategies/sweep-reclaim-orb/index.js';

test('outputs historical provider and strategy backtest loader integrate', async () => {
  const baseDir = await mkdtemp(path.join(tmpdir(), 'tv-backtest-provider-'));
  const tradeDate = '2026-04-02';

  try {
    const dateDir = path.join(baseDir, tradeDate);
    await mkdir(dateDir, { recursive: true });

    await writeFile(
      path.join(dateDir, 'premarket_0900_SPY_ES1_snapshot.json'),
      JSON.stringify({
        premarket_snapshot: {
          levels: { premarket_high: 100, premarket_low: 95 },
          es_context: { bias: 'bullish', sweep_detected: true, sweep_direction: 'down' },
        },
      }),
      'utf8',
    );

    await writeFile(
      path.join(dateDir, 'execution_0948_check_SPY_ES1_snapshot.json'),
      JSON.stringify({
        execution_snapshot: {
          spy_execution: {
            orb_high: 100,
            orb_low: 98,
            confirmation_2m: {
              close: 101,
              evaluated: true,
            },
          },
        },
        decision: {
          grade: 'A+',
          side: 'LONG',
        },
      }),
      'utf8',
    );

    const provider = createOutputsHistoricalDataProvider({ outputsDir: baseDir });

    const dates = await provider.listTradeDates({ from: '2026-04-01', to: '2026-04-03' });
    assert.deepEqual(dates, [tradeDate]);

    const loaded = await sweepReclaimOrbStrategy.backtest.loadHistoricalInputs({
      tradeDate,
      provider,
    });

    assert.equal(loaded.premarketSnapshot.tradeDate, tradeDate);
    assert.equal(loaded.premarketSnapshot.esContext.bias, 'bullish');
    assert.equal(loaded.executionSnapshot.first2mLong.has_2m_confirmation, true);
    assert.equal(loaded.observedDecision.side, 'LONG');
  } finally {
    await rm(baseDir, { recursive: true, force: true });
  }
});
