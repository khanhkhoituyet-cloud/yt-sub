// Gọi model một lần, trong ngân sách chung. Đây là nơi duy nhất được thử lại.
import { ReplyError } from '../agent/models.mjs';
import { withRetry } from '../agent/retry.mjs';

export class BudgetError extends Error {}

// Ngân sách dùng chung cho cả lượt chạy, mọi worker cùng trừ vào đây.
export class Budget {
  constructor({ calls = 30, tokens = 60000, costUsd = 0.5, ms = 10 * 60000, extraCalls = 4, now = Date.now } = {}) {
    Object.assign(this, { max: { calls, tokens, costUsd, ms, extraCalls }, used: { calls: 0, tokens: 0, costUsd: 0, extraCalls: 0 }, now, from: now() });
  }

  check() {
    if (this.used.calls >= this.max.calls) throw new BudgetError(`hết ${this.max.calls} lần gọi`);
    if (this.used.tokens >= this.max.tokens) throw new BudgetError(`hết ${this.max.tokens} token`);
    if (this.used.costUsd >= this.max.costUsd) throw new BudgetError(`hết ${this.max.costUsd} USD`);
    if (this.left() <= 0) throw new BudgetError(`hết ${this.max.ms / 1000} giây`);
  }

  left() {
    return this.max.ms - (this.now() - this.from);
  }

  // Tổng số lần gọi thêm vì lỗi bị giới hạn cho cả lượt, không chỉ cho từng lần gọi.
  extra() {
    if (this.used.extraCalls >= this.max.extraCalls) throw new BudgetError(`hết ${this.max.extraCalls} lần gọi lại`);
    this.used.extraCalls += 1;
  }

  spend({ input_tokens: i = 0, output_tokens: o = 0, cost_usd: c = 0 } = {}) {
    this.used.tokens += i + o;
    this.used.costUsd += c;
  }
}

export async function ask(model, { step, system, input, schema, timeoutMs = 120000 }, { budget, trace, wait }) {
  const messages = [{ role: 'user', content: input }];
  const once = async () => {
    budget.check();
    budget.used.calls += 1;
    const t0 = Date.now();
    const r = await model({ system, messages, schema, signal: AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, budget.left()))) });
    budget.spend(r.usage);
    trace.add('model', { step, model: model.id, stop_reason: r.stop_reason, ms: Date.now() - t0, ...r.usage });
    if (r.stop_reason !== 'end_turn') throw new Error(`model dừng vì "${r.stop_reason}"`);
    return r.data;
  };
  for (let attempt = 1; ; attempt++) {
    try {
      return await withRetry(once, { tries: 3, wait, onRetry: (r) => { trace.add('retry', { kind: 'api', step, ...r }); budget.extra(); } });
    } catch (e) {
      if (!(e instanceof ReplyError) || attempt > 2) throw e;
      trace.add('retry', { kind: 'reply', step, attempt, error: e.message });
      budget.extra();
      messages.push({ role: 'user', content: e.message });
    }
  }
}

// Chạy tối đa `size` việc cùng lúc. Một việc lỗi không làm hỏng việc khác.
export async function pool(size, jobs) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async (_, slot) => {
    while (next < jobs.length) {
      const i = next++;
      try {
        out[i] = { ok: true, value: await jobs[i](slot) };
      } catch (e) {
        out[i] = { ok: false, error: e.name === 'TimeoutError' ? 'quá thời gian' : e.message, budget: e instanceof BudgetError };
      }
    }
  }));
  return out;
}
