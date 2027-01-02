import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { PixelLoader } from "@/components/PixelLoader";

describe("PixelLoader riutilizzabile", () => {
  it("rettangolo pixelato 8×2 con una classe colonna per colonna", () => {
    const { container } = render(<PixelLoader />);
    const root = container.querySelector('[data-testid="pixel-loader"]')!;
    expect(root.className).toContain("px-loader-md");
    expect(root.className).toContain("px-loader-light");
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root.querySelectorAll(":scope > span")).toHaveLength(16);
    for (let c = 0; c < 8; c++) {
      expect(root.querySelectorAll(`.px-c${c}`)).toHaveLength(2);
    }
  });

  it("variante compatta verde per lo stato Carico print", () => {
    const { container } = render(<PixelLoader tone="green" size="sm" className="extra" />);
    const root = container.querySelector('[data-testid="pixel-loader"]')!;
    expect(root.className).toContain("px-loader-sm");
    expect(root.className).toContain("px-loader-green");
    expect(root.className).toContain("extra");
  });
});
