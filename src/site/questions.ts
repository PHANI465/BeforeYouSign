/** What people want to know before they trust the site. The first five are also on the home page. */
export interface Question {
  id: string;
  ask: string;
  answer: string[];
  link?: { href: string; label: string };
}

export const QUESTIONS: Question[] = [
  {
    id: "free",
    ask: "Is it really free? What's the catch?",
    answer: [
      "Yes. There's no account, no ads and nothing to buy, and no dealer or lender pays to be here.",
      "There is one limit. Having the free AI read papers costs money, so everyone shares $0.50 of it a day. When that's used up, a reader that runs on your own device still works, and everything else has no limit.",
    ],
  },
  {
    id: "no-car-knowledge",
    ask: "I don't know anything about cars. Can I use it?",
    answer: ["That's who it's for. You mostly tap answers instead of typing. When a car word can't be avoided, tap it and it explains itself."],
    link: { href: "/start", label: "Help me start" },
  },
  {
    id: "no-papers",
    ask: "What if I don't have the car's papers?",
    answer: [
      "You don't need them. The car's make, year and model are enough to see its recalls, its crash ratings and what owners complained about.",
      "If you do have the ad or any papers, add photos of them and the site can compare what they say.",
    ],
    link: { href: "/car#name", label: "Check a car by its name" },
  },
  {
    id: "tells-me",
    ask: "Will it tell me whether to buy the car?",
    answer: ["No. It shows what it found, where it found it, and what to ask. The choice stays yours, because the site hasn't seen the car and can't know everything about it."],
  },
  {
    id: "files",
    ask: "What happens to the papers I add?",
    answer: [
      "This site doesn't save them. Before you send anything, you choose who reads it. The reader on your own device never sends your files anywhere.",
      "The other readers are AI services: GPT-5.2, made by OpenAI, or Claude, made by Anthropic, if you use your own key. They get your files to read them, and normally delete them within 30 days. If readers disagree, you can press a button to send only the pages in question to one more AI, Mistral. It works the same way.",
    ],
    link: { href: "/how-it-works#papers", label: "How papers are read" },
  },
  {
    id: "ai-mistakes",
    ask: "Can the AI get it wrong?",
    answer: [
      "Yes, it can miss something or misread a blurry photo. So every fact comes with the words it was taken from, and the site checks that those words are really in your file. When they aren't, it says so and doesn't count them. Words in a photo can't be checked that way, so you're asked to look yourself.",
      "The AI only copies out facts. Fixed rules decide what they mean, so the same facts always give the same answer.",
    ],
    link: { href: "/how-it-works#tested", label: "What was tested, and what wasn't" },
  },
  {
    id: "still-need-a-mechanic",
    ask: "Do I still need a mechanic, or a history report?",
    answer: [
      "Yes to a mechanic. No website can see a cracked frame or hear a worn engine. Pay someone who doesn't work for the seller to look at the car before you pay for it.",
      "A history report helps too. This site doesn't sell them, but it can read one and compare it with the ad.",
    ],
    link: { href: "https://consumer.ftc.gov/articles/buying-used-car-dealer", label: "The Federal Trade Commission's advice on this" },
  },
  {
    id: "score",
    ask: "What does the score mean?",
    answer: ["It sums up what your files show. Every car starts at 100 and loses points for each problem, and every loss is listed with its reason. The points are this site's own judgment, not an industry standard. A high score means these files show few problems, not that the car has none."],
    link: { href: "/how-it-works#score", label: "How the score works" },
  },
  {
    id: "outside-us",
    ask: "Does it work outside the United States?",
    answer: ["Partly. Recalls, crash ratings and complaints come from the US road safety agency, so they're about cars sold in the US. The viewing checklist, the payment comparison and most of the car words are useful anywhere."],
  },
  {
    id: "advice",
    ask: "Is this financial or legal advice?",
    answer: ["No. It shows the math and what to ask. Rules differ from state to state, so for a legal question, ask your state's consumer protection office or a lawyer."],
  },
  {
    id: "who",
    ask: "Who made this?",
    answer: ["Phaneendra Gavara, with the help of AI. It's a personal project, not a company, and all of its code is open for anyone to read."],
    link: { href: "/about", label: "Why it was made" },
  },
  {
    id: "mistake",
    ask: "I found a mistake, or something confusing. Where do I say so?",
    answer: ["Please do. The contact section lists the ways to get in touch. Reports on GitHub are public, so leave out your name, the VIN and anything from the papers."],
    link: { href: "/about#contact", label: "Get in touch" },
  },
];

export const FIRST_QUESTIONS = QUESTIONS.slice(0, 5);
