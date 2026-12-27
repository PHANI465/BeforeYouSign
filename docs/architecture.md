# How BeforeYouSign is built

What each part does, what it's made with, and why it was done that way. The [README](../README.md) covers where the data comes from, how a car is scored and what was tested.

## In one picture

```text
Browser                                   Server (Vercel)            Others
-------                                   ---------------            ------
Home, About, How it works, Questions      ready-made pages
Help me start, Checklist, Car words       ready-made pages, then everything runs in the browser
Compare payments                          ready-made page, all the math is in the browser

Check a car    make, model or VIN ------> /api/car ----------------> NHTSA (recalls, ratings, VIN)
                                          + data/complaints.json
               papers, free reader -----> /api/files --------------> GPT-5.2, within a daily limit
               papers, own key -------------------------------------> Claude, straight from the browser
               papers, our own reader     nothing is sent: a small model runs on the device
               one open question -------> /api/second -------------> Mistral, only if the person asks
```

Nobody has an account, and nothing a person types or adds is stored on the server. The only thing kept is a count of the day's spending on the free AIs, in a small Redis database.

## Where things are

| Folder | What's in it |
| --- | --- |
| `app/` | The pages. Each tool has its own folder. `layout.tsx` has the header and footer, `Nav.tsx` the menu, `Blocks.tsx` the pieces the reading pages share, `globals.css` all of the styles. |
| `app/api/` | The three addresses the browser calls: `car`, `files` and `second`. |
| `src/guide/` | The words of the guide: the start questions, the checklist and the car words. |
| `src/site/` | What the site says about itself: links, common questions, test results, progress, and the example on the home page. |
| `src/car/` | Looking up a car, matching its name across NHTSA's lists, and turning the results into plain advice. |
| `src/files/` | Reading papers, checking quotes, comparing readers, and judging what the facts mean. |
| `src/offers/` | The cost of loans, leases and payment plans. |
| `data/`, `scripts/` | NHTSA's public files, boiled down, and the scripts that do it. |
| `samples/`, `training/`, `test/` | Made-up cars, how the site's own reader was trained, and the tests. |

`src/` never imports from `app/`. It has no web page code in it, so everything that decides something can be tested without a browser.

## The pages

| Address | What it's for |
| --- | --- |
| `/` | Says what the site is, shows the ad next to the papers, and sends people to the right tool |
| `/start` | The questions. The part after `#` is the question or answer showing, so the phone's back button works. |
| `/car` | `#name`, `#vin` and `#files` open one way to check a car. `#example` opens the made-up car. |
| `/visit` | The checklist. Answers stay in the browser tab. |
| `/offers` | `#own` starts empty, and `#price=9800` starts with a price. |
| `/words` | Every car word. `#lien` and the like jump to one. |
| `/how-it-works`, `/about`, `/questions` | The reasons to trust it, the limits, and who's behind it |

The questions used to be on the home page. An old link such as `/#found` is passed on to `/start#found`.

## Made with

| Tool | Used for |
| --- | --- |
| Next.js 16, React 19, TypeScript | The pages and the three addresses |
| One plain CSS file | The whole look. No design library. |
| Besley and Public Sans | Headings and text. They're served from the site itself. |
| zod | Checking what an AI or a browser sends |
| unpdf | Getting the words out of PDFs |
| onnxruntime-web | Running the site's own reader in the browser |
| Vitest | The tests. None of them calls an AI. |
| GitHub Actions, Vercel | Every change is checked before it goes live |

## Decisions, and why

**The AI reads, and rules decide.** An AI is good at finding facts in messy papers and bad at being the same twice. So it only copies out facts with the words that support them, the site checks that those words are in the file, and fixed rules in `src/files/judge.ts` decide what they mean. Every point can be explained, and the same facts always score the same.

**The home page shows the ad beside the papers.** It's the one thing the site does that a shopper can't easily do alone, and it explains itself faster than a paragraph. The words come from the made-up car in `samples/troubled`, as GPT-5.2 really read it. A test fails if the page and the reading stop matching.

**The example is a saved reading.** Opening `/car#example` runs the real rules on stored facts, with a live recall lookup. It costs nothing and sends no files, so anyone can see a full result before giving the site anything of their own.

**Numbers come from the data.** The complaint counts and loan costs on the home page are worked out when the site is built. They can't drift from what the tools say. Test results that can't be worked out are in `src/site/proof.ts`, and a test compares them with the README.

**No invented proof.** The site is new, so there are no reviews, user counts or partners on it. The About page says so.

**It never says buy or don't buy.** Tests check the site's words for that. It hasn't seen the car, and the choice isn't its to make.

**The look comes from the subject.** Carbon-copy forms on a green desk, blue pen for what you can act on, red pen and “sign here” flags for problems. White, canary and pink are the copies of a real sales form. One thing moves on the home page, the pen marking the ad, and it stays still for people who ask for less motion.

**Pages are ready-made HTML.** The reading pages need no script to be read. Only the tools, the menu and the old-link helper run code in the browser.

**The part after `#` holds the state.** It keeps the back button working and lets one page link into another, and browsers never send it to the server. The skip link avoids changing it, because that would send someone back to the first question.

## Changing the words

- Start questions, checklist, car words: `src/guide/`. The tests keep options short and every tap leading somewhere.
- Common questions, progress and what's next: `src/site/`.
- After running a test again: update the README and `src/site/proof.ts` together.
