const DEFAULTS = {
  strategyId: 'sweep-reclaim-orb',
  layoutName: 'claude_use_only',
  contextSymbol: 'ES1!',
  executionSymbol: 'SPY',
  premarketTimeframe: 5,
  executionTimeframe: 1,
  alertTopic: 'spy-bot',
  timeZone: 'America/New_York',
  premarketEvalTime: '09:00:00',
  executionEvalTime: '09:48:00',
};

function numberFromEnv(name, fallback) {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getWorkflowConfig() {
  return {
    strategyId: process.env.TV_STRATEGY_ID || DEFAULTS.strategyId,
    layoutName: process.env.TV_LAYOUT_NAME || DEFAULTS.layoutName,
    contextSymbol: process.env.TV_CONTEXT_SYMBOL || DEFAULTS.contextSymbol,
    executionSymbol: process.env.TV_EXECUTION_SYMBOL || DEFAULTS.executionSymbol,
    premarketTimeframe: numberFromEnv('TV_PREMARKET_TIMEFRAME', DEFAULTS.premarketTimeframe),
    executionTimeframe: numberFromEnv('TV_EXECUTION_TIMEFRAME', DEFAULTS.executionTimeframe),
    alertTopic: process.env.TV_ALERT_TOPIC || DEFAULTS.alertTopic,
    timeZone: process.env.TV_TIMEZONE || DEFAULTS.timeZone,
    premarketEvalTime: process.env.TV_PREMARKET_EVAL_TIME || DEFAULTS.premarketEvalTime,
    executionEvalTime: process.env.TV_EXECUTION_EVAL_TIME || DEFAULTS.executionEvalTime,
  };
}
