import { render, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MessageResponse } from "@/components/ai-elements/message";
import { narrativePlugins } from "@/components/ai-elements/narrative-plugins";
describe("Untrusted narrative markup", () => {
  it("does not load remote images or raw HTML from narrative text", () => {
    const { container } = render(
      <MessageResponse mode="static">
        {
          '![tracking](https://tracking.example/pixel.png)\n\n<img src="https://tracking.example/hidden.png" />\n\n[click](javascript:alert%281%29)\n\n[legitimate](https://example.com)'
        }
      </MessageResponse>,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(container.textContent).toContain("legitimate");
  });
});

it("keeps ordinary prose on the base renderer and detects specialized markup", () => {
  expect(narrativePlugins("Ela olhou pela janela.")).toEqual({ code: false, math: false });
  expect(narrativePlugins("```ts\nconst a = 1;\n```").code).toBe(true);
  expect(narrativePlugins("$x^2$").math).toBe(true);
});
it("loads the math renderer when needed", async () => {
  const { container } = render(<MessageResponse mode="static">{"$$x^2$$"}</MessageResponse>);
  await waitFor(() => expect(container.querySelector(".katex")).not.toBeNull(), { timeout: 5000 });
});
it("preserves fenced code when the code renderer is loaded", async () => {
  const { container } = render(
    <MessageResponse mode="static">{"```js\nconst a = 1;\n```"}</MessageResponse>,
  );
  await waitFor(
    () => expect(container.querySelector("pre")?.textContent).toContain("const a = 1;"),
    { timeout: 4000 },
  );
});
