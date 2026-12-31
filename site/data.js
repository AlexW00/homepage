// One list drives the index and the apps page.
// on: where it runs. screens: the devices in its preview, each with a still and, if there is one, a clip.
// url: where to get it, used on the apps page. site: its own website if that is another address, used in the index.
// when: the App Store release, or for code the month its repository began. Newest first. Alex set the months of Taiko, Hibi Scrapbook and Afield himself.
// trailer: a film with sound. The apps page gets a button for it.
// The first still of a clip is its first frame, so nothing jumps when the clip starts.
const STORE = "https://apps.apple.com/app/id", HUB = "https://github.com/AlexW00/";
const clip = (kind, name, more) => ({ kind, img: `video/${name}.jpg`, video: `video/${name}.mp4`, ...more });
const still = (kind, name) => ({ kind, img: `img/${name}.jpg` });
// A demo is a clip of the app window, filmed frame by frame from a page we built.
// desk: it plays on a desktop only. A phone keeps the still.
const demo = name => ({ ...clip("mac", name + "-demo"), desk: true });
const WORK = [
  { when: "Dec 2026", name: "Taiko", what: "A sample library that listens to every sound", on: ["mac"], url: "https://taiko.weichart.de", go: "Buy", trailer: "video/taiko-trailer.mp4", screens: [demo("taiko")] },
  { when: "Nov 2026", name: "Hibi Scrapbook", what: "A diary in a ring binder", on: ["iphone", "ipad"], url: STORE + "6847101091", site: "https://hibi.ink/scrapbook", go: "App Store", screens: [clip("ipad", "scrapbook-ipad"), clip("iphone", "scrapbook-iphone")] },
  { when: "Nov 2026", name: "Afield", what: "Connects AI agents to Safari", on: ["mac"], url: "https://afield.weichart.de", go: "Buy", screens: [demo("afield")] },
  { when: "Nov 2026", name: "Kugel", what: "Your photos as snow globes", on: ["iphone"], url: STORE + "6837043575", go: "App Store", screens: [clip("iphone", "kugel-iphone")] },
  { when: "Nov 2026", name: "Marble", what: "Budgets and savings as jars of marbles", on: ["iphone", "ipad"], url: STORE + "6826542387", go: "App Store", screens: [still("ipad", "marble-ipad-full"), clip("iphone", "marble-iphone")] },
  { when: "Oct 2026", name: "Slate", what: "A terminal you can shape", on: ["mac", "code"], url: "https://slate.weichart.de", go: "Download", screens: [demo("slate")] },
  { when: "Apr 2026", name: "Hibi Calendar", what: "A paper calendar you decorate", on: ["iphone", "ipad"], url: STORE + "6762520622", site: "https://hibi.ink/calendar", go: "App Store", screens: [still("ipad", "hibi-ipad"), clip("iphone", "hibi-iphone")] },
  { when: "Jul 2025", name: "Zettel", what: "One note at a time, torn off when done", on: ["iphone", "code"], url: STORE + "6748525244", go: "App Store", screens: [still("iphone", "zettel-1")] },
  { when: "Mar 2023", name: "cli-gpt", what: "ChatGPT in the terminal", on: ["code"], url: HUB + "cli-gpt", go: "GitHub", screens: [clip("code", "cli-gpt")] },
  { when: "Jan 2023", name: "Tandem GPT", what: "A language partner made with GPT-3", on: ["web", "code"], url: HUB + "tandem-gpt", go: "GitHub", screens: [clip("web", "tandem-gpt", { r: 22 })] },
  { when: "Aug 2022", name: "Obsidian 3D Graph", what: "Your notes as a graph in space", on: ["code"], url: HUB + "obsidian-3d-graph", go: "GitHub", screens: [clip("code", "graph3d")] },
  { when: "May 2022", name: "Obsidian Note Linker", what: "Links your notes for you", on: ["code"], url: HUB + "obsidian-note-linker", go: "GitHub", screens: [clip("code", "note-linker", { r: 18 })] },
];
const KINDS = { iphone: "iPhone", ipad: "iPad", mac: "Mac", web: "Web", code: "Code" };
const siteOf = w => w.site || w.url;
// Links in a bio carry ?c=tiktok or ?c=instagram, so App Store Connect counts the downloads from there.
const agent = navigator.userAgent;
const from = (new URLSearchParams(location.search).get("c") || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 30)
  || (/musical_ly|BytedanceWebview|TikTok|trill/i.test(agent) ? "tiktok" : /Instagram/i.test(agent) ? "instagram" : "homepage");
for (const w of WORK) if (w.url.startsWith(STORE)) w.url += `?pt=127977684&ct=${from}&mt=8`;
const whereOf = w => w.on.map(k => KINDS[k]).join(", ");
