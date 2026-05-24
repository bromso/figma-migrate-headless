import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SamplePicker } from "../../migration/author/SamplePicker";

describe("SamplePicker", () => {
  it("calls onSample when the user clicks the sample button, then renders discovered properties", async () => {
    const sampleFn = vi.fn(async () => ({
      sampledInstanceCount: 3,
      variantValuesByProperty: { Size: ["Small", "Medium", "Large"], Type: ["Primary"] },
      swapValuesByProperty: { Icon: ["node:1", "node:2"] },
    }));
    render(<SamplePicker sampleFn={sampleFn} onAddRule={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: /sample selection/i }));
    expect(sampleFn).toHaveBeenCalledOnce();
    expect(await screen.findByText(/3 instances sampled/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add rule for size/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add rule for type/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add rule for icon/i })).toBeInTheDocument();
  });

  it("calls onAddRule with the chosen property name and kind", async () => {
    const onAddRule = vi.fn();
    const sampleFn = async () => ({
      sampledInstanceCount: 1,
      variantValuesByProperty: { Size: ["Small"] },
      swapValuesByProperty: {},
    });
    render(<SamplePicker sampleFn={sampleFn} onAddRule={onAddRule} />);
    await userEvent.click(screen.getByRole("button", { name: /sample selection/i }));
    await userEvent.click(screen.getByRole("button", { name: /add rule for size/i }));
    expect(onAddRule).toHaveBeenCalledWith({
      kind: "variant",
      property: "Size",
      observedValues: ["Small"],
    });
  });
});
