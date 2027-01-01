import { test, expect } from "@playwright/test";

const PRINT = {
  page: "a4", pageWmm: 210, pageHmm: 297, orientation: "portrait",
  card: "custom", cardWmm: 63, cardHmm: 88,
  marginMm: 3, spacingMm: 0, bleedMm: 0, dpi: 300, profile: "maximum",
  guides: { cropMarks: true, cornerMarks: false, cutLines: true },
  guideColor: "#ff0000", guideWidthPt: 0.4, guidePlacement: "outside",
  guideLengthMm: 3, guideStyle: "solid", guideCap: "square", guideExtent: "corners",
  duplex: "front_only", upscaleMode: "off",
};

const ART =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880"><rect width="630" height="880" fill="#1d2430"/><circle cx="315" cy="310" r="165" fill="#58779b"/><rect x="30" y="730" width="570" height="120" fill="#d8d2c4"/></svg>',
  );

type CardDef = { name: string; type: string; cost?: string; cmc: number; colors: string[]; identity: string[] };

const CARDS: CardDef[] = [
  { name: "Vishgraz, the Doomhive", type: "Legendary Creature — Phyrexian Insect", cost: "{3}{W}{B}{G}", cmc: 6, colors: ["W", "B", "G"], identity: ["W", "B", "G"] },
  { name: "Bilious Skulldweller", type: "Creature — Phyrexian Insect", cost: "{B}", cmc: 1, colors: ["B"], identity: ["B"] },
  { name: "Cankerbloom", type: "Creature — Phyrexian Fungus", cost: "{1}{G}", cmc: 2, colors: ["G"], identity: ["G"] },
  { name: "Ixhel, Scion of Atraxa", type: "Legendary Creature — Phyrexian Angel", cost: "{1}{W}{B}{G}", cmc: 4, colors: ["W", "B", "G"], identity: ["W", "B", "G"] },
  { name: "Norn's Choirmaster", type: "Creature — Phyrexian Cleric", cost: "{3}{W}{W}", cmc: 5, colors: ["W"], identity: ["W"] },
  { name: "Phyrexian Swarmlord", type: "Creature — Phyrexian Insect Warrior", cost: "{4}{G}{G}", cmc: 6, colors: ["G"], identity: ["G"] },
  { name: "Skrelv, Defector Mite", type: "Legendary Creature — Phyrexian Mite", cost: "{W}", cmc: 1, colors: ["W"], identity: ["W"] },
  { name: "Cultivate", type: "Sorcery", cost: "{2}{G}", cmc: 3, colors: ["G"], identity: ["G"] },
  { name: "Drown in Ichor", type: "Sorcery", cost: "{1}{B}", cmc: 2, colors: ["B"], identity: ["B"] },
  { name: "Farseek", type: "Sorcery", cost: "{1}{G}", cmc: 2, colors: ["G"], identity: ["G"] },
  { name: "Infectious Inquiry", type: "Sorcery", cost: "{2}{B}", cmc: 3, colors: ["B"], identity: ["B"] },
  { name: "Phyresis Outbreak", type: "Sorcery", cost: "{2}{B}", cmc: 3, colors: ["B"], identity: ["B"] },
  { name: "Rampant Growth", type: "Sorcery", cost: "{1}{G}", cmc: 2, colors: ["G"], identity: ["G"] },
  { name: "Anguished Unmaking", type: "Instant", cost: "{1}{W}{B}", cmc: 3, colors: ["W", "B"], identity: ["W", "B"] },
  { name: "Assassin's Trophy", type: "Instant", cost: "{B}{G}", cmc: 2, colors: ["B", "G"], identity: ["B", "G"] },
  { name: "Beast Within", type: "Instant", cost: "{2}{G}", cmc: 3, colors: ["G"], identity: ["G"] },
  { name: "Heroic Intervention", type: "Instant", cost: "{1}{G}", cmc: 2, colors: ["G"], identity: ["G"] },
  { name: "Mortal's Resolve", type: "Instant", cost: "{1}{G}", cmc: 2, colors: ["G"], identity: ["G"] },
  { name: "Swords to Plowshares", type: "Instant", cost: "{W}", cmc: 1, colors: ["W"], identity: ["W"] },
  { name: "Arcane Signet", type: "Artifact", cost: "{2}", cmc: 2, colors: [], identity: [] },
  { name: "Swiftfoot Boots", type: "Artifact — Equipment", cost: "{2}", cmc: 2, colors: [], identity: [] },
  { name: "Skullclamp", type: "Artifact — Equipment", cost: "{1}", cmc: 1, colors: [], identity: [] },
  { name: "Norn's Decree", type: "Enchantment", cost: "{3}{W}", cmc: 4, colors: ["W"], identity: ["W"] },
  { name: "Phyrexian Arena", type: "Enchantment", cost: "{1}{B}{B}", cmc: 3, colors: ["B"], identity: ["B"] },
  { name: "Skrelv's Hive", type: "Enchantment", cost: "{1}{W}", cmc: 2, colors: ["W"], identity: ["W"] },
  { name: "Plains", type: "Basic Land — Plains", cmc: 0, colors: [], identity: ["W"] },
  { name: "Swamp", type: "Basic Land — Swamp", cmc: 0, colors: [], identity: ["B"] },
  { name: "Forest", type: "Basic Land — Forest", cmc: 0, colors: [], identity: ["G"] },
  { name: "Bojuka Bog", type: "Land", cmc: 0, colors: [], identity: ["B"] },
  { name: "Command Tower", type: "Land", cmc: 0, colors: [], identity: ["W", "B", "G"] },
  { name: "Exotic Orchard", type: "Land", cmc: 0, colors: [], identity: [] },
  { name: "Karn's Bastion", type: "Land", cmc: 0, colors: [], identity: [] },
  { name: "Overgrown Tomb", type: "Land — Swamp Forest", cmc: 0, colors: [], identity: ["B", "G"] },
];

function seedProject(project: unknown): void {
  localStorage.setItem("proxxied.fallback.projects", JSON.stringify([project]));
  localStorage.setItem("proxxied.activeId", "proj-layout");
}

const deck = [
  ...CARDS.map((c, i) => ({
    id: `c-${i}`,
    name: c.name,
    qty: c.name === "Plains" || c.name === "Swamp" || c.name === "Forest" ? 4 : 1,
    zone: i === 0 ? "commander" : "main",
    provider: "custom",
    imageFront: ART,
    hasBack: false,
    sortOrder: i,
    commander: i === 0,
  })),
  { id: "side-1", name: "Negate", qty: 1, zone: "side", provider: "custom", imageFront: ART, hasBack: false, sortOrder: 0 },
];

const project = {
  id: "proj-layout",
  name: "Vishgraz — Prova layout",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  manifest: { version: 1, deck, print: PRINT, kind: "deck", format: "commander", sortBy: "order" },
};

function scryfallCard(c: CardDef) {
  return {
    id: `id-${c.name}`,
    name: c.name,
    set: "tst",
    collector_number: "1",
    type_line: c.type,
    mana_cost: c.cost ?? "",
    cmc: c.cmc,
    game_changer: false,
    edhrec_rank: 100 + c.cmc * 100,
    reserved: false,
    colors: c.colors,
    color_identity: c.identity,
    rarity: "rare",
    prices: { usd: "1.00" },
  };
}

test("layout: preview a sinistra, stats in fondo, vista Lista a 4 colonne", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.route("https://api.scryfall.com/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/cards/collection")) {
      const body = JSON.parse(route.request().postData() ?? "{}") as { identifiers?: { name?: string }[] };
      const names = new Set((body.identifiers ?? []).map((i) => (i.name ?? "").toLowerCase()));
      const data = CARDS.filter((c) => names.has(c.name.toLowerCase())).map(scryfallCard);
      return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data }) });
    }
    if (url.includes("/cards/named")) {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ name: "Vishgraz, the Doomhive", color_identity: ["W", "B", "G"] }),
      });
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) });
  });

  await page.addInitScript(seedProject, project);
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  // Subnav del progetto: Studio / DeckBuilder (non più nella nav principale)
  await expect(page.getByTestId("deck-subnav")).toBeVisible();
  expect(await page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button").allInnerTexts()).toEqual([
    "Progetti",
    "Collezione",
    "Impostazioni",
  ]);
  await page.getByTestId("subnav-deckbuilder").click();

  // Anteprima a sinistra, statistiche in fondo
  await expect(page.getByTestId("db-preview-rail").getByTestId("db-card-preview")).toBeVisible();
  await expect(page.getByTestId("db-bottom-stats").getByTestId("deck-stats")).toBeVisible();
  await expect(page.getByTestId("db-preview-rail").getByTestId("deck-stats")).toHaveCount(0);
  await expect(page.getByTestId("db-recap")).toBeVisible();
  await expect(page.getByTestId("deck-edhpl")).toBeVisible();
  await expect(page.getByTestId("edhpl-power")).toBeVisible();
  await expect(page.getByTestId("deck-bracket")).toContainText("Battlecruiser");
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/layout-grid.png" });

  await page.getByTestId("db-view-list").click();
  await expect(page.getByTestId("db-colgroup-creatures")).toBeVisible();
  await expect(page.getByTestId("db-columns").first()).toBeVisible();
  await expect(page.getByTestId("db-recap-creatures")).toBeVisible();
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/layout-columns.png" });

  expect(errors).toEqual([]);
});
