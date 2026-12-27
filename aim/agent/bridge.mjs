// Đầu bên kia của cầu nối: node aim/agent/bridge.mjs <thư mục> [--answer]
// Có --answer thì đọc câu trả lời từ stdin, gửi đi, rồi chờ và in yêu cầu kế tiếp.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { writeAtomic } from './store.mjs';

const [dir, flag] = process.argv.slice(2);
const seen = `${dir}/seen`;
const last = existsSync(seen) ? Number(readFileSync(seen, 'utf8')) : 0;
if (flag === '--answer') writeAtomic(`${dir}/answer-${last}.txt`, readFileSync(0, 'utf8'));
const want = flag === '--answer' ? last + 1 : Math.max(last, 1);
for (let i = 0; i < 1000; i++) {
  const r = existsSync(`${dir}/request.json`) ? JSON.parse(readFileSync(`${dir}/request.json`, 'utf8')) : { n: 0 };
  if (r.n >= want) {
    writeFileSync(seen, String(r.n));
    console.log(r.text);
    process.exit(0);
  }
  await new Promise((done) => setTimeout(done, 100));
}
console.log('No request yet. Run the same command without --answer to keep waiting.');
