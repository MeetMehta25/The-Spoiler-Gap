# SpoilerShield

SpoilerShield is a cricket watch-party prototype for fans watching the same match on streams with different delays. Scoreboards and ball results follow each viewer's stream time. Spoiler chat messages wait until the recipient's screen reaches the sender's captured screen time; safe messages arrive immediately.

## Live App

Try SpoilerShield at [the-spoiler-gap.vercel.app](https://the-spoiler-gap.vercel.app/).

### How to try it

1. **Run demo.** See the match chat with protection off, then on.
2. **Play and type.** Send your own message as Aman and watch Priya's delayed screen.
3. **Watch it unlock.** A held spoiler opens when Priya's screen catches up. Tap **Why was this held?** to see why.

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

The playback controls share one master clock. Each viewer's delay slider independently controls their screen time. Users can choose Aman or Priya and send any typed message; the sample buttons remain available. Every message is classified by `/api/classify` with only the balls already visible to its sender; spoiler messages store the sender's screen time and remain locked until the recipient catches up. Switching protection off reveals spoilers as soon as they are sent. If AI classification is unavailable, the local fallback uses its safe-phrase list and treats other messages conservatively. Chat messages are in-memory only. The demo briefly shows an unprotected spoiler before restarting at 4× with protection on.

## Gemini Classifier

Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the Vercel environment to enable Gemini classification. The key is read only by `api/classify.js` and sent to Gemini in a server-side request header; it is never included in browser code. The endpoint returns `{"spoiler": boolean, "ballId": string|null, "reason": string}` and sets `X-Classification-Source` to `ai` or `fallback` for the interface label.

Only balls already visible to the sender are sent as classification context. If credentials are missing, the model request fails, or the request times out, the local fallback is used; its exact safe phrases are considered safe, and other messages are treated conservatively as spoilers.
