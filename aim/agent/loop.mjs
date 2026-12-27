// Vòng lặp agent có giới hạn. Model chỉ đề xuất; file này kiểm, chạy tool, đếm, lưu và quyết định dừng.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { check } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';
import { HOOKS, loadPolicy, permission, schemaError } from './guard.mjs';
import { ReplyError, estimate } from './models.mjs';
import { classify, withRetry } from './retry.mjs';
import { TOOLS, ToolError, gate, openWork, stepDone, toolList, wordsKept } from './tools.mjs';

export const LIMITS = JSON.parse(readFileSync(new URL('./limits.json', import.meta.url), 'utf8'));
export const SYSTEM = readFileSync(new URL('./system.md', import.meta.url), 'utf8').trim();
const hash = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 12);
export const PROMPT_VERSION = hash([SYSTEM, toolList()]);

export const newState = ({ runId, task, file, mode = 'execute' }) => ({
  runId, task, mode, status: 'running', reason: null, turn: 0, tokens: 0, elapsedMs: 0,
  plan: null, notes: [], calls: [], done: {}, gateFailures: 0, truncations: 0,
  work: openWork(file), messages: [{ role: 'user', content: task }],
});

// Bản tóm tắt dựng từ state, không nhờ model tóm tắt, nên không có gì để bịa.
export function brief(state) {
  const problems = check(state.work.cues);
  return `${state.task}

<progress>
You are part way through this task. Older messages were dropped. This is the current state, checked by the program:
${JSON.stringify({
    turns_used: state.turn,
    plan: state.plan?.steps.map((s) => ({ ...s, done: stepDone(state.work, s.done_when) })) ?? 'no plan yet',
    notes: state.notes,
    ...(state.terms && { terms_already_found: state.terms.terms }),
    problems_left: problems.slice(0, 20),
    problem_count: problems.length,
    words_kept_percent: wordsKept(state.work),
  }, null, 1)}
Continue from here and do not repeat what is already done. Read a cue again before you edit it.
</progress>`;
}

const size = (messages) => estimate(SYSTEM) + estimate(toolList()) + estimate(messages);

export function tidyContext(state, limits, trace) {
  const limit = limits.contextTokens * limits.compactAt;
  const before = size(state.messages);
  if (before <= limit) return;
  // Kết quả của lượt vừa rồi thì model chưa đọc, nên không được bỏ.
  const results = state.messages.slice(0, -1).flatMap((m) => (Array.isArray(m.content) ? m.content.filter((b) => b.type === 'tool_result') : []));
  for (const r of results.slice(0, Math.max(0, results.length - limits.keepToolResults))) r.content = '[old result removed, call the tool again if you need it]';
  let how = 'cleared_old_results';
  if (size(state.messages) > limit) {
    const unread = Array.isArray(state.messages.at(-1).content) ? state.messages.slice(-2) : [];
    state.messages = [{ role: 'user', content: brief(state) }, ...unread];
    how = 'compacted_to_state';
  }
  if (size(state.messages) >= before) return;
  trace.add('context', { turn: state.turn, how, tokens_before: before, tokens_after: size(state.messages), estimated: true });
}

function looping(calls, same) {
  const last = calls.slice(-same);
  if (last.length === same && new Set(last).size === 1) return `the same call gave the same result ${same} times`;
  const six = calls.slice(-6);
  if (six.length === 6 && six[0] !== six[1] && six.every((c, i) => c === six[i % 2])) return 'two calls are repeating in turn';
  return null;
}

async function runTool(call, ctx) {
  const { state, policy, approve, hooks, approvals } = ctx;
  const tool = Object.hasOwn(TOOLS, call.name) ? TOOLS[call.name] : null;
  if (!tool) return { outcome: 'unknown_tool', result: `There is no tool "${call.name}". Tools: ${Object.keys(TOOLS).join(', ')}.` };
  const bad = schemaError(tool.input_schema, call.input);
  if (bad) return { outcome: 'bad_input', result: `${bad}. Nothing was run.` };
  const rule = permission(policy, call.name, state.mode);
  if (rule === 'deny') return { outcome: 'denied', result: `"${call.name}" is not allowed ${state.mode === 'plan' ? 'in planning mode' : 'here'}. Nothing was run.` };
  for (const hook of hooks) {
    const why = hook({ ...call, state });
    if (why) return { outcome: 'denied', result: `Blocked by ${hook.name}: ${why} Nothing was changed.` };
  }
  if (rule === 'ask') {
    const ok = (await approve({ name: call.name, input: call.input })) === true;
    approvals.push({ tool: call.name, approved: ok });
    if (!ok) return { outcome: 'denied', result: `A person has to approve "${call.name}" and did not. Do not try again. Finish without it or use ask_human.` };
  }
  try {
    return { outcome: 'ok', result: await tool.run(call.input, ctx) };
  } catch (e) {
    if (e instanceof ToolError) return { outcome: 'tool_error', result: e.message };
    throw e;
  }
}

export async function runAgent({ state, model, store = { save() {} }, trace, limits = LIMITS, policy = loadPolicy(), hooks = HOOKS, approve = async () => false, memory = null, findTerms = null, now = Date.now, wait, freshContext = false }) {
  let started = now();
  const ctx = { state, policy, hooks, approve, memory, findTerms, limits, approvals: [] };
  const save = () => {
    state.elapsedMs += now() - started;
    started = now();
    store.save(state);
  };
  const stop = (status, reason) => {
    Object.assign(state, { status, reason });
    save();
    const p = check(state.work.cues).length;
    trace.add('stop', { status, reason, turns: state.turn, tokens: state.tokens, elapsed_ms: state.elapsedMs, problems_left: p, words_kept_percent: wordsKept(state.work) });
    return state;
  };

  trace.add(state.turn ? 'resume' : 'start', { run: state.runId, model: model.id, prompt_version: PROMPT_VERSION, mode: state.mode, turn: state.turn, fresh_context: freshContext });
  state.status = 'running';
  if (freshContext) state.messages = [{ role: 'user', content: brief(state) }];

  for (;;) {
    // Dừng giữa chừng lúc đang chạy tool: làm nốt các lệnh chưa có kết quả, lệnh đã xong thì lấy kết quả cũ.
    const pending = state.messages.at(-1);
    if (pending.role === 'assistant' && pending.content.some((b) => b.type === 'tool_use')) {
      const content = [];
      for (const call of pending.content.filter((b) => b.type === 'tool_use')) {
        const t0 = now();
        const replayed = Object.hasOwn(state.done, call.id);
        if (!replayed) {
          ctx.signal = AbortSignal.timeout(Math.max(1, Math.ceil(limits.maxMinutes * 60000 - state.elapsedMs)));
          let r;
          try {
            r = await runTool(call, ctx);
          } catch (e) {
            if (!['TimeoutError', 'AbortError'].includes(e.name)) throw e;
            return stop('time_limit', `"${call.name}" did not finish in time`);
          }
          const same = hash([call.name, call.input, r.result]);
          state.calls.push(same);
          state.done[call.id] = r;
          if (state.calls.filter((c) => c === same).length > 1 && r.outcome === 'ok' && state.calls.at(-2) === same) r.result = { ...r.result, notice: 'Same call and same result as before. Do something different.' };
          save();
        }
        const { outcome, result } = state.done[call.id];
        const body = typeof result === 'string' ? result : JSON.stringify(result);
        trace.add('tool', { turn: state.turn, key: call.id, tool: call.name, input: call.input, outcome, replayed, result: body.slice(0, 400), result_chars: body.length, ms: now() - t0 });
        content.push({ type: 'tool_result', tool_use_id: call.id, ...(outcome !== 'ok' && { is_error: true }), content: body });
      }
      state.messages.push({ role: 'user', content });
      state.done = {};
      save();
      if (state.question) return stop('needs_human', state.question);
      const loop = looping(state.calls, limits.sameCall);
      if (loop) return stop('loop', loop);
    }

    if (state.turn >= limits.maxTurns) return stop('turn_limit', `used all ${limits.maxTurns} turns`);
    if (state.tokens >= limits.maxTokens) return stop('token_limit', `used ${state.tokens} of ${limits.maxTokens} tokens`);
    const left = limits.maxMinutes * 60000 - state.elapsedMs - (now() - started);
    if (left <= 0) return stop('time_limit', `ran for ${limits.maxMinutes} minutes`);

    tidyContext(state, limits, trace);
    state.turn += 1;
    const t0 = now();
    let response;
    const correction = [];
    try {
      for (let attempt = 1; !response; attempt++) {
        try {
          response = await withRetry(
            () => model({ system: SYSTEM, tools: toolList(), messages: [...state.messages, ...correction], signal: AbortSignal.timeout(Math.ceil(left)) }),
            { tries: limits.apiTries, wait, onRetry: (r) => trace.add('retry', { kind: 'api', turn: state.turn, ...r }) },
          );
        } catch (e) {
          if (!(e instanceof ReplyError) || attempt > limits.replyTries) throw e;
          trace.add('retry', { kind: 'reply', turn: state.turn, attempt, error: e.message });
          correction.push({ role: 'user', content: e.message });
        }
      }
    } catch (e) {
      if (e.name === 'TimeoutError' || e.name === 'AbortError') return stop('time_limit', `ran for ${limits.maxMinutes} minutes`);
      return stop('model_error', `${e instanceof ReplyError ? 'unreadable reply' : classify(e)}: ${e.message}`);
    }

    const { stop_reason: reason, usage } = response;
    state.tokens += usage.input_tokens + usage.output_tokens;
    trace.add('model', { turn: state.turn, stop_reason: reason, ms: now() - t0, ...usage, tools: response.content.filter((b) => b.type === 'tool_use').map((b) => b.name) });
    const said = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    const content = response.content.map((b, i) => (b.type === 'tool_use' ? { ...b, id: `${state.runId}-${state.turn}-${i}` } : b));

    switch (reason) {
      case 'tool_use':
        state.messages.push({ role: 'assistant', content });
        save();
        break;
      case 'end_turn':
      case 'stop_sequence': {
        const g = state.mode === 'plan' ? { ok: Boolean(state.plan), reasons: ['there is no plan yet, use set_plan'] } : gate(state);
        trace.add('gate', { turn: state.turn, ok: g.ok, reasons: g.ok ? [] : g.reasons });
        state.answer = said;
        if (g.ok) return stop('done', 'all checks passed');
        state.gateFailures += 1;
        if (state.gateFailures >= limits.maxGateFailures) return stop('gate_failed', g.reasons.join('; '));
        state.messages.push({ role: 'assistant', content: content.length ? content : [{ type: 'text', text: '(no text)' }] });
        state.messages.push({ role: 'user', content: `Not finished. The program checked and found: ${g.reasons.join('; ')}. Fix this, or use ask_human if it cannot be done.` });
        save();
        break;
      }
      case 'max_tokens':
        // Câu trả lời bị cắt: không chạy lệnh nào trong đó.
        state.truncations += 1;
        if (state.truncations >= limits.maxTruncations) return stop('truncated', `the reply was cut off ${state.truncations} times`);
        state.messages.push({ role: 'user', content: 'Your last reply was cut off and nothing in it was run. Do one smaller step.' });
        save();
        break;
      case 'pause_turn':
        state.messages.push({ role: 'assistant', content });
        state.messages.push({ role: 'user', content: 'Continue.' });
        save();
        break;
      case 'refusal':
        return stop('refused', 'the model declined, a person needs to look');
      default:
        return stop('unknown_stop_reason', `stop_reason "${reason}" is not handled`);
    }
  }
}
