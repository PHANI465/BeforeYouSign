# Redesign plan: the first visit

*This is the plan as it was made. [The review](first-visit-review.md) says how it turned out.*

Written before any code changed, after reading the whole codebase and looking at every page at desktop and phone sizes.

## Who it's for

Someone about to buy a used car who doesn't know about cars. They arrive on a phone, from a link, a little worried, and they will give the page about ten seconds. They have never heard of the site.

They want to know, in this order:

1. What is this, and is it for me?
2. What will it tell me that I can't already see?
3. Why should I believe it, and what's the catch?
4. What do I tap?

## What was wrong

| # | Problem | Why it matters |
| --- | --- | --- |
| 1 | The home page opened on "What do you need help with?" | It asked for something before saying what the site is or why it exists. |
| 2 | Nothing said who made it, why, or who pays for it | People are right to distrust a stranger's car site. |
| 3 | The strongest feature, comparing the ad with the papers, was three taps deep and needed the visitor's own files | Nobody could see what they'd get before handing something over. |
| 4 | The test results and the honest limits were only in the code's README | The best reasons to trust the site were where no customer would look. |
| 5 | No questions and answers, no way to report a mistake | No answer to "what's the catch?", and no way to take part. |
| 6 | Menu labels such as "Payments" and "Checklist" made sense only to someone who had used the site | Visitors had to guess. |
| 7 | The checklist's main heading was "Papers", the name of its first part | It didn't say what the page was. |
| 8 | The payments page opened on a filled-in example without saying it was one | The answer looked like it was about the visitor. |
| 9 | No "skip to content" link, page icon, share image, site map or helpful "not found" page | Missing basics for keyboard users, shared links and search. |
| 10 | The desktop layout left the right half of most pages empty | Room that could have answered "what will I get?" |

## What worked, and stays

- The question flow, the car lookup, the file reading and the judge, the checklist, the payment comparison, the car words, and every link into them.
- The look: carbon-copy paperwork on a green desk, with "sign here" flags and blue pen. It belongs to this subject and to no one else.
- Plain words, big tap targets, tappable car words, and pages that print.

## The idea

**Show the ad beside the papers.** The one thing this site does that a shopper can't easily do alone is put what the seller says next to what the records say. So that is the first thing on the home page: four claims from an ad, and the line in the papers that disagrees with each. It explains the purpose without a paragraph. It uses the site's own made-up test car, says so, and opens as a full result with one tap.

Everything else on the page stays quiet.

## Pages

| Page | Job |
| --- | --- |
| Home | Say what it is, show it, then send people to the right place |
| Start (`/start`) | The question flow, now on its own page. Old links to it are passed on. |
| Check a car, Checklist, Payments, Car words | The tools, each now saying what it is and what you'll get |
| How it works | Where the information comes from, how papers are read, how the score is made, what was tested and what it can't do |
| About | Why it exists, the mission, who made it, what works today, what's next, how to get in touch |
| Questions | The doubts people have before they trust a site |

The home page, in order: what it is and the example; five situations to tap; the three moments it helps with, each with a real result; why it was made; why to trust it; common questions; one last call to start.

## Rules

- Every number on the site is worked out from the site's own data or tests, or links to its source.
- No invented reviews, users, partners or results. There are no users to quote yet, so nobody is quoted.
- Say what isn't known next to what is.
- One moving thing on the home page: the pen marking the ad. It stays still for people who ask for less motion.
- No new libraries. The new pages are plain HTML from the server.

## Checks before it's done

Types, all tests and the build; every link; widths of 320, 375, 768, 1024 and 1440 pixels; keyboard only; contrast; reduced motion; print; the console; page weight.
