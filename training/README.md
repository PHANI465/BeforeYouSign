# Training data for the site's own model

The site can have an AI read a seller's papers. This folder is for teaching a small model to do the same job, so it can run without a paid service. **No model has been trained yet.**

The model will mark words in a document, such as "this is a mileage reading" or "this says salvage". It can only point at words that are there, so it can't make up a fact.

## Where the data comes from

| Data | What it teaches | Made by |
| --- | --- | --- |
| Real recalls, mechanic bulletins and owner complaints from NHTSA, the US road safety agency. Free for anyone to use. | How people and mechanics write about car problems, and which part they mean | `collect.py` |
| Made-up history reports, repair bills, inspections, titles, ads and sale papers. | Where each fact sits in a document, and what isn't a fact | `simulate.py` |
| The site's own sample cars in `samples/`. `samples.json` holds their words, as the site reads them. | Nothing. They're only for testing. | `samples.mts` |

`sample.jsonl` has 40 made-up documents to look at. The full files are too big to keep here.

## Keeping the test honest

- Everything NHTSA received in 2026 is kept out of the training.
- Every kind of made-up document has one layout that only appears in the test, and so does one wording from every list.
- Words that come up twice are kept once, so the model can't be tested on something it has already read.

## Running it

The heavy work runs on Kaggle's computers, in private. Sign in once with `uvx kaggle auth login`, then:

```
python training/kaggle.py <your Kaggle name> collect
python training/kaggle.py <your Kaggle name> small
python training/kaggle.py <your Kaggle name> bigger
```

The first one collected 818,333 real texts on 2026-12-24. 43,493 of them came in during 2026 and are held back for the test.

## What's missing

There are no real history reports, titles or repair bills here. Companies such as Carfax own their reports, and no open collection was found. Until people share some, nobody can say how well a model trained on this reads real papers.
