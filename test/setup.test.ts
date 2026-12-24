import { expect, test } from "vitest";
import { metadata } from "../app/layout.tsx";

test("the site has a name", () => {
  expect(metadata.title).toBe("BeforeYouSign");
});
