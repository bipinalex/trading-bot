import { StrategyRegistry } from '../core/runtime/strategy-registry.js';
import { sweepReclaimOrbStrategy } from './sweep-reclaim-orb/index.js';

export function createDefaultStrategyRegistry() {
  const registry = new StrategyRegistry();
  registry.register(sweepReclaimOrbStrategy);
  return registry;
}

export { sweepReclaimOrbStrategy };
