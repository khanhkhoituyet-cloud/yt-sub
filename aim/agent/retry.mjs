// Một nơi duy nhất quyết định có thử lại không. Chỉ lỗi tạm thời mới được thử lại.
export function classify(e) {
  if (e.permanent || [400, 401, 403, 404].includes(e.status)) return 'permanent';
  if ([408, 429, 529].includes(e.status) || e.status >= 500 || ['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN'].includes(e.code)) return 'transient';
  return 'permanent';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withRetry(fn, { tries = 3, wait = sleep, random = Math.random, onRetry = () => {} } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (classify(e) !== 'transient' || attempt >= tries) throw e;
      const ms = e.retryAfterMs ?? Math.round(500 * 2 ** (attempt - 1) * (0.5 + random()));
      onRetry({ attempt, error: e.message, wait_ms: ms });
      await wait(ms);
    }
  }
}
