"""Starts a private run on Kaggle's computers, so the heavy work stays off the laptop.

    python training/kaggle.py <your Kaggle name> collect
    python training/kaggle.py <your Kaggle name> test
    python training/kaggle.py <your Kaggle name> small
    python training/kaggle.py <your Kaggle name> bigger
    python training/kaggle.py <your Kaggle name> taught
    python training/kaggle.py <your Kaggle name> final
    python training/kaggle.py <your Kaggle name> marks
    python training/kaggle.py <your Kaggle name> site

Sign in first with: uvx kaggle auth login. Each run reads what the ones above it saved.
"""

import json
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).parent
# The final test is made by the first version of simulate.py, so that changes to it can't make the test any easier.
FIRST = "df668aa:training/simulate.py"
RUNS = {
    "collect": {"files": ["collect.py"], "command": "collect.py /tmp/files /kaggle/working/real.jsonl", "gpu": False, "reads": []},
    "test": {"files": ["make_test.py"], "command": "make_test.py", "gpu": False, "reads": ["collect"]},
    "small": {"files": ["simulate.py", "ordinary.txt", "parts.txt", "train.py", "samples.json"], "command": "train.py small", "gpu": True, "reads": ["collect", "test"]},
    "bigger": {"files": ["simulate.py", "ordinary.txt", "parts.txt", "train.py", "samples.json"], "command": "train.py bigger", "gpu": True, "reads": ["collect", "test"]},
    "taught": {"files": ["simulate.py", "ordinary.txt", "parts.txt", "train.py", "samples.json"], "command": "train.py taught", "gpu": True, "reads": ["collect", "test", "bigger"]},
    "final": {"files": ["simulate.py", "ordinary.txt", "parts.txt", "train.py", "samples.json"], "command": "train.py final", "gpu": True, "reads": ["collect", "test", "bigger"]},
    "site": {"files": ["simulate.py", "ordinary.txt", "parts.txt", "parts_site.txt", "train.py", "samples.json"], "command": "train.py site", "gpu": True, "reads": ["collect", "test", "bigger"]},
    "marks": {"files": ["simulate.py", "ordinary.txt", "parts.txt", "train.py", "marks.py"], "command": "marks.py small bigger taught final", "gpu": True, "reads": ["collect", "test", "small", "bigger", "taught", "final"]},
}


def main(user, name, *extra):
    run = RUNS[name]
    files = {file: (HERE / file).read_text(encoding="utf-8") for file in run["files"]}
    if name in ("test", "site"):
        files["simulate.py" if name == "test" else "first.py"] = subprocess.run(["git", "show", FIRST], cwd=HERE, capture_output=True, check=True).stdout.decode()
    script = f"""import pathlib, subprocess, sys
for name, text in {files!r}.items():
    pathlib.Path(name).write_text(text, encoding="utf-8")
sys.exit(subprocess.run([sys.executable, "-u", *{run["command"].split() + list(extra)!r}]).returncode)
"""
    settings = {
        "id": f"{user}/beforeyousign-{name}", "title": f"beforeyousign-{name}", "code_file": "run.py", "language": "python", "kernel_type": "script",
        "is_private": True, "enable_gpu": run["gpu"], "enable_internet": True, "dataset_sources": [], "competition_sources": [], "model_sources": [],
        "kernel_sources": [f"{user}/beforeyousign-{other}" for other in run["reads"]],
    }
    with tempfile.TemporaryDirectory() as folder:
        pathlib.Path(folder, "run.py").write_text(script, encoding="utf-8")
        pathlib.Path(folder, "kernel-metadata.json").write_text(json.dumps(settings), encoding="utf-8")
        gpu = ["--accelerator", "NvidiaTeslaT4"] if run["gpu"] else []
        sys.exit(subprocess.run(["uvx", "kaggle", "kernels", "push", "-p", folder, "--timeout", "18000", *gpu]).returncode)


if __name__ == "__main__":
    main(*sys.argv[1:])
