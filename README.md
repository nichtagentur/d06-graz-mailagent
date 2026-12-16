# d06-graz-oeffi-chat + Mail-Routenagent

Workshop project (YE26, desktop 06). Public transport in Graz with real-time data from [Transitous](https://transitous.org).

- **Öffi-Chat** (Cloudflare Worker, `src/`, `public/`): chat with DeepSeek (OpenRouter), table + map.
  Live: https://d06-graz-oeffi-chat.nichtagentur.workers.dev
- **Mail agent** (`mailagent/`, GitHub Actions every 5 min): answers route questions sent to the support inbox
  in the language of the mail, with a table and a map image. Two-step AI: step 1 only extracts fields from the
  mail, step 2 never sees the mail. No answers to auto-replies, lists or itself, max 10 answers per sender and day,
  each mail answered once (IMAP flag), hard stop 2026-12-18.

```bash
npm test                         # vitest
node mailagent/run.mjs --dry-run # needs MAIL_SUPPORT_ADDRESS, MAIL_SUPPORT_PASS, OPENROUTER_API_KEY
```
