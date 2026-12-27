// Trạng thái của một lần chạy, lưu ra một file sau mỗi bước.
// Bản phụ đề đang sửa nằm trong cùng file với tiến độ, nên không có lúc nào chỉ một nửa được lưu.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
}

export class Store {
  constructor(path) {
    this.path = path;
  }

  load() {
    return this.path && existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : null;
  }

  save(state) {
    if (this.path) writeAtomic(this.path, JSON.stringify(state, null, 1));
  }
}

// Trí nhớ dài hạn: mỗi người dùng một file. Ghi lại cùng khoá thì thay, không cộng dồn.
const SECRET = /(api[_ -]?key|password|mật khẩu|secret|bearer\s|token\s*[:=]|AIza[\w-]{20}|sk-[\w-]{10}|gh[pousr]_\w{10})/i;

export class Memory {
  constructor(dir, user) {
    if (!/^[a-z0-9-]{1,40}$/.test(user)) throw new Error(`Bad user id "${user}"`);
    this.path = `${dir}/${user}.json`;
  }

  all() {
    return existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : {};
  }

  set(key, value, source, date = new Date().toISOString().slice(0, 10)) {
    if (SECRET.test(`${key} ${value}`)) return { error: 'This looks like a password or key. Memory never stores those.' };
    const all = this.all();
    const replaced = key in all;
    all[key] = { value, source, date };
    writeAtomic(this.path, JSON.stringify(all, null, 1));
    return { saved: key, replaced };
  }
}
