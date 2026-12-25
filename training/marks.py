"""Saves every mark the trained models make on papers they've never seen, so score.mts can score them as the site would.

    python marks.py small bigger
"""

import json
import pathlib
import subprocess
import sys
import time

from train import read, trained

HERE = pathlib.Path("/kaggle/working")
INPUT = pathlib.Path("/kaggle/input")


def main(*names):
    subprocess.run([sys.executable, "simulate.py", "36000", "/tmp/made.jsonl", "--real", str(next(INPUT.rglob("real.jsonl")))], check=True)
    papers = [paper for paper in map(json.loads, open("/tmp/made.jsonl", encoding="utf-8")) if paper["pile"] == "check"]
    papers += map(json.loads, open(next(INPUT.rglob("test.jsonl")), encoding="utf-8"))
    marks = {}
    for name in names:
        started = time.time()
        marks[name] = read(*trained(name), [paper["text"] for paper in papers])
        print(name, len(papers), "papers", round(time.time() - started), "s", flush=True)
    with open(HERE / "marks.jsonl", "w", encoding="utf-8") as out:
        for at, paper in enumerate(papers):
            out.write(json.dumps({**paper, "marks": {name: {"kind": answers[at]["kind"], "facts": answers[at]["facts"]} for name, answers in marks.items()}}) + "\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
