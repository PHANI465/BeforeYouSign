"""Makes used-car documents with the answers marked, for teaching a model to read the real thing.

    python training/simulate.py <how many> <output.jsonl> [--seed 1] [--real real.jsonl]

Each document is about one made-up car whose history is decided first, so the papers agree with each other the way real
ones do. Every fact is marked by where its words start and end. The documents also hold what a careless reader trips on:
unticked boxes, "no accidents reported", a paid-off loan, tires rated for 60,000 miles, print dates and phone numbers.

With --real, some of the problems are described in owners' own words, from the file collect.py makes.

The "test" pile is harder on purpose. It uses one layout of every kind, and one wording from every list, that never
appear in the other piles. A model that does well there has learned to read, not to remember. The people, shops and VINs
are made up.
"""

import argparse
import collections
import datetime
import json
import random
import re

CARS = {
    "Honda": ["Accord", "Civic", "CR-V", "Odyssey", "Pilot", "Fit"], "Toyota": ["Camry", "Corolla", "RAV4", "Prius", "Tacoma", "Sienna"],
    "Ford": ["F-150", "Focus", "Escape", "Fusion", "Explorer", "Mustang"], "Chevrolet": ["Silverado 1500", "Malibu", "Equinox", "Cruze", "Tahoe"],
    "Nissan": ["Altima", "Rogue", "Sentra", "Frontier"], "Hyundai": ["Elantra", "Sonata", "Tucson"], "Kia": ["Soul", "Optima", "Sorento"],
    "Jeep": ["Wrangler", "Grand Cherokee", "Cherokee"], "Subaru": ["Outback", "Forester", "Impreza"], "BMW": ["328i", "X5"],
    "Volkswagen": ["Jetta", "Passat", "Tiguan"], "Mazda": ["Mazda3", "CX-5"], "Dodge": ["Grand Caravan", "Charger"], "Tesla": ["Model 3"],
}
TRIMS = ["", "", "", " LX", " SE", " Limited", " Sport", " XLT", " Touring"]
STATES = ["Texas", "Ohio", "Florida", "Georgia", "Oregon", "Arizona", "Nevada", "Michigan", "Virginia", "New Jersey", "Illinois", "Colorado"]
TOWNS = ["Dayton", "Plano", "Tampa", "Macon", "Salem", "Mesa", "Reno", "Flint", "Trenton", "Aurora"]
SHOPS = ["Lakeside Auto Care", "Hilltop Motors", "Main Street Garage", "Northgate Tire & Service", "Riverside Automotive", "Quick Lane Service", "Two Brothers Auto Repair", "County Line Transmission", "Metro Brake & Exhaust"]
BANKS = ["First County Bank", "Union Auto Finance", "Pioneer Credit Union", "Harbor National Bank"]
# For each part: things that get replaced, then what goes wrong with them.
PARTS = {
    "brakes": (["front brake pads", "rear brake pads", "brake rotors", "brake caliper", "brake lines", "master cylinder", "brake hose", "parking brake cable"], ["worn to 2 mm", "rusted through", "leaking fluid", "grinding", "3 mm remaining", "metal on metal", "below the legal limit"]),
    "engine": (["spark plugs", "timing belt", "water pump", "head gasket", "valve cover gasket", "ignition coil", "radiator", "engine mounts", "oil pan gasket", "serpentine belt", "thermostat"], ["leaking oil", "leaking coolant", "cracked", "overdue for replacement", "misfiring", "seeping", "making a ticking noise"]),
    "transmission": (["transmission fluid", "clutch", "torque converter", "CV axle", "shift solenoid", "transfer case", "transmission cooler line", "rear differential"], ["slipping", "leaking", "boot torn", "shifting hard", "fluid dark and burnt", "shudders at 40 mph"]),
    "electrical": (["battery", "alternator", "starter", "window motor", "blower motor", "wiring harness", "ignition switch"], ["weak, fails load test", "not charging", "works on and off", "wires chewed", "dead", "draining overnight"]),
    "steering": (["power steering pump", "steering rack", "outer tie rod ends", "steering column", "power steering hose", "inner tie rods"], ["leaking", "loose", "excess play", "whining when turned", "binding"]),
    "suspension": (["front struts", "rear shocks", "control arm bushings", "ball joints", "sway bar links", "coil spring", "wheel bearing"], ["leaking", "cracked", "worn, clunks over bumps", "excess play", "broken", "humming at speed"]),
    "airbags": (["airbag module", "clock spring", "passenger airbag sensor", "side curtain airbag"], ["warning light on", "fault code stored", "missing", "not connected"]),
    "fuel": (["fuel pump", "fuel injectors", "fuel filter", "purge valve", "gas tank strap", "fuel line"], ["leaking", "clogged", "rusted", "fuel smell at rear", "losing pressure"]),
    "body": (["front bumper cover", "driver door handle", "hood latch", "right front fender", "rocker panels", "rear hatch", "frame rail"], ["rusted through", "cracked", "poorly repainted", "does not latch", "bent", "dented"]),
    "lights": (["left headlight", "tail light assembly", "turn signal bulb", "fog light", "license plate light"], ["out", "cracked, water inside", "flickers", "dim"]),
    "tires": (["all four tires", "two front tires", "tire pressure sensor", "rear tires", "right rear tire"], ["2/32 tread left", "worn on the inside edge", "sidewall bulge", "dry rotted", "below tread wear bars", "mismatched"]),
    "other": (["A/C compressor", "cabin air filter", "wiper blades", "windshield", "exhaust pipe", "catalytic converter", "heater core"], ["not working", "cracked", "blows warm", "leaking", "dirty", "stolen"]),
}
DID = ["Replaced {}", "{} replaced", "Installed new {}", "R&R {}", "{} - remove and replace", "Fitted new {}", "New {} installed", "{} repaired", "Rebuilt {}", "Put in {}"]
WRONG = ["{thing} {wrong}", "{thing}: {wrong}", "Found {thing} {wrong}", "{thing} - {wrong}", "{thing} is {wrong}", "Noted {thing} {wrong}"]
SOON = ["", "", ". Recommend replacing", ". Repair soon", ". Will need attention within 6 months", ". Quote given", ". Keep an eye on it"]
NOW = [". Do not drive until repaired", " - UNSAFE, repair now", ". Needs immediate attention", ". SAFETY ITEM, fix before driving", ". Repair today"]
OIL = ["Oil and filter change", "Changed engine oil and filter", "LOF service", "Synthetic oil change", "Engine oil & filter replaced", "Oil service"]
CRASHES = {
    "minor": ["Minor damage reported to rear bumper", "Light scratches to left side, no airbags deployed", "Minor front damage. Vehicle driven from scene", "Minor collision, cosmetic damage", "Small dent reported after parking lot accident"],
    "moderate": ["Moderate damage to right front", "Rear-end collision, moderate damage", "Moderate damage to left side doors", "Damage rated moderate, vehicle towed"],
    "severe": ["Severe front damage. Airbags deployed", "Rollover reported, airbags deployed", "Total loss declared by insurance company", "Major structural damage reported", "Declared a total loss after collision", "Severe damage, vehicle not drivable"],
    "not said": ["Accident reported", "Damage reported, details not given", "Vehicle involved in a collision", "Accident reported: vehicle struck an animal", "Damage to rear"],
}
BRANDS = {
    "salvage": ["SALVAGE title issued", "Salvage certificate", "Title branded: Salvage", "Salvage title or certificate issued"],
    "rebuilt": ["REBUILT title issued", "Title branded: Rebuilt", "Rebuilt/reconstructed title", "Title reissued as rebuilt"],
    "flood": ["Flood damage title", "Title branded: Water damage", "Title brand: FLOOD", "Flood title issued"],
    "lemon": ["Manufacturer buyback title", "Lemon law title issued", "Title branded: Lemon buyback"],
    "junk": ["Junk certificate issued", "Title branded: Junk", "Non-repairable certificate issued"],
    "odometer problem": ["Title brand: NOT ACTUAL MILEAGE", "Mileage exceeds mechanical limits noted on title", "Odometer discrepancy on title"],
    "lien": ["Lien reported", "Loan or lien reported, no release on file", "Lien recorded by {bank}", "Active lien: {bank}"],
    "clean": ["Clean title issued", "Title issued, no brands", "Title issued. Brands: none", "New title issued, no problems reported"],
    "other": ["Title brand: former taxi", "Title branded: Police use", "Title brand: Exported"],
}
WARRANTIES = {
    "as is": ["AS IS - NO DEALER WARRANTY", "Sold AS IS. The dealer will not pay for any repairs", "AS-IS, no warranty expressed or implied", "Vehicle is sold as is, buyer pays all repairs", "As is, where is"],
    "dealer warranty": ["DEALER WARRANTY. The dealer will pay 50% of labor and parts for 30 days", "LIMITED WARRANTY: 90 days or 3,000 miles, engine and transmission", "Dealer warrants the powertrain for 60 days", "30 day dealer warranty, 50/50 on parts and labor", "FULL WARRANTY by dealer for 30 days"],
    "factory warranty": ["Balance of manufacturer's warranty still applies", "Remaining factory warranty transfers to buyer", "Manufacturer's original warranty has not expired"],
    "service contract": ["SERVICE CONTRACT purchased by buyer, 24 months", "Extended service contract included, 36 months", "Buyer has bought a service contract"],
}
SAYS = {
    "accidents": ["never been in an accident", "no accidents", "one small fender bender, fixed", "accident free", "has never been hit", "was rear ended once but fixed right"],
    "title": ["clean title in hand", "title is clean", "rebuilt title, drives great", "clean title", "salvage title due to hail", "have title, ready to sign over"],
    "owners": ["one owner", "second owner", "I'm the original owner", "1 owner", "only two owners since new", "bought it new"],
    "service": ["all service records", "oil changed every 5,000 miles", "dealer maintained", "just had the brakes done", "always serviced on time", "new tires last month", "timing belt already done"],
    "condition": ["runs and drives great", "needs nothing", "cold A/C, no leaks", "minor scratches", "no rust", "excellent condition", "no mechanical issues", "check engine light is just a sensor", "very clean inside and out"],
}
CLAIMED = ["{k}k miles", "{n} miles", "only {k}k original miles", "{n} mi", "{k}xxx miles", "low miles, just {n}", "odometer shows {n}"]
NOTHING = ["No accidents reported", "Accident check: no records found", "Total loss: none reported", "No structural damage reported", "Airbag deployment: none reported", "Open recalls: none", "Salvage auction: no record", "Flood check: no record found"]
SMALL_PRINT = ["This report is based only on information supplied to us.", "Not every accident is reported. Have a mechanic inspect the vehicle.", "Questions? Call 1-800-555-0142", "See reverse for terms.", "Keep this copy for your records.",
               "Tires warranted for 60,000 miles.", "Salvage, rebuilt and flood titles must be disclosed by law.", "All rights reserved.", "An accident can be reported months after it happens.", "Estimates are good for 30 days."]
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


class Hand:
    """How one document is written: its dates, numbers and habits stay the same all the way through."""

    def __init__(self, rng, pile, real):
        self.rng, self.pile, self.real = rng, pile, real
        self.layout = 3 if pile == "test" else rng.randrange(3)
        self.dates, self.far = rng.randrange(6), rng.randrange(5)
        self.gap = rng.choice(["  ", " | ", " ", " - ", "   ", "\t"])
        self.colon = rng.choice([": ", ": ", " ", " - ", ":  "])
        self.metric = rng.random() < 0.04

    def pick(self, words):
        """The last wording of every list is saved for the test pile, which uses it half the time."""
        if len(words) < 3:
            return self.rng.choice(words)
        if self.pile == "test" and self.rng.random() < 0.5:
            return words[-1]
        return self.rng.choice(words[:-1])

    def date(self, date):
        month = MONTHS[date.month - 1]
        words = [f"{date:%m/%d/%Y}", f"{month} {date.day}, {date.year}", f"{date:%Y-%m-%d}", f"{date.day} {month[:3]} {date.year}", f"{date.month}/{date.day}/{date:%y}", f"{month[:3]} {date.day}, {date.year}"][self.dates]
        return (words, "date", date.isoformat())

    def miles(self, miles, date, bare=False):
        value = {"reading": miles, "unit": "miles", "date": date.isoformat()}
        if self.metric:
            value |= {"reading": round(miles * 1.609344), "unit": "km"}
        n, unit = value["reading"], ("km", "km") if self.metric else ("mi", "miles")
        words = [f"{n:,} {unit[0]}", f"{n:,} {unit[1]}", f"{n} {unit[0]}", f"{n:,}", f"{n}"][self.far if bare else self.far % 3]
        return (words, "mileage", value)

    def repair(self, part, date):
        words = self.pick(DID).format(self.pick(PARTS[part][0]))
        return (words[0].upper() + words[1:], "repairs", {"part": part, "date": date.isoformat()})

    def problem(self, part):
        if self.real.get(part) and self.rng.random() < 0.35:
            return (self.rng.choice(self.real[part]), "problems", {"part": part, "urgent": False})
        words = self.pick(WRONG).format(thing=self.pick(PARTS[part][0]), wrong=self.pick(PARTS[part][1]))
        urgent = self.rng.random() < 0.3
        return (words[0].upper() + words[1:] + self.pick(NOW if urgent else SOON), "problems", {"part": part, "urgent": urgent})

    def brand(self, kind, date):
        return (self.pick(BRANDS[kind]).format(bank=self.rng.choice(BANKS)), "titles", {"kind": kind, "date": date.isoformat()})

    def vin(self, car):
        return (car["vin"], "vins", car["vin"])

    def money(self, dollars):
        return (self.rng.choice([f"${dollars:,}", f"${dollars}", f"${dollars:,}.00"]), "price", dollars)


def make_vin(rng):
    letters = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"
    worth = dict(zip("ABCDEFGHJKLMNPRSTUVWXYZ", [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9])) | {str(n): n for n in range(10)}
    code = [rng.choice("12345JKW"), *rng.choices(letters, k=7), "0", rng.choice("ABCDEFGHJKLMNPRSTVWXY123456789"), rng.choice(letters), *rng.choices("0123456789", k=6)]
    left = sum(worth[c] * w for c, w in zip(code, [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2])) % 11
    code[8] = "X" if left == 10 else str(left)
    return "".join(code)


def history(rng):
    """One car's life, decided before any paper is written about it."""
    make = rng.choice(list(CARS))
    built = rng.randint(2003, 2023)
    most = rng.choice([5, 9, 14, 14, 40])
    date, miles, events = datetime.date(built, rng.randint(1, 12), rng.randint(1, 28)), rng.randint(4, 40), []
    a_year = rng.randint(6_000, 17_000)
    while len(events) < most:
        gap = rng.randint(40, 200 if most == 40 else 700)
        date += datetime.timedelta(days=gap)
        if date >= datetime.date(2026, 12, 1):
            break
        miles += max(50, int(gap / 365 * a_year * rng.uniform(0.6, 1.4)))
        kind = rng.choices(["service", "inspection", "sale", "accident", "title"], [6, 3, 1, 1, 1])[0]
        events.append({"kind": kind, "date": date, "miles": miles, "place": f"{rng.choice(TOWNS)}, {rng.choice(STATES)}", "shop": rng.choice(SHOPS), "part": rng.choice(list(PARTS)), "crash": rng.choice(list(CRASHES)), "brand": rng.choice(list(BRANDS))})
    if len(events) > 3 and rng.random() < 0.12:  # Somebody rolled the miles back.
        for event in events[rng.randint(2, len(events) - 1):]:
            event["miles"] = max(1_000, event["miles"] - rng.randint(20_000, 60_000))
    return {"make": make, "model": rng.choice(CARS[make]) + rng.choice(TRIMS), "year": built, "vin": make_vin(rng), "events": events, "miles": events[-1]["miles"] if events else miles,
            "owners": 1 + sum(e["kind"] == "sale" for e in events), "price": rng.randint(20, 380) * 100 - rng.choice([0, 1, 5, 50])}


def name(car):
    return f"{car['year']} {car['make']} {car['model']}"


def happened(hand, event):
    """What one line of a history report says, besides the date and miles."""
    rng = hand.rng
    if event["kind"] == "accident":
        return (hand.pick(CRASHES[event["crash"]]), "accidents", {"severity": event["crash"], "date": event["date"].isoformat()})
    if event["kind"] == "title":
        return hand.brand(event["brand"], event["date"])
    if event["kind"] == "sale":
        return hand.pick(["Vehicle sold", "Listed for sale", "New owner reported", "Loan paid off, lien released", "Offered at auction"])
    if event["kind"] == "inspection":
        return hand.pick(["Passed emissions inspection", "State inspection, passed", "Registration renewed", "Safety inspection completed", "Emissions test passed"])
    return hand.repair(event["part"], event["date"]) if rng.random() < 0.7 else hand.pick(["Vehicle serviced", "Maintenance inspection completed", "Recommended maintenance performed", "Service estimate given"])


def report(hand, car, page):
    rng = hand.rng
    page(hand.pick(["VEHICLE HISTORY REPORT", "Vehicle History", "AutoRecord Vehicle Report", "Car History Summary", "Full Vehicle Record"]))
    if rng.random() < 0.3:
        page(f"{rng.choice(['Report run', 'Printed', 'Report date'])}{hand.colon}{hand.date(datetime.date(2026, 12, rng.randint(1, 24)))[0]}")
    page(name(car))
    page(f"{rng.choice(['VIN', 'VIN', 'Vehicle Identification Number', 'VIN#'])}{hand.colon}", hand.vin(car))
    count, many = car["owners"], "s" * (car["owners"] > 1)
    page((hand.pick([f"Owners on record: {count}", f"{count} previous owner{many}", f"Number of owners: {count}", f"{count}-owner vehicle", f"Owner count {count}"]), "owners", count))
    if not any(e["kind"] == "accident" for e in car["events"]):
        for words in rng.sample(NOTHING, rng.randint(1, 4)):
            page(words)
    page()
    if hand.layout == 0:  # One table with everything in it.
        if rng.random() < 0.7:
            page(hand.gap.join(["Date", "Odometer", "Source", "Comments"]))
        for event in car["events"]:
            where = [event["place"], hand.gap] if rng.random() < 0.6 else []
            page(hand.date(event["date"]), hand.gap, hand.miles(event["miles"], event["date"], bare=True), hand.gap, *where, happened(hand, event))
    elif hand.layout == 1:  # A section for each kind of record.
        sections = [(["Odometer", "Mileage history", "Odometer records"], None), (["Title history", "Titles", "Title and brand records"], "title"), (["Accidents and damage", "Damage history", "Collision records"], "accident"), (["Service history", "Maintenance records", "Service"], "service")]
        rng.shuffle(sections)
        for heads, kind in sections:
            page(rng.choice(heads))
            found = [e for e in car["events"] if kind in (None, e["kind"])]
            for event in found:
                if kind is None:
                    page(hand.date(event["date"]), hand.gap, hand.miles(event["miles"], event["date"], bare=True), hand.gap, rng.choice(["Service facility", "Title office", "Inspection station", event["place"]]))
                else:
                    place = [event["place"].split(", ")[1], hand.gap] if rng.random() < 0.6 else []
                    page(hand.date(event["date"]), hand.gap, *place, happened(hand, event))
            if not found:
                page(rng.choice(["None reported", "No records", "Nothing on file"]))
            page()
    elif hand.layout == 2:  # Sentences.
        for event in car["events"]:
            page("On ", hand.date(event["date"]), rng.choice([" at ", ", with ", ", odometer "]), hand.miles(event["miles"], event["date"]), hand.colon, happened(hand, event), ".")
    else:  # A block for each record, miles first.
        for event in car["events"]:
            page(hand.miles(event["miles"], event["date"]))
            page(hand.date(event["date"]))
            page(event["shop"], ", ", event["place"])
            page(happened(hand, event))
            page()


def invoice(hand, car, page):
    rng = hand.rng
    events = [e for e in car["events"] if e["kind"] == "service"][-rng.randint(1, 4):] or car["events"][-1:]
    for event in events:
        when, miles = hand.date(event["date"]), hand.miles(event["miles"], event["date"], bare=True)
        page(event["shop"])
        page(f"{rng.randint(100, 9999)} {rng.choice(['Main St', 'Oak Ave', 'Route 9'])}, {event['place']}   Phone (555) 555-01{rng.randint(10, 99)}")
        page(f"{rng.choice(['Invoice', 'Repair order', 'RO #', 'Work order'])} {rng.randint(10_000, 99_999)}")
        top = [[f"{rng.choice(['Date', 'Date in', 'Completed'])}{hand.colon}", when], [f"{hand.pick(['Mileage', 'Odometer', 'Miles in', 'Odo', 'Mileage in/out'])}{hand.colon}", miles], [name(car)], [f"VIN{hand.colon}", hand.vin(car)]]
        rng.shuffle(top)
        for at, line in enumerate(top):
            page(*line, end=hand.gap if hand.layout == 0 and at % 2 == 0 else "\n")
        total = 0
        for part in rng.sample(list(PARTS), rng.randint(1, 5)):
            cost = rng.randint(40, 1400)
            total += cost
            fact = hand.repair(part, event["date"])
            page(*{0: (fact, f"{hand.gap}${cost}.00"), 1: ("1", hand.gap, fact, f"{hand.gap}parts {cost * 0.6:.2f}{hand.gap}labor {cost * 0.4:.2f}"), 2: ("- ", fact), 3: (f"Line {rng.randint(1, 9)}: customer states noise. Tech: ", fact, ".")}[hand.layout])
        if rng.random() < 0.5:
            page((hand.pick(OIL), "repairs", {"part": "oil change", "date": event["date"].isoformat()}))
        if rng.random() < 0.45:
            page(hand.pick(["Customer declined: ", "Recommended, not done: ", "Tech notes: ", "Still needs: ", "Not repaired today: "]), hand.problem(rng.choice(list(PARTS))))
        page(f"{rng.choice(['Total', 'Amount due', 'Paid'])} ${total}.00")
        page(hand.pick([f"Next oil change due at {event['miles'] + 5000:,} miles", "Parts and labor guaranteed 12 months or 12,000 miles", "Thank you for your business", "Old parts returned on request", f"Next service: {event['miles'] + 7500} mi"]))
        page()


def inspection(hand, car, page):
    rng = hand.rng
    last = car["events"][-1]
    date = last["date"] + datetime.timedelta(days=rng.randint(1, 25))
    page(hand.pick(["PRE-PURCHASE INSPECTION", "Vehicle Inspection Report", "Multi-point inspection", "Used car check", "Condition report"]))
    top = [[rng.choice(SHOPS)], [name(car)], [f"VIN{hand.colon}", hand.vin(car)], [rng.choice(["Date", "Inspected on", "Inspection date"]), hand.colon, hand.date(date)], [hand.pick(["Odometer", "Mileage", "Miles", "Current mileage"]), hand.colon, hand.miles(car["miles"] + rng.randint(1, 90), date, bare=True)]]
    rng.shuffle(top)
    for line in top:
        page(*line)
    page()
    bad = set(rng.sample(list(PARTS), rng.randint(0, 6)))
    for part in rng.sample(list(PARTS), len(PARTS)):
        thing = hand.pick(PARTS[part][0]).capitalize()
        if part in bad:
            fact = hand.problem(part)
            page(*{0: (f"{part.capitalize()}{hand.gap}{rng.choice(['FAIL', 'Poor', 'Needs work'])}{hand.gap}", fact), 1: (f"{rng.choice(['[X]', '(x)', '☒'])} ", fact), 2: (fact, "."), 3: (f"{part.upper()}\n  Result: needs work\n  Notes: ", fact)}[hand.layout])
        elif rng.random() < 0.8:
            page({0: f"{part.capitalize()}{hand.gap}{rng.choice(['PASS', 'Good', 'OK'])}", 1: f"{rng.choice(['[ ]', '( )', '☐'])} {thing} {hand.pick(PARTS[part][1])}", 2: f"{thing} {rng.choice(['checked, no problems found', 'in good condition', 'working as it should', 'at 7 mm, good'])}.", 3: f"{part.upper()}\n  Result: good"}[hand.layout])
    page(hand.pick(["Inspector: J. Ortiz", "This inspection is not a warranty.", f"Road tested {rng.randint(3, 12)} miles", "Inspected by a certified technician", "We checked 120 points."]))


def listing(hand, car, page):
    rng = hand.rng
    claimed = car["miles"] if rng.random() < 0.8 else max(9_000, car["miles"] - rng.randint(15_000, 50_000))
    dollars = car["price"]
    price = (rng.choice([f"${dollars:,}", f"${dollars}", f"asking ${dollars:,}", f"${dollars:,} obo", f"{dollars} firm", f"${dollars / 1000:g}k"]), "price", dollars)
    miles = (hand.pick(CLAIMED).format(k=claimed // 1000, n=f"{claimed:,}" if rng.random() < 0.7 else claimed), "claims", {"about": "mileage"})
    lines = [[(hand.pick(SAYS[about]), "claims", {"about": about})] for about in rng.choices(list(SAYS), k=rng.randint(1, 6))]
    filler = ["Leather, sunroof, backup camera", "Bluetooth and heated seats", "Come see it today", "Cash only", "Serious buyers only", "Moving, must sell", "Financing available from $199/mo", "Will not answer 'is this available'"]
    join = rng.choice([". ", ", ", " - ", "! ", "\n"])
    talk = [piece for line in lines for piece in (*line, join, *([rng.choice(filler), join] if rng.random() < 0.3 else []))]
    if hand.layout == 0:
        page(f"{name(car)} - ", price)
        page(miles, join, *talk)
        page(f"Text 555-01{rng.randint(10, 99)}, no lowballers.")
    elif hand.layout == 1:
        page(name(car))
        page("Price: ", price)
        page("Mileage: ", miles)
        for line in lines:
            page(rng.choice(["* ", "- ", "• "]), *line)
        page(rng.choice(filler))
    elif hand.layout == 2:
        page(f"Selling my {name(car)}, ", miles, join, *talk, "first ", price, " takes it")
    else:
        page(f"FOR SALE  {name(car).upper()}")
        for line in lines:
            page(*line)
        page(rng.choice(filler))
        page(miles)
        page(price, f"   Located in {rng.choice(TOWNS)}")
    if rng.random() < 0.3:
        page(f"VIN{hand.colon}", hand.vin(car))


def terms(hand, car, page):
    rng = hand.rng
    page(["BUYERS GUIDE", "Bill of Sale", "USED VEHICLE SALE TERMS", "Purchase Agreement"][hand.layout])
    page(rng.choice([name(car), f"Vehicle: {name(car)}", f"{car['make']} {car['model']} {car['year']}"]), hand.gap, f"VIN{hand.colon}", hand.vin(car))
    ticked = rng.choice(list(WARRANTIES))
    on, off = rng.choice([("[X]", "[ ]"), ("(x)", "( )"), ("☒", "☐"), ("YES", "NO"), ("[x]", "[]")])
    for kind in rng.sample(list(WARRANTIES), len(WARRANTIES)):
        words = hand.pick(WARRANTIES[kind])
        if kind == ticked:
            page(*([f"{on} "] if hand.layout != 1 else []), (words, "warranty", {"kind": kind}))
        elif hand.layout != 1:
            page(f"{off} {words}")
    page(hand.pick(["Sale price", "Price", "Total cash price", "Vehicle price", "Agreed price"]), hand.colon, hand.money(car["price"]))
    page(f"Documentation fee{hand.colon}${rng.randint(50, 500)}")
    if rng.random() < 0.4:
        page(f"Deposit received{hand.colon}${rng.randint(1, 10) * 100}")
    page(hand.pick(["Ask the dealer to put all promises in writing.", "Buyer signature ____________", "Spoken promises are difficult to enforce.", "The information on this form is part of any contract to buy this vehicle."]))


def title(hand, car, page):
    rng = hand.rng
    kind, date = rng.choice(list(BRANDS)), car["events"][-1]["date"]
    value = {"kind": kind, "date": date.isoformat()}
    stamp = {"clean": rng.choice(["BRAND: NONE", "BRANDS: NONE", "NO BRANDS"]), "lien": f"LIENHOLDER: {rng.choice(BANKS)}", "odometer problem": rng.choice(["ODOMETER NOT ACTUAL", "BRAND: NOT ACTUAL MILEAGE"])}.get(kind, rng.choice([f"BRAND: {kind.upper()}", f"{kind.upper()} VEHICLE", f"BRANDED {kind.upper()}"]) if kind != "other" else "BRAND: FORMER TAXI")
    mark = (stamp if hand.layout != 2 else stamp.title(), "titles", value)
    page(f"STATE OF {rng.choice(STATES).upper()}")
    page(hand.pick(["CERTIFICATE OF TITLE", "Certificate of Title to a Motor Vehicle", "VEHICLE TITLE", "Certificate of ownership"]))
    page(rng.choice(["", "VIN ", "VEHICLE ID NUMBER "]), hand.vin(car), f"{hand.gap}{car['year']}{hand.gap}{car['make'].upper()}{hand.gap}{car['model'].upper()}")
    page(rng.choice(["ODOMETER ", "MILEAGE ", "ODOMETER READING "]), hand.miles(car["miles"], date, bare=True), end=rng.choice(["\n", hand.gap]))
    page(rng.choice(["ISSUED ", "DATE OF ISSUE ", "TITLE DATE "]), hand.date(date))
    page(*[[mark], ["Remarks  ", mark], [mark], ["*** ", mark, " ***"]][hand.layout])
    if kind != "lien":
        page(rng.choice(["LIENHOLDER: NONE", f"FIRST LIEN: {rng.choice(BANKS)}   RELEASED 03/02/2019", "NO LIENS RECORDED"]))
    page(f"CONTROL NO. {rng.randint(10**8, 10**9)}")


def unrelated(hand, car, page):
    rng = hand.rng
    lines = [f"Paid ${rng.randint(2, 90)}.00", f"Policy {rng.randint(10**7, 10**8)}", f"Milk 3.49  Bread 2.99  Total {rng.randint(5, 90)}.48", "Call the school about Tuesday.", f"Table for {rng.randint(2, 9)} at 7:30", "Soup of the day 6.50", f"Order {rng.randint(1000, 99999)} shipped",
             f"Balance due ${rng.randint(20, 900)}", "Return library books.", f"Room {rng.randint(100, 900)}, second floor", "Thank you for shopping with us", "Dear neighbor, the street will be closed on Friday."]
    page(["Parking receipt", "Electric bill", "Grocery Outlet", "Meeting notes"][hand.layout])
    for line in rng.sample(lines, rng.randint(2, 6)):
        page(line)


MAKERS = {"history report": report, "repair record": invoice, "inspection": inspection, "listing": listing, "sale terms": terms, "title": title, "not about a car": unrelated}
SHARE = [28, 20, 16, 15, 11, 8, 2]
SLIPS = {"O": "0", "0": "O", "l": "1", "1": "l", "I": "l", "5": "S", "S": "5", "B": "8", "e": "c", ",": "."}


def looks(rng, text, facts, photo):
    """Wrapped lines, capitals, small print, and the slips of a machine reading a photo. The marks move along with the text."""
    if rng.random() < 0.12:
        text = "".join(c.upper() if len(c.upper()) == 1 else c for c in text)
    if rng.random() < 0.4:  # A narrow page. A line break takes the place of a space, so nothing moves.
        width, letters, start = rng.randint(45, 100), list(text), 0
        while start + width < len(letters):
            line = text.find("\n", start, start + width)
            space = text.rfind(" ", start, start + width)
            if line < 0 and space > start:
                letters[space] = "\n"
            start = (line if line >= 0 else space if space > start else start + width) + 1
        text = "".join(letters)
    if photo:
        text = "".join(SLIPS.get(c, c) if rng.random() < 0.012 else c for c in text)
    inside = [False] * (len(text) + 1)
    for fact in facts:
        for at in range(fact["start"] + 1, fact["end"]):
            inside[at] = True
    places = [at + 1 for at, c in enumerate(text) if c == "\n" and not inside[at + 1]]
    for at in sorted(rng.sample(places, min(len(places), rng.choice([0, 0, 1, 1, 2, 3]))), reverse=True):
        extra = rng.choice([rng.choice(SMALL_PRINT), f"Page {rng.randint(1, 9)} of {rng.randint(9, 12)}", rng.choice(NOTHING)]) + "\n"
        text = text[:at] + extra + text[at:]
        for fact in facts:
            if fact["start"] >= at:
                fact["start"] += len(extra)
                fact["end"] += len(extra)
    return text


def make(number, seed, real):
    rng = random.Random(f"{seed}-{number}")
    pile = "test" if number % 12 == 0 else "check" if number % 12 == 1 else "train"
    car = history(rng)
    while not car["events"]:
        car = history(rng)
    kind = rng.choices(list(MAKERS), SHARE)[0]
    page = Page()
    MAKERS[kind](Hand(rng, pile, real[pile]), car, page)
    photo = rng.random() < 0.2
    text = looks(rng, page.text, page.facts, photo)
    return {"id": f"made-{seed}-{number}", "pile": pile, "kind": kind, "photo": photo, "text": text, "facts": sorted(page.facts, key=lambda fact: fact["start"])}


def own_words(path):
    """Short things owners wrote about one part, kept apart by pile."""
    found = {"train": collections.defaultdict(list), "check": collections.defaultdict(list), "test": collections.defaultdict(list)}
    for line in open(path, encoding="utf-8") if path else []:
        entry = json.loads(line)
        first = re.split(r"(?<=[.!?])\s", entry["text"])[0].strip(" .")
        if entry["source"] == "complaints" and 25 <= len(first) <= 140 and not re.search(r"contact|owns|recall|purchased|\bTL\b|\*", first, re.I):
            found[entry["pile"]][entry["part"]].append(first)
    return found


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("count", type=int)
    parser.add_argument("out")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--real")
    options = parser.parse_args()
    real = own_words(options.real)
    with open(options.out, "w", encoding="utf-8", newline="\n") as file:
        for number in range(options.count):
            file.write(json.dumps(make(number, options.seed, real), ensure_ascii=False) + "\n")
