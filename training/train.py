"""Teaches a model to mark the facts in a seller's papers, then tests it on papers it has never seen.

    python train.py small      # 32 million numbers, small enough for a phone to download
    python train.py bigger     # 150 million
    python train.py taught     # the small one again, which also learns to answer as the bigger one does
    python train.py final      # the same, with the check papers' wordings too
    python train.py site       # the same, with every wording there is, the final test's too: this is the one for the site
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
BASES["taught"] = BASES["final"] = BASES["site"] = BASES["small"]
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
LONGEST = 1024  # About a page. Longer papers are read in parts.
GROUPS = ["nothing", *dict.fromkeys(field.split(":")[0] for field in FIELDS)]
IN_GROUP = [[at for at, label in enumerate(LABELS) if (label[2:].split(":")[0] if label[1:2] == "-" else label) == group] for group in GROUPS]
FLOORS = [0, 0.5, 0.6, 0.7, 0.8, 0.9]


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


def split(tokenizer, text, start=0):
    """Where each part of a long text starts and ends. parts() in src/files/pieces.ts does the same on the site."""
    if len(tokenizer(text, truncation=False)["input_ids"]) <= LONGEST:
        return [(start, start + len(text))]
    middle = len(text) // 2
    cut = next((at for at in (text.rfind("\n", 0, middle + 1), text.find("\n", middle), text.rfind(" ", 0, middle + 1)) if 0 < at < len(text) - 1), middle - 1) + 1
    return split(tokenizer, text[:cut], start) + split(tokenizer, text[cut:], start + cut)


def in_parts(tokenizer, paper):
    """A paper as the model will read it: whole, or as several shorter ones."""
    places = split(tokenizer, paper["text"])
    if len(places) == 1:
        return [paper]
    return [{**paper, "text": paper["text"][start:end], "facts": [{**fact, "start": fact["start"] - start, "end": fact["end"] - start} for fact in paper["facts"] if fact["start"] >= start and fact["end"] <= end]} for start, end in places]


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


def spans(text, places, chances):
    """Puts the pieces back together as facts, with how sure the model is of each. Every piece has a chance for every label.

    The pieces of a fact first agree on what it is, such as an accident, and then decide together which kind. If each
    piece chose for itself, one accident could end up as five.
    """
    groups = torch.stack([chances[:, members].sum(-1) for members in IN_GROUP], -1)
    sure, best = groups.max(-1)
    begins = torch.tensor([label.startswith("B-") for label in LABELS])
    starting = torch.stack([chances[:, [at for at in members if begins[at]]].sum(-1) for members in IN_GROUP], -1)
    sure, best, starting = sure.tolist(), best.tolist(), starting.tolist()
    found = []
    for spot, (start, end) in enumerate(places):
        group = best[spot]
        if spot == 0 or start == end or group == 0:
            continue
        if not found or found[-1][2] != group or starting[spot][group] > sure[spot] / 2 or text[found[-1][1]:start].strip():
            found.append([start, end, group, [spot]])
        else:
            found[-1][1] = end
            found[-1][3].append(spot)
    facts = []
    for start, end, group, spots in found:
        kinds = collections.Counter()
        for label, chance in zip(IN_GROUP[group], chances[spots][:, IN_GROUP[group]].sum(0).tolist()):
            kinds[LABELS[label][2:]] += chance
        start, end = trim(text, start, end)
        if start < end:
            facts.append((start, end, kinds.most_common(1)[0][0], sum(sure[spot] for spot in spots) / len(spots)))
    return facts


def trim(text, start, end):
    """Without the spaces and full stops around the words, so that those don't decide whether an answer is right."""
    while start < end and text[start] in " \n\t.,:;|-":
        start += 1
    while end > start and text[end - 1] in " \n\t.,:;|-":
        end -= 1
    return start, end


def trained(name):
    """A model that an earlier run saved, with its way of cutting up words."""
    folder = next(pathlib.Path("/kaggle/input").rglob(f"model-{name}"))
    config = AutoConfig.from_pretrained(folder)
    config.reference_compile = False
    return AutoModelForTokenClassification.from_pretrained(folder, config=config, attn_implementation="sdpa").to("cuda").eval(), AutoTokenizer.from_pretrained(folder)


def read(model, tokenizer, texts, budget=24_000):
    """For each text: the label of the whole, by group, and the facts found."""
    places = [(at, start, end) for at, text in enumerate(texts) for start, end in split(tokenizer, text)]
    lessons = [dict(zip(("ids", "places"), pieces(tokenizer, texts[at][start:end]))) for at, start, end in places]
    kinds = [NUMBER[f"kind:{kind}"] for kind in KINDS]
    parts = [NUMBER[f"part:{part}"] for part in PARTS]
    found = [None] * len(places)
    for group in batches(lessons, budget, None):
        ids = stack([lessons[at]["ids"] for at in group], tokenizer.pad_token_id).to(model.device)
        with torch.inference_mode(), torch.autocast(model.device.type, torch.float16, enabled=model.device.type == "cuda"):
            scores = model(input_ids=ids, attention_mask=(ids != tokenizer.pad_token_id).long()).logits
        chances = scores.float().softmax(-1).cpu()
        kind, part = scores[:, 0, kinds].argmax(-1).tolist(), scores[:, 0, parts].argmax(-1).tolist()
        for row, at in enumerate(group):
            text, start, end = places[at]
            facts = spans(texts[text][start:end], lessons[at]["places"], chances[row][: len(lessons[at]["ids"])])
            found[at] = {"kind": KINDS[kind[row]], "part": PARTS[part[row]], "facts": [(a + start, b + start, label, sure) for a, b, label, sure in facts]}
    answers = [None] * len(texts)
    for (text, _, _), answer in zip(places, found):
        # The first part says what kind of paper it is.
        answers[text] = answer if answers[text] is None else {**answers[text], "facts": answers[text]["facts"] + answer["facts"]}
    return answers


def score_papers(papers, answers, floor=0.0):
    """How many facts were found, and how many of the found ones are correct.

    "exactly" needs the same words and kind. "roughly" also allows a fact cut a little short or long, which still puts
    the right thing in front of a person.
    """
    counts = collections.defaultdict(collections.Counter)
    whole = 0
    for paper, answer in zip(papers, answers):
        wanted = {(*trim(paper["text"], fact["start"], fact["end"]), field_of(fact)) for fact in paper["facts"]}
        got = {(start, end, kind) for start, end, kind, sure in answer["facts"] if sure >= floor}
        whole += wanted == got
        touches = lambda one, others: any(one[2] == other[2] and one[0] < other[1] and other[0] < one[1] for other in others)
        for fact in wanted:
            for field in (fact[2].split(":")[0], "all"):
                counts[field].update({"facts": 1, "found": fact in got, "found roughly": touches(fact, got)})
        for fact in got:
            for field in (fact[2].split(":")[0], "all"):
                counts[field].update({"answers": 1, "correct": fact in wanted, "correct roughly": touches(fact, wanted)})
    share = lambda part, of: round(100 * part / of, 1) if of else None
    table = {field: {"found": share(c["found"], c["facts"]), "correct": share(c["correct"], c["answers"]), "found roughly": share(c["found roughly"], c["facts"]), "correct roughly": share(c["correct roughly"], c["answers"]), "facts": c["facts"]} for field, c in sorted(counts.items())}
    return {"facts": table, "papers with no mistake": share(whole, len(papers)), "right kind of paper": share(sum(a["kind"] == p["kind"] for a, p in zip(answers, papers)), len(papers))}


def far_from(scores, better, labels, mask):
    """How far the answers are from the better model's. How sure it was of every other label is worth learning too.

    Where it's known to be wrong, it teaches nothing.
    """
    soft = 2.0  # Evens out its answers a little, so that its second and third choices count as well.
    apart = torch.nn.functional.kl_div((scores / soft).log_softmax(-1), (better / soft).softmax(-1), reduction="none").sum(-1) * soft**2
    trusted = mask & ((labels == -100) | (better.argmax(-1) == labels))
    return apart[:, 0].mean() + apart[:, 1:][trusted[:, 1:]].mean()


def best_floor(papers, answers):
    """How sure the model has to be before a fact counts, chosen on the check pile and never on the test."""
    def balance(floor):
        row = score_papers(papers, answers, floor)["facts"]["all"]
        found, correct = row["found"] or 0, row["correct"] or 0
        return 2 * found * correct / max(1, found + correct)
    return max(FLOORS, key=balance)


def score_real(texts, answers):
    table = {}
    for source in sorted({text["source"] for text in texts}):
        both = [(text["part"], answer["part"]) for text, answer in zip(texts, answers) if text["source"] == source]
        common = collections.Counter(part for part, _ in both).most_common(1)[0][1]
        table[source] = {"right part": round(100 * sum(a == b for a, b in both) / len(both), 1), "always guessing the commonest": round(100 * common / len(both), 1), "texts": len(both)}
    return table


def digits(words):
    return int(re.sub(r"\D", "", words.split(".")[0]) or 0)


def score_samples(cars, reader, floor):
    """The site's own sample cars, with every page read as the site reads it. Scans and photos hold no text, so they're left out."""
    results = {}
    for name, car in cars.items():
        facts = []
        for text, answer in zip(car["pages"], reader(car["pages"])):
            facts += [(kind, text[start:end]) for start, end, kind, sure in answer["facts"] if sure >= floor]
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


def small_copy(model, tokenizer, folder, papers, floor):
    """Saves the model as a browser can run it, and checks that storing it in less space didn't make it worse.

    The usual way of shrinking (quantize_dynamic on everything) halved the number of papers read without a mistake.
    Storing the numbers in blocks of 32, each with its own scale, lost nothing.
    """
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "onnx", "onnxruntime", "onnx-ir"], check=True)
    import logging

    import onnx
    import onnxruntime
    from onnxruntime.quantization import quantize_dynamic
    from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer

    logging.disable(logging.INFO)

    class Scores(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.model = model

        def forward(self, input_ids, attention_mask):
            return self.model(input_ids=input_ids, attention_mask=attention_mask).logits

    model.to("cpu").float()
    (folder / "onnx").mkdir(exist_ok=True)
    full, table, less = (folder / f"onnx/{name}.onnx" for name in ("model", "table", "model_quantized"))
    example = torch.tensor([next(ids[:64] for ids in (pieces(tokenizer, paper["text"])[0] for paper in papers) if len(ids) >= 64)])
    changes = {0: "batch", 1: "length"}
    torch.onnx.export(Scores().eval(), (example, torch.ones_like(example)), str(full), input_names=["input_ids", "attention_mask"], output_names=["logits"],
                      dynamic_axes={"input_ids": changes, "attention_mask": changes, "logits": changes}, opset_version=17, dynamo=False)
    quantize_dynamic(str(full), str(table), op_types_to_quantize=["Gather"], per_channel=True)
    shrink = MatMulNBitsQuantizer(onnx.load(str(table)), bits=8, block_size=32, is_symmetric=True, accuracy_level=4)
    shrink.process()
    shrink.model.save_model_to_file(str(less))
    table.unlink()
    results = {}
    for name, path in (("full", full), ("less", less)):
        session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        answers, started = [], time.time()
        for paper in papers:
            ids, places = pieces(tokenizer, paper["text"])
            scores = torch.tensor(session.run(None, {"input_ids": [ids], "attention_mask": [[1] * len(ids)]})[0][0])
            kind = KINDS[int(scores[0, [NUMBER[f"kind:{kind}"] for kind in KINDS]].argmax())]
            answers.append({"kind": kind, "facts": spans(paper["text"], places, scores.softmax(-1))})
        results[name] = {"megabytes": round(path.stat().st_size / 1e6), "seconds a paper": round((time.time() - started) / len(papers), 3), **score_papers(papers, answers, floor)}
        results[name]["facts"] = results[name]["facts"]["all"]
    return results


def main(size, quick):
    base, revision, speed = BASES[size]
    print("torch", torch.__version__, "transformers", transformers.__version__, torch.cuda.get_device_name(0), flush=True)
    torch.manual_seed(1)
    rng = random.Random(1)
    out = pathlib.Path("/kaggle/working")
    real_file = next(pathlib.Path("/kaggle/input").rglob("real.jsonl"))
    taught, final, site = size in ("taught", "final", "site"), size in ("final", "site"), size == "site"
    subprocess.run([sys.executable, "simulate.py", "3000" if quick else "240000" if taught else "120000", "/tmp/made.jsonl", "--real", str(real_file), *(["--whole"] if site else ["--all"] if final else [])], check=True)
    papers = collections.defaultdict(list)
    for line in open("/tmp/made.jsonl", encoding="utf-8"):
        paper = json.loads(line)
        papers[paper["pile"]].append(paper)
    if site:  # Papers like the final test's, but never the same ones. What owners wrote in 2026 stays out, so that can still be tested.
        subprocess.run([sys.executable, "first.py", "1200" if quick else "168000", "/tmp/first.jsonl", "--seed", "2"], check=True)
        papers["train"] += [paper for paper in map(json.loads, open("/tmp/first.jsonl", encoding="utf-8")) if paper["pile"] == "test"]
    # The test papers come from the first version of simulate.py, whose layouts and wordings the new one never uses.
    papers["test"] = [json.loads(line) for line in open(next(pathlib.Path("/kaggle/input").rglob("test.jsonl")), encoding="utf-8")][: 300 if quick else None]
    del papers["check"][10_000:]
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
    config = AutoConfig.from_pretrained(base, revision=revision, classifier_dropout=0.1, num_labels=len(LABELS), id2label=dict(enumerate(LABELS)), label2id=NUMBER)
    config.reference_compile = False
    model = AutoModelForTokenClassification.from_pretrained(base, revision=revision, config=config, attn_implementation="sdpa").to("cuda")
    if taught:
        teacher, _ = trained("bigger")
    print(f"{sum(p.numel() for p in model.parameters()):,} numbers to learn, {len(LABELS)} labels", flush=True)

    lessons = [lesson(tokenizer, entry) for entry in [*(part for paper in papers["train"] for part in in_parts(tokenizer, paper)), *real["train"]]]
    rounds = 1 if quick else 4 if taught else 3
    groups = [group for _ in range(rounds) for group in batches(lessons, 12_000, rng)]
    plain = [p for name, p in model.named_parameters() if p.ndim < 2]
    learner = torch.optim.AdamW([{"params": [p for p in model.parameters() if p.ndim >= 2], "weight_decay": 0.01}, {"params": plain, "weight_decay": 0}], lr=speed)
    pace = transformers.get_linear_schedule_with_warmup(learner, len(groups) // 20, len(groups))
    scaler = torch.amp.GradScaler("cuda")
    miss = torch.nn.CrossEntropyLoss()
    results = {"base": base, "revision": revision, "papers": {k: len(v) for k, v in papers.items()}, "real texts": {k: len(v) for k, v in real.items()}, "rounds": rounds}

    def look(pile, count=None, floor=0.0):
        chosen, texts = papers[pile][:count], real[pile]
        answers = read(model, tokenizer, [p["text"] for p in chosen])
        return {"papers": score_papers(chosen, answers, floor), "real text": score_real(texts, read(model, tokenizer, [t["text"] for t in texts]))}, chosen, answers

    started, total = time.time(), 0.0
    for step, group in enumerate(groups, 1):
        model.train()
        ids = stack([lessons[at]["ids"] for at in group], tokenizer.pad_token_id).cuda()
        labels = stack([lessons[at]["labels"] for at in group], -100).cuda()
        mask = ids != tokenizer.pad_token_id
        # Hides some of the words, so that it learns to use the rest of the page too and not just phrases it knows.
        hidden = (torch.rand(ids.shape, device="cuda") < rng.choice([0, 0.05, 0.15])) & mask
        hidden[:, 0] = False
        if taught:
            with torch.inference_mode(), torch.autocast("cuda", torch.float16):  # The teacher sees the whole page.
                better = teacher(input_ids=ids, attention_mask=mask.long()).logits.float()
        ids = ids.masked_fill(hidden, tokenizer.mask_token_id)
        with torch.autocast("cuda", torch.float16):
            scores = model(input_ids=ids, attention_mask=mask.long()).logits.float()
            # The label for the whole text counts as much as all of the words together.
            loss = miss(scores[:, 0], labels[:, 0])
            if (labels[:, 1:] != -100).any():
                loss = loss + miss(scores[:, 1:].reshape(-1, len(LABELS)), labels[:, 1:].reshape(-1))
            if taught:
                loss = loss + far_from(scores, better.clone(), labels, mask)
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
            seen = look("check", 1500)[0]
            print("check:", seen["papers"]["facts"]["all"], seen["papers"]["papers with no mistake"], seen["real text"], flush=True)
    model.eval()
    results["minutes"] = round((time.time() - started) / 60, 1)
    folder = out / f"model-{size}"
    model.save_pretrained(folder)
    tokenizer.save_pretrained(folder)

    _, chosen, answers = look("check")
    # These two have met the check papers' wordings, so they can't choose anything for them. All the others chose 0.9.
    floor = results["floor"] = 0.9 if final else best_floor(chosen, answers)
    results["check"], results["test"] = look("check", floor=floor)[0], look("test", floor=floor)[0]
    for photo in (True, False):
        chosen = [p for p in papers["test"] if p["photo"] == photo]
        results["test"]["photos" if photo else "clean pages"] = score_papers(chosen, read(model, tokenizer, [p["text"] for p in chosen]), floor)["facts"]["all"]
    cars = json.loads(pathlib.Path("samples.json").read_text(encoding="utf-8"))
    results["samples"] = score_samples(cars, lambda pages: read(model, tokenizer, pages), floor)
    save = lambda: (out / f"results-{size}.json").write_text(json.dumps(results, indent=1), encoding="utf-8")
    save()
    results["in a browser"] = small_copy(model, tokenizer, folder, [p for p in papers["test"][:320] if len(split(tokenizer, p["text"])) == 1], floor)
    save()
    print(json.dumps({key: value for key, value in results.items() if key != "samples"}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], "quick" in sys.argv)
