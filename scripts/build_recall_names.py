"""Lists every spelling NHTSA files a car's recalls under, so none are missed.

NHTSA's recall lookup only answers to the exact name a recall was filed under, and its own list of models leaves some
out: a 2022 Mercedes C300 has recalls under both "C300" and "C 300".

Download FLAT_RCL_PRE_2010.zip and FLAT_RCL_POST_2010.zip from https://www.nhtsa.gov/nhtsa-datasets-and-apis into one
folder, then run:

    python scripts/build_recall_names.py <folder>

The file layout is described in NHTSA's RCL.txt.
"""

import collections
import glob
import io
import json
import os
import sys
import zipfile

from build_complaints import key

MAKE, MODEL, YEAR, PRODUCT = 2, 3, 4, 10


def main(folder):
    makes = set(json.load(open(os.path.join(DATA, "complaints.json"), encoding="utf-8"))["makes"])
    names = collections.defaultdict(lambda: collections.defaultdict(set))
    paths = glob.glob(os.path.join(folder, "*.zip"))
    if len(paths) < 2:
        sys.exit("Both files are needed. With one missing, the site could say a car has no recalls when it does.")
    for path in paths:
        with zipfile.ZipFile(path) as archive:
            for line in io.TextIOWrapper(archive.open(archive.namelist()[0]), encoding="latin-1", newline="\n"):
                row = line.split("\t")
                if len(row) > PRODUCT and row[PRODUCT] == "V" and key(row[MAKE]) in makes and row[YEAR].isdigit() and 1981 <= int(row[YEAR]) <= 2030:
                    names[key(row[MAKE])][row[YEAR]].add(row[MODEL].strip().upper())
    out = os.path.join(DATA, "recall_names.json")
    with open(out, "w", encoding="utf-8", newline="\n") as file:
        json.dump({make: {year: sorted(found) for year, found in sorted(years.items())} for make, years in sorted(names.items())}, file, separators=(",", ":"))
    print(f"{len(names)} makes, {sum(len(found) for years in names.values() for found in years.values()):,} names, {os.path.getsize(out) / 1e6:.2f} MB")


DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")

if __name__ == "__main__":
    main(sys.argv[1])
