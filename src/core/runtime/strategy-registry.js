export class StrategyRegistry {
  constructor() {
    this.strategies = new Map();
  }

  register(strategy) {
    if (!strategy?.id) {
      throw new Error('Strategy must define id.');
    }
    this.strategies.set(strategy.id, strategy);
    return strategy;
  }

  load(id) {
    const strategy = this.strategies.get(id);
    if (!strategy) {
      throw new Error(`Strategy not registered: ${id}`);
    }
    return strategy;
  }

  list() {
    return [...this.strategies.values()].map((strategy) => ({
      id: strategy.id,
      name: strategy.name,
      stages: strategy.stages || [],
      triggers: strategy.triggers || {},
    }));
  }
}
