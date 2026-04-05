import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { StrategyRuntime } from '../src/core/runtime/strategy-runtime.js';
import { SnapshotStore } from '../src/core/runtime/snapshot-store.js';
import { buildEtTimestamp, deriveSpyLevels, etDateToday, etParts, previousDate } from '../src/core/market/snapshot-normalizer.js';
import { getWorkflowConfig } from '../src/core/runtime/workflow-config.js';
import { ChartDataAdapter } from '../src/core/market/chart-data-adapter.js';
import { TradingViewClient } from '../src/integrations/tradingview/client.js';
import { createDefaultStrategyRegistry } from '../src/strategies/index.js';

function resolveTradeDate() {
  const idx = process.argv.indexOf('--date');
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return etDateToday();
}

function deriveEsPremarketContext(esBars, tradeDateEt) {
  const prev = previousDate(tradeDateEt);
  const withEt = esBars.map((bar) => ({ ...bar, et: etParts(bar.time) }));

  const premarketBars = withEt.filter((bar) => (
    bar.et.date === tradeDateEt && bar.et.time >= '04:00:00' && bar.et.time <= '09:00:00'
  ));
  const overnightBars = withEt.filter((bar) => {
    if (bar.et.date === prev && bar.et.time >= '18:00:00') return true;
    if (bar.et.date === tradeDateEt && bar.et.time <= '09:00:00') return true;
    return false;
  });

  if (!premarketBars.length || !overnightBars.length) {
    return {
      sweep_detected: false,
      sweep_direction: 'none',
      sweep_level_type: 'none',
      sweep_timestamp: null,
      bias: 'neutral',
      reclaim_detected: false,
      rejection_detected: false,
      inside_chop: true,
      context_valid: false,
    };
  }

  const premarketHigh = Math.max(...premarketBars.map((bar) => bar.high));
  const premarketLow = Math.min(...premarketBars.map((bar) => bar.low));
  const overnightHigh = Math.max(...overnightBars.map((bar) => bar.high));
  const overnightLow = Math.min(...overnightBars.map((bar) => bar.low));
  const lastPremarketBar = premarketBars[premarketBars.length - 1];

  // Treat touches as sweeps so level interactions at the exact boundary are not discarded.
  const sweepDown = premarketLow <= overnightLow;
  const sweepUp = premarketHigh >= overnightHigh;
  const sweepDetected = sweepDown || sweepUp;

  let sweepDirection = 'none';
  let levelType = 'none';
  let bias = 'neutral';
  if (sweepDown && !sweepUp) {
    sweepDirection = 'down';
    levelType = 'overnight_low';
    bias = 'bullish';
  } else if (sweepUp && !sweepDown) {
    sweepDirection = 'up';
    levelType = 'overnight_high';
    bias = 'bearish';
  }

  const reclaimDetected = sweepDirection === 'down' && lastPremarketBar.close > overnightLow;
  const rejectionDetected = sweepDirection === 'up' && lastPremarketBar.close < overnightHigh;

  return {
    sweep_detected: sweepDetected,
    sweep_direction: sweepDirection,
    sweep_level_type: levelType,
    sweep_timestamp: null,
    bias,
    reclaim_detected: reclaimDetected,
    rejection_detected: rejectionDetected,
    inside_chop: !sweepDetected,
    context_valid: sweepDetected,
  };
}

async function main() {
  const cfg = getWorkflowConfig();
  const tradeDate = resolveTradeDate();
  const client = new TradingViewClient();
  const adapter = new ChartDataAdapter(client);
  const timestamp = buildEtTimestamp(tradeDate, cfg.premarketEvalTime, cfg.timeZone);

  adapter.setLayout(cfg.layoutName);
  adapter.setSymbolAndTimeframe(cfg.contextSymbol, cfg.premarketTimeframe);
  const esOhlcv = adapter.getOhlcv(500);
  const esContext = deriveEsPremarketContext(esOhlcv.bars || [], tradeDate);

  adapter.setSymbolAndTimeframe(cfg.executionSymbol, cfg.premarketTimeframe);

  const spyOhlcv = adapter.getOhlcv(500);
  const levels = deriveSpyLevels(spyOhlcv.bars || [], tradeDate);

  const registry = createDefaultStrategyRegistry();
  const snapshotStore = new SnapshotStore();
  const runtime = new StrategyRuntime({ registry, snapshotStore });
  const evaluation = await runtime.evaluate({
    strategyId: cfg.strategyId,
    stage: 'PREMARKET_CONTEXT',
    tradeDate,
    snapshot: {
      tradeDate,
      levels,
      esContext,
    },
  });

  const strategyData = evaluation.decision.data || {};
  const resolvedEsContext = strategyData.esContext || esContext;
  const qualityFlags = strategyData.qualityFlags || ['auto_premarket_capture'];
  const blockingFactors = strategyData.blockingFactors || ['awaiting_orb_and_15m_execution_confirmation'];
  const entryType = strategyData.entryType || 'NONE';
  const thesisReady = !!strategyData.thesisReady;

  const snapshot = {
    framework: {
      upstream_indicators: [
        'EMA_21_55_89_200',
        'ORB_Opening_Range_Breakout_Alerts',
        'LuxAlgo_Session_Sweeps',
      ],
      source_of_truth: 'precomputed_json',
    },
    trade_date: tradeDate,
    symbol: cfg.executionSymbol,
    context_symbol: cfg.contextSymbol,
    execution_symbol: cfg.executionSymbol,
    current_evaluation_time: timestamp,
    premarket_snapshot: {
      timestamp,
      stage: 'PREMARKET_CONTEXT',
      thesis_ready: thesisReady,
      candidate_side: evaluation.decision.side,
      entry_type: entryType,
      es_context: {
        sweep_detected: resolvedEsContext.sweep_detected ?? false,
        sweep_direction: resolvedEsContext.sweep_direction ?? 'none',
        sweep_level_type: resolvedEsContext.sweep_level_type ?? 'none',
        sweep_timestamp: resolvedEsContext.sweep_timestamp ?? null,
        bias: resolvedEsContext.bias ?? 'neutral',
        reclaim_detected: resolvedEsContext.reclaim_detected ?? false,
        rejection_detected: resolvedEsContext.rejection_detected ?? false,
        above_15m_ema: null,
        below_15m_ema: null,
        ema_context: {
          considered: false,
          above_15m_ema: null,
          below_15m_ema: null,
          reason: 'EMA not used in premarket context',
        },
        inside_chop: resolvedEsContext.inside_chop ?? true,
        context_valid: resolvedEsContext.context_valid ?? false,
      },
      levels,
      notes: {
        thesis: evaluation.decision.reason,
        quality_flags: qualityFlags,
        blocking_factors: blockingFactors,
      },
    },
    strategy_decision: {
      strategy_id: evaluation.decision.strategyId,
      stage: evaluation.decision.stage,
      grade: evaluation.decision.grade,
      side: evaluation.decision.side,
      should_alert: evaluation.decision.shouldAlert,
      entry_ready: evaluation.decision.entryReady,
      next_state: evaluation.decision.nextState,
      reason: evaluation.decision.reason,
      data: evaluation.decision.data,
    },
  };

  const outDir = path.join(process.cwd(), 'outputs', tradeDate);
  await mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, 'premarket_0900_SPY_ES1_snapshot.json');
  await writeFile(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  console.log(JSON.stringify({ success: true, trade_date: tradeDate, output: outPath }));
}

main().catch((err) => {
  console.error(JSON.stringify({ success: false, error: err.message }));
  process.exit(1);
});
