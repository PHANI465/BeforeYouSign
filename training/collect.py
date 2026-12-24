"""Collects real wording about car problems from NHTSA's public files, sorted by the part it's about.

    python training/collect.py <folder for the downloads> <output.jsonl> [--only recalls,bulletins,complaints]

The files are US government work, so anyone may use them. Files already in the folder aren't downloaded again.
All of it is about 500 MB to download, so it's meant to run on Kaggle rather than on a laptop.

Every line of the output is one text with its part, where it came from and which pile it's in:

    train   what the model learns from
    check   a random 5%, for choosing between settings
    test    everything NHTSA received in 2026, which is only looked at once at the end

A recall or complaint is filed once per car and part, so the same words come up many times. Each text is kept once, and
one record never lands in two piles.
"""

import argparse
import collections
import hashlib
import io
import json
import pathlib
import re
import urllib.request
import zipfile

SITE = "https://static.nhtsa.gov/odi/ffdd/"
YEARS = ["2025-2026", "2020-2024", "2015-2019", "2010-2014", "2005-2009"]
FILES = {
    "recalls": ["rcl/FLAT_RCL_POST_2010.zip"],
    "bulletins": [f"tsbs/TSBS_RECEIVED_{years}.zip" for years in YEARS[:3]],
    "complaints": [f"cmpl/COMPLAINTS_RECEIVED_{years}.zip" for years in YEARS],
}
# Which columns hold the record's number, date received, part, words and product type. See RCL.txt, TSBS.txt and CMPL.txt.
COLUMNS = {"recalls": (1, 15, 6, 19, 10), "bulletins": (0, 2, 10, 13, None), "complaints": (1, 15, 11, 19, 45)}

# NHTSA's part names, as the parts in src/files/facts.ts. The first match wins.
PARTS = [
    ("SERVICE BRAKES", "brakes"), ("PARKING BRAKE", "brakes"), ("ENGINE", "engine"), ("POWER TRAIN", "transmission"),
    ("ELECTRICAL SYSTEM", "electrical"), ("STEERING", "steering"), ("SUSPENSION", "suspension"), ("AIR BAGS", "airbags"),
    ("FUEL", "fuel"), ("STRUCTURE", "body"), ("LATCHES", "body"), ("EXTERIOR LIGHTING", "lights"), ("TIRES", "tires"), ("WHEELS", "tires"),
]


def part_of(name):
    return next((part for start, part in PARTS if name.startswith(start)), None)


def fetch(folder, address):
    path = folder / address.split("/")[-1]
    if not path.exists():
        print("downloading", path.name, flush=True)
        partial = path.with_suffix(".partial")
        urllib.request.urlretrieve(SITE + address, partial)
        partial.rename(path)
    return path


def rows(path, source):
    number, received, part, words, product = COLUMNS[source]
    with zipfile.ZipFile(path) as archive:
        for line in io.TextIOWrapper(archive.open(archive.namelist()[0]), encoding="latin-1", newline="\n"):
            row = line.rstrip("\r\n").split("\t")
            if len(row) > max(words, product or 0) and (product is None or row[product] == "V"):
                yield row[number], row[received], part_of(row[part]), " ".join(row[words].split())


def pile(record, received):
    if received >= "2026":
        return "test"
    return "check" if int(hashlib.sha256(record.encode()).hexdigest(), 16) % 20 == 0 else "train"


def main(folder, out, sources):
    folder.mkdir(parents=True, exist_ok=True)
    records = {}
    for source in sources:
        for address in FILES[source]:
            for record, received, part, words in rows(fetch(folder, address), source):
                if 40 <= len(words) <= 2_000:
                    entry = records.setdefault((source, record), {"received": received, "words": words, "parts": set()})
                    entry["parts"].add(part)
    seen, counts, skipped = set(), collections.Counter(), collections.Counter()
    with open(out, "w", encoding="utf-8", newline="\n") as file:
        # Newest first, so that when the same words come back in 2026 they count as test and aren't also learned.
        for (source, record), entry in sorted(records.items(), key=lambda item: (item[1]["received"], item[0]), reverse=True):
            # With two parts named, there's no telling which one the words are about.
            if len(entry["parts"]) != 1 or None in entry["parts"]:
                skipped["no single part"] += 1
                continue
            same = re.sub(r"[^a-z]", "", entry["words"].lower())[:300]
            if same in seen:
                skipped["same words again"] += 1
                continue
            seen.add(same)
            line = {"id": f"{source}-{record}", "source": source, "pile": pile(record, entry["received"]), "part": next(iter(entry["parts"])), "text": entry["words"]}
            counts[source, line["pile"]] += 1
            counts["part", line["part"]] += 1
            file.write(json.dumps(line, ensure_ascii=False) + "\n")
    for name, count in [*sorted(counts.items(), key=str), *skipped.items()]:
        print(f"{count:>9,}  {name if isinstance(name, str) else ' / '.join(name)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=pathlib.Path)
    parser.add_argument("out", type=pathlib.Path)
    parser.add_argument("--only", default=",".join(FILES))
    options = parser.parse_args()
    main(options.folder, options.out, options.only.split(","))
