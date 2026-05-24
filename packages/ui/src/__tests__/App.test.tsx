import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "../app";

describe("App", () => {
  it("renders the ModePicker by default", () => {
    render(<App />);
    expect(screen.getByRole("button", { name: /author mode/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /consumer mode/i })).toBeInTheDocument();
  });
});
