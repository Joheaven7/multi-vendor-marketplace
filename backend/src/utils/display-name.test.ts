import { describe, expect, it } from "vitest";
import { displayName } from "./display-name";

describe("displayName", () => {
  it("shows the first name and the initial of the last name", () => {
    expect(displayName("Hanna Bekele")).toBe("Hanna B.");
    expect(displayName("Abebe Kebede Alemu")).toBe("Abebe A.");
    expect(displayName("  meron   tadesse ")).toBe("meron T.");
  });

  it("copes with one name and with nothing", () => {
    expect(displayName("Hanna")).toBe("Hanna");
    expect(displayName("   ")).toBe("Customer");
    expect(displayName("")).toBe("Customer");
  });
});