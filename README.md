# Offline Merge

Two people change the same thing with no signal. Join them later and nothing is lost. One script file, for any website.

**[Pull up the zip](https://amogh-code.github.io/offline-merge/)** · [Try to lose a word](https://amogh-code.github.io/offline-merge/play.html) · [Attack it](https://amogh-code.github.io/offline-merge/test.html) · [Plug it in](https://amogh-code.github.io/offline-merge/use.html)

```html
<script src="https://amogh-code.github.io/offline-merge/merge.js"></script>
```

```js
const doc = Merge.open({ who: 'Ann', start: { items: [] } })
doc.change(d => { d.items.push('eggs') })   // edit it like a plain object
const pack = doc.pack()                     // a string: send it any way you like
doc.merge(packFromBo)                       // any order, any number of times
doc.value                                   // the same on both sides
```

It also works in Node with `require` or `import`. No dependencies, no network calls, about 18 kB zipped.

## What happens when people clash

| Ann | Bo | After |
|---|---|---|
| Long weekend in Hampi | Weekend in Hampi with Dad | Long weekend in Hampi with Dad |
| deletes the rope | edits the rope | the rope stays, both are told |
| 5 am | 7 am | one shows, `clashes()` keeps both |
| 2 people, plus 1 | 2 people, plus 2 | 5, with `count: ['people']` |
| teh becomes the | teh becomes the | the |

## Before you use it

- It keeps every word, not the sense. `merge()` tells you which spots a person should read.
- It can't stop two people selling the same last seat.
- Deleted words stay in the history, and packs are not encrypted.
- Names are labels, not proof.
- Give `change()` a function. Saving an old copy counts as deleting what is new.

[Seven attacks that work, and what to do about each](https://amogh-code.github.io/offline-merge/test.html).

## Scores

- 40,000 random rounds on 2 to 5 devices with late, doubled and shuffled packs: every copy matched, 0 of 1,073,111 words missing, 1 split by someone typing inside it.
- Two real recordings of people writing together, about 49,000 edits: both end letter for letter as recorded.
- 828 files from real merges in five public projects: the same as git in 685 of the 692 that git could merge. Where git gave up, the same as the person's own fix in 39 of 136.
- A real paper typed in 259,778 keystrokes: 6.0 s, against 1.6 s for Yjs and 7.4 s for Automerge. Zipped size 190 kB, against 106 and 129.

All in [results.json](results.json), with the commands.

## Test

```sh
node test/run.mjs                      # the 17 attacks and the small promises
node test/fuzz.mjs 5000                # random rounds
node test/git-merges.mjs repo.git      # redo a project's real merges
python3 -m http.server 8123            # then, with playwright installed:
node test/pages.mjs                    # every page by mouse, touch and keyboard
```

## Whose ideas are inside

Known techniques, made easy to plug in: [Fugue](https://arxiv.org/abs/2305.00583) text order in [Seph Gentle's list form](https://github.com/josephg/reference-crdts), [JSON merging](https://arxiv.org/abs/1608.03960), [moves](https://martin.kleppmann.com/2020/04/27/papoc-list-move.html). For a big product, look at [Yjs](https://yjs.dev) and [Automerge](https://automerge.org) first.

MIT licence. Fonts: Chango and Sofia Sans, SIL Open Font License. `data/two-writers.json` is the friendsforever recording from [editing-traces](https://github.com/josephg/editing-traces), CC BY 4.0, repacked.
