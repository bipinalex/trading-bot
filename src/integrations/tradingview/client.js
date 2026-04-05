import { execFileSync } from 'child_process';

export class TradingViewClient {
  constructor(options = {}) {
    this.cwd = options.cwd || process.cwd();
    this.cliEntry = options.cliEntry || 'src/cli/index.js';
    this.nodeCmd = options.nodeCmd || 'node';
  }

  run(args) {
    const out = execFileSync(this.nodeCmd, [this.cliEntry, ...args], {
      encoding: 'utf8',
      cwd: this.cwd,
    });
    return JSON.parse(out);
  }
}
