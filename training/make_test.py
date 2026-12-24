"""Saves the 6,000 papers that the models are finally tested on. It runs on Kaggle; see kaggle.py."""

import pathlib
import subprocess
import sys

real = next(pathlib.Path("/kaggle/input").rglob("real.jsonl"))
subprocess.run([sys.executable, "simulate.py", "72000", "/tmp/made.jsonl", "--real", str(real)], check=True)
with open("/tmp/made.jsonl", encoding="utf-8") as papers, open("/kaggle/working/test.jsonl", "w", encoding="utf-8", newline="\n") as out:
    kept = [line for line in papers if '"pile": "test"' in line[:80]]
    out.writelines(kept)
print(len(kept), "papers kept for the final test")
