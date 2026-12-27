// T01: định nghĩa tool. Mỗi tool là một ý định của người dùng, input kiểu chặt, không nhận trường lạ.
import { z } from 'zod';

const file = z.string().describe('File name in the library, with the .srt ending, for example "cooking.srt". Not a path.');
const cursor = z.string().nullable().describe('null for the first page, or next_cursor from the previous result.');
const key = z.string().describe('A unique value for this one change, for example "shift-cooking-1". Reuse it only to retry the same change after an error, so the change is never applied twice.');

export const TOOLS = [
  {
    name: 'list_subtitles',
    scope: 'subtitles:read',
    description: 'List the subtitle files in the library with their number of cues and end time. Use it when the user asks what files exist, or when you do not know the exact file name. It does not return the subtitle text.',
    input: z.strictObject({ cursor }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: (library, args) => library.list(args),
  },
  {
    name: 'search_subtitles',
    scope: 'subtitles:read',
    description: 'Find where a word or phrase is said, and get the file, cue number, time and text of each match. Use it for questions about what was said or when. Matching ignores case but not accents, and returns 10 matches at a time.',
    input: z.strictObject({
      query: z.string().describe('The word or phrase as it is written in the subtitles, for example "kim chi".'),
      file: file.nullable().describe('Search only this file, or null to search every file.'),
      cursor,
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: (library, args) => library.search(args),
  },
  {
    name: 'check_subtitle',
    scope: 'subtitles:read',
    description: 'Check one file against the reading rules: overlapping cues, wrong order, lines too long for a phone, text shown too briefly. Use it when the user says subtitles overlap, flash by or are hard to read. It only reports problems and changes nothing.',
    input: z.strictObject({ file }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: (library, args) => library.check(args),
  },
  {
    name: 'shift_subtitle',
    scope: 'subtitles:write',
    description: 'Move every cue of one file earlier or later by the same amount, and save the file. Use it when all subtitles are out of sync by a constant time. It overwrites the file, and it cannot repair a file whose delay grows over time.',
    input: z.strictObject({
      file,
      offset_ms: z.int().describe('Milliseconds to add to every time. Positive shows subtitles later, negative shows them earlier. 1 second is 1000.'),
      idempotency_key: key,
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: (library, args) => library.shift(args),
  },
  {
    name: 'delete_subtitle',
    scope: 'subtitles:delete',
    description: 'Permanently delete one subtitle file from the library. Use it only when the user asks to delete that file. It cannot be undone.',
    input: z.strictObject({ file, idempotency_key: key }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: (library, args) => library.delete(args),
  },
];
