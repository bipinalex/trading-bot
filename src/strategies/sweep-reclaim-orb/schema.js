export const SWEEP_RECLAIM_ORB_SCHEMA = {
  id: 'sweep-reclaim-orb',
  name: 'Sweep Reclaim ORB',
  stages: ['PREMARKET_CONTEXT', 'ORB_VALIDATION', 'EXECUTION_CHECK'],
  triggers: {
    PREMARKET_CONTEXT: '09:00 America/New_York',
    ORB_VALIDATION: '09:45 America/New_York',
    EXECUTION_CHECK: '09:47 America/New_York',
  },
  requiredInputs: {
    PREMARKET_CONTEXT: ['tradeDate', 'levels'],
    ORB_VALIDATION: ['tradeDate'],
    EXECUTION_CHECK: ['tradeDate', 'first2mLong', 'first2mShort'],
  },
};
