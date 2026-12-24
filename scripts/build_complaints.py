"""Turns NHTSA's public complaint files into the small summary the site uses.

Download COMPLAINTS_RECEIVED_*.zip from https://www.nhtsa.gov/nhtsa-datasets-and-apis into one folder, then run:

    python scripts/build_complaints.py <folder>

For each make, model and year it keeps the number of complaints, and for the most reported parts, how many
complaints fall in each 25,000-mile band. The file layout is described in NHTSA's CMPL.txt.
"""

import collections
import glob
import io
import json
import multiprocessing
import os
import re
import sys
import zipfile

ODI_NUMBER, MAKE, MODEL, YEAR, PART, ADDED, MILES, PRODUCT = 1, 3, 4, 5, 11, 15, 17, 45
BAND_MILES, BANDS = 25_000, 9  # The last band is 200,000 miles and up.
MIN_COMPLAINTS, MAX_PARTS = 5, 6

# NHTSA's part names, in the words a buyer would use. The first match wins.
PARTS = [
    ("SERVICE BRAKES", "brakes"),
    ("PARKING BRAKE", "brakes"),
    ("ENGINE", "engine"),
    ("POWER TRAIN", "transmission"),
    ("ELECTRICAL SYSTEM", "electrical"),
    ("STEERING", "steering"),
    ("SUSPENSION", "suspension"),
    ("AIR BAGS", "airbags"),
    ("FUEL", "fuel"),
    ("HYBRID PROPULSION", "fuel"),
    ("STRUCTURE", "body"),
    ("LATCHES", "body"),
    ("EXTERIOR LIGHTING", "lights"),
    ("INTERIOR LIGHTING", "lights"),
    ("VISIBILITY", "windows"),
    ("VEHICLE SPEED CONTROL", "speed"),
    ("FORWARD COLLISION", "assist"),
    ("LANE DEPARTURE", "assist"),
    ("BACK OVER", "assist"),
    ("ELECTRONIC STABILITY", "stability"),
    ("TRACTION CONTROL", "stability"),
    ("SEAT", "seats"),
    ("TIRES", "tires"),
    ("WHEELS", "tires"),
]


def part_name(raw):
    return next((name for start, name in PARTS if raw.startswith(start)), None)


def key(text):
    return re.sub(r"[^A-Z0-9]", "", text.upper())


def read(path):
    """One entry per complaint and car: which parts it names and the mileage. A complaint has a row per part."""
    found, latest = {}, ""
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            for line in io.TextIOWrapper(archive.open(name), encoding="latin-1", newline="\n"):
                row = line.rstrip("\r\n").split("\t")
                if len(row) <= PRODUCT or row[PRODUCT] != "V" or not row[YEAR].isdigit() or not 1995 <= int(row[YEAR]) <= 2030:
                    continue
                latest = max(latest, row[ADDED])
                entry = found.setdefault((row[ODI_NUMBER], row[MAKE], row[MODEL], row[YEAR]), [set(), 0])
                part = part_name(row[PART])
                if part:
                    entry[0].add(part)
                miles = int(row[MILES]) if row[MILES].isdigit() else 0
                # Under 100 is usually a blank or a figure typed in thousands. Over 500,000 is usually a typo.
                if 100 <= miles <= 500_000:
                    entry[1] = miles
    return found, latest


def main(folder):
    paths = sorted(glob.glob(os.path.join(folder, "*.zip")))
    with multiprocessing.Pool(min(4, len(paths))) as pool:
        results = pool.map(read, paths)
    complaints, latest = {}, max(day for _, day in results)
    for found, _ in results:
        complaints.update(found)

    names = collections.defaultdict(collections.Counter)
    totals = collections.Counter()
    parts = collections.defaultdict(lambda: collections.defaultdict(lambda: [0] * (1 + BANDS)))
    for (_, make, model, year), (named, miles) in complaints.items():
        car = (key(make), key(model), year)
        names[car[:2]][model] += 1
        totals[car] += 1
        for part in named:
            counts = parts[car][part]
            counts[0] += 1
            if miles:
                counts[1 + min(miles // BAND_MILES, BANDS - 1)] += 1

    makes = {}
    for (make, model, year), total in sorted(totals.items()):
        if total < MIN_COMPLAINTS:
            continue
        top = sorted(parts[make, model, year].items(), key=lambda item: -item[1][0])[:MAX_PARTS]
        entry = makes.setdefault(make, {}).setdefault(model, {"name": names[make, model].most_common(1)[0][0], "years": {}})
        entry["years"][year] = [total, {part: counts for part, counts in top}]

    out = os.path.join(os.path.dirname(__file__), "..", "data", "complaints.json")
    with open(out, "w", encoding="utf-8", newline="\n") as file:
        json.dump({"through": f"{latest[:4]}-{latest[4:6]}-{latest[6:]}", "bandMiles": BAND_MILES, "makes": makes}, file, separators=(",", ":"))
    print(f"{len(complaints):,} complaints through {latest}, {sum(len(m) for m in makes.values()):,} models, {os.path.getsize(out) / 1e6:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1])
