<p align="center">
  <img src="docs/banner.svg" alt="GrandeFlow: queue Google Flow videos, get the originals back" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Chrome MV3" src="https://img.shields.io/badge/Chrome-MV3%20extension-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Python 3.9+" src="https://img.shields.io/badge/python-3.9%2B-3776AB?logo=python&logoColor=white">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-brightgreen">
  <img alt="Status: experimental" src="https://img.shields.io/badge/status-experimental-orange">
</p>

<p align="center">
  <b>Write your shots in a JSON file. Go make tea. Come back to a folder of finished Google Flow videos.</b>
</p>

---

GrandeFlow is a Chrome extension and a tiny local queue (`flowq`) that drive **[Google Flow](https://flow.google.com)** for you, inside your own browser, the way a person would. It picks the model and settings, uploads your references, types the prompt, presses Generate, watches the tiles and saves every take from Flow's own Download menu, renamed and moved where you want it.

No API keys. No reverse-engineered endpoints. No headless browser. Just your normal Chrome, your normal sign-in, and a lot fewer clicks.

> [!WARNING]
> **Unofficial and experimental.** Not affiliated with, endorsed by or supported by Google. Shared for educational and research purposes. Automating a web product may go against its Terms of Service, and Google can limit or suspend accounts. Use it at your own risk, on accounts you are willing to risk.

## Why

Making a short film or a series in Flow means dozens of clips, each with the same settings, the same references and two to four takes. By hand that is an afternoon of clicking, waiting and renaming `Untitled (7).mp4`. GrandeFlow turns it into a file:

```json
{"defaults": {"model": "omni-1.2-flash", "aspect": "9:16", "res": "720p", "sec": 8, "count": 2,
              "hedef": "out", "max_kredi": 40},
 "isler": [
   {"id": "s1-wide",  "mode": "ingredients", "refs": ["ref/street.png"], "karakterler": ["Mira"],
    "prompt": "Mira walks down the rainy street at night, neon reflections, slow tracking shot."},
   {"id": "s1-close", "mode": "frames", "frame": "ref/last-frame.png",
    "prompt": "She stops, looks up at the window, a single drop runs down her cheek."}
 ]}
```

```sh
./flowq add shots.json && ./flowq bekle s1-wide s1-close
# out/s1-wide-1.mp4  out/s1-wide-2.mp4  out/s1-close-1.mp4  out/s1-close-2.mp4
```

## What it does

|  |  |
|---|---|
| **Three modes** | `text`, `ingredients` (1-6 reference images and/or Flow characters), `frames` (start from a picture, great for chaining shots) |
| **Both Flow designs** | detects the classic bottom bar or the December 2026 agent composer; in the new one jobs go through Flow's direct `/video` and `/animate` commands, never through the agent, and delete keys are only sent while a text field has the focus |
| **Original quality** | downloads only through Flow's Download menu, never the player's smaller preview copy |
| **Right file, right job** | takes are matched by media id, files de-duplicated by sha1, named `<clip>-<take>.mp4` |
| **Price cap** | `max_kredi` per job: if Flow asks for more credits, nothing is sent |
| **Upload once** | a reference image is uploaded once per project and reused by name |
| **Flow characters** | create a character from local photos, change its voice, design custom voices and save the preview (no credits) |
| **Several accounts** | one Chrome profile, one queue and one extension copy each, running side by side |
| **Calm pacing** | random gaps, word-by-word typing, short breaks to watch a finished video, a daily cap |
| **Block handling** | "unusual activity", "too quickly", unsafe prompts, no credits and sign-in checks each get an exit code and a waiting rule; after "unusual activity" it clears the page storage, opens a new project and probes again after 15, 30, then 60 minutes |
| **Debug tools** | `flowq goz` (screenshot), `flowq dom` (button dump), `flowq dene` (run one step) |

Models: Omni 1.2 Flash (default) and Veo 3.1 Lite. 9:16 or 16:9, 360p or 720p, 3-15 seconds, 1-4 takes.

## How it works

```mermaid
flowchart TD
    A["jobs.json"] -->|flowq add| B["flowq: local queue (Python)"]
    B <-->|polls over localhost| C["GrandeFlow extension (Chrome MV3)"]
    C -->|real clicks and keys| D["Flow tab in your own Chrome"]
    D -->|Flow's Download menu| F["out/*.mp4 + log.jsonl"]
```

- **No API calls, no tokens.** The extension never calls Flow's internal RPCs and never touches reCAPTCHA. Every click and keystroke is a real input event sent through `chrome.debugger`'s Input domain; Flow's page makes all of its own requests.
- **Your Chrome, as it is.** No `--remote-debugging-port`, no automation flags, no copied cookies. You sign in to Flow yourself.
- **Zero dependencies.** `flowq` is one Python file on the standard library; the extension is plain JavaScript.

## Quick start

Requirements: Google Chrome 120+, Python 3.9+, a Google account with Flow. Built and tested on macOS; Linux should work but is untested (`ffmpeg` only for converting voice previews).

```sh
git clone https://github.com/grandeand/GrandeFlow.git
cd GrandeFlow
./flowq kur --hesap you@gmail.com        # creates the state folder, shared key and extension config
```

1. Open Chrome normally and sign in to [flow.google.com](https://flow.google.com).
2. `chrome://extensions` → **Developer mode** → **Load unpacked** → pick the `eklenti/` folder.
3. Keep the Flow tab visible (Chrome slows down minimised or fully covered windows).

```sh
./flowq serve                             # the queue; stops by itself after 10 idle minutes
./flowq add ornekler/isler.json           # in another terminal
./flowq durum                             # what is queued, in flight, done
./flowq bekle ornek-metin-1 --sure 3600   # 0 = all done, 1 = a job failed, 2 = timed out
```

## Job file reference

A list of jobs, or `{"defaults": {...}, "isler": [...]}`. Relative paths are relative to the job file. Example: [`ornekler/isler.json`](ornekler/isler.json).

| field | meaning |
|---|---|
| `id` | unique job id |
| `mode` | `text` · `ingredients` (`refs`, `karakterler`) · `frames` (`frame`) |
| `model` · `aspect` · `res` · `sec` · `count` | `omni-1.2-flash` / `veo-3.1-lite` · `9:16` / `16:9` · `360p` / `720p` · 3-15 · 1-4 |
| `hedef` · `log` | output folder · a JSON line per finished job |
| `clip` · `take` · `ad` | file name `<clip>-<take>.mp4`, else `<ad>` or `<id>` |
| `indir` | `orijinal` (generated size, default) · `720p` (Flow's upscale) · `kaynak` (player preview, testing only) |
| `project` | Flow project id; otherwise the open project, else a new one |
| `karakterler` · `karakter_projesi` | Flow character names (ingredients) · the title of the project they live in, when it is another one (new Flow design only) |
| `kuru` | dry run: everything except pressing Generate, no credits |
| `max_kredi` | refuse if Flow shows a higher price |

Exit codes in the log: `0` ok · `10` unusual activity · `12` too quickly · `20` unsafe · `30` UI changed · `31` upload · `32` download · `41` no credits · `42` consent · `43` sign-in check · `45` price cap · `124` timeout.

## FAQ

**Is it safe for my account?** Nobody can promise that. GrandeFlow only does what you could do by hand, at a human pace, but it is still automation. Start with a small batch.

**Why are the commands in Turkish?** It was built for our own Turkish-language production and the selectors were checked on Flow's Turkish interface (with English fallbacks). `kur` = set up, `durum` = status, `bekle` = wait, `isler` = jobs, `hedef` = target, `indir` = download. Another UI language may need small selector changes; PRs welcome.

**Does it work on Windows?** Not yet: `flowq` uses `fcntl`. The extension itself is cross-platform.

## Docs

Full guide and changelog (Turkish): [`KULLANIM.md`](KULLANIM.md) · [`SURUM.md`](SURUM.md). Tests: `python3 -m unittest test_flowq` (runs `node test_saf.js` too when node is installed).

## Thanks

Some ideas and early selector notes came from studying [gflow-cli](https://github.com/ffroliva/gflow-cli) and the VEO Automation extension.

If GrandeFlow saved you an afternoon of clicking, a star helps other people find it.

## License

[MIT](LICENSE)
