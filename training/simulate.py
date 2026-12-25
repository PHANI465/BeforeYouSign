"""Makes used-car documents with the answers marked, for teaching a model to read the real thing.

    python training/simulate.py <how many> <output.jsonl> [--seed 1] [--real real.jsonl] [--all | --whole]

Each document is about one made-up car whose history is decided first, so the papers agree with each other the way real
ones do. Every fact is marked by where its words start and end.

The first version used a few fixed layouts and wordings, and a model trained on them learned those by heart: it got 94% of
such papers fully right, but only 23% of papers laid out in a way it hadn't seen. So here every paper is put together from
interchangeable parts. The papers also hold plenty that is not a fact: unticked boxes, "no accidents reported", paid-off
loans, what a word means, phone numbers, and ordinary sentences from US federal rules (ordinary.txt).

With --real, some of the problems are described in owners' own words, from the file collect.py makes.

The "check" pile uses wordings and layouts that the "train" pile never does, so it shows whether a model learned to read.
With --all, the "train" pile gets those too.
The final test comes from the first version of this file (see kaggle.py), and nothing here may use its held-back wordings
or layouts. The one exception is --whole. It's for the model that people use, once the test has said all it can: that model
should know what a thermostat is.
The people, shops and VINs are made up.
"""

import argparse
import collections
import datetime
import json
import pathlib
import random
import re

CARS = {
    "Honda": ["Accord", "Civic", "CR-V", "Odyssey", "Pilot", "Fit"], "Toyota": ["Camry", "Corolla", "RAV4", "Prius", "Tacoma", "Sienna"],
    "Ford": ["F-150", "Focus", "Escape", "Fusion", "Explorer", "Mustang"], "Chevrolet": ["Silverado 1500", "Malibu", "Equinox", "Cruze", "Tahoe"],
    "Nissan": ["Altima", "Rogue", "Sentra", "Frontier"], "Hyundai": ["Elantra", "Sonata", "Tucson"], "Kia": ["Soul", "Optima", "Sorento"],
    "Jeep": ["Wrangler", "Grand Cherokee", "Cherokee"], "Subaru": ["Outback", "Forester", "Impreza"], "BMW": ["328i", "X5"],
    "Volkswagen": ["Jetta", "Passat", "Tiguan"], "Mazda": ["Mazda3", "CX-5"], "Dodge": ["Grand Caravan", "Charger"], "Tesla": ["Model 3"],
}
TRIMS = ["", "", "", " LX", " SE", " Limited", " Sport", " XLT", " Touring", " EX", " Base", " LT", " SV", " Premium"]
STATES = ["Texas", "Ohio", "Florida", "Georgia", "Oregon", "Arizona", "Nevada", "Michigan", "Virginia", "New Jersey", "Illinois", "Colorado", "Kansas", "Maine", "Utah", "Iowa"]
SHORT = ["TX", "OH", "FL", "GA", "OR", "AZ", "NV", "MI", "VA", "NJ", "IL", "CO", "KS", "ME", "UT", "IA"]
TOWNS = ["Dayton", "Plano", "Tampa", "Macon", "Salem", "Mesa", "Reno", "Flint", "Trenton", "Aurora", "Provo", "Bangor", "Wichita", "Ames"]
SHOPS = ["Lakeside Auto Care", "Hilltop Motors", "Main Street Garage", "Northgate Tire & Service", "Riverside Automotive", "Quick Lane Service", "Two Brothers Auto Repair", "County Line Transmission", "Metro Brake & Exhaust",
         "Sunrise Honda", "Valley Ford", "Eastside Lube", "Parkway Collision Center", "A-1 Auto Electric", "Pine Hill Service Center", "Dealer service department", "Independent repair shop"]
BANKS = ["First County Bank", "Union Auto Finance", "Pioneer Credit Union", "Harbor National Bank", "Citywide Lending", "Meadow Savings", "Prairie Auto Credit"]
NAMES = ["J. Ortiz", "Dana Reed", "M. Chen", "Sam Patel", "Lee Novak", "R. Hughes", "Kim Alvarez", "T. Osei"]
SOURCES = ["Service facility", "Title office", "Inspection station", "State agency", "Auto auction", "Police report", "Insurance company", "Dealer inventory", "Damage report", "Motor vehicle dept.", "Leasing company"]
MONTHS = "January February March April May June July August September October November December".split()



# How the final test lays out its papers.
HELD_BACK_LAYOUT = re.compile(r"^\*\*\* \S.* \*\*\*$|^FOR SALE  |customer states noise\. Tech: |^  Result: |^  Notes: |^Purchase Agreement$|^Meeting notes$", re.M)


def read_parts(name="parts.txt"):
    """For each part: things that get replaced, what goes wrong with them, and other work done on them."""
    lines = [line for line in (pathlib.Path(__file__).parent / name).read_text(encoding="utf-8").splitlines() if line and line[0] != "#"]
    return {name: tuple(words.split("; ") for words in lists) for name, *lists in zip(*[iter(lines)] * 4)}


PARTS = read_parts()
DID = ["Replaced both {}", "{} removed and replaced", "{} - installed new", "Renewed {}", "Put new {} on", "Installed {}, tested OK", "{}: replaced", "{} replaced, no charge", "Diagnosed and replaced {}", "{} rebuilt", "Removed old {}, installed new", "R & R {}", "Overhauled {}", "Remove and install {}", "{} exchanged", "{} - replaced", "Replaced leaking {}", "Replaced failed {}", "{} fitted", "Installed remanufactured {}", "Installed used {}", "{} serviced", "Serviced {}", "{} installed",
       "Replaced {}", "{} replaced", "Installed new {}", "R&R {}", "{} - remove and replace", "Fitted new {}", "New {} installed", "{} repaired", "Rebuilt {}", "Replace {}", "Install {}", "Removed and replaced {}", "Repaired {}", "{} replacement", "{}, replaced",
       "Replaced worn {}", "{} - new", "Performed {} replacement", "Supplied and installed {}", "Changed {}", "{} was replaced", "Replaced {} with OEM part", "Replaced {} under warranty", "Swapped out {}", "{} R/R", "{} renewed", "Completed {} replacement"]
OIL = ["Changed oil & filter", "Engine oil and filter replaced", "Oil/filter change", "Motor oil and filter", "Oil service, 6 qts synthetic", "Oil and filter", "Drained and refilled engine oil", "0W-20 synthetic oil and filter", "Oil filter replaced, new oil", "Lubrication and oil change", "Express oil change", "Oil change and filter, 5 quarts", "Regular oil change", "High mileage oil change",
       "Oil and filter change", "Changed engine oil and filter", "LOF service", "Synthetic oil change", "Engine oil & filter replaced", "Oil change", "Oil and filter changed", "Lube, oil and filter", "Changed oil", "5W-30 oil change with filter", "Engine oil replaced", "Full synthetic oil and filter service", "Oil & filter", "Performed oil change"]
WRONG = ["{thing} was found {wrong}", "{thing}. {wrong}", "{thing}; {wrong}", "{thing} looks {wrong}", "{thing} | {wrong}", "Noted {thing} {wrong}", "Check {thing}: {wrong}", "{thing} now {wrong}", "{thing} has gone {wrong}", "The {thing}: {wrong}", "Found that {thing} is {wrong}", "{thing} getting {wrong}", "{thing} on this car {wrong}", "{thing} measured, {wrong}", "Problem with {thing}: {wrong}", "{thing} failed: {wrong}",
       "{thing} {wrong}", "{thing}: {wrong}", "Found {thing} {wrong}", "{thing} - {wrong}", "{thing} is {wrong}", "{thing} ({wrong})", "{thing}, {wrong}", "{thing} appears {wrong}", "Inspected {thing}, {wrong}", "{thing} still {wrong}", "Tech found {thing} {wrong}", "{thing} = {wrong}", "We saw that the {thing} is {wrong}"]
SOON = ["", "", "", ". Within 3 months", ". Within 1 month", ", within 6 months", ". Before next winter", ". Can wait", ". No rush", ". Not a safety issue", ". Low priority", ". Plan to replace this year", ". At next oil change", ". Replace when convenient", ". Watch for changes", ". Fix within 3,000 miles", ". Okay for now", ". Customer advised", ". Recheck in 5,000 miles", ". Does not affect safety", ". Get a quote", ". Should be repaired", ". Needs repair", ". Needs replacement", ". Cosmetic only", " - due soon", " (yellow)", " - monitor", ". About $300 to fix",
       "", "", "", ". Recommend replacing", ". Repair soon", ". Will need attention within 6 months", ". Quote given", ". Replace at next service", ", replace soon", ". Monitor", ". Advise repair", " - recommended", ". Budget for this within a year", ". Estimate $420", ". Not urgent", ". Suggest replacing before winter"]
REMARKS = [", seen from below", ". Noticed on the test drive", ", common on this model", ". No record of service", ", worse when cold", ". Likely age and mileage", ", both sides", ", left side worse", ". Found on the lift", ", heard at low speed", ". May be from an earlier repair", ". Owner was told", ", could not find the cause", ". More testing needed", ". Photo attached"]
NOW = [". Now", ". Repair now", ". Replace now", ". Replace before driving", ". Fix before driving", ". Fix before regular driving", ". Not safe to drive", ". Dangerous", ". Car should not be driven like this", ". Immediate repair needed", ". Safety risk", ". Stop driving", ". Tow only", ". Do not drive", " (red)", " - do this first", ". Replace at once", ". Unsafe", ". Needs repair right now", ". Urgent", ", urgent", " - IMMEDIATE", ". High priority, safety", ". Should not leave the shop like this", ". Can fail at any time, replace now",
       ". Do not drive until repaired", " - UNSAFE, repair now", ". Needs immediate attention", ". SAFETY ITEM, fix before driving", ". Unsafe to drive", " - URGENT", ". Fix immediately", ". Must be repaired before use", ", replace immediately", ". Critical", ". Vehicle should not be driven", ". Repair right away"]

PLACES = ["rear bumper", "front bumper", "left side", "right side", "driver side door", "passenger side", "front end", "rear end", "hood", "roof", "left rear corner", "right front corner", "undercarriage", "trunk", "right rear quarter panel", "left front", "front", "side"]
HOW = {"minor": ["minor", "light", "slight", "small", "superficial", "cosmetic", "very minor", "low-speed"], "moderate": ["moderate", "medium", "moderate", "mid-level"], "severe": ["severe", "major", "heavy", "extensive", "serious", "very heavy"]}
CRASH = ["{how} damage to {place} reported", "{how} damage at {place}", "{place}: {how} damage", "{how} damage on {place}", "Crash with {how} damage", "{how} crash, {place}", "Reported {how} damage to the {place}", "{how} collision damage to {place}", "Damage to {place}, {how}", "{how} damage, {place} and {place2}", "{how} damage to {place} and {place2}", "Vehicle damaged: {how}, {place}", "{how} damage found, {place}", "Struck object, {how} damage to {place}", "Accident: {how} damage, {place}", "{how} to the {place}, accident reported",
       "{how} damage to {place}", "{how} {place} damage", "{how} damage reported", "{how} collision reported", "Accident reported, {how} damage", "Accident with {how} damage to {place}", "Collision - {how} - {place}", "Damage: {how}, {place}", "{how} damage, {place}", "Damage severity: {how}",
         "Vehicle had {how} {place} damage", "{how} accident", "{how} impact to {place}", "Accident/damage: {how} ({place})", "Involved in {how} collision", "{how} accident damage noted on {place}"]
SEVERE = ["Vehicle was totaled", "Declared a total loss", "Rollover accident", "Airbag deployment reported", "Airbags went off", "Collision with airbag deployment", "Structural damage reported", "Structural damage to {place}", "Frame bent in collision", "Burned in engine fire", "Front airbags deployed, vehicle towed", "Vehicle not drivable after collision, airbags deployed", "Insurance paid as total loss", "Damage beyond repair",
       "Total loss reported", "Insurance total loss", "Airbags deployed after collision", "Vehicle rolled over", "Frame damage reported", "Fire damage reported", "Totaled in crash", "Disabling damage to {place}", "Total loss declared by insurance company", "Insurer declared vehicle a total loss", "Structural damage found after accident", "Written off by insurer"]
UNSAID = ["Damage to {place}", "Damage at {place}", "Accident", "Collision", "Collision with another vehicle", "Collision with a deer", "Vehicle damaged", "Damage recorded", "Damage to {place} and {place2}", "Accident reported, {place}", "Damaged while parked", "Involved in an accident", "Accident reported to police", "Vandalism damage reported", "Storm damage reported", "Backed into a pole", "Rear-end collision", "Side impact reported", "Damage found at inspection, {place}", "Accident reported at {place}",
       "Accident reported", "Damage reported, details not given", "Vehicle involved in a collision", "Damage reported", "Collision reported, {place}", "Damage reported to {place}", "Accident reported: vehicle struck an animal", "Accident reported with another vehicle", "Impact to {place}", "Hit and run reported", "Hail damage reported", "Vehicle hit a fixed object", "Damage noted at auction, {place}", "Accident on record", "Crash reported by police"]
AFTER = ["Vehicle drivable", "Vehicle not drivable", "Towed from scene", "No airbag deployment", "Airbags not deployed", "Two vehicles involved", "Other driver at fault", "Repaired", "Repair completed", "Damage repaired", "Estimate $1,140", "Insurance claim filed", "Claim no. 77120", "Report no. 19-4471", "On highway", "In parking lot", "Hit from behind", "Vehicle hit a guardrail", "Struck a deer", "Damage to {place}", "Also {place}", "Paint and trim only", "Wheel also damaged", "One person hurt", "Speed under 10 mph", "Repair not confirmed", "Fixed at dealer", "Repaired by dealer body shop",
       "Airbags did not deploy", "Vehicle towed", "Vehicle driven away", "Police report filed", "Hit a parked car", "Struck by another vehicle", "Struck a curb", "At an intersection", "No injuries reported", "Repair estimate $2,300", "Vehicle was drivable", "Functional damage", "Case no. 48213", "Repaired by body shop"]

BRANDED = {
    "salvage": ["salvage", "salvage vehicle", "salvage - insurance", "salvage or total loss"], "rebuilt": ["rebuilt", "reconstructed", "prior salvage, rebuilt", "restored salvage", "rebuilt vehicle"],
    "flood": ["flood", "water damage", "flood damaged", "flood vehicle", "storm or flood damage"], "lemon": ["lemon", "manufacturer buyback", "lemon law buyback", "returned to manufacturer"],
    "junk": ["junk", "parts only", "scrap", "destroyed, parts only", "dismantled"], "odometer problem": ["not actual mileage", "odometer rollback", "exceeds mechanical limits", "true mileage unknown", "mileage inconsistent"],
    "other": ["taxi", "former police vehicle", "theft recovery", "rental", "fleet use", "former taxi", "gray market"],
}
BRAND = ["{} title", "{} title issued", "Title branded: {}", "Title brand: {}", "Title: {}", "{} certificate issued", "Brand: {}", "Branded title ({})", "Title marked {}", "{} brand reported", "Title issued with brand: {}", "DMV title - {}", "Title or registration issued, {}", "Title record: {}", "{} title or brand reported", "Branded {}"]
LIENS = ["Lien reported", "Loan or lien reported, no release on file", "Lien recorded by {bank}", "Lienholder: {bank}", "Loan outstanding to {bank}", "Security interest held by {bank}", "Lien on file: {bank}", "Financed through {bank}, balance owed", "Lien reported by {bank}", "Title held by {bank}", "Open loan with {bank}", "First lien {bank}, not released"]
CLEANS = ["Clean title issued", "Title issued, no brands", "Title issued. Brands: none", "Clear title", "Clean title", "Title brand: none", "Title transferred, no brands", "Title issued, no problems noted", "Title: clean", "Clear title issued to new owner", "Title issued - clean", "Brands: none"]
NOTHING = ["Accidents reported: none", "No collision records", "No reported damage", "Structural damage: none", "Airbags: no deployment reported", "No open recalls", "No total loss on file", "Title brands: none found", "Lien: released", "Loan released", "Flood: no", "Lemon: no", "Junk or scrap: no", "Not used as a taxi", "No police use reported", "No theft reported", "Mileage: no problem found", "No accident on file", "Salvage: none",
       "No accidents reported", "Accident check: no records found", "Total loss: none reported", "No structural damage reported", "Airbag deployment: none reported", "Open recalls: none", "Salvage auction: no record", "No salvage title found", "Lemon check: OK", "Odometer rollback: none indicated", "Junk record: no", "No flood record", "Theft record: none", "Fire damage: no record",
           "Accidents: 0", "Not reported as a rental", "No open liens", "Lien released", "Loan paid off, lien released", "Frame damage check: no problem reported", "No title brands found", "Rebuilt title: no", "0 accidents, 0 total loss", "No damage reported to us", "Lien satisfied, title mailed to owner", "Buyback record: none"]
MEANS = ["A salvage title means an insurer paid out more than the car was worth.", "Moderate damage may affect how the vehicle drives.", "Minor damage is usually only to the paint or trim.", "Severe damage often means the vehicle could not be driven.", "Some repairs are never reported to anyone.", "Total loss: the insurer decided repairs cost too much.",
         "Rebuilt means a salvage vehicle passed a state inspection.", "Ask a mechanic to check the brakes, engine and transmission.", "Frame damage can be hard to see.", "A branded title can lower the value of a vehicle.", "Flood damage can cause electrical problems years later.", "Accident data comes from many places and may be late.",
         "Brake pads usually last 30,000 to 70,000 miles.", "An odometer can be replaced legally if a notice is attached.", "Worn tires take longer to stop on a wet road.", "A lien means someone may still be owed money.", "A clean title does not mean a car was never damaged.", "Engine oil should be changed at the interval in the manual.", "Airbags should only be replaced by a trained technician.", "What is a lemon? A car with a problem that could not be fixed."]
SMALL_PRINT = ["This report is based only on information supplied to us.", "Questions? Call 1-800-555-0142", "See reverse for terms.", "Keep this copy for your records.", "Tires warranted for 60,000 miles.", "All rights reserved.", "Estimates are good for 30 days.", "Thank you for your business", "We accept all major cards.", "Visit us online for coupons.", "Printed on recycled paper",
               "Hours: Mon-Fri 8-5, Sat 9-1", "Customer copy", "Continued on next page", "END OF REPORT", "Sample document", "For information only", "Prices subject to change without notice.", "Your satisfaction is important to us.", "Tax, title and license extra.", "Oil changes from $39.95 every Tuesday", "Free tire rotation with purchase of four tires", "Not responsible for items left in vehicle."]
CHECKED = ["Battery tested, good", "Brakes inspected, OK", "Checked all fluids", "Tire pressures set", "No leaks found", "Charging system checked", "Courtesy inspection performed", "Vehicle serviced", "Maintenance inspection completed", "Recommended maintenance performed", "Service estimate given", "Checked lights, all working", "Road test OK", "Multi-point check done", "Brakes checked", "Reset maintenance light", "Vehicle washed", "Customer waiting", "No problems found"]
SEEN = ["Passed emissions inspection", "State inspection, passed", "Registration renewed", "Safety inspection completed", "Emissions test passed", "Registration issued", "Passed safety inspection", "Odometer reading reported", "Annual inspection", "Registered as personal vehicle", "Inspection sticker issued"]
MOVED = ["Vehicle sold", "Listed for sale", "New owner reported", "Offered at auction", "Offered for sale", "Purchased by new owner", "Sold at auction", "Dealer inventory", "First owner reported", "Vehicle purchase reported", "Traded in"]

WARRANTIES = {
    "as is": ["AS IS - NO DEALER WARRANTY", "Sold AS IS. The dealer will not pay for any repairs", "AS-IS, no warranty expressed or implied", "Vehicle is sold as is, buyer pays all repairs", "AS IS", "Sold as is with no warranty", "No warranty of any kind", "Buyer accepts the vehicle as is", "As-is sale, no returns", "Seller gives no warranty", "As is. Buyer is responsible for all repairs after the sale"],
    "dealer warranty": ["DEALER WARRANTY. The dealer will pay 50% of labor and parts for 30 days", "LIMITED WARRANTY: 90 days or 3,000 miles, engine and transmission", "Dealer warrants the powertrain for 60 days", "30 day dealer warranty, 50/50 on parts and labor", "Limited dealer warranty, 1,000 miles", "DEALER WARRANTY", "Dealer covers engine and transmission for 3 months", "Dealer pays all covered repairs for 60 days", "Limited warranty, 30 days, drive train only", "Store warranty for 6 months or 6,000 miles"],
    "factory warranty": ["Balance of manufacturer's warranty still applies", "Remaining factory warranty transfers to buyer", "Factory warranty until 60,000 miles", "Still under manufacturer warranty", "MANUFACTURER'S WARRANTY STILL APPLIES", "Balance of new car warranty included", "Factory powertrain coverage remaining", "Unexpired maker's warranty passes to buyer"],
    "service contract": ["SERVICE CONTRACT purchased by buyer, 24 months", "Extended service contract included, 36 months", "Service contract added for $1,295", "SERVICE CONTRACT", "Vehicle service contract, 4 years or 48,000 miles", "Extended warranty plan purchased separately", "Buyer elects service contract", "Service plan, 12 months, $100 deductible"],
}
SAYS = {
    "accidents": ["no accidents ever", "no accident", "never in a crash", "never hit", "accident free, see report", "no damage history", "no body damage ever", "door was scratched and repainted", "front was hit lightly, all fixed", "light bump at the back, repaired", "small accident in the past", "had one accident, fully repaired", "backed into a pole once", "fender was replaced after a small hit", "no collisions", "hit a deer, repaired by a body shop", "had some front damage, fixed right", "someone bumped the door in a parking lot", "never been in an accident", "no accidents", "one small fender bender, fixed", "accident free", "has never been hit", "zero accidents", "no wrecks", "never wrecked", "clean accident history", "was in a minor accident last year", "bumped in a parking lot, bumper replaced", "no accident history", "one prior accident, professionally repaired", "not a single accident", "never damaged"],
    "title": ["clean title, no liens", "title clean", "clean title, ready to transfer", "title is in my name", "have the title", "clean title and registration", "title is rebuilt", "rebuilt title", "branded title", "salvage title, now fixed", "lien free", "free and clear title", "title at home", "paid off, title in hand", "there is still a loan on it", "no title, bill of sale only", "title will be mailed", "good title", "title: clean", "clean title in hand", "title is clean", "rebuilt title, drives great", "clean title", "salvage title due to hail", "clear title", "title in hand", "clean Texas title", "has a rebuilt title", "no lien, title in my name", "title is lost but can be replaced", "clean and clear title", "bank has the title", "salvage title"],
    "owners": ["two owners", "one owner since new", "I am the second owner", "three previous owners", "only one owner", "2nd owner", "bought new by my dad", "my wife's car", "I bought it from the first owner", "family owned", "have owned it for 5 years", "we have had it since 2016", "owned it for three years", "been in the family since new", "had this car 8 years", "third owner", "my daily driver for 4 years", "1-owner", "elderly owner", "it was my mom's car", "one owner", "second owner", "I'm the original owner", "1 owner", "only two owners since new", "one owner car", "single owner", "I am the third owner", "owned by my grandmother", "2 owners", "one-owner vehicle", "same owner since 2014", "had it for six years"],
    "service": ["all maintenance done on time", "service records included", "full service history", "maintained by the dealer", "have all receipts", "oil just changed", "just had an oil change", "new brakes", "new brakes all around", "brand new tires", "new front tires", "new battery", "new water pump last year", "rebuilt engine with 20k on it", "engine replaced two years ago", "new clutch", "new struts", "recent tune up", "transmission serviced", "transmission replaced", "dealer serviced its whole life", "never missed an oil change", "maintenance up to date", "synthetic oil only", "receipts for everything", "just passed inspection", "just inspected", "new alternator", "A/C was just recharged", "timing belt and water pump done", "all service records", "oil changed every 5,000 miles", "dealer maintained", "just had the brakes done", "always serviced on time", "new tires last month", "service records available", "well maintained", "regular maintenance", "new battery and alternator", "recent brakes and rotors", "just serviced", "records since new", "new timing belt at 90k", "maintained by a mechanic", "fresh oil change", "transmission rebuilt last year"],
    "condition": ["runs great", "drives great", "runs and drives", "runs good", "runs perfect", "starts every time", "no problems", "no issues", "nothing wrong with it", "no leaks", "no lights on the dash", "ice cold air", "A/C works", "A/C does not work", "heater works great", "like new inside and out", "clean inside", "good condition", "very good condition", "fair condition for its age", "some scratches and dings", "small crack in the windshield", "tear in driver seat", "paint is fading", "rust free", "a little rust", "needs brakes", "needs tires", "needs an alternator", "needs work", "has an oil leak", "leaks a little oil", "check engine light is on", "check engine light comes on sometimes", "transmission slips", "does not run", "engine knocks", "body is straight", "solid car", "strong engine and transmission", "reliable", "good tires", "bad battery", "mechanic special", "runs and drives great", "needs nothing", "cold A/C, no leaks", "minor scratches", "no rust", "excellent condition", "no mechanical issues", "check engine light is just a sensor", "runs like new", "great condition", "everything works", "A/C needs a recharge", "small dent on the door", "drives smooth", "no warning lights", "interior is spotless", "needs a little work", "some rust on the bottom", "ready to go", "engine is strong", "mechanically sound", "sold with a bad transmission"],
}
CLAIMED = ["{n} actual miles", "{n} miles on it", "miles {n}", "Mileage {n}", "odometer reads {n}", "{k}k", "{k}k mi", "{k}k original miles", "about {k}k miles", "{k},000 miles", "only {n} miles", "{n} miles and counting", "just over {k}k miles", "{k} thousand miles", "low {k}k miles", "{n} orig miles", "approx {k}k miles", "mileage is {n}",
       "{k}k miles", "{n} miles", "only {k}k original miles", "{n} mi", "{k}xxx miles", "low miles, just {n}", "{k},xxx miles", "{k}K", "around {k}k miles", "{n} original miles", "has {n} miles on it", "just turned {k}k", "miles: {n}", "{n} highway miles", "under {k}k miles", "low mileage ({n})", "with {n} miles"]
FILLER = ["Leather, sunroof, backup camera", "Bluetooth and heated seats", "Come see it today", "Cash only", "Serious buyers only", "Moving, must sell", "Financing available from $199/mo", "Will not answer 'is this available'", "V6, automatic, front wheel drive", "Third row seating", "Gray with black interior", "Located near the airport", "Gets 30 mpg", "Price is firm", "Call or text any time",
          "Trades welcome", "Tow package", "Has two keys", "Great first car", "Kelley Blue Book is higher", "Reason for selling: new baby", "All wheel drive", "Apple CarPlay", "Selling for a friend", "No low offers please", "Test drives by appointment", "Open Sunday 11 to 4", "Two sets of floor mats", "Garage kept", "Ask for Dale"]
CARS_WORDS = [["Repair order", "Invoice", "RO", "Work order", "Service invoice", "Repair estimate and invoice"], ["Mileage", "Odometer", "Miles in", "Odo", "Mileage in", "Odometer in", "Miles", "Current miles"], ["Date", "Date in", "Completed", "Invoice date", "Service date", "Date of service", "Closed"]]

# Words that only the final test uses. If one turned up here, the test would no longer be a test.
HELD_BACK = re.compile(r"^(put in |noted |oil service$|odometer shows|damage to rear$|small dent reported after|damage rated moderate|severe damage, vehicle not|salvage title or certificate|title reissued as|flood title issued$|title branded: lemon buyback|non-repairable cert|odometer discrepancy|active lien|"
                       r"new title issued, no problems reported|title brand: exported|as is, where is|full warranty by dealer|manufacturer's original warranty has not|buyer has bought|was rear ended once|have title, ready|bought it new|timing belt already|very clean inside)|\b(parking brake cable|below the legal limit|thermostat|ticking noise|rear differential|shudders at 40 mph|ignition switch|draining overnight|inner tie rods|binding|wheel bearing|humming at speed|side curtain airbag|not connected|fuel line|losing pressure|"
                       r"frame rail|dented|license plate light|dim|right rear tire|tread wear bars|mismatched|heater core|stolen)\b|keep an eye on it|repair today|flood check: no record found", re.I)


# The names of brands in the national title records, from the Texas DMV's NMVTIS Guide of October 2023, and ways they get written.
OFFICIAL = {
    "junk": ["non-repairable", "nonrepairable", "non repairable", "junked", "scrapped", "crushed", "destroyed", "export only", "export only vehicle", "certificate of destruction", "abandoned, junk", "not eligible for title"],
    "salvage": ["totaled", "total loss", "salvage - damage or not specified", "salvage - stolen", "salvage retention", "owner retained", "owner retained salvage", "salvage certificate", "insurance total loss"],
    "rebuilt": ["rebuilt salvage", "prior salvage", "prior non-repairable / repaired", "previously salvage", "assembled from parts", "reconditioned salvage", "salvaged and rebuilt"],
    "flood": ["flood damage", "salt water damage", "saltwater damage", "fresh water damage", "water damaged"],
    "lemon": ["warranty return", "manufacturer buy back", "lemon law", "lemon law vehicle", "reacquired by manufacturer", "nonconforming vehicle", "defect not corrected"],
    "odometer problem": ["not actual", "odometer not actual", "mileage not actual", "odometer discrepancy", "mileage discrepancy", "odometer tampering verified", "tampering verified", "odometer may be altered", "odometer altered", "odometer replaced", "odometer rolled back", "in excess of mechanical limits", "TMU"],
    "other": ["prior taxi", "original taxi", "prior police", "original police", "former rental", "recovered theft", "stolen, recovered", "replica", "kit", "exported", "fire damage", "hail damage", "vandalism", "bonded title", "memorandum copy", "antique", "street rod", "VIN replaced", "modified"],
}
NOT_BRANDED = ["Non-repairable: no", "Export only: no", "Totaled: no record", "Owner retained: none", "Not actual mileage: no", "Exceeds mechanical limits: no", "Odometer discrepancy: none found", "Odometer tampering: not reported", "Warranty return: no", "Salt water damage: none", "Crushed or destroyed: no record", "Certificate of destruction: none issued", "Prior police or taxi: no",
               "Title brands checked: salvage, junk, rebuilt, flood, lemon. None found", "Salvage | Junk | Rebuilt | Flood | Lemon: no problem", "No junk, salvage or non-repairable record", "Not reported as totaled", "Not salvage, not flood, not rebuilt", "Damage brand check: clear", "Mileage brand check: actual", "Odometer: actual mileage"]
EXPLAINED = ["Non-repairable: a vehicle that may only be used for parts or scrap.", "Not actual mileage means the seller knows the odometer is wrong.", "Exceeds mechanical limits means the odometer has rolled over.", "Export only vehicles can't be registered in the United States.", "Owner retained means the owner kept the car after the insurer paid.", "A certificate of destruction means a car can never return to the road.", "Junk vehicles may not be titled again.", "What is a totaled car? One that costs more to fix than it's worth."]
# Printed on every title or mileage statement, whatever is true of the car.
PREPRINTED = []
EVERY_FORM = ["[ ] The odometer reading is not the actual mileage. WARNING - ODOMETER DISCREPANCY", "[ ] The mileage stated is in excess of its mechanical limits", "[X] Reflects the actual mileage", "Check one: actual mileage / not actual mileage / exceeds mechanical limits", "( ) Not actual mileage", "( ) Exceeds mechanical limits", "Federal law requires you to state the mileage when you transfer ownership.",
              "I certify that the odometer reading is the actual mileage unless one of these is checked:", "1. Mileage in excess of mechanical limits   2. Not actual mileage - warning, odometer discrepancy", "Any alteration or erasure voids this title", "Brands may include: salvage, rebuilt, flood, junk, non-repairable", "If salvage or rebuilt, attach form 61", "False statements may result in fines", "Assignment of title by registered owner"]


def whole():
    """Adds every word there is, held back or not."""
    global HELD_BACK, HELD_BACK_LAYOUT
    HELD_BACK = HELD_BACK_LAYOUT = re.compile("(?!)")
    for part, more in read_parts("parts_site.txt").items():
        for known, words in zip(PARTS[part], more):
            known += words
    for kind, names in OFFICIAL.items():
        BRANDED[kind] += names
    NOTHING.extend(NOT_BRANDED)
    MEANS.extend(EXPLAINED)
    PREPRINTED.extend(EVERY_FORM)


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

    def __init__(self, rng, pile, real, ordinary, everything=False):
        self.rng, self.pile, self.real, self.everything = rng, pile, real, everything and pile == "train"
        self.ordinary = [line for at, line in enumerate(ordinary) if self.everything or (at % 7 == 0) == (pile == "check")]
        self.dates = self.option(9)
        self.miles_style, self.bare = rng.randrange(5), rng.random() < 0.5
        self.gap = self.pick(["  ", " ", "   ", " | ", " - ", "\t", ", ", "    ", " / "])
        self.colon = rng.choice([": ", ": ", " ", " - ", ":  ", ":", " = ", "\t"])
        self.metric = rng.random() < 0.04
        self.noise = rng.choice([0, 0, 0.04, 0.1, 0.25])

    def option(self, count):
        """One of several layouts. The last one is only for the check pile, which uses it half the time."""
        if self.pile == "check" and self.rng.random() < 0.5:
            return count - 1
        return self.rng.randrange(count if self.everything else count - 1)

    def pick(self, words):
        """The last seventh of every list is only for the check pile, which uses it half the time."""
        if len(words) < 6 or self.everything:
            return self.rng.choice(words)
        kept = max(1, len(words) // 7)
        if self.pile == "check" and self.rng.random() < 0.5:
            return self.rng.choice(words[-kept:])
        return self.rng.choice(words[:-kept])

    def date(self, date):
        month = MONTHS[date.month - 1]
        words = [f"{date:%m/%d/%Y}", f"{month} {date.day}, {date.year}", f"{date:%Y-%m-%d}", f"{date.day} {month[:3]} {date.year}", f"{date.month}/{date.day}/{date:%y}", f"{month[:3]} {date.day}, {date.year}", f"{date:%m-%d-%Y}", f"{date.month}/{date.day}/{date.year}", f"{month[:3]}. {date.day}, {date.year}"][self.dates]
        return (words, "date", date.isoformat())

    def miles(self, miles, date, unit=False):
        value = {"reading": miles, "unit": "miles", "date": date.isoformat()}
        if self.metric:
            value |= {"reading": round(miles * 1.609344), "unit": "km"}
        n, units = value["reading"], ("km", "km", "KM") if self.metric else ("mi", "miles", "mi.")
        if self.bare and not unit and not self.metric:
            return (f"{n:,}" if self.miles_style % 2 else f"{n}", "mileage", value)
        return ([f"{n:,} {units[0]}", f"{n:,} {units[1]}", f"{n} {units[0]}", f"{n:,}{units[0]}", f"{n:,} {units[2].rstrip('.')}"][self.miles_style], "mileage", value)

    def repair(self, date):
        rng = self.rng
        if rng.random() < 0.2:
            return (self.pick(OIL), "repairs", {"part": "oil change", "date": date.isoformat()})
        part = rng.choice(list(PARTS))
        words = self.pick(PARTS[part][2]) if rng.random() < 0.25 else self.pick(DID).format(self.thing(part))
        if rng.random() < 0.06:
            words += rng.choice([" (2)", " x4", ", both sides", ", customer supplied part", " per customer request"])
        return (words[0].upper() + words[1:], "repairs", {"part": part, "date": date.isoformat()})

    def thing(self, part):
        things = self.pick(PARTS[part][0])
        return f"{things}{self.rng.choice([' and ', ', ', ' & '])}{self.pick(PARTS[part][0])}" if self.rng.random() < 0.12 else things

    def problem(self, part=None, joined=None):
        part = part or self.rng.choice(list(PARTS))
        if self.real.get(part) and not joined and self.rng.random() < 0.2:
            return (self.rng.choice(self.real[part]), "problems", {"part": part, "urgent": False})
        thing, wrong = self.thing(part), self.pick(PARTS[part][1])
        urgent = self.rng.random() < 0.3
        end = self.pick(NOW if urgent else SOON)
        if joined:  # A table: what it is, what was found, and how soon to fix it.
            words = f"{thing}{joined}{wrong}" + (joined + end.strip(" .,-") if end else "")
        else:
            words = self.pick(WRONG).format(thing=thing, wrong=wrong)
            if self.rng.random() < 0.15:
                words += self.pick(REMARKS)
            words += end
        return (words[0].upper() + words[1:], "problems", {"part": part, "urgent": urgent})

    def crash(self, how, date):
        rng = self.rng
        if how == "not said" or how == "severe" and rng.random() < 0.4:
            words = self.pick(UNSAID if how == "not said" else SEVERE).format(place=self.pick(PLACES), place2=self.pick(PLACES))
        else:
            words = self.pick(CRASH).format(how=rng.choice(HOW[how]), place=self.pick(PLACES), place2=self.pick(PLACES))
        words = words[0].upper() + words[1:]
        for _ in range(rng.choice([0, 0, 1, 1, 2])):
            words += rng.choice([". ", ". ", ", ", "; "]) + re.sub(r"\d", lambda _: rng.choice("123456789"), self.pick(AFTER).format(place=self.pick(PLACES)))
        return (words, "accidents", {"severity": how, "date": date.isoformat()})

    def brand(self, kind, date):
        rng = self.rng
        if kind in ("lien", "clean"):
            words = self.pick(LIENS if kind == "lien" else CLEANS).format(bank=rng.choice(BANKS))
        else:
            name = rng.choice(BRANDED[kind])
            words = self.pick(BRAND).format(rng.choice([name, name, name.upper(), name.capitalize()]))
        if words[0].islower():
            words = words[0].upper() + words[1:]
        return (words, "titles", {"kind": kind, "date": date.isoformat()})

    def vin(self, car):
        return (car["vin"], "vins", car["vin"])

    def money(self, dollars):
        return (self.rng.choice([f"${dollars:,}", f"${dollars}", f"${dollars:,}.00", f"$ {dollars:,}"]), "price", dollars)

    def phone(self):
        a, b = self.rng.randint(200, 989), self.rng.randint(100, 199)
        return self.rng.choice([f"({a}) 555-0{b}", f"{a}-555-0{b}", f"{a}.555.0{b}", f"555-0{b}"])

    def aside(self):
        """A line that is not a fact about the car, whatever it looks like."""
        rng = self.rng
        return rng.choice([lambda: rng.choice(self.ordinary), lambda: rng.choice(self.ordinary), lambda: self.pick(SMALL_PRINT), lambda: self.pick(NOTHING), lambda: self.pick(MEANS), lambda: self.pick(MEANS), lambda: f"Page {rng.randint(1, 9)} of {rng.randint(9, 12)}",
                           lambda: f"{rng.choice(['Phone', 'Tel', 'Call', 'Fax'])} {self.phone()}", lambda: f"{rng.choice(['Stock no.', 'Control number', 'Ref', 'Account', 'Tag', 'Hat'])} {rng.randint(100, 999999)}",
                           lambda: f"{rng.choice(['MPG', 'Engine', 'Cylinders', 'Doors', 'Horsepower'])}: {rng.choice(['27/36', '2.4L', '6', '4', '185'])}", lambda: f"{rng.randint(100, 9999)} {rng.choice(['Main St', 'Oak Ave', 'Route 9', 'Elm Blvd'])}, {rng.choice(TOWNS)}, {rng.choice(SHORT)} {rng.randint(10000, 99999)}"])()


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
    built = rng.randint(2002, 2024)
    most = rng.choice([3, 5, 9, 14, 14, 30])
    date, miles, events = datetime.date(built, rng.randint(1, 12), rng.randint(1, 28)), rng.randint(4, 40), []
    a_year = rng.randint(4_000, 19_000)
    if rng.random() < 0.3:  # The day it was delivered, with almost no miles.
        events.append({"kind": rng.choice(["inspection", "sale"]), "date": date, "miles": miles, "town": rng.choice(TOWNS), "state": rng.randrange(len(STATES)), "shop": rng.choice(SHOPS), "crash": "minor", "brand": "clean"})
    while len(events) < most:
        gap = rng.randint(30, 200 if most == 30 else 800)
        date += datetime.timedelta(days=gap)
        if date >= datetime.date(2026, 12, 1):
            break
        miles += max(50, int(gap / 365 * a_year * rng.uniform(0.6, 1.4)))
        kind = rng.choices(["service", "inspection", "sale", "accident", "title"], [6, 2, 1, 1.5, 1.5])[0]
        events.append({"kind": kind, "date": date, "miles": miles, "town": rng.choice(TOWNS), "state": rng.randrange(len(STATES)), "shop": rng.choice(SHOPS), "crash": rng.choice(["minor", "moderate", "severe", "not said"]), "brand": rng.choice([*BRANDED, "lien", "clean", "clean"])})
    if len(events) > 3 and rng.random() < 0.12:  # Somebody rolled the miles back.
        for event in events[rng.randint(2, len(events) - 1):]:
            event["miles"] = max(1_000, event["miles"] - rng.randint(20_000, 60_000))
    return {"make": make, "model": rng.choice(CARS[make]) + rng.choice(TRIMS), "year": built, "vin": make_vin(rng), "events": events, "miles": events[-1]["miles"] if events else miles,
            "owners": 1 + sum(e["kind"] == "sale" for e in events), "price": rng.randint(15, 420) * 100 - rng.choice([0, 0, 1, 5, 50])}


def name(car):
    return f"{car['year']} {car['make']} {car['model']}"


def happened(hand, event):
    """What one line of a history says, besides the date and miles. Often it says more than one thing."""
    rng, date = hand.rng, event["date"]
    said = []
    if event["kind"] == "accident":
        said.append(hand.crash(event["crash"], date))
    elif event["kind"] == "title":
        said.append(hand.brand(event["brand"], date))
        if rng.random() < 0.2:
            said.append(hand.pick(["Registration issued or renewed", "Loan paid off, lien released", "Owner moved to a new address", "Title number changed"]))
    elif event["kind"] == "sale":
        said.append(hand.pick(MOVED))
    elif event["kind"] == "inspection":
        said.append(hand.pick(SEEN))
    else:
        for _ in range(rng.choice([1, 1, 1, 2, 2, 3])):
            said.append(hand.repair(date) if rng.random() < 0.75 else hand.pick(CHECKED))
    join = rng.choice([". ", ". ", ", ", "; ", " / ", "\n"])
    return [piece for at, thing in enumerate(said) for piece in ([join] if at else []) + [thing]]


def place(hand, event):
    town, state = event["town"], event["state"]
    return hand.rng.choice([f"{town}, {STATES[state]}", f"{town}, {SHORT[state]}", STATES[state], event["shop"], f"{event['shop']}, {town}", hand.pick(SOURCES), SHORT[state], f"{event['shop']}, {town}, {STATES[state]}. {hand.phone()}"])


def top_lines(hand, car, extra=()):
    """The lines that say which car and when, in any order."""
    rng = hand.rng
    lines = [[f"{rng.choice(['', '', 'Vehicle: ', 'Year/Make/Model: ', 'Car: '])}{name(car)}"], [f"{rng.choice(['VIN', 'VIN', 'VIN', 'Vehicle Identification Number', 'VIN#', 'Vehicle ID', 'Serial no.', ''])}{hand.colon}".lstrip(": -=\t"), hand.vin(car)], *extra]
    for words in ("License plate", "Color", "Engine", "Body style", "Customer", "Drive type", "Country of assembly", "Stock number"):
        if rng.random() < 0.12:
            lines.append([f"{words}{hand.colon}{rng.choice(['4KLM209', 'Blue', '2.5L I4', 'Sedan 4 door', rng.choice(NAMES), 'FWD', 'United States', str(rng.randint(1000, 99999))])}"])
    rng.shuffle(lines)
    return lines


def write(hand, page, lines):
    """Writes some lines, sometimes two to a line, as forms do."""
    side = hand.rng.random() < 0.25
    for at, line in enumerate(lines):
        page(*line, end=hand.gap if side and at % 2 == 0 and at + 1 < len(lines) else "\n")


def report(hand, car, page):
    rng = hand.rng
    page(hand.pick(["VEHICLE HISTORY REPORT", "Vehicle History", "AutoRecord Vehicle Report", "Car History Summary", "History report", "Ownership and history", "Vehicle background check", "What we found about this car", "Report summary", "Reported events", "Vehicle record search"]))
    if rng.random() < 0.3:
        page(f"{rng.choice(['Report run', 'Printed', 'Report date', 'Generated', 'As of', 'Data through'])}{hand.colon}{hand.date(datetime.date(2026, 12, rng.randint(1, 24)))[0]}")
    count, many = car["owners"], "s" * (car["owners"] > 1)
    owners = (hand.pick([f"Owners on record: {count}", f"{count} previous owner{many}", f"Number of owners: {count}", f"{count}-owner vehicle", f"Owners: {count}", f"{count} owner{many}", f"Previous owners: {count}", f"{count} owner{many} reported", f"This car has had {count} owner{many}", f"Total owners {count}", f"Estimated owners: {count}", f"{count} registered owner{many}"]), "owners", count)
    write(hand, page, top_lines(hand, car, [[owners]] if rng.random() < 0.85 else []))
    crashed, branded = any(e["kind"] == "accident" for e in car["events"]), any(e["kind"] == "title" for e in car["events"])
    for words in rng.sample(NOTHING, rng.randint(0, 5)):
        # A report doesn't say "no accidents" about a car it lists one for.
        if not (crashed and re.search("accident|damage|total", words, re.I)) and not (branded and re.search("title|brand|lien|salvage|lemon|junk", words, re.I)):
            page(words)
    page()
    layout = hand.option(6)
    if layout == 1:  # A section for each kind of record.
        sections = [(["Odometer", "Mileage history", "Odometer records", "Odometer readings", "Mileage"], None), (["Title history", "Titles", "Title and brand records", "Title information", "Ownership and titles"], "title"),
                    (["Accidents and damage", "Damage history", "Collision records", "Accident history", "Damage reports"], "accident"), (["Service history", "Maintenance records", "Service", "Service and repair", "Work done"], "service"), (["Other records", "Inspections", "Registration"], "inspection")]
        rng.shuffle(sections)
        heads = rng.random() < 0.5
        for names, kind in sections:
            page(rng.choice(names))
            found = [e for e in car["events"] if kind in (None, e["kind"])]
            if heads and found:
                page(hand.gap.join(["Date", *(["Odometer", "Source"] if kind is None else rng.choice([["State", "Record"], ["Details"], ["What happened"], ["Source", "Description"]]))]))
            for event in found:
                if kind is None:
                    row = [[hand.date(event["date"])], [hand.miles(event["miles"], event["date"])], *([[place(hand, event)]] if rng.random() < 0.7 else [])]
                else:
                    row = [[hand.date(event["date"])], *([[place(hand, event)]] if rng.random() < 0.5 else []), happened(hand, event)]
                page(*[piece for at, cell in enumerate(row) for piece in ([hand.gap] if at else []) + cell])
            if not found:
                page(hand.pick(["None reported", "No records", "Nothing on file", "No data", "0 records found", "None", "No events reported"]))
            page()
        return
    # Otherwise every event is one record: a row, a sentence, or a small block.
    columns = rng.choice([["date", "miles", "place", "what"], ["date", "place", "miles", "what"], ["date", "miles", "what"], ["date", "what", "miles"], ["miles", "date", "what"], ["place", "date", "miles", "what"], ["date", "miles", "what", "place"], ["date", "place", "what", "miles"]])
    if layout == 5:
        columns = rng.choice([["what", "date", "miles"], ["place", "miles", "date", "what"], ["what", "miles", "date", "place"]])
    if layout in (0, 5) and rng.random() < 0.6:
        page(hand.gap.join({"date": "Date", "miles": rng.choice(["Odometer", "Miles", "Mileage"]), "place": rng.choice(["Source", "Location", "Reported by"]), "what": rng.choice(["Comments", "Details", "Record", "Event"])}[column] for column in columns))
    if layout == 3 and columns[0] == "miles":
        columns = ["date", "miles", "place", "what"]  # Blocks that start with the miles are kept for the final test.
    words = {"date": rng.choice(["Date", "Reported", "On"]), "miles": rng.choice(["Mileage", "Odometer", "Miles"]), "place": rng.choice(["Source", "Location", "By"]), "what": rng.choice(["Details", "Event", "Comments", "Record"])}
    for event in car["events"]:
        cells = {"date": [hand.date(event["date"])], "miles": [hand.miles(event["miles"], event["date"])], "place": [place(hand, event)], "what": happened(hand, event)}
        if rng.random() < 0.08:
            cells["miles"] = [rng.choice(["", "---", "n/a", "not reported"])]
        if layout in (0, 5):
            page(*[piece for at, column in enumerate(columns) for piece in ([hand.gap] if at else []) + cells[column]])
        elif layout == 2:
            when, miles = cells["date"], [hand.miles(event["miles"], event["date"], unit=True)]
            page(*rng.choice([["On ", *when, " at ", *miles, hand.colon], [*when, " (", *miles, "): "], ["In ", STATES[event["state"]], " on ", *when, ", with ", *miles, ": "], [*when, ", odometer ", *miles, ". "]]), *cells["what"], ".")
        elif layout == 3:
            for column in columns:
                page(*cells[column])
            page()
        else:
            for column in columns:
                page(f"{words[column]}{hand.colon}", *cells[column])
            page(rng.choice(["", "-----", "", "* * *"]))


def invoice(hand, car, page):
    rng = hand.rng
    events = [e for e in car["events"] if e["kind"] == "service"][-rng.randint(1, 4):] or car["events"][-1:]
    layout, table = hand.option(6), rng.random() < 0.2
    if table:  # A log: one line a visit.
        page(hand.pick(["Service history", "Maintenance log", "Service records", "Repair history", "Maintenance record", "Work history", "Service log"]))
        write(hand, page, top_lines(hand, car))
        if rng.random() < 0.6:
            page(hand.gap.join(["Date", "Miles", rng.choice(["Work done", "Service", "Description"])]))
        for event in [e for e in car["events"] if e["kind"] in ("service", "inspection")] or events:
            page(hand.date(event["date"]), hand.gap, hand.miles(event["miles"], event["date"]), hand.gap, *happened(hand, {**event, "kind": "service"}))
        return
    for event in events:
        date = event["date"]
        page(event["shop"])
        if rng.random() < 0.7:
            page(f"{rng.randint(100, 9999)} {rng.choice(['Main St', 'Oak Ave', 'Route 9'])}, {event['town']}, {SHORT[event['state']]}{hand.gap}{rng.choice(['Phone ', 'Tel ', ''])}{hand.phone()}")
        page(f"{hand.pick(CARS_WORDS[0])} {rng.choice(['', '#', 'no. '])}{rng.randint(1_000, 999_999)}")
        write(hand, page, top_lines(hand, car, [[f"{hand.pick(CARS_WORDS[2])}{hand.colon}", hand.date(date)], [f"{hand.pick(CARS_WORDS[1])}{hand.colon}", hand.miles(event["miles"], date)]]))
        if rng.random() < 0.35:
            wrong = rng.choice([word for part in PARTS.values() for word in part[1]])
            page(f"{hand.pick(['Customer states', 'Customer concern', 'Complaint', 'Reason for visit', 'Concern', 'Customer says'])}{hand.colon}{hand.pick(['noise when braking', 'check engine light on', 'car will not start', 'vibration at speed', 'pulls to one side', f'something is {wrong}', 'burning smell'])}")
        if rng.random() < 0.4:
            page(hand.gap.join(rng.choice([["Description", "Amount"], ["Qty", "Part", "Price"], ["Labor", "Parts", "Total"], ["Work performed"], ["Services"]])))
        total = 0
        for at in range(rng.randint(1, 6)):
            cost = rng.randint(20, 1400)
            total += cost
            fact = hand.repair(date) if rng.random() < 0.85 else hand.pick(CHECKED)
            page(*[(fact, hand.gap, f"${cost}.00"), (str(rng.randint(1, 4)), hand.gap, fact, f"{hand.gap}parts {cost * 0.6:.2f}{hand.gap}labor {cost * 0.4:.2f}"), (rng.choice(["- ", "* ", "• "]), fact), (fact,), (f"{at + 1}. ", fact, "."), (f"{rng.choice(['Correction', 'Repair', 'Work performed', 'Service'])}{hand.colon}", fact)][layout])
        if rng.random() < 0.45:
            page(hand.pick(["Customer declined: ", "Recommended, not done: ", "Tech notes: ", "Still needs: ", "Declined today: ", "Advised customer: ", "Future repairs: ", "Not done at this visit: ", "Needs: ", "Found during inspection: "]), hand.problem())
        for words in rng.sample(["Shop supplies $4.50", "Tax $12.38", "Hazardous waste fee $3.00", "Discount -$10.00", "Labor rate $120/hr", "Coupon applied"], rng.randint(0, 3)):
            page(words)
        page(f"{rng.choice(['Total', 'Amount due', 'Paid', 'Grand total', 'Balance'])} ${total:,}.00")
        page(hand.pick([f"Next oil change due at {event['miles'] + 5000:,} miles", "Parts and labor guaranteed 12 months or 12,000 miles", "Thank you for your business", "Old parts returned on request", f"Next service: {event['miles'] + 7500} mi", f"Return at {event['miles'] + 3000:,} mi or in 6 months", f"Due next: {event['miles'] + 6000:,}"]))
        page()


def inspection(hand, car, page):
    rng = hand.rng
    last = car["events"][-1]
    date = last["date"] + datetime.timedelta(days=rng.randint(1, 25))
    page(hand.pick(["PRE-PURCHASE INSPECTION", "Vehicle Inspection Report", "Multi-point inspection", "Used car check", "Inspection results", "Mechanic's report", "Buyer's inspection", "Vehicle health check", "Inspection checklist"]))
    write(hand, page, [[rng.choice(SHOPS)], *top_lines(hand, car, [[f"{rng.choice(['Date', 'Inspected on', 'Inspection date', 'Performed'])}{hand.colon}", hand.date(date)], [f"{hand.pick(['Odometer', 'Mileage', 'Miles', 'Current mileage', 'Odometer reading', 'Mileage at inspection'])}{hand.colon}", hand.miles(car["miles"] + rng.randint(1, 90), date)]])])
    page()
    bad = [hand.rng.choice(list(PARTS)) for _ in range(rng.randint(0, 7))]
    good = [part for part in PARTS if part not in bad and rng.random() < 0.7]
    layout = hand.option(7)
    fine = lambda part: f"{hand.pick(PARTS[part][0]).capitalize()}{rng.choice([', no problems found', ' in good condition', ' working as it should', ' at 7 mm, good', ' OK', ': good', ' checked', ' - no issues', ' 8/32 tread'])}"
    if layout in (0, 1, 6):  # A row for each part, or a box to tick.
        pass_word, fail_word = rng.choice([("PASS", "FAIL"), ("OK", "ATTN"), ("Good", "Poor"), ("Green", "Red"), ("Good", "Needs work"), ("5", "1"), ("Satisfactory", "Unsatisfactory")])
        on, off = rng.choice([("[X]", "[ ]"), ("(x)", "( )"), ("☒", "☐"), ("[x]", "[]"), ("YES", "NO")])
        for part, is_bad in rng.sample(rows := [(p, True) for p in bad] + [(p, False) for p in good], len(rows)):
            if layout == 0:
                page(part.capitalize(), hand.gap, fail_word if is_bad else pass_word, *([hand.gap, hand.problem(part)] if is_bad else rng.choice([[], [], [hand.gap, "no remarks"]])))
            elif layout == 1:
                page(f"{on if is_bad else off} ", hand.problem(part) if is_bad else hand.pick(WRONG[:6]).format(thing=hand.pick(PARTS[part][0]), wrong=hand.pick(PARTS[part][1])))
            else:
                page(*([hand.problem(part), hand.gap, fail_word] if is_bad else [fine(part), hand.gap, pass_word]))
    elif layout in (2, 3):  # What needs work, then what doesn't. Sometimes as a table.
        sections = [("bad", hand.pick(["Needs attention", "Problems found", "Items to repair", "Recommended repairs", "Failed", "Repairs needed", "Concerns"])), ("good", hand.pick(["Passed", "No problems", "Checked and OK", "In good order", "Good", "Items that passed", "Nothing needed"]))]
        rng.shuffle(sections)
        table = hand.gap if layout == 3 and len(hand.gap) > 1 else None
        for which, head in sections:
            page(head)
            if which == "bad" and table and rng.random() < 0.6:
                page(table.join(["Item", rng.choice(["Finding", "Condition"]), rng.choice(["When", "Priority"])]))
            for part in bad if which == "bad" else good:
                page(rng.choice(["", "- "]) if not table else "", hand.problem(part, table) if which == "bad" else fine(part))
            if not bad and which == "bad":
                page("None")
    elif layout == 4:  # Sentences.
        for part, is_bad in rng.sample(rows := [(p, True) for p in bad] + [(p, False) for p in good], len(rows)):
            page(hand.problem(part) if is_bad else fine(part), end=rng.choice([". ", ".\n"]))
        page()
    else:
        for part, is_bad in rng.sample(rows := [(p, True) for p in bad] + [(p, False) for p in good], len(rows)):
            page(f"{part.capitalize()}{hand.colon}", hand.problem(part) if is_bad else rng.choice(["good", "OK", "no problems", "fine", "passed"]))
    page(hand.pick([f"Inspector: {rng.choice(NAMES)}", "This inspection is not a warranty.", f"Road tested {rng.randint(3, 12)} miles", "Inspected by a certified technician", "We checked 120 points.", f"Technician {rng.choice(NAMES)}", "Test drive completed, no unusual noises"]))


def listing(hand, car, page):
    rng = hand.rng
    claimed = car["miles"] if rng.random() < 0.8 else max(9_000, car["miles"] - rng.randint(15_000, 50_000))
    dollars = car["price"]
    price = (hand.pick([f"${dollars:,}", f"${dollars}", f"asking ${dollars:,}", f"${dollars:,} obo", f"{dollars} firm", f"${dollars // 100 / 10:g}k" if dollars % 100 == 0 else f"${dollars:,}", f"${dollars:,} or best offer", f"${dollars:,}.00", f"only ${dollars:,}", f"${dollars:,} cash"]), "price", dollars)
    miles = (hand.pick(CLAIMED).format(k=claimed // 1000, n=f"{claimed:,}" if rng.random() < 0.7 else claimed), "claims", {"about": "mileage"})
    claims = [(words[0].upper() + words[1:] if rng.random() < 0.5 else words, "claims", {"about": about}) for about, words in ((about, hand.pick(SAYS[about])) for about in rng.choices(list(SAYS), k=rng.randint(1, 8)))]
    things = claims + [miles] * (rng.random() < 0.85) + rng.sample(FILLER, rng.randint(0, 6)) + [hand.aside() for _ in range(rng.choice([0, 0, 0, 1, 2]))]
    rng.shuffle(things)
    layout = hand.option(5)
    first = {0: [[f"{name(car)}{rng.choice([' - ', ', ', ' '])}", price]], 1: [[name(car)], [f"{rng.choice(['Price', 'Asking', 'Price: ', 'PRICE'])}{hand.colon}", price]], 2: [[f"{rng.choice(['Selling my ', 'For sale: ', 'FS: ', 'Up for sale is my '])}{name(car)}."]], 3: [[price, hand.gap, name(car)]], 4: [[f"{name(car).upper()} for sale by owner"]]}[layout]
    for line in first:
        page(*line)
    join = hand.pick([". ", ", ", "\n", "! ", ".\n", " - ", "; ", "\n* ", " / "])
    if join == "\n* ":
        page("* ", end="")
    page(*[piece for at, thing in enumerate(things) for piece in ([join] if at else []) + [thing]])
    if layout in (2, 4):
        page(*rng.choice([["first ", price, " takes it"], ["Price is ", price], ["I want ", price, " for it"], [price]]))
    if rng.random() < 0.35:
        page(f"VIN{hand.colon}", hand.vin(car))


def terms(hand, car, page):
    rng = hand.rng
    page(hand.pick(["BUYERS GUIDE", "Bill of Sale", "USED VEHICLE SALE TERMS", "Purchase Contract", "Sales contract", "Vehicle purchase order", "Retail order for a used vehicle", "Dealer paperwork", "Sale agreement"]))
    lines = top_lines(hand, car)
    ticked, layout = rng.choice(list(WARRANTIES)), hand.option(5)
    on, off = rng.choice([("[X]", "[ ]"), ("(x)", "( )"), ("☒", "☐"), ("YES", "NO"), ("[x]", "[]"), ("X", "_"), ("(X)", "(_)")])
    price = [f"{hand.pick(['Sale price', 'Price', 'Total cash price', 'Vehicle price', 'Cash price of vehicle', 'Selling price', 'Purchase price'])}{hand.colon}", hand.money(car["price"])]
    offers = []
    for kind in rng.sample(list(WARRANTIES), len(WARRANTIES)):
        words = hand.pick(WARRANTIES[kind])
        fact = (words, "warranty", {"kind": kind})
        if layout in (0, 1):  # Boxes, ticked and not.
            offers.append([f"{on} ", fact] if kind == ticked else [f"{off} {words}"])
        elif kind == ticked:
            offers.append([rng.choice(["Warranty", "Warranty terms", "Coverage"]) + hand.colon if layout == 2 else "", fact, "." if layout == 3 else ""])
        elif layout == 4:
            offers.append([f"{kind.capitalize()}{hand.colon}{rng.choice(['no', 'not offered', 'none', 'N/A'])}"])
    extra = [[f"{rng.choice(['Documentation fee', 'Doc fee', 'Title fee', 'Registration', 'Sales tax'])}{hand.colon}${rng.randint(20, 900)}"] for _ in range(rng.randint(0, 3))]
    if rng.random() < 0.4:
        extra.append([f"{rng.choice(['Deposit received', 'Down payment', 'Trade-in allowance', 'Amount financed'])}{hand.colon}${rng.randint(1, 40) * 100}"])
    blocks = [lines, offers, [price, *extra] if rng.random() < 0.8 else extra, [[rng.choice(hand.ordinary)] for _ in range(rng.randint(0, 4))]]
    if rng.random() < 0.3:
        rng.shuffle(blocks)
    for block in blocks:
        for line in block:
            page(*line)
    page(hand.pick(["Ask the dealer to put all promises in writing.", "Buyer signature ____________", "Spoken promises are difficult to enforce.", "The information on this form is part of any contract to buy this vehicle.", "Signed by both parties", "Seller ____________ Date ________", "Buyer has read and understands this form."]))


def title(hand, car, page):
    rng = hand.rng
    kind, date = rng.choice([*BRANDED, "lien", "lien", "clean", "clean"]), car["events"][-1]["date"]
    if rng.random() < 0.5:
        mark = hand.brand(kind, date)
    else:  # The short form that is stamped or typed in a box.
        stamp = {"clean": ["BRAND: NONE", "BRANDS: NONE", "NO BRANDS", "TITLE STATUS: CLEAR"], "lien": [f"LIENHOLDER: {rng.choice(BANKS)}", f"FIRST LIEN {rng.choice(BANKS)}", f"LIEN HOLDER NAME: {rng.choice(BANKS)}"]}.get(kind)
        brand = rng.choice(BRANDED.get(kind, [""])).upper()
        mark = (rng.choice(stamp or [f"BRAND: {brand}", f"{brand} VEHICLE", brand, f"TITLE BRAND {brand}", f"REMARKS: {brand}", f"LEGEND: {brand}"]), "titles", {"kind": kind, "date": date.isoformat()})
    state = rng.randrange(len(STATES))
    page(rng.choice([f"STATE OF {STATES[state].upper()}", STATES[state], f"{STATES[state].upper()} DEPARTMENT OF MOTOR VEHICLES", f"{STATES[state]} Motor Vehicle Division"]))
    page(hand.pick(["CERTIFICATE OF TITLE", "Certificate of Title to a Motor Vehicle", "VEHICLE TITLE", "TITLE CERTIFICATE", "Motor vehicle title", "CERTIFICATE OF TITLE FOR A VEHICLE", "Title"]))
    lines = [[rng.choice(["", "VIN ", "VEHICLE ID NUMBER ", "IDENTIFICATION NO. ", "VIN: "]), hand.vin(car), f"{hand.gap}{car['year']}{hand.gap}{car['make'].upper()}{hand.gap}{car['model'].upper()}"],
             [rng.choice(["ODOMETER ", "MILEAGE ", "ODOMETER READING ", "ODOMETER: ", "Odometer "]), hand.miles(car["miles"], date), rng.choice(["", "", " ACTUAL", " A"])], [rng.choice(["ISSUED ", "DATE OF ISSUE ", "TITLE DATE ", "ISSUE DATE: ", "Date issued "]), hand.date(date)], rng.choice([[mark], ["-- ", mark, " --"], ["Remarks  ", mark], [mark]]),
             [f"{rng.choice(['OWNER', 'NAME OF OWNER', 'REGISTERED OWNER'])} {rng.choice(NAMES).upper()}"], [f"{rng.choice(['CONTROL NO.', 'TITLE NO.', 'DOCUMENT'])} {rng.randint(10**7, 10**9)}"]]
    if kind != "lien":
        lines.append([rng.choice(["LIENHOLDER: NONE", f"FIRST LIEN: {rng.choice(BANKS)}   RELEASED {rng.randint(1, 12):02}/02/2019", "NO LIENS RECORDED", "LIEN: NONE", f"LIEN RELEASED BY {rng.choice(BANKS).upper()}"])])
    if PREPRINTED and rng.random() < 0.5:
        lines += [[words] for words in rng.sample(PREPRINTED, rng.randint(1, 5))]
    rng.shuffle(lines)
    for line in lines:
        page(*line)


def unrelated(hand, car, page):
    rng = hand.rng
    lines = [f"Paid ${rng.randint(2, 90)}.00", f"Policy {rng.randint(10**7, 10**8)}", f"Milk 3.49  Bread 2.99  Total {rng.randint(5, 90)}.48", "Call the school about Tuesday.", f"Table for {rng.randint(2, 9)} at 7:30", f"{rng.choice(['Soup', 'Salad', 'Iced tea', 'Sandwich', 'Coffee'])} ${rng.randint(2, 14)}", f"Order {rng.randint(1000, 99999)} shipped",
             f"Balance due ${rng.randint(20, 900)}", "Return library books.", f"Room {rng.randint(100, 900)}, second floor", "Dear neighbor, the street will be closed on Friday.", f"Date{hand.colon}{rng.randint(1, 12)}/{rng.randint(1, 28)}/2026", hand.pick(SMALL_PRINT)] + rng.sample(hand.ordinary, 12)
    page(hand.pick(["Parking receipt", "Electric bill", "Grocery receipt", "Class notes", "Dinner menu", "Rental agreement", "Letter", "Phone bill", "Shopping list", "Event program"]))
    for line in rng.sample(lines, rng.randint(2, 14)):
        page(line)


MAKERS = {"history report": report, "repair record": invoice, "inspection": inspection, "listing": listing, "sale terms": terms, "title": title, "not about a car": unrelated}
SHARE = [27, 18, 18, 14, 10, 8, 5]
SLIPS = {"O": "0", "0": "O", "l": "1", "1": "l", "I": "l", "5": "S", "S": "5", "B": "8", "e": "c", ",": "."}


def looks(hand, text, facts, photo):
    """Lines that aren't facts, pages that start halfway, wrapped lines, capitals, and the slips of a machine reading a photo. The marks move along."""
    rng = hand.rng
    ends = [at + 1 for at, c in enumerate(text) if c == "\n"]
    if rng.random() < 0.25 and len(ends) > 6:  # The second page of something, or a page that breaks off.
        cuts = [0, *ends]
        start, end = rng.choice([(rng.choice(cuts[: len(cuts) // 2]), len(text)), (0, rng.choice(cuts[len(cuts) // 2:]))])
        text = text[start:end]
        facts[:] = [{**fact, "start": fact["start"] - start, "end": fact["end"] - start} for fact in facts if fact["start"] >= start and fact["end"] <= end]
    ends = [at + 1 for at, c in enumerate(text) if c == "\n" and not any(fact["start"] < at + 1 < fact["end"] for fact in facts)]
    for at in reversed(ends):
        if rng.random() < hand.noise:
            extra = hand.aside() + "\n"
            text = text[:at] + extra + text[at:]
            for fact in facts:
                if fact["start"] >= at:
                    fact["start"] += len(extra)
                    fact["end"] += len(extra)
    case = rng.random()
    if case < 0.15:
        change = str.upper if case < 0.1 else str.lower
        text = "".join(change(c) if len(change(c)) == 1 else c for c in text)
    if rng.random() < 0.4:  # A narrow page. A line break takes the place of a space, so nothing moves.
        width, letters, start = rng.randint(35, 110), list(text), 0
        while start + width < len(letters):
            line = text.find("\n", start, start + width)
            space = text.rfind(" ", start, start + width)
            if line < 0 and space > start:
                letters[space] = "\n"
            start = (line if line >= 0 else space if space > start else start + width) + 1
        text = "".join(letters)
    if photo:
        slips = rng.choice([0.004, 0.012, 0.025])
        text = "".join(SLIPS.get(c, c) if rng.random() < slips else c for c in text)
    return text


def make(number, seed, real, ordinary, everything=False):
    rng = random.Random(f"{seed}-{number}")
    pile = "check" if number % 12 == 1 else "train"
    car = history(rng)
    while not car["events"]:
        car = history(rng)
    kind = rng.choices(list(MAKERS), SHARE)[0]
    while True:
        page, hand = Page(), Hand(rng, pile, real[pile], ordinary, everything)
        MAKERS[kind](hand, car, page)
        if not HELD_BACK_LAYOUT.search(page.text) and not any(HELD_BACK.search(page.text[fact["start"]:fact["end"]]) for fact in page.facts):
            break
    photo = rng.random() < 0.2
    facts = sorted(page.facts, key=lambda fact: fact["start"])
    text = looks(hand, page.text, facts, photo)
    return {"id": f"made-{seed}-{number}", "pile": pile, "kind": kind, "photo": photo, "text": text, "facts": facts}


def own_words(path):
    """Short things owners wrote about one part, kept apart by pile."""
    found = {"train": collections.defaultdict(list), "check": collections.defaultdict(list), "test": collections.defaultdict(list)}
    for line in open(path, encoding="utf-8") if path else []:
        entry = json.loads(line)
        first = re.split(r"(?<=[.!?])\s", entry["text"])[0].strip(" .")
        if entry["source"] == "complaints" and 25 <= len(first) <= 140 and not re.search(r"contact|owns|recall|purchased|\bTL\b|\*", first, re.I) and not HELD_BACK.search(first):
            found[entry["pile"]][entry["part"]].append(first)
    return found


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("count", type=int)
    parser.add_argument("out")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--real")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--whole", action="store_true")
    options = parser.parse_args()
    if options.whole:
        whole()
    real = own_words(options.real)
    ordinary = (pathlib.Path(__file__).parent / "ordinary.txt").read_text(encoding="utf-8").splitlines()
    with open(options.out, "w", encoding="utf-8", newline="\n") as file:
        for number in range(options.count):
            file.write(json.dumps(make(number, options.seed, real, ordinary, options.all or options.whole), ensure_ascii=False) + "\n")
