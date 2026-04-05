function chooseFirst2m(first2mLong, first2mShort) {
  if (first2mLong?.has_2m_confirmation === true) {
    return { side: 'LONG', result: first2mLong };
  }
  if (first2mShort?.has_2m_confirmation === true) {
    return { side: 'SHORT', result: first2mShort };
  }
  if (first2mLong?.decision_basis === 'DATA_LIMITATION' || first2mShort?.decision_basis === 'DATA_LIMITATION') {
    return { side: 'NONE', result: first2mLong || first2mShort };
  }
  return { side: 'NONE', result: first2mLong || first2mShort };
}

export function preparePremarket({ tradeDate, levels, esContext }) {
  const bias = esContext?.bias || 'neutral';
  const side = bias === 'bullish' ? 'LONG' : (bias === 'bearish' ? 'SHORT' : 'NONE');
  const hasDirectionalContext = side !== 'NONE' && !!esContext?.sweep_detected;

  const qualityFlags = ['auto_premarket_capture'];
  if (esContext?.sweep_detected) {
    qualityFlags.push(`es_${esContext.sweep_direction}_sweep`);
  }
  if (bias !== 'neutral') {
    qualityFlags.push(`premarket_${bias}_bias`);
  }

  const blockingFactors = ['awaiting_orb_and_15m_execution_confirmation'];
  if (!hasDirectionalContext) {
    blockingFactors.push('direction_not_set');
  }

  return {
    grade: 'IGNORE',
    side,
    shouldAlert: false,
    entryReady: false,
    nextState: 'PREMARKET_CONTEXT_READY',
    reason: hasDirectionalContext
      ? `Premarket ${bias} context captured; awaiting open validation.`
      : 'Premarket context captured; awaiting open validation.',
    data: {
      tradeDate,
      levels,
      esContext,
      entryType: hasDirectionalContext ? 'SWEEP_RECLAIM' : 'NONE',
      thesisReady: hasDirectionalContext,
      qualityFlags,
      blockingFactors,
      state: {
        thesisReady: hasDirectionalContext,
        side,
      },
    },
  };
}

export function validateOpen({ tradeDate }) {
  return {
    grade: 'IGNORE',
    side: 'NONE',
    shouldAlert: false,
    entryReady: false,
    nextState: 'AWAITING_2M_CONFIRM',
    reason: 'Awaiting first 2m close confirmation after ORB.',
    data: {
      tradeDate,
      state: {
        orbValidated: false,
      },
    },
  };
}

export function confirmExecution({ tradeDate, first2mLong, first2mShort }) {
  const pick = chooseFirst2m(first2mLong, first2mShort);
  const side = pick.side;
  const first2m = pick.result || {};
  const confirmed = side !== 'NONE';

  const orbHigh = first2m?.confirmation_2m?.orb_high ?? null;
  const orbLow = first2m?.confirmation_2m?.orb_low ?? null;
  const close0947 = first2m?.confirmation_2m?.close_0947 ?? null;
  const triggerLevel = side === 'SHORT' ? orbLow : orbHigh;

  return {
    grade: confirmed ? 'A+' : 'IGNORE',
    side,
    shouldAlert: confirmed,
    entryReady: confirmed,
    nextState: confirmed ? 'ENTRY_TRIGGERED' : 'AWAITING_2M_CONFIRM',
    reason: confirmed
      ? 'First 2m close after ORB confirmed directional bias.'
      : (first2m?.reason || '2m confirmation not evaluated due to missing required bar'),
    data: {
      tradeDate,
      decisionBasis: first2m?.decision_basis || 'DATA_LIMITATION',
      qualityFlags: confirmed ? ['first_2m_close_break_confirmed'] : [],
      blockingFactors: confirmed ? [] : ['requires_2m_confirmation'],
      first2m,
      execution: {
        confirmed,
        side,
        orbHigh,
        orbLow,
        triggerLevel,
        close0947,
      },
      state: {
        executionConfirmed: confirmed,
        side,
      },
    },
  };
}
