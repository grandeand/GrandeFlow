# GrandeFlow

A Chrome extension and a small local queue service that drive **Google Flow** (flow.google.com) the way a person would: you write video jobs in a JSON file, and GrandeFlow picks the settings, uploads the references, types the prompt, presses Generate, watches the tiles and downloads every take through Flow's own Download menu.

> **Unofficial and experimental.** GrandeFlow is not affiliated with, endorsed by or supported by Google. It is shared for educational and research purposes. Automating a web product may go against its Terms of Service, and Google can limit or suspend accounts. Use it at your own risk, on accounts you are willing to risk.

## How it works

```
jobs.json ──> flowq (Python, local HTTP queue) <──poll── GrandeFlow extension (MV3) ──> Flow tab in your normal Chrome
                         │                                         │
                         └── moves downloads to your folder <──────┘  Flow's own "Download" menu
```

- **No API calls, no tokens.** The extension never calls Flow's internal RPCs and never touches reCAPTCHA. Every click and keystroke is a real input event sent through `chrome.debugger`'s Input domain; Flow's page makes all of its own requests.
- **Your normal Chrome, your normal profile.** Chrome runs without automation flags (no `--remote-debugging-port`); you sign in to Flow yourself.
- **One take, one file, the original quality.** Takes are matched to jobs by media id, files are de-duplicated by sha1, and downloads come only from Flow's menu (never from the player's smaller transcode).
- **Human pacing.** Random gaps between submissions, word-by-word typing, short "breaks" to watch a finished video, a daily cap per account.
- **Block handling.** "Unusual activity", "too quickly", unsafe prompts, missing credits and sign-in checks each get their own exit code and waiting rule; after an "unusual activity" notice it clears the page storage, opens a new project and probes again after 15, 30, then 60 minutes.

## Features

- Modes: `text`, `ingredients` (1-6 reference images and/or Flow characters), `frames` (start frame)
- Models: Omni 1.2 Flash (default), Veo 3.1 Lite; 9:16 or 16:9, 360p/720p, 3-15 s, 1-4 takes
- Price cap per job (`max_kredi`): nothing is sent if Flow asks for more
- Each reference image is uploaded once per project and reused by name
- Flow characters: create one from local photos, change its voice, build custom voices and save their preview (no credits)
- Several Google accounts in parallel: one Chrome profile, one service and one extension copy each
- Debug helpers: `flowq goz` (screenshot), `flowq dom` (button dump), `flowq dene` (run one step)

## Requirements

- Google Chrome 120+ and a Google account with access to Flow
- Python 3.9+ (standard library only); `ffmpeg` only for converting voice previews
- Developed and tested on macOS. The selectors were checked on Flow's **Turkish** interface, with English fallbacks; another UI language may need small changes.

## Quick start

```sh
git clone https://github.com/grandeand/GrandeFlow.git
cd GrandeFlow
./flowq kur --hesap you@gmail.com      # state folder, shared key, extension config (port 8765)
```

Open Chrome normally (no automation flags), sign in to Flow, then `chrome://extensions` → Developer mode → **Load unpacked** → the `eklenti/` folder. Keep the Flow tab visible (a minimised or fully covered window is throttled by Chrome).

```sh
./flowq serve                           # the queue; stops by itself after 10 idle minutes
./flowq add ornekler/isler.json         # in another terminal
./flowq durum                           # status
./flowq bekle ornek-metin-1 --sure 3600 # wait: 0 all done, 1 one failed, 2 timed out
```

## Job file

A list of jobs, or `{"defaults": {...}, "isler": [...]}`. Relative paths are relative to the job file. See [`ornekler/isler.json`](ornekler/isler.json).

```json
{"defaults": {"model": "omni-1.2-flash", "aspect": "9:16", "res": "720p", "sec": 8, "count": 2,
              "hedef": "out", "log": "out/log.jsonl", "max_kredi": 40},
 "isler": [
   {"id": "s1-a", "mode": "ingredients", "refs": ["ref/place.png"], "karakterler": ["Mira"], "prompt": "..."},
   {"id": "s1-b", "mode": "frames", "frame": "ref/last-frame.png", "prompt": "..."}
 ]}
```

| field | meaning |
|---|---|
| `mode` | `text` · `ingredients` (`refs`, `karakterler`) · `frames` (`frame`) |
| `hedef` / `log` | output folder / a JSON line per job |
| `clip`, `take`, `ad` | output file name `<clip>-<take>.mp4`, else `<ad>` or `<id>` |
| `indir` | `orijinal` (generated size, default) · `720p` (Flow's upscale) · `kaynak` (player transcode, testing only) |
| `project` | Flow project id; otherwise the open project, else a new one |

Exit codes in the log: 0 ok, 10 unusual activity, 12 too quickly, 20 unsafe, 30 UI changed, 31 upload, 32 download, 41 no credits, 42 consent, 43 sign-in check, 45 price cap, 124 timeout.

## Documentation

The full guide and the changelog are in Turkish: [`KULLANIM.md`](KULLANIM.md) (usage) and [`SURUM.md`](SURUM.md) (release notes). Code identifiers are Turkish too; comments are English.

## Thanks

Some ideas and early selector notes came from studying [gflow-cli](https://github.com/ffroliva/gflow-cli) and the VEO Automation extension.

## License

[MIT](LICENSE)
