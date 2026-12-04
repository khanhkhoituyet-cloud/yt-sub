import { describe, it, expect, beforeEach } from 'vitest';
import { startJob, stopJob, getVideo, getStatus, subscribe, _reset } from '../src/lib/jobs.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settings = { apiKey: 'k' };
const seg = (start, orig) => ({ start, end: start + 1, orig, en: orig, vi: orig });

// transcribe giả: phát từng câu cách nhau một chút, tôn trọng tín hiệu dừng.
const fakeTranscribe = (lines, gap = 10) => async ({ onSegments, onProgress, signal }) => {
  for (const [i, l] of lines.entries()) {
    await sleep(gap);
    if (signal.aborted) throw Object.assign(new Error('Đã dừng.'), { kind: 'abort' });
    onSegments([seg(l, `c${l}`)]);
    onProgress({ doneUntil: l, windowsDone: i + 1, windowCount: lines.length, waitingMs: 0, plan: null });
  }
  return { complete: true };
};
const deps = (lines, gap) => ({ transcribeImpl: fakeTranscribe(lines, gap), makeClient: async () => ({}) });

beforeEach(() => _reset());

describe('jobs: dịch chạy ngầm', () => {
  it('rời màn hình (bỏ theo dõi) thì việc dịch vẫn chạy tới xong', async () => {
    const unsub = subscribe('A', () => {});
    const p = startJob({ id: 'A', mode: 'new', settings, duration: 300, deps: deps([1, 2, 3]) });
    await sleep(5);
    unsub(); // giống như chuyển sang xem video khác
    expect(getStatus('A').running).toBe(true);
    await p;
    expect(getVideo('A').segments.map((s) => s.orig)).toEqual(['c1', 'c2', 'c3']);
    expect(getVideo('A').complete).toBe(true);
    expect(getStatus('A').running).toBe(false);
  });

  it('hai video dịch cùng lúc không lẫn phụ đề của nhau', async () => {
    await Promise.all([
      startJob({ id: 'A', mode: 'new', settings, duration: 300, deps: deps([1, 2]) }),
      startJob({ id: 'B', mode: 'new', settings, duration: 300, deps: deps([5, 6, 7], 4) }),
    ]);
    expect(getVideo('A').segments).toHaveLength(2);
    expect(getVideo('B').segments).toHaveLength(3);
  });

  it('bấm Dừng thì dừng, giữ câu đã có, không báo lỗi', async () => {
    const p = startJob({ id: 'A', mode: 'new', settings, duration: 300, deps: deps([1, 2, 3, 4], 15) });
    await sleep(25);
    stopJob('A');
    await p;
    expect(getStatus('A')).toMatchObject({ running: false, error: '' });
    expect(getVideo('A').segments.length).toBeGreaterThan(0);
    expect(getVideo('A').complete).toBe(false);
  });

  it('bấm Tạo phụ đề lần nữa khi đang chạy thì không chạy trùng', async () => {
    let calls = 0;
    const d = { transcribeImpl: async (o) => { calls++; return fakeTranscribe([1], 20)(o); }, makeClient: async () => ({}) };
    await Promise.all([
      startJob({ id: 'A', mode: 'new', settings, duration: 300, deps: d }),
      startJob({ id: 'A', mode: 'resume', settings, duration: 300, deps: d }),
    ]);
    expect(calls).toBe(1);
  });

  it('lỗi thì báo lỗi, giữ phần đã dịch', async () => {
    const d = { transcribeImpl: async ({ onSegments }) => { onSegments([seg(1, 'a')]); throw Object.assign(new Error('hết lượt'), { kind: 'quota-day' }); }, makeClient: async () => ({}) };
    await startJob({ id: 'A', mode: 'new', settings, duration: 300, deps: d });
    expect(getStatus('A')).toMatchObject({ running: false, error: 'hết lượt' });
    expect(getVideo('A').segments).toHaveLength(1);
  });
});
