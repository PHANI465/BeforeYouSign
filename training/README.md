# Training data for the site's own model

The site can have an AI read a seller's papers. This folder is for teaching a small model to do the same job, so it can run without a paid service. It isn't on the site yet.

The model will mark words in a document, such as "this is a mileage reading" or "this says salvage". It can only point at words that are there, so it can't make up a fact.

## Where the data comes from

| Data | What it teaches | Made by |
| --- | --- | --- |
| Real recalls, mechanic bulletins and owner complaints from NHTSA, the US road safety agency. Free for anyone to use. | How people and mechanics write about car problems, and which part they mean | `collect.py` |
| Made-up history reports, repair bills, inspections, titles, ads and sale papers. | Where each fact sits in a document, and what isn't a fact | `simulate.py` |
| Ordinary sentences from US federal rules about used cars, odometers, parks, flying and food. Free for anyone to use. | What isn't a fact about the car, even when it says "salvage" or "warranty" | `ordinary.txt` |
| Names of car parts, what goes wrong with them and work done on them, written for this project | Which system a part belongs to | `parts.txt` |
| The site's own sample cars in `samples/`. `samples.json` holds their words, as the site reads them. | Nothing. They're only for testing. | `samples.mts` |

`sample.jsonl` has 40 made-up documents to look at. The full files are too big to keep here.

## Keeping the test honest

- Everything NHTSA received in 2026 is kept out of the training.
- The 6,000 test papers come from the first version of `simulate.py`, and they never change. They use a layout for each kind of paper, and wordings, that no training paper may use. `simulate.py` checks that for every paper it makes. Until 2026-12-24 it only checked the wordings, and one layout had slipped through: the `*** ... ***` stamp on titles. So the small and bigger models below had an easier time with titles than they should have.
- The check papers, which are for choosing between settings, also have wordings and layouts of their own.
- Words that come up twice are kept once, so the model can't be tested on something it has already read.

The test papers and the training papers were still written by the same people, so a good score here is not proof that the model reads real papers.

## What went wrong the first time

The first model got 93.7% of papers fully right when they looked like its training papers, and only 23.2% of the test papers. It had learned the layouts and wordings by heart. Three things were wrong:

1. **Too few layouts and wordings.** Papers are now put together from interchangeable parts, with ordinary sentences and look-alikes mixed in.
2. **Every word piece chose its own label,** so one accident could turn into five. The pieces of a fact now decide together.
3. **The usual way of shrinking a model broke this one.** On papers like its training papers, it went from 99.5% fully right to 49%. Storing the numbers in small blocks, each with its own scale, takes the same space and lost nothing.

## Small or bigger

Both learned from the same papers. These are the 4,887 test papers that aren't photos, scored as a person using the site would see the answers: with the site's own rules for dates, numbers and urgency, and its check that every quote is in the file (`score.mts`).

| | Small | Bigger |
| --- | --- | --- |
| Facts found | 95.9% | 97.1% |
| Answers that are correct | 97.1% | 97.9% |
| Papers without a mistake | 69.0% | 75.9% |
| Car problems found | 80.2% | 89.6% |
| Titles found | 87.0% | 98.5% |
| Download | 34 MB | 165 MB |
| Reading 5 pages in a browser, on a laptop | 1.0 s | 6.2 s |

The bigger one is better, but it's a lot to download and slow on a phone. Neither got better on the check papers after its second round, so more of the same training wouldn't help. The mistakes left are mostly car parts a model hasn't met, put under the wrong system. So the bigger model now teaches the small one (`taught`). `final` is the same, and also learns the words that were kept for the check papers.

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
```

`marks` saves every answer of the models it's given, and `npx tsx training/score.mts marks.jsonl` scores them.

`collect` found 818,333 real texts on 2026-12-24. 43,493 of them came in during 2026 and are held back for the test.

## What's missing

There are no real history reports, titles or repair bills here. Companies such as Carfax own their reports, and no open collection was found. Until people share some, nobody can say how well a model trained on this reads real papers.
