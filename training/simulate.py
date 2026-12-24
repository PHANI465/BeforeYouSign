"""Makes used-car documents with the answers marked, for teaching a model to read the real thing.

    python training/simulate.py <how many> <output.jsonl> [--seed 1]

Each document is about one made-up car whose history is decided first, so the papers agree with each other the way real
ones do. Every fact is marked by where its words start and end. The documents also hold what a careless reader trips on:
unticked boxes, "no accidents reported", a paid-off loan, tires rated for 60,000 miles, and phone numbers.

Some layouts are only ever used in the "test" pile. A model that does well there has learned to read, not to remember.
The people, shops and VINs are made up.
"""

import argparse
import datetime
import json
import random

CARS = {
    "Honda": ["Accord", "Civic", "CR-V", "Odyssey", "Pilot", "Fit"], "Toyota": ["Camry", "Corolla", "RAV4", "Prius", "Tacoma", "Sienna"],
    "Ford": ["F-150", "Focus", "Escape", "Fusion", "Explorer", "Mustang"], "Chevrolet": ["Silverado 1500", "Malibu", "Equinox", "Cruze", "Tahoe"],
    "Nissan": ["Altima", "Rogue", "Sentra", "Frontier"], "Hyundai": ["Elantra", "Sonata", "Tucson"], "Kia": ["Soul", "Optima", "Sorento"],
    "Jeep": ["Wrangler", "Grand Cherokee", "Cherokee"], "Subaru": ["Outback", "Forester", "Impreza"], "BMW": ["328i", "X5"],
    "Volkswagen": ["Jetta", "Passat", "Tiguan"], "Mazda": ["Mazda3", "CX-5"], "Dodge": ["Grand Caravan", "Charger"], "Tesla": ["Model 3"],
}
STATES = ["Texas", "Ohio", "Florida", "Georgia", "Oregon", "Arizona", "Nevada", "Michigan", "Virginia", "New Jersey", "Illinois", "Colorado"]
SHOPS = ["Lakeside Auto Care", "Hilltop Motors", "Main Street Garage", "Northgate Tire & Service", "Riverside Automotive", "Quick Lane Service", "Two Brothers Auto Repair"]
# For each part: things that get replaced, then what goes wrong with them.
PARTS = {
    "brakes": (["front brake pads", "rear brake pads", "brake rotors", "brake caliper", "brake lines", "master cylinder"], ["worn to 2 mm", "rusted through", "leaking fluid", "grinding", "below the legal limit"]),
    "engine": (["spark plugs", "timing belt", "water pump", "head gasket", "valve cover gasket", "ignition coil", "radiator", "engine mounts"], ["leaking oil", "leaking coolant", "cracked", "overdue for replacement", "misfiring"]),
    "transmission": (["transmission fluid", "clutch", "torque converter", "CV axle", "shift solenoid", "transfer case"], ["slipping", "leaking", "boot torn", "shifting hard", "fluid dark and burnt"]),
    "electrical": (["battery", "alternator", "starter", "window motor", "blower motor", "wiring harness"], ["weak, fails load test", "not charging", "works on and off", "wires chewed", "dead"]),
    "steering": (["power steering pump", "steering rack", "outer tie rod ends", "steering column", "power steering hose"], ["leaking", "loose", "excess play", "whining when turned"]),
    "suspension": (["front struts", "rear shocks", "control arm bushings", "ball joints", "sway bar links"], ["leaking", "cracked", "worn, clunks over bumps", "excess play"]),
    "airbags": (["airbag module", "clock spring", "passenger airbag sensor"], ["warning light on", "fault code stored", "missing"]),
    "fuel": (["fuel pump", "fuel injectors", "fuel filter", "purge valve", "gas tank strap"], ["leaking", "clogged", "rusted", "fuel smell at rear"]),
    "body": (["front bumper cover", "driver door handle", "hood latch", "right front fender", "rocker panels"], ["rusted through", "cracked", "poorly repainted", "does not latch"]),
    "lights": (["left headlight", "tail light assembly", "turn signal bulb", "fog light"], ["out", "cracked, water inside", "flickers"]),
    "tires": (["all four tires", "two front tires", "tire pressure sensor", "rear tires"], ["2/32 tread left", "worn on the inside edge", "sidewall bulge", "dry rotted"]),
}
MONTHS = "January February March April May June July August September October November December".split()


class Page:
    """Text that remembers which of its words are facts."""

    def __init__(self):
        self.text, self.facts = "", []

    def __call__(self, *pieces, end="\n"):
        for piece in pieces:
            if isinstance(piece, tuple):
                words, field, value = piece
                self.facts.append({"field": field, "value": value, "start": len(self.text), "end": len(self.text) + len(words)})
                self.text += words
            else:
                self.text += piece
        self.text += end


def vin(rng):
    letters = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"
    worth = dict(zip("ABCDEFGHJKLMNPRSTUVWXYZ", [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9])) | {str(n): n for n in range(10)}
    code = [rng.choice("12345JKW"), *rng.choices(letters, k=7), "0", rng.choice("ABCDEFGHJKLMNPRSTVWXY123456789"), rng.choice(letters), *rng.choices("0123456789", k=6)]
    left = sum(worth[c] * w for c, w in zip(code, [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2])) % 11
    code[8] = "X" if left == 10 else str(left)
    return "".join(code)


def day(rng, date, style):
    return [f"{date:%m/%d/%Y}", f"{MONTHS[date.month - 1]} {date.day}, {date.year}", f"{date:%Y-%m-%d}", f"{date.day} {MONTHS[date.month - 1][:3]} {date.year}", f"{date.month}/{date.day}/{date:%y}"][style]


def distance(rng, miles, style):
    return [f"{miles:,} mi", f"{miles:,} miles", f"{miles} mi", f"{miles:,}"][style]


def history(rng):
    """One car's life, decided before any paper is written about it."""
    make = rng.choice(list(CARS))
    built = rng.randint(2003, 2023)
    date, miles, events = datetime.date(built, rng.randint(1, 12), rng.randint(1, 28)), rng.randint(4, 40), []
    today = datetime.date(2026, 12, 1)
    a_year = rng.randint(6_000, 17_000)
    while True:
        gap = rng.randint(60, 500)
        date += datetime.timedelta(days=gap)
        if date >= today or len(events) > 14:
            break
        miles += max(50, int(gap / 365 * a_year * rng.uniform(0.6, 1.4)))
        kind = rng.choices(["service", "inspection", "sale", "accident", "title"], [6, 3, 1.2, 0.9, 0.5])[0]
        events.append({"kind": kind, "date": date, "miles": miles, "state": rng.choice(STATES), "shop": rng.choice(SHOPS), "part": rng.choice(list(PARTS))})
    if len(events) > 3 and rng.random() < 0.12:  # Somebody rolled the miles back.
        for event in events[rng.randint(2, len(events) - 1):]:
            event["miles"] = max(1_000, event["miles"] - rng.randint(20_000, 60_000))
    return {"make": make, "model": rng.choice(CARS[make]), "year": built, "vin": vin(rng), "events": events, "miles": events[-1]["miles"] if events else miles,
            "owners": 1 + sum(e["kind"] == "sale" for e in events), "price": rng.randint(20, 380) * 100 - rng.choice([0, 1, 5, 50]), "dates": rng.randrange(5), "far": rng.randrange(4)}


CRASHES = {
    "minor": ["Minor damage reported to rear bumper", "Light scratches to left side, no airbags deployed", "Minor front damage. Vehicle driven from scene"],
    "moderate": ["Moderate damage to right front", "Rear-end collision, moderate damage", "Damage to left side doors. Towed"],
    "severe": ["Severe front damage. Airbags deployed", "Rollover reported, airbags deployed", "Total loss declared by insurance company"],
    "not said": ["Accident reported", "Damage reported, details not given", "Vehicle involved in a collision"],
}
BRANDS = {"salvage": ["SALVAGE title issued", "Salvage certificate"], "rebuilt": ["REBUILT title issued", "Title branded: Rebuilt"], "flood": ["Flood damage title", "Title branded: Water damage"],
          "lemon": ["Manufacturer buyback, lemon law title"], "junk": ["Junk certificate issued"], "lien": ["Lien reported. Lienholder: First County Bank", "Loan reported, no release on file"], "clean": ["Clean title issued", "Title issued, no brands"]}


def repair_words(rng, part):
    thing = rng.choice(PARTS[part][0])
    return rng.choice([f"Replaced {thing}", f"{thing.capitalize()} replaced", f"Installed new {thing}", f"R&R {thing}", f"{thing.capitalize()} - remove and replace"])


def problem_words(rng, part):
    thing, wrong = rng.choice(PARTS[part][0]), rng.choice(PARTS[part][1])
    urgent = rng.random() < 0.3
    words = rng.choice([f"{thing.capitalize()} {wrong}", f"{thing.capitalize()}: {wrong}", f"Found {thing} {wrong}"])
    return words + (rng.choice([". Do not drive until repaired", " - UNSAFE, repair now", ". Needs immediate attention"]) if urgent else rng.choice(["", ". Recommend replacing", ". Repair soon", ""])), urgent


def report(rng, car, layout):
    page = Page()
    when, far = (lambda e: day(rng, e["date"], car["dates"])), (lambda e: distance(rng, e["miles"], car["far"] if car["far"] != 3 else 0))
    page(rng.choice(["VEHICLE HISTORY REPORT", "Vehicle History", "AutoRecord Vehicle Report"]))
    page(f"{car['year']} {car['make']} {car['model']}")
    page((f"{rng.choice(['VIN: ', 'VIN ', 'Vehicle Identification Number: '])}{car['vin']}", "vins", car["vin"]))
    owned = rng.choice([f"Owners on record: {car['owners']}", f"{car['owners']} previous owner{'s' * (car['owners'] > 1)}", f"Number of owners: {car['owners']}"])
    page((owned, "owners", car["owners"]))
    if not any(e["kind"] == "accident" for e in car["events"]):
        page(rng.choice(["No accidents reported", "Accident check: no records found", "Total loss: none reported"]))
    page()
    if layout == 1:
        page("Date        Odometer      Source      Comments")
    for event in car["events"]:
        miles = far(event)
        lead = {0: f"{when(event)}  {miles}  ", 1: f"{when(event)} | {miles} | {event['state']} | ", 2: f"On {when(event)}, at {miles}: ", 3: f"{miles}\n{when(event)}\n{event['shop']}, {event['state']}\n"}[layout]
        start = len(page.text)
        page(lead, end="")
        page.facts.append({"field": "mileage", "value": {"date": event["date"].isoformat(), "reading": event["miles"]}, "start": start, "end": start + len(lead.rstrip(" |:\n"))})
        if event["kind"] == "service":
            page((repair_words(rng, event["part"]), "repairs", {"part": event["part"], "date": event["date"].isoformat()}) if rng.random() < 0.7 else rng.choice(["Vehicle serviced", "Maintenance inspection completed", "Tire warranty: 60,000 miles"]))
        elif event["kind"] == "inspection":
            page(rng.choice(["Passed emissions inspection", "State inspection, passed", "Registration renewed"]))
        elif event["kind"] == "sale":
            page(rng.choice(["Vehicle sold", "Listed for sale", "New owner reported"]))
        elif event["kind"] == "accident":
            hurt = rng.choice(list(CRASHES))
            page((rng.choice(CRASHES[hurt]), "accidents", {"severity": hurt, "date": event["date"].isoformat()}))
        else:
            brand = rng.choice(list(BRANDS))
            page((f"{event['state']} {rng.choice(BRANDS[brand])}" if rng.random() < 0.5 else rng.choice(BRANDS[brand]), "titles", {"kind": brand, "date": event["date"].isoformat()}))
        if event["kind"] == "sale" and rng.random() < 0.3:
            page("Loan paid off, lien released")
    page()
    page(rng.choice(["This report is based only on information supplied to us.", "Not every accident is reported. Have a mechanic inspect the vehicle.", "Questions? Call 1-800-555-0142"]))
    return page


def invoice(rng, car, layout):
    page = Page()
    events = [e for e in car["events"] if e["kind"] == "service"][-3:] or car["events"][-1:]
    for event in events:
        when = day(rng, event["date"], car["dates"])
        page(event["shop"])
        page(f"{rng.randint(100, 9999)} {rng.choice(['Main St', 'Oak Ave', 'Route 9'])}   Phone (555) 555-01{rng.randint(10, 99)}")
        page(f"{rng.choice(['Invoice', 'Repair order', 'RO #'])} {rng.randint(10_000, 99_999)}")
        miles = distance(rng, event["miles"], car["far"])
        value = {"date": event["date"].isoformat(), "reading": event["miles"]}
        page((f"Date: {when}   {rng.choice(['Mileage', 'Odometer', 'Miles in'])}: {miles}", "mileage", value))
        page(f"{car['year']} {car['make']} {car['model']}   ", (f"VIN {car['vin']}", "vins", car["vin"]))
        total = 0
        for part in rng.sample(list(PARTS), rng.randint(1, 4)):
            cost = rng.randint(40, 1400)
            total += cost
            words = repair_words(rng, part)
            fact = (words, "repairs", {"part": part, "date": event["date"].isoformat()})
            page(*{0: (fact, f"   ${cost}.00"), 1: ("1  ", fact, f"  parts {cost * 0.6:.2f}  labor {cost * 0.4:.2f}"), 2: ("- ", fact), 3: (f"Line {rng.randint(1, 9)}: customer states noise. Tech: ", fact, ".")}[layout])
        if rng.random() < 0.5:
            page((rng.choice(["Oil and filter change", "Changed engine oil and filter", "LOF service"]), "repairs", {"part": "oil change", "date": event["date"].isoformat()}))
        if rng.random() < 0.4:
            part = rng.choice(list(PARTS))
            words, urgent = problem_words(rng, part)
            page(rng.choice(["Customer declined: ", "Recommended, not done: ", "Tech notes: "]), (words, "problems", {"part": part, "urgent": urgent}))
        page(f"Total ${total}.00")
        page(rng.choice([f"Next oil change due at {event['miles'] + 5000:,} miles", "Parts and labor guaranteed 12 months or 12,000 miles", "Thank you for your business"]))
        page()
    return page


def inspection(rng, car, layout):
    page = Page()
    last = car["events"][-1]
    date = last["date"] + datetime.timedelta(days=rng.randint(1, 25))
    page(rng.choice(["PRE-PURCHASE INSPECTION", "Vehicle Inspection Report", "Multi-point inspection"]))
    page(rng.choice(SHOPS))
    page(f"{car['year']} {car['make']} {car['model']}")
    page((f"VIN: {car['vin']}", "vins", car["vin"]))
    page((f"{day(rng, date, car['dates'])}   Odometer {distance(rng, car['miles'] + 20, car['far'])}", "mileage", {"date": date.isoformat(), "reading": car["miles"] + 20}))
    page()
    bad = set(rng.sample(list(PARTS), rng.randint(0, 5)))
    for part in rng.sample(list(PARTS), len(PARTS)):
        if part in bad:
            words, urgent = problem_words(rng, part)
            fact = (words, "problems", {"part": part, "urgent": urgent})
            page(*{0: (f"{part.capitalize()}   FAIL   ", fact), 1: ("[X] ", fact), 2: (fact, "."), 3: (f"{part.upper()}\n  Result: needs work\n  Notes: ", fact)}[layout])
        elif rng.random() < 0.8:
            page({0: f"{part.capitalize()}   PASS", 1: f"[ ] {rng.choice(PARTS[part][0]).capitalize()} needs attention", 2: f"{rng.choice(PARTS[part][0]).capitalize()} checked, no problems found.", 3: f"{part.upper()}\n  Result: good"}[layout])
    page(rng.choice(["Inspector: J. Ortiz", "This inspection is not a warranty.", "Road tested 6 miles"]))
    return page


def listing(rng, car, layout):
    page = Page()
    claimed = car["miles"] if rng.random() < 0.8 else max(9_000, car["miles"] - rng.randint(15_000, 50_000))
    price = (rng.choice([f"${car['price']:,}", f"${car['price']}", f"asking ${car['price']:,}", f"${car['price']:,} obo"]), "price", car["price"])
    miles = (rng.choice([f"{claimed // 1000}k miles", f"{claimed:,} miles", f"only {claimed // 1000}k original miles"]), "claims", {"about": "mileage"})
    says = [("accidents", ["never been in an accident", "no accidents", "one small fender bender, fixed"]), ("title", ["clean title in hand", "title is clean", "rebuilt title, drives great"]), ("owners", ["one owner", "second owner", "I'm the original owner"]),
            ("service", ["all service records", "oil changed every 5,000 miles", "dealer maintained"]), ("condition", ["runs and drives great", "needs nothing", "cold A/C, no leaks", "minor scratches"])]
    lines = [[(rng.choice(words), "claims", {"about": about})] for about, words in rng.sample(says, rng.randint(1, 5))]
    name = f"{car['year']} {car['make']} {car['model']}"
    if layout == 0:
        page(f"{name} - ", price)
        page(miles, ". ", *[piece for line in lines for piece in (*line, ". ")], end="")
        page(f"Text 555-01{rng.randint(10, 99)}, no lowballers.")
    elif layout == 1:
        page(name)
        page("Price: ", price)
        page("Mileage: ", miles)
        for line in lines:
            page("* ", *line)
    elif layout == 2:
        page(f"Selling my {name.lower()}, ", miles, ". ", *[piece for line in lines for piece in (*line, ", ")], "first ", price, " takes it")
    else:
        page(f"FOR SALE  {name.upper()}")
        for line in lines:
            page(*line)
        page(miles)
        page(price, "   Located in ", rng.choice(STATES))
    if rng.random() < 0.3:
        page((f"VIN {car['vin']}", "vins", car["vin"]))
    return page


def terms(rng, car, layout):
    page = Page()
    page(["BUYERS GUIDE", "Bill of Sale", "USED VEHICLE SALE TERMS", "Purchase Agreement"][layout])
    page(f"{car['make']} {car['model']} {car['year']}   ", (f"VIN {car['vin']}", "vins", car["vin"]))
    kinds = {"as is": ["AS IS - NO DEALER WARRANTY", "Sold AS IS. The dealer will not pay for any repairs"], "dealer warranty": ["DEALER WARRANTY. The dealer will pay 50% of labor and parts for 30 days", "LIMITED WARRANTY: 90 days or 3,000 miles, engine and transmission"],
             "factory warranty": ["Balance of manufacturer's warranty still applies"], "service contract": ["SERVICE CONTRACT purchased by buyer, 24 months"]}
    ticked = rng.choice(list(kinds))
    on, off = rng.choice([("[X]", "[ ]"), ("(x)", "( )"), ("☒", "☐"), ("YES", "NO")])
    for kind in rng.sample(list(kinds), len(kinds)):
        words = rng.choice(kinds[kind])
        if kind == ticked:
            page(f"{on} ", (words, "warranty", {"kind": kind}))
        elif layout != 1:
            page(f"{off} {words}")
    page(rng.choice(["Sale price ", "Price: ", "Total cash price "]), (f"${car['price']:,}", "price", car["price"]))
    page(f"Documentation fee ${rng.randint(50, 500)}")
    page(rng.choice(["Ask the dealer to put all promises in writing.", "Buyer signature ____________", "Spoken promises are difficult to enforce."]))
    return page


def title(rng, car, layout):
    page = Page()
    state, brand = rng.choice(STATES), rng.choice(list(BRANDS))
    date = car["events"][-1]["date"]
    value = {"kind": brand, "date": date.isoformat()}
    stamp = {"clean": "BRAND: NONE", "lien": f"LIENHOLDER: {rng.choice(['First County Bank', 'Union Auto Finance'])}   RELEASED: ______"}.get(brand, f"BRAND: {brand.upper()}")
    page(f"STATE OF {state.upper()}")
    page(rng.choice(["CERTIFICATE OF TITLE", "Certificate of Title to a Motor Vehicle"]))
    page((f"{car['vin']}", "vins", car["vin"]), f"   {car['year']}   {car['make'].upper()}   {car['model'].upper()}")
    page((f"ODOMETER {car['miles']} {'ACTUAL' if rng.random() < 0.8 else 'NOT ACTUAL'}   ISSUED {day(rng, date, car['dates'])}", "mileage", {"date": date.isoformat(), "reading": car["miles"]}))
    page(*[["", (stamp, "titles", value)], ["Remarks  ", (stamp, "titles", value)], [(stamp.title(), "titles", value)], ["*** ", (stamp, "titles", value), " ***"]][layout])
    if brand != "lien":
        page(rng.choice(["LIENHOLDER: NONE", "FIRST LIEN: Union Auto Finance   RELEASED 03/02/2019", "NO LIENS RECORDED"]))
    page(f"CONTROL NO. {rng.randint(10**8, 10**9)}")
    return page


def other(rng, car, layout):
    page = Page()
    page(["Parking receipt", "Insurance card", "Grocery Outlet", "Meeting notes"][layout])
    page([f"Paid $12.00   {rng.choice(STATES)}", f"Policy {rng.randint(10**7, 10**8)}   Effective {rng.randint(1, 12)}/2026", f"Milk 3.49  Bread 2.99  Total {rng.randint(5, 90)}.48", "Call the school about Tuesday. Return library books."][layout])
    return page


MAKERS = {"history report": report, "repair record": invoice, "inspection": inspection, "listing": listing, "sale terms": terms, "title": title, "not about a car": other}
SHARE = [28, 22, 16, 14, 10, 8, 2]
UNSEEN = 3  # This layout of every kind is only used in the test pile.
SLIPS = {"O": "0", "0": "O", "l": "1", "1": "l", "I": "l", "5": "S", "S": "5", "B": "8", "rn": "rn", "e": "c", ",": "."}


def scanned(rng, text):
    """What a photo looks like after its words are read by a machine. Every slip is one letter for one, so the marks still fit."""
    return "".join(SLIPS.get(c, c) if rng.random() < 0.012 else "\n" if c == " " and rng.random() < 0.01 else c for c in text)


def make(number, seed):
    rng = random.Random(f"{seed}-{number}")
    pile = "test" if number % 10 == 0 else "check" if number % 10 == 1 else "train"
    car = history(rng)
    while not car["events"]:
        car = history(rng)
    kind = rng.choices(list(MAKERS), SHARE)[0]
    page = MAKERS[kind](rng, car, UNSEEN if pile == "test" else rng.randrange(UNSEEN))
    photo = rng.random() < 0.25
    text = scanned(rng, page.text) if photo else page.text
    return {"id": f"made-{seed}-{number}", "pile": pile, "kind": kind, "photo": photo, "text": text, "facts": sorted(page.facts, key=lambda fact: fact["start"])}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("count", type=int)
    parser.add_argument("out")
    parser.add_argument("--seed", type=int, default=1)
    options = parser.parse_args()
    with open(options.out, "w", encoding="utf-8", newline="\n") as file:
        for number in range(options.count):
            file.write(json.dumps(make(number, options.seed), ensure_ascii=False) + "\n")
