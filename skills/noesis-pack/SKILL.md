---
name: noesis-pack
description: Turn a reader's notes into an importable knowledge pack for Noesis Paper Reader. Use when asked to prepare a glossary, link reading goals to papers, or import a noesis-pack.json file.
---

# Noesis knowledge packs

Prepare one JSON file from the reader's approved material. A pack can be as small as one rated concept or include a reader profile, targets and paper-specific reading prompts.

## Before you start

Open [Noesis Paper Reader](https://rexxall.github.io/noesis-paper-companion/) in the browser profile where the user reads. For a local copy, run `python3 -m http.server 8000` from the app folder and open `http://localhost:8000`. Use the same site for later imports because the browser stores data per origin. Importing a pack needs no AI key.

## Import a pack

1. Save the JSON as `noesis-pack.json` and parse it as JSON before delivery.
2. Show the user what will be added or replaced. Once approved, drop the file onto the Noesis window, or open **Paper → Me → Choose file**. To import JSON text instead, choose **Paste** in the same tab and paste the complete object.
3. Check the concept list or paper library as described below. File selection and paste both apply the import immediately.

## Files and formats

Use a JSON object with the marker `noesis_pack: 1`. All content sections are optional. This minimal example adds one visible item without changing the reader profile or targets:

```json
{
  "noesis_pack": 1,
  "concepts": [{ "term": "sample interval", "status": "unsure" }]
}
```

| Field                 | Type and use                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `noesis_pack`         | Required marker. The importer checks for a truthy value. The app's own concept export writes the number `1`.                                                                                                                                                                                                                                        |
| `created`             | Optional ISO date/time string shown on the profile card. Import sets its own `imported` timestamp.                                                                                                                                                                                                                                                  |
| `reader`              | Object. String fields are `name` (display label), `background`, `research_question` and `profile_text`. A nonempty `profile_text` replaces the editable profile. `goals` and `strengths` are arrays of strings used in reader context.                                                                                                              |
| `targets[]`           | Objects. Supply `name` for display. Optional strings are `id` for matching, `lab`, `event`, `date` (YYYY-MM-DD, used for the countdown) and `note`.                                                                                                                                                                                                 |
| `papers[]`            | Objects. Use `title`, `arxiv`, `doi`, `pdf_url` and `target` as strings where available. For a library entry supply a valid arXiv ID or an HTTP(S) PDF URL. If both are present, the importer tries `arxiv` only. A DOI or title alone can match an existing paper but does not add one to the library. `target` matches a target's `name` or `id`. |
| Paper reading prompts | `why` and `question` are strings. `purpose` can be `meet`, `plan`, `clinic`, `group` or `gist`. The suggested question can be adopted by the reader.                                                                                                                                                                                                |
| `papers[].gaps[]`     | Each object needs a verbatim `term` to be useful. Optional fields are `page` (a 1-based number), `quote` (verbatim), `explain`, `source` and `why` (strings). Use pages from the actual PDF. The reader tries to locate the quotation first and then the term. Unmatched items are skipped when displaying gaps.                                    |
| `concepts[]`          | Each entry needs a nonempty `term` and one of `known`, `unsure` or `unknown` in `status`. Optional fields are `note` (string) and `aliases` (array of strings). The importer assigns provenance and update time.                                                                                                                                    |

Use stable arXiv IDs when available. Pack metadata merges papers by `arxiv`, then `doi`, then normalized title. An incoming match replaces that paper's pack object, including its reading prompts. Library deduplication uses a different ID: repeated imports of a plain PDF URL can create additional library rows. Inspect **My papers** before repeating a URL-only import.

## Safety

Confirm before writing or importing the pack. Omit profile details and ratings the reader has not supplied. Import merges reader fields but replaces the whole targets list when supplied, including when it is empty. Omit `targets` to keep existing targets. A concept rated by the reader takes precedence over a pack entry with the same normalized term.

Keep API keys, private identifiers and unrelated notes out of the JSON. Reader context can be included in later AI requests. Avoid the full-backup marker `app: "noesis-paper-reader"`, which sends file imports through the backup importer. Leave browser storage and the user's notes alone. **Clear knowledge pack** removes pack-sourced concepts and does not reverse every import change.

## Check it worked

For the example, open **Paper → Me**, select the filter showing all concepts and look for **sample interval** with the **Not sure** rating in a fresh profile. For an existing concept, check its saved rating. The import notice includes submitted counts, so an entry with an invalid status can be counted there while missing from the list. For a pack with papers, check titles in **My papers** and open a matched paper to verify its suggested question or anchored terms.
