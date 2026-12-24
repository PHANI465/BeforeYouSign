# BeforeYouSign

Two free tools for people about to borrow money or buy a used car.

**Try it:** https://beforeyousign-omega.vercel.app

1. **Compare offers.** Enter two or more financing offers and see what each one really costs.
2. **Check a used car.** Look up a car's recalls, complaints and crash ratings, and check the seller's paperwork for problems.

It shows the math and what to ask. It doesn't tell you what to sign, and it isn't financial or legal advice.

## Where the numbers come from

- **Offer costs** use the method in the federal lending rules (Regulation Z). The tests check them against the Federal Reserve's printed rate tables.
- **Recalls, crash ratings and VIN details** come live from [NHTSA](https://www.nhtsa.gov/nhtsa-datasets-and-apis), the US road safety agency.
- **Owner complaints** come from NHTSA's public files. `scripts/build_complaints.py` turns 1.4 million of them into the summary in `data/complaints.json`, including the mileage at which each part gave trouble.

NHTSA's VIN decoder, recall list and complaint list often name the same car differently, so a careless match can miss a recall. I checked the matching on 471 real cars it hadn't been tuned on, against NHTSA's full recall file:

| Result | Cars |
| --- | --- |
| Right: every recall found, or correctly none | 453 (96%) |
| Found recalls, but missed one filed under another name | 12 |
| Said it couldn't match the car, and to check by VIN | 6 |
| Said "no recalls" when there were some | 0 |

Every result links to NHTSA's own VIN lookup, which is the only place that shows whether a recall was fixed on that exact car.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:3000. `npm test` runs the tests.
