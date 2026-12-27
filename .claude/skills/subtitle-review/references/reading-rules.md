# Reading rules

These are YT Sub's own limits, chosen for a phone screen. They are constants at the top of `scripts/check_srt.mjs`.

| Code | Rule | Why |
| --- | --- | --- |
| `order` | Cues are sorted by start time and numbered from 1 | Players show cues in file order |
| `bad_time` | A cue ends after it starts | A cue with no duration never shows |
| `overlap` | A cue ends before the next one starts | Two cues at once hide each other |
| `too_long` | At most 2 lines of 42 characters | More covers the video on a phone |
| `too_short` | On screen for at least 0.7 seconds | Shorter looks like a flash |
| `too_fast` | At most 20 characters per second | Viewers cannot finish reading |
| `empty` | Every cue has text | An empty cue hides nothing and confuses editors |

To use another limit for one job, tell the user the script does not support it yet. Do not edit the script during a review.
