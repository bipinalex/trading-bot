import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { StrategyRuntime } from '../src/core/runtime/strategy-runtime.js';
import { SnapshotStore } from '../src/core/runtime/snapshot-store.js';
import { buildEtTimestamp, etDateToday } from '../src/core/market/snapshot-normalizer.js';
import { getWorkflowConfig } from '../src/core/runtime/workflow-config.js';
import { ChartDataAdapter } from '../src/core/market/chart-data-adapter.js';
import { TradingViewClient } from '../src/integrations/tradingview/client.js';
import { createDefaultStrategyRegistry } from '../src/strategies/index.js';

function loadJson(filePath) {
  return readFile(filePath, 'utf8').then((s) => JSON.parse(s));
}

function resolveTradeDate() {
  const idx = process.argv.indexOf('--date');
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return etDateToday();
}

async function main() {
  const cfg = getWorkflowConfig();
  const tradeDate = resolveTradeDate();
  const client = new TradingViewClient();
  const adapter = new ChartDataAdapter(client);
  const registry = createDefaultStrategyRegistry();
  const snapshotStore = new SnapshotStore();
  const runtime = new StrategyRuntime({ registry, snapshotStore });
  const timestamp = buildEtTimestamp(tradeDate, cfg.executionEvalTime, cfg.timeZone);

  const outDir = path.join(process.cwd(), 'outputs', tradeDate);
  await mkdir(outDir, { recursive: true });

  const prePath = path.join(outDir, 'premarket_0900_SPY_ES1_snapshot.json');
  let premarket = null;
  try {
    premarket = await loadJson(prePath);
  } catch {
    premarket = null;
  }

  adapter.setLayout(cfg.layoutName);
  adapter.setSymbolAndTimeframe(cfg.executionSymbol, cfg.executionTimeframe);

  const first2mLong = adapter.getFirst2m(tradeDate, 'LONG');
  const first2mShort = adapter.getFirst2m(tradeDate, 'SHORT');

  const evaluation = await runtime.evaluate({
    strategyId: cfg.strategyId,
    stage: 'EXECUTION_CHECK',
    tradeDate,
    snapshot: {
      tradeDate,
      first2mLong,
      first2mShort,
    },
  });

  const strategyData = evaluation.decision.data || {};
  const execData = strategyData.execution || {};
  const first2m = strategyData.first2m || {};
  const confirmed = !!execData.confirmed;

  const decision = {
    symbol: cfg.executionSymbol,
    timestamp,
    grade: evaluation.decision.grade,
    side: evaluation.decision.side,
    should_alert: evaluation.decision.shouldAlert,
    entry_ready: evaluation.decision.entryReady,
    reason: evaluation.decision.reason,
    context_source: cfg.contextSymbol,
    execution_source: cfg.executionSymbol,
    entry_type: 'SWEEP_RECLAIM',
    trigger_level: execData.triggerLevel ?? null,
    entry_price: execData.close0947 ?? null,
    invalidation: null,
    target: null,
    quality_flags: strategyData.qualityFlags || [],
    blocking_factors: strategyData.blockingFactors || [],
    decision_basis: strategyData.decisionBasis || 'DATA_LIMITATION',
    next_state: evaluation.decision.nextState,
  };

  const execution = {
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
    premarket_snapshot: premarket?.premarket_snapshot || null,
    execution_snapshot: {
      timestamp,
      stage: 'EXECUTION_CHECK',
      sequence_valid: true,
      setup_state: evaluation.decision.nextState,
      spy_execution: {
        orb_high: execData.orbHigh ?? null,
        orb_low: execData.orbLow ?? null,
        orb_width: (execData.orbHigh !== null && execData.orbHigh !== undefined && execData.orbLow !== null && execData.orbLow !== undefined)
          ? Number((execData.orbHigh - execData.orbLow).toFixed(2))
          : null,
        trigger_level: execData.triggerLevel ?? null,
        current_price: execData.close0947 ?? null,
        validated_15m_close: true,
        close_above_trigger: evaluation.decision.side === 'LONG',
        close_below_trigger: evaluation.decision.side === 'SHORT',
        requires_2m_confirmation: true,
        confirmation_2m: {
          bar_start: '09:45:00 ET',
          bar_end: '09:47:00 ET',
          close: execData.close0947 ?? null,
          evaluated: !!first2m?.confirmation_2m?.evaluated,
          result: first2m?.confirmation_2m?.result ?? null,
        },
        has_2m_confirmation: confirmed,
        execution_valid: true,
      },
      risk: {
        invalidation: null,
        target: null,
        room_to_target: true,
        blocked_by_overhead: false,
        blocked_by_support: false,
        already_extended: false,
        actionable_now: true,
      },
      notes: {
        quality_flags: decision.quality_flags,
        blocking_factors: decision.blocking_factors,
      },
    },
    decision,
    strategy_decision: {
      strategy_id: evaluation.decision.strategyId,
      stage: evaluation.decision.stage,
      grade: evaluation.decision.grade,
      side: evaluation.decision.side,
      should_alert: evaluation.decision.shouldAlert,
      entry_ready: evaluation.decision.entryReady,
      next_state: evaluation.decision.nextState,
      reason: evaluation.decision.reason,
      data: strategyData,
    },
  };

  const execPath = path.join(outDir, 'execution_0948_check_SPY_ES1_snapshot.json');
  await writeFile(execPath, `${JSON.stringify(execution, null, 2)}\n`, 'utf8');

  let alertResult = { success: true, sent: false, reason: 'Bias not confirmed; alert skipped.' };
  if (confirmed) {
    alertResult = adapter.sendBiasAlert(execPath, cfg.alertTopic);
  }

  console.log(JSON.stringify({
    success: true,
    trade_date: tradeDate,
    output: execPath,
    confirmed,
    side: evaluation.decision.side,
    alert: alertResult,
  }));
}

main().catch((err) => {
  console.error(JSON.stringify({ success: false, error: err.message }));
  process.exit(1);
});
