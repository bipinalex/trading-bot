import { register } from '../router.js';
import * as core from '../../core/alerts.js';

register('alert', {
  description: 'Alert tools (list, create, delete)',
  subcommands: new Map([
    ['list', {
      description: 'List active alerts',
      handler: () => core.list(),
    }],
    ['create', {
      description: 'Create a price alert',
      options: {
        price: { type: 'string', short: 'p', description: 'Price level' },
        condition: { type: 'string', short: 'c', description: 'Condition: crossing, greater_than, less_than' },
        message: { type: 'string', short: 'm', description: 'Alert message' },
      },
      handler: (opts) => core.create({
        price: Number(opts.price),
        condition: opts.condition || 'crossing',
        message: opts.message,
      }),
    }],
    ['delete', {
      description: 'Delete alerts',
      options: {
        all: { type: 'boolean', description: 'Delete all alerts' },
      },
      handler: (opts) => core.deleteAlerts({ delete_all: opts.all }),
    }],
    ['bias', {
      description: 'Send confirmed SPY bias alert to ntfy (topic: spy-bot by default)',
      options: {
        snapshot: { type: 'string', short: 's', description: 'Path to execution snapshot JSON' },
        topic: { type: 'string', short: 't', description: 'ntfy topic (default: spy-bot)' },
      },
      handler: (opts) => {
        if (!opts.snapshot) {
          throw new Error('Snapshot path required. Usage: tv alert bias --snapshot outputs/2026-04-02/execution_0948_check_SPY_ES1_snapshot.json');
        }
        return core.sendBiasNtfy({
          snapshot_path: opts.snapshot,
          topic: opts.topic || 'spy-bot',
        });
      },
    }],
  ]),
});
