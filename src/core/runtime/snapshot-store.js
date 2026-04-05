import path from 'path';
import { mkdir, readFile, writeFile } from 'fs/promises';

export class SnapshotStore {
  constructor(options = {}) {
    this.baseDir = options.baseDir || path.join(process.cwd(), 'outputs');
  }

  getStatePath(tradeDate, strategyId) {
    return path.join(this.baseDir, tradeDate, `${strategyId}_state.json`);
  }

  async loadState(tradeDate, strategyId) {
    const filePath = this.getStatePath(tradeDate, strategyId);
    try {
      const text = await readFile(filePath, 'utf8');
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async saveState(tradeDate, strategyId, state) {
    const dir = path.join(this.baseDir, tradeDate);
    await mkdir(dir, { recursive: true });
    const filePath = this.getStatePath(tradeDate, strategyId);
    await writeFile(filePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    return filePath;
  }
}
