/** The questions on the start page. Every question has options to tap, and no path has more than three. */
export interface Option {
  label: string;
  note?: string;
  to: string;
}

export interface Ask {
  ask: string;
  help?: string;
  options: Option[];
}

export interface Todo {
  text: string;
  link?: { href: string; label: string };
}

export interface Answer {
  title: string;
  todo: [Todo, Todo, Todo];
}

export const FIRST = "moment";

const LOOK_UP = { href: "/car#name", label: "Look up a car" };
const BY_VIN = { href: "/car#vin", label: "Look it up by VIN" };
const FILES = { href: "/car#files", label: "Add papers or photos" };
const CHECKLIST = { href: "/visit", label: "Open the checklist" };
const OFFERS = { href: "/offers#own", label: "Add up the payments" };
const WORDS = { href: "/words", label: "See the words" };

export const ASKS: Record<string, Ask> = {
  moment: {
    ask: "What do you need help with?",
    help: "This is a guide to buying a used car. Tap what fits best, and you'll get three things to do next. You don't need to know about cars.",
    options: [
      { label: "A question, or I'm not sure", note: "No car picked yet, or just looking around", to: "starting" },
      { label: "A car I found, or a few", note: "You have an ad, a paper, or someone who's selling it", to: "found" },
      { label: "Seeing a car in person", note: "Next to it now, going soon, or you just saw it", to: "seeing" },
      { label: "Paying, signing, or an offer I got", note: "A deposit, the full price, or monthly payments", to: "paying" },
      { label: "A car I already bought or paid for", note: "Something worries you, or you want to check", to: "bought" },
    ],
  },
  starting: {
    ask: "What would help you first?",
    options: [
      { label: "I don't know where to begin", to: "no-car" },
      { label: "I know which model I want", note: "For example, a Honda Civic", to: "look-up" },
      { label: "I can't choose between cars", to: "compare" },
      { label: "I want a word explained", note: "Something you read, or something someone said", to: "word" },
      { label: "I'm thinking about an electric car", note: "Or a hybrid, which runs on gas and a battery", to: "electric" },
      { label: "I'm just looking around", to: "look-around" },
    ],
  },
  found: {
    ask: "What do you have so far?",
    help: "If you have more than one of these, tap the one you want help with first.",
    options: [
      { label: "An ad", note: "On a website, in an app, or on paper", to: "ad" },
      { label: "Papers, or photos of them", note: "A report on its past, repair bills, or a loan offer", to: "paper-kind" },
      { label: "Two or more cars to choose from", to: "compare" },
      { label: "A seller who wants money first", note: "To hold the car, to ship it, or before you see it", to: "deposit" },
      { label: "Something the seller said", note: "Such as “it's sold as is”", to: "word" },
      { label: "Just the car, or I'm not sure", note: "You know what it is, or who's selling it", to: "look-up" },
    ],
  },
  seeing: {
    ask: "What is happening right now?",
    options: [
      { label: "I'm next to the car", to: "visit-now" },
      { label: "I'm going soon, or not sure when", to: "visit-soon" },
      { label: "I already saw or drove it", note: "Now you're thinking about it", to: "mechanic" },
      { label: "Someone gave me a paper", to: "paper-kind" },
      { label: "They want an answer right now", to: "rushed" },
    ],
  },
  paying: {
    ask: "What are you about to do?",
    options: [
      { label: "Pay a deposit", note: "Part of the price, to hold the car", to: "deposit" },
      { label: "Pay the full price, or I'm not sure", to: "before-pay" },
      { label: "Borrow money or pay monthly", note: "A loan or a lease. You have one offer, or a few", to: "offer" },
      { label: "Sign a paper I don't understand", to: "sign" },
      { label: "Pay for extras they offered", note: "An extended warranty, gap insurance, or a repair plan", to: "extras" },
      { label: "They want an answer right now", to: "rushed" },
    ],
  },
  "paper-kind": {
    ask: "What is the paper mostly about?",
    options: [
      { label: "The car", note: "Its owner, its past, or its repairs", to: "papers" },
      { label: "A mechanic's report", note: "What someone found when they checked the car", to: "report" },
      { label: "A form from the car's window", note: "“Buyers Guide” at the top, with boxes to tick", to: "window-form" },
      { label: "Money", note: "What you pay each month, fees, or what you owe", to: "offer" },
      { label: "I can't tell", to: "unknown-paper" },
    ],
  },
  bought: {
    ask: "What do you want to check?",
    options: [
      { label: "Something seems wrong with it", note: "A noise, a smell, a light, or it stopped", to: "bought-car" },
      { label: "If my car has a safety problem", note: "Something you heard about, or a recall", to: "bought-recall" },
      { label: "The payments", note: "They're high, or you don't understand them", to: "signed" },
      { label: "I don't have the car yet", note: "It's late, or you want your money back", to: "waiting" },
      { label: "A paper is missing", note: "Such as the title, which says who owns the car", to: "missing-paper" },
      { label: "Something else, or I'm not sure", note: "It isn't what you were told", to: "bought-seller" },
    ],
  },
};

export const ANSWERS: Record<string, Answer> = {
  "no-car": {
    title: "Start with what you need",
    todo: [
      { text: "Write down how many people it has to carry, how far you drive in a week, and the most you can spend. Keep some money for taxes, insurance and repairs." },
      { text: "Pick two or three models you see in ads, or that friends like. Look up each one to see its crash test stars and what owners complained about.", link: LOOK_UP },
      { text: "Read the checklist now, so you know what to look for when you see a car.", link: CHECKLIST },
    ],
  },
  "look-up": {
    title: "Look the car up by its name",
    todo: [
      { text: "Tap who makes it, the year and the model. The model is the name on the back of the car. You'll see its safety recalls and what owners complained about.", link: LOOK_UP },
      { text: "When you have one car in mind, ask the seller for its VIN, the car's own 17-character number. Looking that up is more exact.", link: BY_VIN },
      { text: "Before you pay, see it in person and have a mechanic you choose look at it. That goes for a friend's car too.", link: CHECKLIST },
    ],
  },
  compare: {
    title: "Check each car the same way",
    todo: [
      { text: "Look up the first car. If you have its VIN, the car's own 17-character number, use that. If not, tap its make, year and model.", link: LOOK_UP },
      { text: "Do the same for the next one. For each, write down the miles, the recalls, and what owners complained about most." },
      { text: "See each car in person with the same checklist, and ask each seller for the same papers.", link: CHECKLIST },
    ],
  },
  word: {
    title: "See what a word means",
    todo: [
      { text: "Tap it here: VIN, title, salvage title, rebuilt title, lien, recall, warranty, certified pre-owned, APR, “as is”. If it's another word, find it in the full list.", link: { href: "/words", label: "See all the words" } },
      { text: "If someone said it to you, ask them: “What does that mean for me?” “As is” means that after you pay, repairs are yours to pay for." },
      { text: "If it's on a paper about the car, we can read the whole paper for you. If you're asked to sign it, take a copy home first.", link: FILES },
    ],
  },
  electric: {
    title: "Ask about the battery first",
    todo: [
      { text: "The battery is what makes the car go, and it holds less as it gets older. For an electric car, ask how far it goes on a full charge now, and how far it went when it was new." },
      { text: "Ask when the battery's own warranty ends, and if it passes on to you. Many makers cover an electric car's battery for 8 years or 100,000 miles, counted from when the car was new. Get the answer in writing." },
      { text: "Look the model up to see what owners complained about. Before you pay, have a mechanic who works on electric cars or hybrids test the battery.", link: LOOK_UP },
    ],
  },
  "look-around": {
    title: "See what you can do here",
    todo: [
      { text: "Look up any car, such as your own or a friend's. You'll see its safety recalls and what owners complained about.", link: LOOK_UP },
      { text: "See what to check on a used car, and why. You don't need to know about cars.", link: CHECKLIST },
      { text: "Read what words such as title, lien and APR mean, so nobody can confuse you with them.", link: WORDS },
    ],
  },
  ad: {
    title: "Check the ad before you go",
    todo: [
      { text: "Add the ad's words, or a screenshot. You'll see the facts in it, and what's still missing.", link: FILES },
      { text: "Look up the make, year and model from the ad, to see what usually goes wrong.", link: LOOK_UP },
      { text: "Ask for the VIN and a time to see the car. A price far below other cars like it, or a seller who can't show you the car, is a common sign of a scam. Don't send money before you or a mechanic has seen it." },
    ],
  },
  papers: {
    title: "See what the papers say",
    todo: [
      { text: "Take a photo of each page, or choose the files. Reports on the car's past, repair bills, titles and old receipts all work.", link: FILES },
      { text: "Look for these yourself too. “Salvage” or “rebuilt” means it was badly damaged once. The miles should only ever go up. Ask the seller about anything that doesn't fit." },
      { text: "A bank's name on the title often means money is still owed on the car. Then don't pay the seller alone. Ask that bank how to pay off the loan and get the title. If the seller says it's paid off, find the bank's number yourself and call to check." },
    ],
  },
  report: {
    title: "Ask what each problem costs",
    todo: [
      { text: "Call the mechanic who wrote it. Ask: “Which of these make the car unsafe? What would each one cost to fix, and which can wait?”" },
      { text: "Add a photo of it here. We'll pull out what's wrong and compare it with what the seller said.", link: FILES },
      { text: "Add up the costs before you agree on a price. You can ask the seller to fix things first, or to take the cost off the price, and to put that in writing." },
    ],
  },
  "window-form": {
    title: "See which box is ticked",
    todo: [
      { text: "“As is” means that after you pay, repairs are yours to pay for. “Warranty” means the dealer pays for some repairs. Read which parts, for how long, and how much of the cost. “Implied warranties only” means the dealer promises nothing extra, but your state's rules may still give you some rights.", link: { href: "/words#warranty", label: "What a warranty is" } },
      { text: "Ask the dealer to write every promise on this form, and take a copy with you. What it says becomes part of the sale." },
      { text: "Whatever box is ticked, have a mechanic you choose look at the car before you pay. Look it up to see what to ask them.", link: LOOK_UP },
    ],
  },
  "unknown-paper": {
    title: "Find out what kind of paper it is",
    todo: [
      { text: "Look for miles, past owners, or a list of repairs. If you see those, it's about the car, and we can read it for you.", link: FILES },
      { text: "Look for a monthly payment, or the letters APR, which is the yearly cost of borrowing. If you see those, it's about money.", link: OFFERS },
      { text: "If someone wants you to sign it, say: “I'd like a copy to read at home first.” Wait to sign until you know what it is." },
    ],
  },
  offer: {
    title: "See what the payments really cost",
    todo: [
      { text: "Find four numbers: the price or how much you borrow, what you pay today, each payment, and how many payments there are. If all you have is “$299 a month”, ask for the rest in writing." },
      { text: "Put them in here to see the total. With a lease, you give the car back at the end instead of owning it. To know if a rate is high, ask your own bank or a credit union what they'd charge, and add that too.", link: OFFERS },
      { text: "If they're taking your old car too, ask for its price as a separate number. Then take it all home. Say: “I'll read this tonight and answer tomorrow.”" },
    ],
  },
  deposit: {
    title: "Before you pay a deposit",
    todo: [
      { text: "See the car before you pay anything. Ask to see its title too, the paper that says who owns it. Scammers often ask for money for a car you can't see." },
      { text: "Don't pay with gift cards, and don't wire money to someone you haven't met. You usually can't get it back. For any deposit, get a signed paper that says how much it is, what it's for, and when you'd get it back." },
      { text: "Ask for the VIN, the car's own 17-character number, and look the car up while you think.", link: BY_VIN },
    ],
  },
  rushed: {
    title: "You can take your time",
    todo: [
      { text: "Say: “I need to check a few things. I'll call you tomorrow.” You don't owe anyone an answer today." },
      { text: "Ask three things: “Has it been in a crash? Whose name is on the title? Can my own mechanic look at it?”" },
      { text: "Look the car up before you answer.", link: LOOK_UP },
    ],
  },
  "visit-now": {
    title: "Check the car now, step by step",
    todo: [
      { text: "Open the checklist and walk around the car. It tells you where to look, listen and smell.", link: CHECKLIST },
      { text: "Ask to drive it, on slow and fast roads. The checklist tells you what to notice." },
      { text: "Take a photo of the VIN, the 17-character number at the bottom of the windshield. Look it up before you decide.", link: BY_VIN },
    ],
  },
  "visit-soon": {
    title: "Get ready to see the car",
    todo: [
      { text: "Look it up first, so you know what usually goes wrong with this model.", link: LOOK_UP },
      { text: "Meet in daylight, in a busy public place, and bring someone. Leave the money at home the first time. Ask the seller not to start the engine before you come, because a warm engine can hide problems." },
      { text: "Open the checklist on your phone when you get there. It works even if you know nothing about cars.", link: CHECKLIST },
    ],
  },
  mechanic: {
    title: "Next, have a mechanic look at it",
    todo: [
      { text: "Look the car up here. You'll get a list of what to ask the mechanic about this model.", link: LOOK_UP },
      { text: "Pick a mechanic who doesn't know the seller. Tell them anything you noticed: a noise, a smell, or a light. It's worth it even if the car drove well." },
      { text: "Ask for a written list of what needs fixing and what it costs. Add it here, and we'll read it with you.", link: FILES },
    ],
  },
  "before-pay": {
    title: "Before you pay",
    todo: [
      { text: "Don't pay a person for a car you haven't seen, even if they say they'll ship it. Don't pay with gift cards, and don't wire money to someone you haven't met. You usually can't get it back." },
      { text: "Ask to see the title, the paper that says who owns the car. If a person is selling it, the name should match their ID. If a bank's name is on it, money may still be owed. Ask that bank how to pay it off before you pay the seller.", link: { href: "/visit", label: "See what to compare" } },
      { text: "Have a mechanic you choose look at the car first, even if that means paying a day later. Then meet at a bank to pay, and get the signed title and a receipt at the same time.", link: LOOK_UP },
    ],
  },
  sign: {
    title: "Before you sign",
    todo: [
      { text: "Say: “I'll read this tonight and answer tomorrow.” Ask for a copy to take home. Ask them: “Does signing this mean I've bought the car, borrowed money, or both?”" },
      { text: "Find the full price, every added fee, and who pays if the car breaks. “As is” means you do. Anything they promised has to be on the paper.", link: { href: "/words", label: "Look up a word on it" } },
      { text: "Have a mechanic you choose look at the car before you sign for it. If you'd pay over time, put the numbers in here to see what it all adds up to.", link: OFFERS },
    ],
  },
  extras: {
    title: "You can usually say no to extras",
    todo: [
      { text: "Ask for the price of each extra in writing. You can usually buy the car without any of them." },
      { text: "See what each one covers. An extended warranty is a repair plan you pay for. Gap insurance only helps if the car is wrecked or stolen and you owe more than your insurance pays.", link: { href: "/words#service-contract", label: "See what they mean" } },
      { text: "If an extra goes on the loan, you also pay to borrow that money. Add its price to the offer to see how much.", link: OFFERS },
    ],
  },
  "bought-car": {
    title: "Check the car you bought",
    todo: [
      { text: "If a red light is on, the engine light is flashing, it smells hot, or the brakes or steering feel wrong, stop somewhere safe and turn the engine off. If you see smoke, get out and move away from it. Don't drive it again until a mechanic has looked." },
      { text: "Look it up to see its recalls and what other owners complained about. Recall repairs are usually free.", link: BY_VIN },
      { text: "Write down the noise, smell or light, and when it happens. Show that to a mechanic, and check your papers for a warranty first." },
    ],
  },
  "bought-recall": {
    title: "See if your car has a recall",
    todo: [
      { text: "If you got a notice that says to stop driving, or to park outside, do that now and keep doing it until the car is fixed." },
      { text: "Check your exact car with NHTSA, the government's road safety agency. You need its VIN, the 17-character number at the bottom of the windshield.", link: { href: "https://www.nhtsa.gov/recalls", label: "Check on NHTSA's site" } },
      { text: "If it needs a repair, call a dealer for that make. It's usually free. You can also look the car up here, to see what other owners complained about.", link: BY_VIN },
    ],
  },
  signed: {
    title: "See what you agreed to pay",
    todo: [
      { text: "Find your copy of the papers. If you don't have one, ask the loan company for it today." },
      { text: "Put the numbers in here to see what you'll pay in total.", link: OFFERS },
      { text: "Want to pay less? Ask the loan company what it would cost to pay it all off now. That often saves money, unless they charge a fee for it. Can't keep up? Call them before you miss a payment." },
    ],
  },
  waiting: {
    title: "You paid, but don't have the car",
    todo: [
      { text: "Don't send more money. Save the ad, every message, and proof of what you paid." },
      { text: "If the seller doesn't answer, call your bank or payment app today, and ask if they can return the money. The sooner you call, the better. If you think it's a scam, report it to the FTC, the government's consumer agency.", link: { href: "https://reportfraud.ftc.gov/", label: "Report it to the FTC" } },
      { text: "If the seller does answer, ask in writing for the exact day you'll get the car and the title. Changed your mind? Read what you signed about getting money back, and ask for it in writing." },
    ],
  },
  "missing-paper": {
    title: "Get the missing paper",
    todo: [
      { text: "Write to the seller today, and ask for the exact day you'll get it. Keep every message and proof of what you paid." },
      { text: "If it's the title, ask your state's motor vehicle office what to do. Without a title, you may not be able to register the car.", link: { href: "https://www.usa.gov/state-motor-vehicle-services", label: "Find your state's office" } },
      { text: "If the seller stops answering, your state's consumer office can explain your choices. We can't give legal advice.", link: { href: "https://www.usa.gov/state-consumer", label: "Find the consumer office" } },
    ],
  },
  "bought-seller": {
    title: "Put it all in one place",
    todo: [
      { text: "Add the ad and any papers about the car, to see where they disagree.", link: FILES },
      { text: "Write down what doesn't match or is missing, and ask the seller about it in writing." },
      { text: "Your state's consumer office can explain your choices. We can't give legal advice.", link: { href: "https://www.usa.gov/state-consumer", label: "Find your state's office" } },
    ],
  },
};
