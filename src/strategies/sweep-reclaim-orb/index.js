import { SWEEP_RECLAIM_ORB_SCHEMA } from './schema.js';
import { confirmExecution, preparePremarket, validateOpen } from './rules.js';

function buildFirst2mPayload(execSnapshot, side) {
  const spy = execSnapshot?.spy_execution || {};
  const confirmation = spy.confirmation_2m || {};
  const evaluated = !!confirmation.evaluated;

  const orbHigh = spy.orb_high ?? null;
  const orbLow = spy.orb_low ?? null;
  const close0947 = confirmation.close ?? null;

  let result = false;
  if (evaluated && orbHigh !== null && orbLow !== null && close0947 !== null) {
    result = side === 'LONG'
      ? close0947 > orbHigh
      : close0947 < orbLow;
  }

  return {
    success: true,
    has_2m_confirmation: evaluated ? result : false,
    decision_basis: evaluated ? 'RULE_EVALUATION' : 'DATA_LIMITATION',
    reason: evaluated
      ? '2m confirmation evaluated from historical execution snapshot.'
      : '2m confirmation not evaluated due to missing required bar',
    confirmation_2m: {
      orb_high: orbHigh,
      orb_low: orbLow,
      close_0947: close0947,
      evaluated,
      result: evaluated ? result : null,
    },
  };
}

function normalizePremarketSnapshot(tradeDate, premarketDoc) {
  const premarketSnapshot = premarketDoc?.premarket_snapshot || premarketDoc;
  return {
    tradeDate,
    levels: premarketSnapshot?.levels || {},
    esContext: premarketSnapshot?.es_context || premarketSnapshot?.esContext || {},
  };
}

function normalizeExecutionSnapshot(tradeDate, executionDoc) {
  const executionSnapshot = executionDoc?.execution_snapshot || executionDoc;
  if (!executionSnapshot) {
    return null;
  }

  return {
    tradeDate,
    first2mLong: buildFirst2mPayload(executionSnapshot, 'LONG'),
    first2mShort: buildFirst2mPayload(executionSnapshot, 'SHORT'),
  };
}

export const sweepReclaimOrbStrategy = {
  id: SWEEP_RECLAIM_ORB_SCHEMA.id,
  name: SWEEP_RECLAIM_ORB_SCHEMA.name,
  stages: SWEEP_RECLAIM_ORB_SCHEMA.stages,
  triggers: SWEEP_RECLAIM_ORB_SCHEMA.triggers,

  async buildContext(snapshot) {
    return {
      tradeDate: snapshot.tradeDate,
      strategy: SWEEP_RECLAIM_ORB_SCHEMA.id,
    };
  },

  backtest: {
    async loadHistoricalInputs({ tradeDate, provider }) {
      const premarketDoc = await provider.getPremarketSnapshot({ tradeDate });
      if (!premarketDoc) {
        return null;
      }

      const executionDoc = await provider.getExecutionSnapshot({ tradeDate });

      return {
        premarketSnapshot: normalizePremarketSnapshot(tradeDate, premarketDoc),
        executionSnapshot: normalizeExecutionSnapshot(tradeDate, executionDoc),
        observedDecision: executionDoc?.decision || null,
      };
    },
  },

  async evaluate({ stage, snapshot }) {
    if (stage === 'PREMARKET_CONTEXT') {
      return preparePremarket(snapshot);
    }
    if (stage === 'ORB_VALIDATION') {
      return validateOpen(snapshot);
    }
    if (stage === 'EXECUTION_CHECK') {
      return confirmExecution(snapshot);
    }

    return {
      grade: 'IGNORE',
      side: 'NONE',
      shouldAlert: false,
      entryReady: false,
      nextState: 'IGNORE',
      reason: `Unsupported stage for ${SWEEP_RECLAIM_ORB_SCHEMA.id}: ${stage}`,
      data: {},
    };
  },
};
