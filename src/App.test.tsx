import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App.js";

describe("AliasDeck App", () => {
  it("renders starter decks and creates a custom deck from lecture notes", async () => {
    render(<App />);
    expect(screen.getByText("AliasDeck")).toBeTruthy();
    expect(screen.getByText("Історія України для барних лекцій")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Deck Studio" }));
    fireEvent.change(screen.getByPlaceholderText(/Гетьманщина/i), {
      target: { value: "Bar Lecture #1" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Богдан Хмельницький/i), {
      target: { value: "Київська Русь\nКозацька доба\nГригорій Сковорода" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate & Save Deck/i }));

    await waitFor(() => {
      expect(screen.getByText(/Created "Bar Lecture #1" with 3 cards/i)).toBeTruthy();
    });
  });
});
