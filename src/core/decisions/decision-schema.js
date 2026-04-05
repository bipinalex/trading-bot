export const DEFAULT_DECISION = {
  strategyId: 'unknown',
  stage: 'UNKNOWN',
  grade: 'IGNORE',
  side: 'NONE',
  shouldAlert: false,
  entryReady: false,
  nextState: 'IGNORE',
  reason: 'Decision unavailable.',
  data: {},
};

export function normalizeDecision(partial = {}) {
  return {
    ...DEFAULT_DECISION,
    ...partial,
    data: {
      ...DEFAULT_DECISION.data,
      ...(partial.data || {}),
    },
  };
}
