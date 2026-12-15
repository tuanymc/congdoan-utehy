import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CHO_XANH_HYUTE_URL, HomeChoXanhBanner } from "./HomeChoXanhBanner";

describe("HomeChoXanhBanner", () => {
  it("giới thiệu Chợ xanh và mở đúng liên kết ngoài", () => {
    render(<HomeChoXanhBanner />);

    expect(screen.getByRole("heading", { name: "Chợ xanh Công đoàn HYUTE" })).toBeInTheDocument();
    expect(screen.getByText(/Kênh mua bán nội bộ của Công đoàn HYUTE/)).toBeInTheDocument();
    expect(screen.getByText(/Khoái Châu, Mỹ Hào và Hải Phòng/)).toBeInTheDocument();
    expect(screen.getByText("Vào Chợ xanh")).toBeInTheDocument();

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", CHO_XANH_HYUTE_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
