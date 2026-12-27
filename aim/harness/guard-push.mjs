// Hook PreToolUse: chặn đẩy thẳng lên main và đẩy đè lịch sử, kể cả khi lệnh nằm giữa một chuỗi lệnh.
// Đưa vào main là app thật tự deploy, nên việc đó phải do người làm.
import { readFileSync } from 'node:fs';

export function reason(command) {
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    const words = part.trim().split(/\s+/);
    const at = words.indexOf('push');
    if (!words.includes('git') || at < 0) continue;
    const rest = words.slice(at + 1);
    if (rest.some((w) => /^(-f|--force.*|\+.+)$/.test(w))) return 'Không đẩy đè lịch sử. Tạo commit mới rồi đẩy bình thường.';
    if (rest.some((w) => /^(.*:)?(refs\/heads\/)?main$/.test(w))) return 'Không đẩy thẳng lên main vì app thật sẽ tự deploy. Đẩy lên nhánh riêng rồi mở PR.';
  }
  return null;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  let why;
  try {
    why = reason(String(JSON.parse(readFileSync(0, 'utf8')).tool_input.command));
  } catch {
    why = 'Hook không đọc được lệnh nên chặn cho an toàn.';
  }
  if (why) {
    console.error(why);
    process.exit(2); // mã 2 nghĩa là chặn, lý do được đưa lại cho model
  }
}
