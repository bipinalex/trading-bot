import path from 'path';
import { createDefaultStrategyRegistry } from '../src/strategies/index.js';
import {
  createOutputsHistoricalDataProvider,
  createHttpHistoricalDataProvider,
} from '../src/core/backtest/historical-data-provider.js';

function parseArgs(argv) {
  const args = {
    strategyId: 'sweep-reclaim-orb',
    source: 'outputs',
    outputsDir: path.join(process.cwd(), 'outputs'),
    httpBaseUrl: null,
    httpPremarketTemplate: '{baseUrl}/snapshot/{date}/premarket',
    httpExecutionTemplate: '{baseUrl}/snapshot/{date}/execution',
    from: null,
    to: null,
  };

  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) continue;

    if (key === '--strategy') args.strategyId = value;
    if (key === '--source') args.source = value;
    if (key === '--outputs-dir') args.outputsDir = value;
    if (key === '--http-base-url') args.httpBaseUrl = value;
    if (key === '--http-premarket-template') args.httpPremarketTemplate = value;
    if (key === '--http-execution-template') args.httpExecutionTemplate = value;
    if (key === '--from') args.from = value;
    if (key === '--to') args.to = value;
  }

  return args;
}

function defaultLoadHistoricalInputs(strategy, provider, tradeDate) {
  return {
    premarketSnapshot: {
      tradeDate,
      levels: provider?.premarketDoc?.premarket_snapshot?.levels || provider?.premarketDoc?.levels || {},
      esContext:
        provider?.premarketDoc?.premarket_snapshot?.es_context
        || provider?.premarketDoc?.premarket_snapshot?.esContext
        || provider?.premarketDoc?.es_context
        || provider?.premarketDoc?.esContext
        || {},
    },
    executionSnapshot: null,
    observedDecision: null,
  };
}

async function evaluateDate(strategy, historicalProvider, date) {
  const premarketDoc = await historicalProvider.getPremarketSnapshot({ tradeDate: date });
  if (!premarketDoc) {
    return null;
  }

  const executionDoc = await historicalProvider.getExecutionSnapshot({ tradeDate: date });
  const loader = strategy?.backtest?.loadHistoricalInputs;
  const historicalInputs = loader
    ? await loader({ tradeDate: date, provider: historicalProvider })
    : defaultLoadHistoricalInputs(strategy, { premarketDoc, executionDoc }, date);

  if (!historicalInputs?.premarketSnapshot) {
    return null;
  }

  const premarketDecision = await strategy.evaluate({
    stage: 'PREMARKET_CONTEXT',
    snapshot: historicalInputs.premarketSnapshot,
  });

  let executionDecision = null;
  if (historicalInputs.executionSnapshot) {
    executionDecision = await strategy.evaluate({
      stage: 'EXECUTION_CHECK',
      snapshot: historicalInputs.executionSnapshot,
    });
  }

  return {
    date,
    premarket: premarketDecision,
    execution: executionDecision,
    observedDecision: historicalInputs.observedDecision || null,
  };
}

function createHistoricalProvider(args) {
  if (args.source === 'outputs') {
    return createOutputsHistoricalDataProvider({ outputsDir: args.outputsDir });
  }

  if (args.source === 'http') {
    return createHttpHistoricalDataProvider({
      baseUrl: args.httpBaseUrl,
      from: args.from,
      to: args.to,
      premarketUrlTemplate: args.httpPremarketTemplate,
      executionUrlTemplate: args.httpExecutionTemplate,
    });
  }

  throw new Error(`Unsupported backtest source: ${args.source}`);
}

function summarize(results) {
  const summary = {
    total_dates: results.length,
    premarket: { NONE: 0, LONG: 0, SHORT: 0 },
    execution_grade: { 'A+': 0, A: 0, IGNORE: 0, INVALID: 0, missing: 0 },
    should_alert_true: 0,
    compared_to_observed: {
      compared: 0,
      grade_match: 0,
      side_match: 0,
    },
  };

  for (const row of results) {
    const preSide = row.premarket?.side || 'NONE';
    if (summary.premarket[preSide] !== undefined) {
      summary.premarket[preSide] += 1;
    }

    if (!row.execution) {
      summary.execution_grade.missing += 1;
      continue;
    }

    const grade = row.execution.grade || 'IGNORE';
    if (summary.execution_grade[grade] !== undefined) {
      summary.execution_grade[grade] += 1;
    }
    if (row.execution.shouldAlert) {
      summary.should_alert_true += 1;
    }

    if (row.observedDecision) {
      summary.compared_to_observed.compared += 1;
      if (row.observedDecision.grade === row.execution.grade) {
        summary.compared_to_observed.grade_match += 1;
      }
      if (row.observedDecision.side === row.execution.side) {
        summary.compared_to_observed.side_match += 1;
      }
    }
  }

  return summary;
}

async function main() {
  const args = parseArgs(process.argv);
  const registry = createDefaultStrategyRegistry();
  const strategy = registry.load(args.strategyId);
  const historicalProvider = createHistoricalProvider(args);

  const dates = await historicalProvider.listTradeDates({ from: args.from, to: args.to });

  const results = [];
  for (const date of dates) {
    const row = await evaluateDate(strategy, historicalProvider, date);
    if (row) results.push(row);
  }

  const summary = summarize(results);

  console.log(JSON.stringify({
    success: true,
    strategy: args.strategyId,
    source: args.source,
    from: args.from,
    to: args.to,
    outputs_dir: args.outputsDir,
    http_base_url: args.httpBaseUrl,
    summary,
    rows: results,
  }, null, 2));
}

main().catch((err) => {
  console.error(JSON.stringify({ success: false, error: err.message }));
  process.exit(1);
});
