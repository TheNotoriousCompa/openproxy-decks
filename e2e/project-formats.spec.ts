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
    '<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880"><rect width="630" height="880" fill="#243047"/><circle cx="315" cy="330" r="170" fill="#6d8ab5"/></svg>',
  );

const card = (id: string, name: string, sortOrder: number) => ({
  id,
  name,
  qty: 1,
  zone: "main",
  provider: "custom",
  imageFront: ART,
  hasBack: false,
  sortOrder,
});

function seedProject(project: unknown): void {
  localStorage.setItem("proxxied.fallback.projects", JSON.stringify([project]));
  localStorage.setItem("proxxied.activeId", "proj-fmt");
}

const upgradeProject = {
  id: "proj-fmt",
  name: "Upgrade — Test",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  manifest: {
    version: 1,
    deck: [
      card("c1", "Counterspell", 0),
      card("c2", "Lightning Bolt", 1),
      card("c3", "Llanowar Elves", 2),
    ],
    print: PRINT,
    kind: "upgrade",
    format: "other",
    sortBy: "colorCmc",
  },
};

test("creazione progetto: formato non-Commander e tipo Lista", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button", { name: "Progetti" }).click();

  // Tipo Pacco di upgrade: niente select Formato, nota sul default colore+MV.
  await page.getByTestId("project-kind").selectOption("upgrade");
  await expect(page.getByTestId("project-format")).toHaveCount(0);
  await expect(page.getByText(/ordinata di default per Colore \+ mana value/i)).toBeVisible();
  await page.getByLabel("Nome nuovo progetto").fill("Upgrade — UI");
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/project-upgrade-form.png" });
  await page.getByRole("button", { name: "Crea", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button", { name: "Studio" }),
  ).toHaveAttribute("aria-pressed", "true");

  const storedUpgrade = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem("proxxied.fallback.projects") ?? "[]") as {
      id: string;
      manifest: { kind?: string; sortBy?: string; format?: string };
    }[];
    const p = list.find((x) => x.id === localStorage.getItem("proxxied.activeId"));
    return p?.manifest;
  });
  expect(storedUpgrade).toMatchObject({ kind: "upgrade", format: "other", sortBy: "colorCmc" });

  // Mazzo Standard: formato salvato e niente feature Commander.
  await page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button", { name: "Progetti" }).click();
  await page.getByLabel("Nome nuovo progetto").fill("Standard — UI");
  await page.getByTestId("project-format").selectOption("standard");
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/project-standard-form.png" });
  await page.getByRole("button", { name: "Crea", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button", { name: "Studio" }),
  ).toHaveAttribute("aria-pressed", "true");
  const storedStd = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem("proxxied.fallback.projects") ?? "[]") as {
      id: string;
      manifest: { kind?: string; format?: string; sortBy?: string };
    }[];
    const p = list.find((x) => x.id === localStorage.getItem("proxxied.activeId"));
    return p?.manifest;
  });
  expect(storedStd).toMatchObject({ kind: "deck", format: "standard", sortBy: "order" });
});

test("DeckBuilder: tipo Lista senza comandante, flat e sort Colore + mana value", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.route("https://api.scryfall.com/**", (r) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ data: [] }) }),
  );
  await page.addInitScript(seedProject, upgradeProject);
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.getByRole("navigation", { name: "Sezioni principali" }).getByRole("button", { name: "DeckBuilder" }).click();

  await expect(page.getByTestId("db-format")).toHaveText("Lista");
  await expect(page.getByTestId("db-sort")).toHaveValue("colorCmc");
  await expect(page.getByTestId("db-type-main-flat")).toBeVisible();
  await expect(page.getByTestId("deck-bracket")).toHaveCount(0);
  await expect(page.locator('[data-testid="db-type-main-commander"]')).toHaveCount(0);
  await page.screenshot({ path: "C:/Users/win7/AppData/Local/Temp/opencode/shots/deckbuilder-upgrade.png" });

  // In Cerca non c'è la scheda Consigliati EDHREC.
  await page.getByTestId("db-mode-search").click();
  await expect(page.getByRole("tab", { name: "Consigliati" })).toHaveCount(0);
  expect(errors).toEqual([]);
});
