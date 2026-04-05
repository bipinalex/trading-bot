import { DecisionEngine } from './decision-engine.js';

export class StrategyRuntime {
  constructor({ registry, snapshotStore, decisionEngine } = {}) {
    this.registry = registry;
    this.snapshotStore = snapshotStore;
    this.decisionEngine = decisionEngine || new DecisionEngine();
  }

  async evaluate({ strategyId, stage, snapshot, tradeDate, context = {} }) {
    if (!this.registry) {
      throw new Error('StrategyRuntime requires a registry.');
    }
    if (!this.snapshotStore) {
      throw new Error('StrategyRuntime requires a snapshotStore.');
    }

    const strategy = this.registry.load(strategyId);
    const priorState = await this.snapshotStore.loadState(tradeDate, strategyId);

    const strategyContext = strategy.buildContext
      ? await strategy.buildContext(snapshot, context)
      : {};

    const rawDecision = await strategy.evaluate({
      stage,
      snapshot,
      priorState,
      context: strategyContext,
      external: context,
    });

    const decision = this.decisionEngine.buildDecision({
      strategyId: strategy.id,
      stage,
      ...rawDecision,
    });

    const nextState = {
      strategyId,
      tradeDate,
      stage,
      timestamp: new Date().toISOString(),
      decision,
      state: {
        ...(priorState?.state || {}),
        ...(rawDecision?.data?.state || {}),
      },
    };

    await this.snapshotStore.saveState(tradeDate, strategyId, nextState);

    return {
      strategy,
      priorState,
      context: strategyContext,
      decision,
      nextState,
    };
  }
}
