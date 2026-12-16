# Kensite Re-induction: handover

For Nathan. Built December 2026.

## What it is

A static website. No sign-in, database, server code, email service, analytics or tracking. The person types their name, job title and Line Manager, works through six sections, and at the end downloads their re-induction record as a PDF and emails it to their Line Manager and hr@kensite.co.uk themselves. The PDF is made in the browser when they press Download. Nothing is stored or sent anywhere by the app.

Progress is kept in the browser's localStorage under the key `kensite-reinduction:v1` (set in `content/settings.json`). It never reads or writes the induction app's keys. Because progress lives in the browser, the person has to finish on the same device and browser. The app says so on the first screen and in Help.

## Folders

The GitHub repository is MTCO-Group/kensite-reinduction. It holds the contents of `app/` at its top level, with this file. The source pack and the converter stay in the working folder on SharePoint (`IT & Tech/Automations/Kensite Reinduction`), not in the repository.


| Folder | What is in it |
| --- | --- |
| `app/` | The whole website. This is the only folder that gets hosted. |
| `app/content/` | All the wording. Edit these files to change what people see. No code. |
| `app/assets/` | Kensite logo, Figtree font (OFL licence), and `vendor/jspdf.umd.min.js` (jsPDF 4.2.1, MIT licence, from the official npm package; checksum matched npm's published sha512). |
| `source-pack/` | The original content pack, kept for reference. Not hosted. |
| `tools/convert-slides.py` | The one-off script that turned the pack's slide HTML into `app/content/sections/*.json`. See the warning below before running it again. |

## Run it on this computer

Browsers will not load the content files from a double-clicked `index.html`, so it needs a small local web server. With Python installed, open a terminal in the `app` folder and run:

```
python -m http.server 8765
```

Then open http://localhost:8765 in a browser. Stop the server with Ctrl+C.

To test on a phone or tablet, it has to be hosted first (below).

## Host it

Any static host works: upload the contents of `app/` as they are. There is no build step.

**Beside the induction app.** Put it in its own folder or repository next to the induction app, for example `/reinduction/`, so it has its own link. It can share a domain with the induction app: its storage key is different, so the two never see each other's progress.

**GitHub Pages.** Create a repository (or a folder in the induction app's repository), copy in the contents of `app/`, and turn on Pages for that branch and folder. The link is then `https://<account>.github.io/<repository>/` or `.../reinduction/`. Pages serves over https, which the Copy buttons need.

After a push, the live site updates in about a minute. Browsers can keep the old app files for up to 10 minutes, so press Ctrl+Shift+R to see a change straight away.

`index.html` carries `noindex`, so search engines are asked not to list it.

## Change things

Edit the JSON files in a plain text editor (VS Code or Notepad++ will warn about a missing comma). Keep the quotes and commas. After any change, reload the app. **If a file has a mistake, the app shows a message saying which file and what is wrong instead of opening**, so check it straight after an edit.

House style for any new wording: plain and short, no em dashes, no exclamation marks, "and" not "&".

### Change a slide

Slides are in `app/content/sections/<section>.json`, one file per section, slides in order. Each slide has an `id`, a `look` (`white`, `light`, `green` or `grey`), a list of `blocks`, and `notes`. Notes are the source notes from the pack; they are kept but never shown.

Each block is one thing on the screen. To change wording, find the text and change it. For example:

```json
{"heading": "Meet Cora"},
{"text": "Cora is our AI assistant for the 1% Better Log."},
{"callout": "Your target for this week: log one more thing with Cora."}
```

The block types are: `eyebrow`, `title`, `heading`, `tagline`, `lede`, `text`, `small`, `statement`, `closing`, `next`, `attribution`, `footer`, `big`, `stat`, `callout`, `cards`, `grid`, `steps`, `wordSteps`, `rows`, `table`, `columns`, `flywheel`, `clipLabel`, `clipTitle`, `clipBy`, `clipAsk` and `play` (a video link: `{"play": {"text": "...", "url": "..."}}`; it opens in a new tab). Copy an existing block of the same type when adding one.

To add or remove a slide, add or remove its `{ "id": ... }` object in the list. If you remove a slide, check nothing still points at its `id` (quiz `afterSlide`, `reflect.json`, `cora.json`, `acknowledgements.json`). The app will tell you if something does.

**Do not re-run `tools/convert-slides.py` after editing the JSON.** It rebuilds the section files from `source-pack/` and would overwrite your edits.

### Change a quiz question

Questions are in `app/content/quizzes/<section>.json`. Each one looks like this:

```json
{
  "n": 10,
  "question": "What is an environmental aspect?",
  "options": {"A": "...", "B": "...", "C": "...", "D": "..."},
  "answer": "B",
  "slide": "Your job and the environment",
  "afterSlide": "enviro"
}
```

- `answer` is the letter of the right option. A pick-two question has `"type": "pickTwo"` and `"answer": ["D", "F"]`.
- `"type": "findIms"` marks it "Look this one up in the IMS folder". Use it for a question whose answer is in an IMS document, not on the slides.
- `afterSlide` is the `id` of the slide it is asked after.
- `slide` is the title shown in the "go back over these" list when someone does not pass. It is not shown anywhere else.
- `passMark` at the top of the file is the number needed to pass: 10 of 12, and 11 of 13 in The Kensite Way. The result screen and the record work the numbers out from the file.
- `n` is the question's number, in the order it is asked. If you add a question in the middle, renumber the ones after it.

### Change a quiz version number

At the top of each quiz file, `"version": 1`. Increase it (to 2, and so on) whenever you change a question or an answer. The version is saved with every attempt and printed on the record, so HR can tell which questions someone answered. Attempts already in progress keep the version they started with.

### Other content files

| File | What it holds |
| --- | --- |
| `settings.json` | Every piece of app wording (buttons, headings, the record's labels, the email subject and body), the HR email address, the **Cora Teams link** (`coraTeamsLink`, still the general Teams address until Cora's own link is added), the **IMS folder link** (`imsLink`: while it is empty, no Open the IMS folder button shows, only the written folder path), the maximum typed answer length, and the section list. Setting `"available": false` on a section closes it ("Not open yet"). Each section's `minutes` is the time estimate shown on the first screen, on Home and against each section; the total is added up from them. The estimates include the four Kensite Way clips (about 40 minutes together). |
| `reflect.json` | The Kensite Way questions about yourself: for each value a question before it, a clip question, three check questions and a look-back question (when did you last fall short, and what would you do differently). Also the four-point scale, and the commitment: the value to work on, one thing to do differently, and a tick to commit to all five values. Each says which slide it comes before or after. |
| `cora.json` | The tasks in sections 2 to 6. One is done with Cora (`"type": "log"`: log a real problem or idea in the 1% Better Log). The other four are IMS look-ups (`"type": "find"`): what to find, where to look, what to type, and `record`, the short name printed on the record. Also the "if Cora is not working" and "if you cannot open the IMS folder" lines. Cora is only used for logging: she does not reliably answer policy questions, so people find documents in the IMS folder themselves. |
| `acknowledgements.json` | Read-and-acknowledge steps. Holds PO22 The Kensite Way, after the "The minimum, every day" slide in The Kensite Way. Put direct links in `breatheLink` and `imsLink` to show Open in Breathe and Open in the IMS buttons; while they are empty, only the written directions show. |

## How a section runs

For each slide, in order: any "before" question about yourself, the slide, the IMS practical, "Now find it for real" (IMS only, after `coratry`; the slide id is kept from when it was a Cora practical), that slide's scored questions, the clip question, the check questions, the Cora notice (once) and Cora task, the PO22 acknowledgement, then the commitment. Scored questions do not show right or wrong. The result shows after the last slide. On a pass the next section opens; on a fail the person sees which slides to go back over and retakes all 12. Every attempt is counted. Passed sections cannot be retaken.

Answers about yourself, the Cora tasks, Try Cora and the PO22 tick are kept on a retake.

## The record

Page 1: name, job title, Line Manager, pass mark, a row per section (score, %, attempts to pass, date passed, quiz version), IMS practical date, IMS look-up questions score, completion date, the PO22 acknowledgement and date, the statement, and signature lines. Page 2 onwards, "The Kensite Way: my answers": every answer exactly as given, the commitment, and Cora and the IMS (what they logged or found, what they typed and the date, or "Cora not available" or "Could not open the IMS folder" and the date). The footer is on every page. It normally fits on three pages.

Email my record opens the person's own email to hr@kensite.co.uk with the subject "Re-induction record: [name], [date]". They add their Line Manager and attach the PDF.

## Still to do

- Add Cora's own Teams link to `coraTeamsLink` in `settings.json`.
- Add the IMS folder's SharePoint link to `imsLink` in `settings.json`, to show an Open the IMS folder button on every look-up.
- The weekly target on the final screen is the callout on the slide named by `targetSlide` in `sections/4-ims.json` (the Meet Cora slide).
- Optionally add the Breathe and IMS links for PO22 in `acknowledgements.json`.
- Host it and test it on a phone and a tablet.
