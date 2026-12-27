// Thư viện phụ đề: một thư mục chứa file .srt. Mọi truy cập file của server đều đi qua đây.
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { check, format, parse } from '../../.claude/skills/subtitle-review/scripts/check_srt.mjs';

// Lỗi mà model sửa được: thông báo phải nói sai gì và làm gì tiếp.
export class ToolError extends Error {}

const PAGE = 10;
const STATE = '.applied.json';
const clock = (ms) => new Date(ms).toISOString().slice(11, 23);

export class Library {
  constructor(dir) {
    this.dir = realpathSync(dir);
  }

  files() {
    return readdirSync(this.dir).filter((f) => f.endsWith('.srt')).sort();
  }

  path(file) {
    const known = `Files in the library: ${this.files().join(', ')}.`;
    if (!/^[\p{L}\p{N} ._-]+\.srt$/u.test(file)) throw new ToolError(`"${file}" is not a plain .srt file name. ${known}`);
    const path = join(this.dir, file);
    if (!existsSync(path)) throw new ToolError(`No file named "${file}". ${known}`);
    // Symlink có thể trỏ ra ngoài thư viện.
    if (dirname(realpathSync(path)) !== this.dir) throw new ToolError(`"${file}" points outside the library. ${known}`);
    return path;
  }

  read(file) {
    return readFileSync(this.path(file), 'utf8');
  }

  cues(file) {
    const source = this.read(file);
    try {
      return parse(source);
    } catch (e) {
      throw new ToolError(`"${file}" cannot be read as SRT: ${e.message}`);
    }
  }

  page(rows, cursor) {
    const from = cursor === null ? 0 : Number(cursor);
    if (!Number.isInteger(from) || from < 0 || (from > 0 && from >= rows.length)) {
      throw new ToolError(`Cursor "${cursor}" is not valid. Use next_cursor from the previous result, or null for the first page.`);
    }
    const end = from + PAGE;
    return { total: rows.length, items: rows.slice(from, end), next_cursor: end < rows.length ? String(end) : null };
  }

  list({ cursor }) {
    return this.page(this.files().map((file) => {
      const cues = this.cues(file);
      return { file, cues: cues.length, ends_at: clock(Math.max(...cues.map((c) => c.end))) };
    }), cursor);
  }

  search({ query, file, cursor }) {
    const words = query.trim().toLowerCase();
    if (!words) throw new ToolError('The query is empty. Give a word or phrase that was said in the video.');
    const rows = (file === null ? this.files() : [file]).flatMap((f) => this.cues(f)
      .map((c, i) => ({ file: f, cue: i + 1, at: clock(c.start), text: c.lines.join(' ') }))
      .filter((r) => r.text.toLowerCase().includes(words)));
    return this.page(rows, cursor);
  }

  check({ file }) {
    const cues = this.cues(file);
    const problems = check(cues);
    return { file, cues: cues.length, problem_count: problems.length, problems: problems.slice(0, 30), truncated: problems.length > 30 };
  }

  // Chạy lại cùng idempotency_key thì trả kết quả cũ, không ghi lần nữa.
  once(key, request, write) {
    if (!key.trim()) throw new ToolError('idempotency_key is empty. Give a unique value for this change.');
    const statePath = join(this.dir, STATE);
    const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : {};
    const same = JSON.stringify(request);
    if (Object.hasOwn(state, key)) {
      if (state[key].request !== same) throw new ToolError(`idempotency_key "${key}" was already used for a different change. Use a new key.`);
      return { ...state[key].result, already_applied: true };
    }
    const result = write();
    state[key] = { request: same, result };
    writeFileSync(statePath, JSON.stringify(state, null, 1));
    return { ...result, already_applied: false };
  }

  shift({ file, offset_ms, idempotency_key }) {
    return this.once(idempotency_key, ['shift', file, offset_ms], () => {
      if (offset_ms === 0 || Math.abs(offset_ms) > 3600000) throw new ToolError(`offset_ms is ${offset_ms}. Use a non-zero value between -3600000 and 3600000.`);
      const cues = this.cues(file);
      const first = Math.min(...cues.map((c) => c.start));
      if (first + offset_ms < 0) throw new ToolError(`The first cue starts at ${first} ms, so ${offset_ms} ms would move it before 0. The largest move earlier is ${-first} ms.`);
      writeFileSync(this.path(file), format(cues.map((c) => ({ ...c, number: c.number ?? 0, start: c.start + offset_ms, end: c.end + offset_ms }))));
      return { file, offset_ms, cues_moved: cues.length, first_cue_at: clock(first + offset_ms) };
    });
  }

  delete({ file, idempotency_key }) {
    return this.once(idempotency_key, ['delete', file], () => {
      rmSync(this.path(file));
      return { file, deleted: true };
    });
  }
}
