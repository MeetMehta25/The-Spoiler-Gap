# SpoilerShield

SpoilerShield is a cricket watch-party prototype for fans watching the same match on streams with different delays. Scoreboards and ball results follow each viewer's stream time. Spoiler chat messages wait until the recipient's screen reaches the sender's captured screen time; safe messages arrive immediately.

## Project Status

The prototype includes a scripted final over, synchronized delayed viewer screens, and in-memory sample chat with a protection toggle. Match events are loaded from local JSON. There is no database or network chat.

## Stack

- Plain HTML, CSS, and JavaScript
- Vercel serverless functions under `api/`
- No frontend framework or database

All teams and players added to the prototype should be fictional. Do not use real team marks or logos. Example names: Copper Comets, Jade Jaguars, Rohan Vale, and Ishan Kade.

## Structure

```text
.
├── api/
│   ├── classify.js
│   └── messages.js
├── css/
│   └── styles.css
├── data/
│   └── match.json
├── js/
│   ├── app.js
│   └── classifier-fallback.js
├── index.html
└── README.md
```

## Run Locally

Run `vercel dev` from the project root and open the local URL it prints. The page fetches `data/match.json`, so use a local server rather than opening the HTML file directly.

The playback controls share one master clock. Each viewer's delay slider independently controls their screen time. Spoiler samples store the sender's screen time and remain locked until the recipient catches up; switching protection off reveals them as soon as they are sent. Safe samples appear immediately. Chat messages are in-memory only. The `/api/messages` handler remains an unimplemented placeholder and is not used by this prototype.

## Gemini Classifier

Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the Vercel environment to enable Gemini classification. The key is read only by `api/classify.js` and sent to Gemini in a server-side request header; it is never included in browser code. The endpoint returns `{"spoiler": boolean, "ballId": string|null, "reason": string}` and sets `X-Classification-Source` to `ai` or `fallback` for the interface label.

Only balls already visible to the sender are sent as classification context. If credentials are missing, the model request fails, or the request times out, the conservative local fallback treats the message as a spoiler at the sender's current screen time. Exact whitelisted safe phrases are handled locally for immediate delivery.
