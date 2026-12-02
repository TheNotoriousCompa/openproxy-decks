import { test, expect } from "@playwright/test";

const printSettings = {
  page: "a4",
  pageWmm: 210,
  pageHmm: 297,
  orientation: "portrait",
  card: "custom",
  cardWmm: 63,
  cardHmm: 88,
  marginMm: 3,
  spacingMm: 0,
  bleedMm: 0,
  dpi: 300,
  profile: "maximum",
  guides: { cropMarks: true, cornerMarks: false, cutLines: true },
  guideColor: "#ff0000",
  guideWidthPt: 0.4,
  guidePlacement: "outside",
  guideLengthMm: 3,
  guideStyle: "solid",
  guideCap: "square",
  guideExtent: "corners",
  duplex: "front_only",
  upscaleMode: "off",
};

const entry = (
  id: string,
  name: string,
  zone: string,
  sortOrder: number,
  extra: object = {},
) => ({
  id,
  name,
  qty: 1,
  zone,
  provider: "custom",
  hasBack: false,
  sortOrder,
  ...extra,
});

function seedProject(project: unknown): void {
  localStorage.setItem("proxxied.fallback.projects", JSON.stringify([project]));
  localStorage.setItem("proxxied.activeId", "proj-export");
}

const seedDeck = [
  entry("cmd", "The Ur-Dragon", "commander", 0, {
    commander: true,
    setCode: "c17",
    collectorNumber: "48",
  }),
  ...Array.from({ length: 99 }, (_, i) =>
    entry(`main-${i}`, `Carta ${i + 1}`, "main", i + 1, {
      setCode: "tst",
      collectorNumber: String(i + 1),
    }),
  ),
  ...Array.from({ length: 5 }, (_, i) => entry(`side-${i}`, `Side ${i + 1}`, "side", i)),
];

const seedProjectData = {
  id: "proj-export",
  name: "Export E2E",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  manifest: { version: 1, deck: seedDeck, print: printSettings },
};

test("export: main + comandante per Moxfield/Arena e tutte le zone", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`));

  await page.route("https://api.scryfall.com/**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) }),
  );

  await page.addInitScript(seedProject, seedProjectData);
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });

  await page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button", {
    name: "DeckBuilder",
  }).click();
  await expect(page.getByTestId("db-zone-main")).toBeVisible({ timeout: 15000 });

  await page.getByTestId("db-export").click();
  const dialog = page.getByTestId("deck-export-modal");
  await expect(dialog).toBeVisible();

  // Default Moxfield: Commander + Deck, sideboard escluso, 100/100.
  await expect(dialog.getByText("100/100")).toBeVisible();
  const preview = page.getByTestId("export-preview");
  const mox = await preview.innerText();
  expect(mox.startsWith("Commander\n1 The Ur-Dragon\n\nDeck\n1 Carta 1\n")).toBe(true);
  expect(mox).not.toContain("Side 1");
  expect(mox.trim().split("\n")).toHaveLength(103); // 2 header + 100 carte + 1 riga vuota

  // Arena: set e numero.
  await page.getByTestId("export-format-arena").check();
  const arena = await preview.innerText();
  expect(arena).toContain("1 The Ur-Dragon (C17) 48");
  expect(arena).toContain("1 Carta 1 (TST) 1");

  // Testo semplice: niente sezioni.
  await page.getByTestId("export-format-plain").check();
  const plain = await preview.innerText();
  expect(plain.startsWith("1 The Ur-Dragon\n1 Carta 1\n")).toBe(true);
  expect(plain).not.toContain("Commander");

  // Tutte le zone: recupera il sideboard.
  await page.getByTestId("export-format-full").check();
  const full = await preview.innerText();
  expect(full).toContain("Sideboard");
  expect(full).toContain("1 Side 1");

  // Torna a Moxfield per lo screenshot.
  await page.getByTestId("export-format-moxfield").check();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/e2e-export.png" });

  // Esc chiude.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  expect(errors, JSON.stringify(errors)).toEqual([]);
});
