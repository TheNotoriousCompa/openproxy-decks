import { test, expect } from "@playwright/test";

const PRINT = {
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

const ART =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880"><rect width="630" height="880" fill="#243047"/><circle cx="315" cy="330" r="170" fill="#6d8ab5"/><rect x="30" y="720" width="570" height="130" fill="#d8d2c4"/></svg>',
  );

const card = (id: string, name: string, zone: string, sortOrder: number, extra: object = {}) => ({
  id,
  name,
  qty: 1,
  zone,
  provider: "custom",
  imageFront: ART,
  hasBack: false,
  sortOrder,
  ...extra,
});

function seedProject(project: unknown): void {
  localStorage.setItem("proxxied.fallback.projects", JSON.stringify([project]));
  localStorage.setItem("proxxied.activeId", "proj-sheet-overlay");
}

const deck = [
  ...Array.from({ length: 10 }, (_, i) => card(`m-${i}`, `Carta ${i + 1}`, "main", i)),
  card("cmd", "Comandante", "commander", 20, { commander: true }),
  ...Array.from({ length: 2 }, (_, i) => card(`s-${i}`, `Side ${i + 1}`, "side", i)),
  ...Array.from({ length: 3 }, (_, i) => card(`t-${i}`, `Token ${i + 1}`, "tokens", i)),
];

const project = {
  id: "proj-sheet-overlay",
  name: "Overlay E2E",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  manifest: { version: 1, deck, print: PRINT },
};

test("anteprima fogli: overlay statistiche solo sulla prima pagina", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`));

  await page.addInitScript(seedProject, project);
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  // Il progetto apre il DeckBuilder di default: passa allo Studio per i fogli.
  await page.getByTestId("subnav-studio").click();

  const overlay = page.getByTestId("sheet-stats-overlay");
  await expect(overlay).toHaveText("2 pagine · 13 carte · 11 maindeck · 1 deck · 3 token", { timeout: 15000 });
  await expect(overlay).toHaveCount(1);
  // Niente riepilogo testuale sotto il titolo del progetto.
  await expect(page.getByTestId("sheet-zone-breakdown")).toHaveCount(0);

  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/e2e-sheet-overlay.png" });

  // Impostazione "salta token": fogli e PDF restano senza token, il deck no.
  await page.getByRole("tab", { name: "5 · Esporta" }).click();
  const includeTokens = page.getByTestId("print-include-tokens");
  await expect(includeTokens).toBeChecked();
  await includeTokens.uncheck();
  await page.getByRole("button", { name: "Applica" }).click();
  await expect(overlay).toHaveText("2 pagine · 13 carte · 11 maindeck · 1 deck · 0 token");
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/e2e-sheet-no-tokens.png" });

  expect(errors, JSON.stringify(errors)).toEqual([]);
});
