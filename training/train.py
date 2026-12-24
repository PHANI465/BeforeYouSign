"""Teaches a model to mark the facts in a seller's papers, then tests it on papers it has never seen.

    python train.py small      # 32 million numbers, small enough for a phone to download
    python train.py bigger     # 150 million
    add "quick" for a few minutes' trial run on little data

It's meant to run on Kaggle; see kaggle.py. The model gives every word piece a label, so it can only point at words that
are in the paper. The first piece of a text, which stands for all of it, gets a label for the whole: the kind of paper,
or for NHTSA's real text, the car part it's about.
"""

import collections
import json
import pathlib
import random
import re
import subprocess
import sys
import time

import torch
import transformers
from transformers import AutoConfig, AutoModelForTokenClassification, AutoTokenizer

# Both are free to use and change (MIT), and are pinned so that a run can be repeated.
BASES = {
    "small": ("jhu-clsp/ettin-encoder-32m", "1b8ba06455dd44f80fc9c1ca9e22806157a57379", 1e-4),
    "bigger": ("jhu-clsp/ettin-encoder-150m", "45d08642849e5c5701b162671ac811b7654bfd9f", 5e-5),
}
PARTS = ["brakes", "engine", "transmission", "electrical", "steering", "suspension", "airbags", "fuel", "body", "lights", "tires", "other"]
KINDS = ["history report", "inspection", "repair record", "title", "listing", "sale terms", "not about a car"]
FIELDS = [
    "vins", "mileage", "date", "price", "owners",
    *[f"titles:{kind}" for kind in ["clean", "salvage", "rebuilt", "flood", "junk", "lemon", "odometer problem", "lien", "other"]],
    *[f"accidents:{how}" for how in ["minor", "moderate", "severe", "not said"]],
    *[f"repairs:{part}" for part in [*PARTS, "oil change"]],
    *[f"problems:{part}{when}" for part in PARTS for when in ["", ":now"]],
    *[f"warranty:{kind}" for kind in ["as is", "dealer warranty", "factory warranty", "service contract"]],
    *[f"claims:{about}" for about in ["mileage", "accidents", "title", "owners", "service", "condition"]],
]
LABELS = ["nothing", *[f"{at}-{field}" for field in FIELDS for at in "BI"], *[f"kind:{kind}" for kind in KINDS], *[f"part:{part}" for part in PARTS]]
NUMBER = {label: at for at, label in enumerate(LABELS)}
LONGEST = 1024  # A page. Longer papers are read a page at a time.


def field_of(fact):
    value = fact["value"]
    if not isinstance(value, dict) or fact["field"] == "mileage":
        return fact["field"]
    kind = value.get("part") or value.get("kind") or value.get("severity") or value.get("about")
    return f"{fact['field']}:{kind}" + (":now" if value.get("urgent") else "")


def pieces(tokenizer, text):
    """The numbers the model reads, and where each piece's own letters start and end."""
    read = tokenizer(text, truncation=True, max_length=LONGEST, return_offsets_mapping=True)
    places = []
    for start, end in read["offset_mapping"]:
        while start < end - 1 and text[start].isspace():
            start += 1
        places.append((start, end))
    return read["input_ids"], places


def lesson(tokenizer, entry):
    ids, places = pieces(tokenizer, entry["text"])
    if "facts" not in entry:  # Real text: only what it's about is known, so its other pieces teach nothing.
        return {"ids": ids, "labels": [NUMBER[f"part:{entry['part']}"]] + [-100] * (len(ids) - 1)}
    labels, facts, at = [NUMBER["nothing"]] * len(ids), entry["facts"], 0
    last = None
    for spot, (start, end) in enumerate(places):
        if start == end:
            continue
        while at < len(facts) and facts[at]["end"] <= start:
            at += 1
        if at < len(facts) and facts[at]["start"] < end:
            labels[spot] = NUMBER[("I-" if last == at else "B-") + field_of(facts[at])]
            last = at
    labels[0] = NUMBER[f"kind:{entry['kind']}"]
    return {"ids": ids, "labels": labels}


def batches(lessons, budget, rng):
    """Groups texts of about the same length, so little is wasted on filling up the short ones."""
    order = list(range(len(lessons)))
    if rng:
        rng.shuffle(order)
    groups = []
    for start in range(0, len(order), 4096):
        chunk, group = sorted(order[start:start + 4096], key=lambda at: len(lessons[at]["ids"])), []
        for at in chunk:
            if group and len(lessons[at]["ids"]) * (len(group) + 1) > budget:
                groups.append(group)
                group = []
            group.append(at)
        groups.append(group)
    if rng:
        rng.shuffle(groups)
    return groups


def stack(rows, fill):
    longest = max(map(len, rows))
    return torch.tensor([row + [fill] * (longest - len(row)) for row in rows])


def spans(text, places, labels):
    """Puts the labelled pieces back together as facts."""
    found = []
    for (start, end), label in zip(places[1:], labels[1:]):
        if start == end or label[1:2] != "-":
            continue
        kind = label[2:]
        # A new fact starts at a B. A changed kind halfway through a fact does too, unless it's in the middle of a word.
        if label[0] == "B" or not found or found[-1][2] != kind or text[found[-1][1]:start].strip():
            found.append([start, end, kind])
        else:
            found[-1][1] = end
    trimmed = []
    for start, end, kind in found:
        words = text[start:end]
        start += len(words) - len(words.lstrip(" \n\t.,:|-"))
        trimmed.append((start, start + len(text[start:end].rstrip(" \n\t.,:|-")), kind))
    return trimmed


def read(model, tokenizer, texts, budget=24_000):
    """For each text: the label of the whole, by group, and the facts found."""
    lessons = [dict(zip(("ids", "places"), pieces(tokenizer, text))) for text in texts]
    kinds = [NUMBER[f"kind:{kind}"] for kind in KINDS]
    parts = [NUMBER[f"part:{part}"] for part in PARTS]
    answers = [None] * len(texts)
    for group in batches(lessons, budget, None):
        ids = stack([lessons[at]["ids"] for at in group], tokenizer.pad_token_id).to(model.device)
        with torch.inference_mode(), torch.autocast(model.device.type, torch.float16, enabled=model.device.type == "cuda"):
            scores = model(input_ids=ids, attention_mask=(ids != tokenizer.pad_token_id).long()).logits
        best = scores.argmax(-1).tolist()
        kind, part = scores[:, 0, kinds].argmax(-1).tolist(), scores[:, 0, parts].argmax(-1).tolist()
        for row, at in enumerate(group):
            names = [LABELS[label] for label in best[row][: len(lessons[at]["ids"])]]
            answers[at] = {"kind": KINDS[kind[row]], "part": PARTS[part[row]], "facts": spans(texts[at], lessons[at]["places"], names)}
    return answers


def score_papers(papers, answers):
    """Counts a fact as right only if its words and its kind are both exactly right."""
    right, extra, missed = collections.Counter(), collections.Counter(), collections.Counter()
    whole = 0
    for paper, answer in zip(papers, answers):
        text = paper["text"]
        # The same trimming as the answers get, so a full stop doesn't decide it.
        wanted = set()
        for fact in paper["facts"]:
            words = text[fact["start"]:fact["end"]]
            start = fact["start"] + len(words) - len(words.lstrip(" \n\t.,:|-"))
            wanted.add((start, fact["start"] + len(words.rstrip(" \n\t.,:|-")), field_of(fact)))
        got = set(answer["facts"])
        for group, counter in ((wanted & got, right), (got - wanted, extra), (wanted - got, missed)):
            counter.update(kind.split(":")[0] for _, _, kind in group)
        whole += wanted == got
    table = {}
    for field in [*sorted(right | extra | missed), "all"]:
        r, e, m = (sum(c.values()) if field == "all" else c[field] for c in (right, extra, missed))
        table[field] = {"found": round(100 * r / max(1, r + m), 1), "correct": round(100 * r / max(1, r + e), 1), "facts": r + m}
    return {"facts": table, "papers with no mistake": round(100 * whole / len(papers), 1), "right kind of paper": round(100 * sum(a["kind"] == p["kind"] for a, p in zip(answers, papers)) / len(papers), 1)}


def score_real(texts, answers):
    table = {}
    for source in sorted({text["source"] for text in texts}):
        both = [(text["part"], answer["part"]) for text, answer in zip(texts, answers) if text["source"] == source]
        common = collections.Counter(part for part, _ in both).most_common(1)[0][1]
        table[source] = {"right part": round(100 * sum(a == b for a, b in both) / len(both), 1), "always guessing the commonest": round(100 * common / len(both), 1), "texts": len(both)}
    return table


def digits(words):
    return int(re.sub(r"\D", "", words.split(".")[0]) or 0)


def score_samples(cars, reader):
    """The site's own sample cars, with every page read as the site reads it. Scans and photos hold no text, so they're left out."""
    results = {}
    for name, car in cars.items():
        facts = []
        for text, answer in zip(car["pages"], reader(car["pages"])):
            facts += [(kind, text[start:end]) for start, end, kind in answer["facts"]]
        got = {
            "vins": {words.upper().replace(" ", "") for kind, words in facts if kind == "vins"},
            "mileage": {digits(words) for kind, words in facts if kind == "mileage"},
            "titles": {kind.split(":")[1] for kind, _ in facts if kind.startswith("titles")},
            "warranty": {kind.split(":")[1] for kind, _ in facts if kind.startswith("warranty")},
            "problems": {kind.split(":")[1] for kind, _ in facts if kind.startswith("problems")},
            "claims": {kind.split(":")[1] for kind, _ in facts if kind.startswith("claims")},
            "price": {digits(words) for kind, words in facts if kind == "price"},
            "owners": {digits(words) for kind, words in facts if kind == "owners"},
        }
        want = {key: {item[1] if key == "mileage" else item for item in value} if isinstance(value, list) else {value} - {None} for key, value in car["expected"].items() if key in got}
        results[name] = {key: {"right": len(want[key] & got[key]), "missed": sorted(want[key] - got[key], key=str), "extra": sorted(got[key] - want[key], key=str)} for key in want}
        results[name]["accidents"] = {"wanted": car["expected"]["accidents"], "found": sum(kind.startswith("accidents") for kind, _ in facts)}
        results[name]["everything"] = facts
    return results


def small_copy(model, tokenizer, folder, papers):
    """Saves the model as a browser can run it, and checks that the smaller numbers didn't make it worse."""
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "onnx", "onnxruntime"], check=True)
    import onnxruntime
    from onnxruntime.quantization import quantize_dynamic

    class Scores(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.model = model

        def forward(self, input_ids, attention_mask):
            return self.model(input_ids=input_ids, attention_mask=attention_mask).logits

    model.to("cpu").float()
    (folder / "onnx").mkdir(exist_ok=True)
    full, less = folder / "onnx/model.onnx", folder / "onnx/model_quantized.onnx"
    example = torch.tensor([pieces(tokenizer, paper["text"])[0][:64] for paper in papers[:2] if len(pieces(tokenizer, paper["text"])[0]) >= 64][:1])
    changes = {0: "batch", 1: "length"}
    torch.onnx.export(Scores().eval(), (example, torch.ones_like(example)), str(full), input_names=["input_ids", "attention_mask"], output_names=["logits"],
                      dynamic_axes={"input_ids": changes, "attention_mask": changes, "logits": changes}, opset_version=17, dynamo=False)
    quantize_dynamic(str(full), str(less))
    results = {}
    for name, path in (("full", full), ("less", less)):
        session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        answers, started = [], time.time()
        for paper in papers:
            ids, places = pieces(tokenizer, paper["text"])
            scores = session.run(None, {"input_ids": [ids], "attention_mask": [[1] * len(ids)]})[0][0]
            kind = KINDS[int(scores[0, [NUMBER[f"kind:{kind}"] for kind in KINDS]].argmax())]
            answers.append({"kind": kind, "facts": spans(paper["text"], places, [LABELS[at] for at in scores.argmax(-1)])})
        results[name] = {"megabytes": round(path.stat().st_size / 1e6), "seconds a paper": round((time.time() - started) / len(papers), 3), **score_papers(papers, answers)}
        results[name]["facts"] = results[name]["facts"]["all"]
    return results


def main(size, quick):
    base, revision, speed = BASES[size]
    print("torch", torch.__version__, "transformers", transformers.__version__, torch.cuda.get_device_name(0), flush=True)
    torch.manual_seed(1)
    rng = random.Random(1)
    out = pathlib.Path("/kaggle/working")
    real_file = next(pathlib.Path("/kaggle/input").rglob("real.jsonl"))
    subprocess.run([sys.executable, "simulate.py", "3000" if quick else "72000", "/tmp/made.jsonl", "--real", str(real_file)], check=True)
    papers = collections.defaultdict(list)
    for line in open("/tmp/made.jsonl", encoding="utf-8"):
        paper = json.loads(line)
        papers[paper["pile"]].append(paper)
    # As much real text about each part as there is, up to a limit, so that no part crowds out the rest.
    real = {pile: collections.defaultdict(list) for pile in ("train", "check", "test")}
    for line in open(real_file, encoding="utf-8"):
        text = json.loads(line)
        real[text["pile"]][text["part"], text["source"]].append(text)
    most = {"train": 100, "check": 20, "test": 20} if quick else {"train": 5000, "check": 100, "test": 400}
    real = {pile: [text for key in sorted(groups) for text in rng.sample(groups[key], min(len(groups[key]), most[pile]))] for pile, groups in real.items()}
    for pile in ("train", "check", "test"):
        print(pile, len(papers[pile]), "papers,", len(real[pile]), "real texts", flush=True)

    tokenizer = AutoTokenizer.from_pretrained(base, revision=revision)
    config = AutoConfig.from_pretrained(base, revision=revision, num_labels=len(LABELS), id2label=dict(enumerate(LABELS)), label2id=NUMBER)
    config.reference_compile = False
    model = AutoModelForTokenClassification.from_pretrained(base, revision=revision, config=config, attn_implementation="sdpa").to("cuda")
    print(f"{sum(p.numel() for p in model.parameters()):,} numbers to learn, {len(LABELS)} labels", flush=True)

    lessons = [lesson(tokenizer, entry) for entry in [*papers["train"], *real["train"]]]
    rounds = 1 if quick else 3
    groups = [group for _ in range(rounds) for group in batches(lessons, 12_000, rng)]
    plain = [p for name, p in model.named_parameters() if p.ndim < 2]
    learner = torch.optim.AdamW([{"params": [p for p in model.parameters() if p.ndim >= 2], "weight_decay": 0.01}, {"params": plain, "weight_decay": 0}], lr=speed)
    pace = transformers.get_linear_schedule_with_warmup(learner, len(groups) // 20, len(groups))
    scaler = torch.amp.GradScaler("cuda")
    miss = torch.nn.CrossEntropyLoss()
    results = {"base": base, "revision": revision, "papers": {k: len(v) for k, v in papers.items()}, "real texts": {k: len(v) for k, v in real.items()}, "rounds": rounds}

    def look(pile, count=None):
        chosen = papers[pile][:count]
        texts = real[pile]
        return {"papers": score_papers(chosen, read(model, tokenizer, [p["text"] for p in chosen])), "real text": score_real(texts, read(model, tokenizer, [t["text"] for t in texts]))}

    started, total = time.time(), 0.0
    for step, group in enumerate(groups, 1):
        model.train()
        ids = stack([lessons[at]["ids"] for at in group], tokenizer.pad_token_id).cuda()
        labels = stack([lessons[at]["labels"] for at in group], -100).cuda()
        with torch.autocast("cuda", torch.float16):
            scores = model(input_ids=ids, attention_mask=(ids != tokenizer.pad_token_id).long()).logits.float()
            # The label for the whole text counts as much as all of the words together.
            loss = miss(scores[:, 0], labels[:, 0])
            if (labels[:, 1:] != -100).any():
                loss = loss + miss(scores[:, 1:].reshape(-1, len(LABELS)), labels[:, 1:].reshape(-1))
        scaler.scale(loss).backward()
        scaler.unscale_(learner)
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        scaler.step(learner)
        scaler.update()
        learner.zero_grad(set_to_none=True)
        pace.step()
        total += loss.item()
        if step % 200 == 0 or step == len(groups):
            print(f"step {step} of {len(groups)}, loss {total / (step % 200 or 200):.4f}, {time.time() - started:.0f} s", flush=True)
            total = 0.0
        if step % (len(groups) // rounds) == 0 and step < len(groups):
            model.eval()
            seen = look("check", 1500)
            print("check:", seen["papers"]["facts"]["all"], seen["papers"]["papers with no mistake"], seen["real text"], flush=True)
    model.eval()
    results["minutes"] = round((time.time() - started) / 60, 1)
    folder = out / f"model-{size}"
    model.save_pretrained(folder)
    tokenizer.save_pretrained(folder)

    results["check"], results["test"] = look("check"), look("test")
    for photo in (True, False):
        chosen = [p for p in papers["test"] if p["photo"] == photo]
        results["test"]["photos" if photo else "clean pages"] = score_papers(chosen, read(model, tokenizer, [p["text"] for p in chosen]))["facts"]["all"]
    cars = json.loads(pathlib.Path("samples.json").read_text(encoding="utf-8"))
    results["samples"] = score_samples(cars, lambda pages: read(model, tokenizer, pages))
    save = lambda: (out / f"results-{size}.json").write_text(json.dumps(results, indent=1), encoding="utf-8")
    save()
    results["in a browser"] = small_copy(model, tokenizer, folder, papers["test"][:300])
    save()
    print(json.dumps({key: value for key, value in results.items() if key != "samples"}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], "quick" in sys.argv)
