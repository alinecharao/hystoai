import { describe, expect, it } from "vitest";
import { parsePortrait, portraitReference } from "@/lib/private-portraits";
const uid = "10000000-0000-4000-8000-000000000001",
  other = "10000000-0000-4000-8000-000000000002";
const backend = "https://backend.example";
describe("Private portrait references", () => {
  it("recognizes own references and historic signed/public URLs without retaining tokens", () => {
    expect(
      parsePortrait(
        portraitReference("character-photos", uid + "/a.jpg"),
        "character-photos",
        uid,
        backend,
      ),
    ).toEqual({ path: uid + "/a.jpg" });
    for (const kind of ["public", "sign"])
      expect(
        parsePortrait(
          backend + "/storage/v1/object/" + kind + "/persona-photos/" + uid + "/b.png?token=old",
          "persona-photos",
          uid,
          backend,
        ),
      ).toEqual({ path: uid + "/b.png" });
  });
  it("rejects other owners, cross-bucket and unsafe references", () => {
    expect(
      parsePortrait(
        portraitReference("character-photos", other + "/a.jpg"),
        "character-photos",
        uid,
        backend,
      ),
    ).toBeNull();
    expect(
      parsePortrait(
        portraitReference("persona-photos", uid + "/a.jpg"),
        "character-photos",
        uid,
        backend,
      ),
    ).toBeNull();
    expect(
      parsePortrait("storage:character-photos/" + uid + "/../x", "character-photos", uid, backend),
    ).toBeNull();
    expect(parsePortrait("javascript:alert(1)", "character-photos", uid, backend)).toBeNull();
    expect(
      parsePortrait("https://user:password@example.com/x", "character-photos", uid, backend),
    ).toBeNull();
    expect(
      parsePortrait("https://example.com/image.jpg", "character-photos", uid, backend),
    ).toEqual({ external: "https://example.com/image.jpg" });
  });
});
