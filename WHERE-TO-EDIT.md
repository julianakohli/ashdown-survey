# Where to edit things (plain-English guide)

You can change any of these yourself on the GitHub website: open the file,
click the **pencil icon** (Edit), make your change, then click
**Commit changes**. The live app updates a couple of minutes later. Phones pick
up the change the next time the app is opened with signal.
Or just ask Claude to do it for you.

Search tip: inside most files, look for the words **EDIT ME**.

| I want to change… | File | What to look for |
|---|---|---|
| The app's name (top of the screen) | `index.html` | `Ashdown Survey` (appears twice) |
| The name under the home-screen icon | `manifest.webmanifest` | `"name"` and `"short_name"` |
| **The tree survey questions and answers** | `js/form.js` | the `SECTIONS` list at the top. The notes there explain each setting. This one file controls the form, the spreadsheet columns and the checks. |
| What shows on each tree's card and map pop-up | `js/form.js` | `function summary` |
| The help page volunteers read (Info tab) | `js/info.js` | anything in `[[ double brackets ]]` |
| Colours | `css/app.css` | the list of colours at the very top |
| The logo | `icons/` folder | `logo-wide.png` is the top bar; `icon-180/192/512.png` are the home-screen icon. Ask Claude to remake them from a new image. |
| Where the map opens | `js/config.js` | `startView` near the top |
| Your survey site outline (for offline maps) | `data/fires-index.geojson` | made from the Ashdown boundary shapefile; ask Claude to remake it from a new one |
| Map key | `js/config.js` | `key=` in the MapTiler address |
| Which Google Sheet the trees go to | `js/config.js` | `SHEET` (`url` is the script's Web app URL) |
| The script inside the Google Sheet | `tools/google-sheet-receiver.gs` | setup steps are at the top of the file |

## Changing the tree form yourself (step by step)

1. Go to your project on GitHub and open the **js** folder, then **form.js**.
2. Click the **pencil icon** (top right of the file) to edit.
3. Make your change (see the examples below).
4. Click the green **Commit changes…** button, then **Commit changes** again.
5. Wait about 2 minutes, then open the app. Your change is there.

### Examples

Add an answer to a list. Put it in quotes, with a comma between answers:

    options: ['Forest', 'Hedgerow', 'Churchyard', 'Wood pasture'] },

Make a question compulsory. Add `required: true,` after the label:

    { key: 'girth_m', type: 'number', label: 'Girth (at 1.3 m), in metres', required: true, ...

Turn Species into tap-buttons instead of a typing box. Change `text` to
`choice`, and add a list of answers (`other: true` adds an "Other" box):

    { key: 'species', type: 'choice', label: 'Species', required: true, other: true,
      options: ['Oak', 'Beech', 'Birch', 'Holly', 'Scots pine'] },

### The rules that keep it working

- Every piece of wording goes **inside quote marks**: `'Like this'`.
- If the wording itself contains an apostrophe, use double quotes around it:
  `"Witches' broom"`.
- Items in a list are separated by **commas**. Every question ends with `},`.
- Don't change a question's `key` once people have started recording. It is
  the spreadsheet column name.

### If the app goes blank after an edit

It is almost always a missing comma or quote mark. To undo, open **form.js**
on GitHub, click **History**, open the change from just before yours, then
**⋯ → View file** and copy it back in. Or ask Claude: "my last edit broke the
app, please fix it".

## Things you can ignore

The original app used Google Firebase for its database. This app sends trees
to your Google Sheet instead, so anything mentioning Firebase (`js/sync.js`,
`js/review.js`, `firestore.rules`, `storage.rules`) is switched off and unused.

## Words you will see in the code

The original app recorded wildfire damage, so the code still uses some fire
words behind the scenes. You can ignore them. Volunteers never see them.

- "fire" = your survey site
- "measurement" / "point" = one record (one tree)
- "answers" = everything filled in on the tree form
