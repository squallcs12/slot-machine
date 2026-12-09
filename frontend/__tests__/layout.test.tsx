import { render, screen } from "@testing-library/react";

import RootLayout, { metadata } from "@/app/layout";

describe("Root layout screen", () => {
  it("renders the page inside the document shell", () => {
    render(
      <RootLayout>
        <p>page content</p>
      </RootLayout>,
      { container: document },
    );

    expect(screen.getByText("page content")).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute("lang", "en");
    expect(metadata.title).toBe("Sunrise Sevens");
  });
});
