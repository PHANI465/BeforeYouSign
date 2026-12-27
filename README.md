# BeforeYouSign

**Find the problems in a used car before you pay.** A free guide for people who don't know about cars. It compares what the seller says with the records, shows you what to look at, and gives you the questions to ask.

![The home page: an ad's claims next to what the car's papers say, with a red flag reading Serious problems found](docs/images/home.png)

**Try it:** https://beforeyousign-omega.vercel.app

1. **Help me start.** Two or three questions with options to tap, ending in three things to do next.
2. **Check a car.** Look up its recalls, complaints and crash ratings by make, year and model or by VIN, or have an AI read the seller's papers. [This example](https://beforeyousign-omega.vercel.app/car#example) shows a made-up car whose papers don't match its ad.
3. **Viewing checklist.** What to look at, listen for and smell when you see the car. It ends with what to ask the seller and a mechanic.
4. **Compare payments.** See what a loan, lease or payment plan really costs, and which offer costs less.
5. **Car words.** What words such as VIN, title, lien and APR mean. They can also be tapped wherever they appear.

The site also says [how it works and what was tested](https://beforeyousign-omega.vercel.app/how-it-works), [why it was made](https://beforeyousign-omega.vercel.app/about), and [what people ask first](https://beforeyousign-omega.vercel.app/questions).

It shows the math and what to ask. It doesn't tell you what to sign, and it isn't financial or legal advice.

## Where the numbers come from

- **Offer costs** use the method in the federal lending rules (Regulation Z). The tests check them against the Federal Reserve's printed rate tables.
- **Recalls, crash ratings and VIN details** come live from [NHTSA](https://www.nhtsa.gov/nhtsa-datasets-and-apis), the US road safety agency.
- **Owner complaints** come from NHTSA's public files. `scripts/build_complaints.py` turns 1.4 million of them into the summary in `data/complaints.json`, including the mileage at which each part gave trouble.
- **Recall names.** NHTSA files one model's recalls under several spellings, such as "C300" and "C 300", and its lookup only answers to the exact one. `scripts/build_recall_names.py` lists them all in `data/recall_names.json`, so none are missed.

NHTSA's VIN decoder, recall list and complaint list often name the same car differently, so a careless match can miss a recall. I checked the matching on 471 real cars it hadn't been tuned on, against NHTSA's full recall file:

| Result | Cars |
| --- | --- |
| Right: every recall found, or correctly none | 453 (96%) |
| Found recalls, but missed one filed under another name | 12 |
| Said it couldn't match the car, and to check by VIN | 6 |
| Said "no recalls" when there were some | 0 |

Every result links to NHTSA's own VIN lookup, which is the only place that shows whether a recall was fixed on that exact car.

## Reading a seller's files

An AI reads history reports, inspections, repair bills, titles, listings and photos, and lists the facts in them. It doesn't judge the car. You choose who reads, and you can choose more than one. Each reader's answer is shown on its own, with a list of where they differ. For each difference, simple rules in `src/files/settle.ts` check which answer the file's own words back, and say so when they can't tell. No AI is used for that. For what's still open, you can press a button to ask one more AI, Mistral, which reads none of the files otherwise. It sees only the pages in question, isn't told which reader said what, and has to copy the words that decide it. Neither changes a score.

| Reader | Cost | Where your files go | Photos and scans |
| --- | --- | --- | --- |
| GPT-5.2, made by OpenAI | Free, up to a daily limit | To OpenAI, through Vercel | Yes |
| Our own reader, a small model trained for this site | Free, no limit | Nowhere. It runs on your device. | No |
| Claude, made by Anthropic | Your own API key | To Anthropic | Yes |

- **Every fact shows its source.** The AI has to copy the words that support each fact. The site then looks for those words in the file and says so when they aren't there. Photos and scans have no text that can be trusted, so facts from them are marked for you to check.
- **Files can't give orders.** The AI is told to treat a file as evidence, even if the seller hid instructions in it. `samples/tricky` has one that tries.
- **Our own reader can only point at words that are there,** so it can't make up a fact, but it can miss one or misname it. If it finds nothing in a line that seems to say the title is bad, the page shows you that line. It's about 40 MB to download, once. [`training/`](training/README.md) says how it was made and how well it reads.
- **Files aren't saved here.** GPT-5.2's reads go through Vercel, which says it deletes them as soon as they're answered, to OpenAI, which normally deletes them within 30 days. With your own key they go to Anthropic, which normally does the same.
- **It reads PDFs, photos and text files.** Send up to 8 at a time, 30 pages and 4 MB in all. A PDF locked with a password, or a Word file, has to be saved as a new PDF first.
- **Mistral gets pages only if you press the button.** They go through Vercel to Mistral, a company in France, which normally deletes them within 30 days.
- **The free AIs stop at $0.50 a day.** GPT-5.2 and Mistral share that. The most a request could cost is set aside before it starts, so many people at once can't go over.
- **You can use your own Claude key.** It goes from your browser to Anthropic and never reaches this site.

## How a car is scored

The AI only copies out facts. Fixed rules in `src/files/judge.ts` decide what they mean, so the same facts always give the same score. Every car starts at 100 and loses points for what the files show:

| What the files show | Points |
| --- | --- |
| A junk title, or a flood title | 60, 45 |
| A salvage or rebuilt title, or one that says the mileage is wrong | 40 |
| Mileage that goes down | 35 |
| Another car's title, history report or inspection | 30 |
| Damage on record: severe, moderate, minor | 25, 12, 4 each, 40 at most |
| A lemon title | 25 |
| A seller who says "no accidents", "clean title" or fewer miles when a record disagrees | 20 each |
| A later title that leaves out an earlier brand | 15 |
| Repairs it needs: urgent on a major part, urgent, later | 15, 8, 3 each, 30 at most |
| A possible loan, or a repair bill for another car | 10 |
| Smaller things, such as three years without service or a sale "as is" | 5 or 8 |

A crash counts as severe when its record says the airbags went off or the car was a total loss, even if the AI didn't call it severe. The points are this site's own judgment, not an industry standard. A car only gets a score when the files include a history report and mileage on two dates. Facts whose words aren't in the file never count.

## What isn't known yet

No real beginner has tried the questions on the Help me start page yet. Three versions were compared by having AI testers play 24 made-up buyers, without seeing where each option leads. The best parts became one version, which was then tried on people the first round didn't have. That found missing advice, such as a warning about wire transfers. In the last round, the pages fully helped 12 of 23 made-up people, partly helped 10, and failed 1. The gaps it found were then fixed, but not tested again. None of this can show how real people will do.

How often any of the readers gets real files right hasn't been measured yet. No real history report, title or repair bill was used to train or test our own reader, because there's no open collection of them. On December 24, 2026, GPT-5.2 read the four made-up cars in `samples/` once each. It found everything on their answer lists, made nothing up, and ignored the instructions hidden in one listing. One car has a 13-page report with 46 visits, and it caught the mileage going down on page 8. It didn't say how bad two of the crashes were, which the scoring rules now cover.

It also read a made-up title photo that was blurred on purpose. It got the VIN and "REBUILT" right, and said the smallest lines couldn't be read instead of guessing.

Four made-up cars are too few to show how often it's right. Claude hasn't been tried on them.

Those four readings are kept in `test/readings/`, so changes to the scoring are tested against what the AI really returned. The files in `samples/` are made up, and each folder's `expected.json` holds the right answers for that test.

## How it's built

[docs/architecture.md](docs/architecture.md) explains the parts, the tools and the reasons behind the main decisions. [docs/redesign-plan.md](docs/redesign-plan.md) and [docs/first-visit-review.md](docs/first-visit-review.md) cover the redesign for first-time visitors.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:3000. `npm test` runs the tests, which never call an AI.

Reading files works with your own key and no setup. Free reading only works on Vercel. It's paid from the AI Gateway credit that Vercel gives every account each month, which the site uses without a key. It also needs an Upstash Redis database to keep the daily count, set in `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Without that database it stays off.
