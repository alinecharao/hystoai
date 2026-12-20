import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MessageResponse } from "@/components/ai-elements/message";
describe("Untrusted narrative markup",()=>{
  it("does not load remote images or raw HTML from narrative text",()=>{
    const {container}=render(<MessageResponse mode="static">{'![tracking](https://tracking.example/pixel.png)\n\n<img src="https://tracking.example/hidden.png" />\n\n[click](javascript:alert%281%29)\n\n[legitimate](https://example.com)'}</MessageResponse>);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(container.textContent).toContain("legitimate");
  });
});
