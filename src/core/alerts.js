/**
 * Core alert logic.
 */
import { evaluate, evaluateAsync, getClient } from '../connection.js';
import { appendFile, mkdir, readFile } from 'fs/promises';
import path from 'path';

function normalizeTopic(topic) {
  const t = String(topic || '').trim();
  if (!t) throw new Error('ntfy topic is required.');
  return t.replace(/^\/+/, '');
}

function buildBiasMessage(payload) {
  const side = payload?.decision?.side;
  const entry = payload?.execution_snapshot?.spy_execution?.orb_high;
  if (side !== 'LONG' && side !== 'SHORT') return null;
  if (typeof entry !== 'number' || Number.isNaN(entry)) return null;
  return `SPY bias to ${side.toLowerCase()} with entry at ORB high ${entry}`;
}

function isBiasConfirmed(payload) {
  const decision = payload?.decision || {};
  const exec = payload?.execution_snapshot?.spy_execution || {};
  const validSide = decision.side === 'LONG' || decision.side === 'SHORT';
  return !!(validSide && decision.entry_ready === true && exec.has_2m_confirmation === true);
}

async function writeBiasLog(entry) {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const logDir = path.join(process.cwd(), 'logs', 'bias-alerts', `${yyyy}-${mm}-${dd}`);
  const logFile = path.join(logDir, 'events.jsonl');
  await mkdir(logDir, { recursive: true });
  await appendFile(logFile, `${JSON.stringify(entry)}\n`, 'utf8');
  return logFile;
}

export async function create({ condition, price, message }) {
  const opened = await evaluate(`
    (function() {
      var btn = document.querySelector('[aria-label="Create Alert"]')
        || document.querySelector('[data-name="alerts"]');
      if (btn) { btn.click(); return true; }
      return false;
    })()
  `);

  if (!opened) {
    const client = await getClient();
    await client.Input.dispatchKeyEvent({ type: 'keyDown', modifiers: 1, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await client.Input.dispatchKeyEvent({ type: 'keyUp', key: 'a', code: 'KeyA' });
  }

  await new Promise(r => setTimeout(r, 1000));

  const priceSet = await evaluate(`
    (function() {
      var inputs = document.querySelectorAll('[class*="alert"] input[type="text"], [class*="alert"] input[type="number"]');
      for (var i = 0; i < inputs.length; i++) {
        var label = inputs[i].closest('[class*="row"]')?.querySelector('[class*="label"]');
        if (label && /value|price/i.test(label.textContent)) {
          var nativeSet = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          nativeSet.call(inputs[i], '${price}');
          inputs[i].dispatchEvent(new Event('input', { bubbles: true }));
          inputs[i].dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
      }
      if (inputs.length > 0) {
        var nativeSet = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        nativeSet.call(inputs[0], '${price}');
        inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      return false;
    })()
  `);

  if (message) {
    await evaluate(`
      (function() {
        var textarea = document.querySelector('[class*="alert"] textarea')
          || document.querySelector('textarea[placeholder*="message"]');
        if (textarea) {
          var nativeSet = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
          nativeSet.call(textarea, ${JSON.stringify(message)});
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `);
  }

  await new Promise(r => setTimeout(r, 500));
  const created = await evaluate(`
    (function() {
      var btns = document.querySelectorAll('button[data-name="submit"], button');
      for (var i = 0; i < btns.length; i++) {
        if (/^create$/i.test(btns[i].textContent.trim())) { btns[i].click(); return true; }
      }
      return false;
    })()
  `);

  return { success: !!created, price, condition, message: message || '(none)', price_set: !!priceSet, source: 'dom_fallback' };
}

export async function list() {
  // Use pricealerts REST API — returns structured data with alert_id, symbol, price, conditions
  const result = await evaluateAsync(`
    fetch('https://pricealerts.tradingview.com/list_alerts', { credentials: 'include' })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.s !== 'ok' || !Array.isArray(data.r)) return { alerts: [], error: data.errmsg || 'Unexpected response' };
        return {
          alerts: data.r.map(function(a) {
            var sym = '';
            try { sym = JSON.parse(a.symbol.replace(/^=/, '')).symbol || a.symbol; } catch(e) { sym = a.symbol; }
            return {
              alert_id: a.alert_id,
              symbol: sym,
              type: a.type,
              message: a.message,
              active: a.active,
              condition: a.condition,
              resolution: a.resolution,
              created: a.create_time,
              last_fired: a.last_fire_time,
              expiration: a.expiration,
            };
          })
        };
      })
      .catch(function(e) { return { alerts: [], error: e.message }; })
  `);
  return { success: true, alert_count: result?.alerts?.length || 0, source: 'internal_api', alerts: result?.alerts || [], error: result?.error };
}

export async function deleteAlerts({ delete_all }) {
  if (delete_all) {
    const result = await evaluate(`
      (function() {
        var alertBtn = document.querySelector('[data-name="alerts"]');
        if (alertBtn) alertBtn.click();
        var header = document.querySelector('[data-name="alerts"]');
        if (header) {
          header.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 100, clientY: 100 }));
          return { context_menu_opened: true };
        }
        return { context_menu_opened: false };
      })()
    `);
    return { success: true, note: 'Alert deletion requires manual confirmation in the context menu.', context_menu_opened: result?.context_menu_opened || false, source: 'dom_fallback' };
  }
  throw new Error('Individual alert deletion not yet supported. Use delete_all: true.');
}

export async function sendBiasNtfy({ snapshot_path, topic = 'spy-bot' }) {
  if (!snapshot_path) {
    throw new Error('snapshot_path is required.');
  }

  const raw = await readFile(snapshot_path, 'utf8');
  const payload = JSON.parse(raw);
  const cleanTopic = normalizeTopic(topic);

  if (!isBiasConfirmed(payload)) {
    const logFile = await writeBiasLog({
      ts: new Date().toISOString(),
      sent: false,
      reason: 'Bias is not confirmed; alert not sent.',
      topic: cleanTopic,
      snapshot_path,
      decision: payload?.decision || null,
    });
    return {
      success: true,
      sent: false,
      reason: 'Bias is not confirmed; alert not sent.',
      topic: cleanTopic,
      snapshot_path,
      log_file: logFile,
    };
  }

  const message = buildBiasMessage(payload);
  if (!message) {
    const logFile = await writeBiasLog({
      ts: new Date().toISOString(),
      sent: false,
      reason: 'Could not build clean bias message from snapshot.',
      topic: cleanTopic,
      snapshot_path,
      decision: payload?.decision || null,
    });
    return {
      success: true,
      sent: false,
      reason: 'Could not build clean bias message from snapshot.',
      topic: cleanTopic,
      snapshot_path,
      log_file: logFile,
    };
  }

  const endpoint = `https://ntfy.sh/${encodeURIComponent(cleanTopic)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Title': 'SPY Bias Alert',
      'Tags': 'rotating_light,chart_with_upwards_trend',
    },
    body: message,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`ntfy request failed (${response.status}): ${text}`);
  }

  const result = await response.json().catch(() => ({}));
  const logFile = await writeBiasLog({
    ts: new Date().toISOString(),
    sent: true,
    topic: cleanTopic,
    message,
    snapshot_path,
    ntfy_id: result.id || null,
    ntfy_time: result.time || null,
    decision: payload?.decision || null,
  });
  return {
    success: true,
    sent: true,
    topic: cleanTopic,
    message,
    snapshot_path,
    ntfy_id: result.id || null,
    ntfy_time: result.time || null,
    log_file: logFile,
  };
}
