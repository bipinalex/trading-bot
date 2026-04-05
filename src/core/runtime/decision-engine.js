import { normalizeDecision } from '../decisions/decision-schema.js';

export class DecisionEngine {
  buildDecision(partialDecision) {
    return normalizeDecision(partialDecision);
  }
}
