// Token đi qua biến môi trường. Server chỉ giữ mã băm của token, kèm danh sách quyền.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const hash = (token) => createHash('sha256').update(token).digest('hex');

// Không có token thì chỉ được đọc. Có token mà không khớp thì dừng, không lặng lẽ hạ quyền.
export function scopesFor({ SUBTITLES_TOKEN: token, SUBTITLES_GRANTS: grants }) {
  if (!token) return ['subtitles:read'];
  if (!grants) throw new Error('SUBTITLES_TOKEN is set but SUBTITLES_GRANTS is not');
  const scopes = JSON.parse(readFileSync(grants, 'utf8'))[hash(token)];
  if (!scopes) throw new Error('SUBTITLES_TOKEN is not in the grants file');
  return scopes;
}
