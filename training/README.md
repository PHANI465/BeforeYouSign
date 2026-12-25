# Training data for the site's own model

The site can have an AI read a seller's papers. This folder is how a small model was taught to do the same job, so it can run without a paid service. It's on the site as "our own reader", and it runs on the visitor's device.

The model will mark words in a document, such as "this is a mileage reading" or "this says salvage". It can only point at words that are there, so it can't make up a fact.

## Where the data comes from

| Data | What it teaches | Made by |
| --- | --- | --- |
| Real recalls, mechanic bulletins and owner complaints from NHTSA, the US road safety agency. Free for anyone to use. | How people and mechanics write about car problems, and which part they mean | `collect.py` |
| Made-up history reports, repair bills, inspections, titles, ads and sale papers. | Where each fact sits in a document, and what isn't a fact | `simulate.py` |
| Ordinary sentences from US federal rules about used cars, odometers, parks, flying and food. Free for anyone to use. | What isn't a fact about the car, even when it says "salvage" or "warranty" | `ordinary.txt` |
| Names of car parts, what goes wrong with them and work done on them, written for this project | Which system a part belongs to | `parts.txt`, `parts_site.txt` |
| The names of title brands, from the Texas DMV's guide to the national title records | What "non-repairable" or "not actual" means on a title | `simulate.py` |
| The site's own sample cars in `samples/`. `samples.json` holds their words, as the site reads them. | Nothing. They're only for testing. | `samples.mts` |

`sample.jsonl` has 40 made-up documents to look at. The full files are too big to keep here.

## Keeping the test honest

- Everything NHTSA received in 2026 is kept out of the training.
- The 6,000 test papers come from the first version of `simulate.py`, and they never change. They use a layout for each kind of paper, and wordings, that no training paper may use, except for the last model, `site`. `simulate.py` checks that for every paper it makes. Until 2026-12-24 it only checked the wordings, and one layout had slipped through: the `*** ... ***` stamp on titles. So the small and bigger models below had an easier time with titles than they should have, and the others didn't.
- The check papers, which are for choosing between settings, also have wordings and layouts of their own.
- Words that come up twice are kept once, so the model can't be tested on something it has already read.

The test papers and the training papers were still written by the same people, so a good score here is not proof that the model reads real papers.

## What went wrong the first time

The first model got 93.7% of papers fully right when they looked like its training papers, and only 23.2% of the test papers. It had learned the layouts and wordings by heart. Three things were wrong:

1. **Too few layouts and wordings.** Papers are now put together from interchangeable parts, with ordinary sentences and look-alikes mixed in.
2. **Every word piece chose its own label,** so one accident could turn into five. The pieces of a fact now decide together.
3. **The usual way of shrinking a model broke this one.** On papers like its training papers, it went from 99.5% fully right to 49%. Storing the numbers in small blocks, each with its own scale, takes the same space and lost nothing.

## Small, bigger, or taught

The bigger model reads better, but it's a lot to download and slow on a phone. So the bigger one taught the small one: `taught` learned from twice as many papers, and from how sure the bigger model was of every answer, not only which one it chose. `final` did the same, and also learned the words that were kept for the check papers.

These are the 4,887 test papers that aren't photos, scored as a person using the site would see the answers: with the site's own rules for dates, numbers, urgency and title brands, and its check that every quote is in the file (`score.mts`).

| | Small | Taught | Final | Bigger |
| --- | --- | --- | --- | --- |
| Facts found | 96.2% | 96.2% | 96.2% | 97.2% |
| Answers that are correct | 97.4% | 97.5% | 97.6% | 97.9% |
| Papers without a mistake | 71.0% | 71.0% | 71.0% | 76.2% |
| The same, not counting titles | 71.5% | 73.0% | 72.9% | 76.3% |
| Car problems found | 80.2% | 82.0% | 84.3% | 89.6% |
| Titles found | 97.7%* | 90.2% | 90.2% | 99.7%* |
| Check papers without a mistake | 64.9% | 70.0% | learned them | 69.8% |
| Download | 34 MB | 34 MB | 34 MB | 165 MB |
| Reading 5 pages in a browser, on a laptop | 1.0 s | 1.0 s | 1.0 s | 6.2 s |

\* These two had seen the stamp that the test's titles use, as explained above.

On the check papers, which are for choosing, the taught one is as good as the bigger one. On the test it closed about a third of the gap, once titles are left out.

## What it got wrong, and what changed

The titles that `taught` and `final` missed were nearly all two official phrases, "Non-repairable certificate" and "Odometer not actual". They had been held back from training on purpose, but a buyer can't afford to miss them. Two things changed:

1. **The site has a rule for them.** The Texas motor vehicle department publishes the [names of brands](https://www.txdmv.gov/sites/default/files/body-files/NMVTIS_Guide.pdf) used in the national title records. When the words a model marked name one of those, the words decide what it is (`brandOf` in `src/files/marks.ts`). The scores above include that rule. It was written after seeing these mistakes, so the title scores are a little better than a fresh test would give.
2. **The model for the site learns every word there is.** Holding back words such as "thermostat" and "wheel bearing" is the only way to see how a model copes with new ones, but the one people use should know them. So `site` is trained like `final`, plus the test's own wordings and layouts, the official brand names, and about 540 more part names (`parts_site.txt`). The test can't say anything new about it. The fair guess for words it hasn't met is the `final` column.

The site also has a safety net, since a small model will always miss some. If a line says something like "rebuilt title, drives great" and the model found no title or accident in it, the page shows that line and asks the person to read it (`passedOver` in `src/files/marks.ts`). `final` missed 183 bad titles on the test papers, and the net pointed at every one, though it was written knowing which words those were. On 20 new lines written afterwards, it caught all 10 bad titles and pointed at 2 of the 10 harmless ones. Because it can point at a line that means nothing, it never changes the score.

## The one on the site

`site` finished on 2026-12-25. Compared with `final`:

| | Final | Site |
| --- | --- | --- |
| Official title names in made-up titles and histories, missed or misnamed | 25 of 220 | 1 of 220* |
| Real complaints from 2026, right part of the car | 91.5% | 91.6% |
| Real bulletins from 2026 | 76.9% | 77.4% |
| Real recalls from 2026 | 92.4% | 92.8% |
| Bad titles in 40 everyday lines, such as "This truck has a rebuilt title" | 12 | 10 |

\* It was taught those names, so this shows that it learned them, not that it can guess new ones. Only the real texts and the everyday lines are new to both.

The everyday lines show its weak spot: it reads forms well and loose sentences badly. With the safety net, the page tells the person about 36 of those 40 lines, and about 1 of 44 harmless ones. The net was adjusted on 30 of the 40.

Trying it on the sample cars also turned up a flaw in the site. The model was certain of a crash but unsure whether its last sentence belonged to it, and the site dropped the whole crash. Now it keeps the part that's certain (`sureCore` in `src/files/pieces.ts`). On 351 of the test papers, read by `final`, that kept 8 more facts, and all 8 were right. The scores in the first table don't include it.

## Running it

The heavy work runs on Kaggle's computers, in private. Sign in once with `uvx kaggle auth login`, then:

```
python training/kaggle.py <your Kaggle name> collect
python training/kaggle.py <your Kaggle name> test
python training/kaggle.py <your Kaggle name> small
python training/kaggle.py <your Kaggle name> bigger
python training/kaggle.py <your Kaggle name> taught
python training/kaggle.py <your Kaggle name> final
python training/kaggle.py <your Kaggle name> marks
python training/kaggle.py <your Kaggle name> site
```

`marks` saves every answer of the models it's given, and `npx tsx training/score.mts marks.jsonl` scores them.

`collect` found 818,333 real texts on 2026-12-24. 43,493 of them came in during 2026 and are held back for the test.

## What's missing

There are no real history reports, titles or repair bills here. Companies such as Carfax own their reports, and no open collection was found. Until people share some, nobody can say how well a model trained on this reads real papers.

## When two readers disagree

The site uses simple rules, without an AI, to check which answer the file's own words back (`src/files/settle.ts`). To test them, `settle.mts` lets two models disagree on test papers whose right answers are known. I wrote the rules while looking at half of the papers, then tried them on the other half:

| Small against bigger model, other half | Differences | Settled | Settled correctly |
| --- | --- | --- | --- |
| Owners | 59 | 98% | 100% |
| Price | 7 | 100% | 100% |
| Warranty | 47 | 64% | 100% |
| Mileage | 8 | 50% | 100% |
| Title | 29 | 45% | 100% |
| Accidents | 15 | 60% | 89% |
| Needs work | 96 | 32% | 97% |
| **All** | **261** | **58%** | **98.7%** |

The rest are left open for the person to look at. On the 84 everyday lines above, the rules settled 33 of the 40 bad titles correctly and none wrongly. One of the 44 harmless lines fooled them: "The brand of tire is Michelin, salvaged spare from old car".

These papers are made up, and the site's own readers make other mistakes. In the sample cars, the few differences between GPT-5.2 and our reader were all ones that the rules had to leave open.

## Asking one more AI

What the rules leave open can go to Mistral (`src/files/second.ts`), if the person presses the button. `second.mts` asks it about disagreements whose right answers are known. I changed the questions four times while looking at 69 papers, then asked about 58 fresh disagreements once:

| Fresh disagreements | Asked | Right | Couldn't tell | Wrong |
| --- | --- | --- | --- | --- |
| Title | 16 | 16 | 0 | 0 |
| Needs work | 10 | 10 | 0 | 0 |
| Warranty | 14 | 13 | 1 | 0 |
| Accidents | 12 | 11 | 0 | 1 |
| Mileage | 6 | 3 | 0 | 3 |
| **All** | **58** | **53** | **1** | **4** |

In 8 of these the page doesn't say how bad the damage was, so "can't tell" was the right answer, and it gave it each time. Before asking, I left out 6 papers whose known answer was itself unclear.

How it got there, on the 69 papers I was looking at:

| Round | What changed | Asked | Right | Couldn't tell | Wrong |
| --- | --- | --- | --- | --- | --- |
| 1 | The first version. The free credit allows about five requests a minute, so many were turned away. | 42 | 21 | 8 | 13 |
| 2 | Clearer questions, such as what counts as urgent | 76 | 62 | 3 | 11 |
| 3 | The quote comes first and the answer last, and "none of the above" is always the last choice | 76 | 62 | 2 | 12 |
| 4 | It sees the words that the readers pointed to. One request was turned away. | 71 | 62 | 1 | 8 |

Round 4 got every title right. But in the one photo, where nobody can check the words, it repeated a wrong number I had planted instead of reading the photo. So it gets no hints for photos, and it then got all three questions about that photo right. The repair question was also made clearer after round 4.

The mileage question was made clearer after this test, because it didn't take a plain "19937" next to a date as a reading. On the 15 mileage questions from both sets, it went from 10 right to 13. Those aren't fresh, so the table keeps the older numbers. The two it still gets wrong are new cars with 6 and 12 miles.

All of this cost $0.37. A request with five pages costs about half a cent.
