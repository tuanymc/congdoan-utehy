import { ArrowRight, Leaf, ShoppingBasket, Store } from "lucide-react";

export const CHO_XANH_HYUTE_URL = "https://choxanh-hyute.up.railway.app/";

const HIGHLIGHTS = [
  { icon: Store, label: "Đăng tin mua hoặc bán" },
  { icon: Leaf, label: "Nông sản, đồ dùng, sách..." },
  { icon: ShoppingBasket, label: "Khoái Châu · Mỹ Hào · Hải Phòng" }
] as const;

/**
 * Banner giới thiệu Chợ xanh Công đoàn HYUTE — đặt ngay dưới slider trang chủ,
 * mở sang kênh mua bán nội bộ https://choxanh-hyute.up.railway.app/.
 */
export function HomeChoXanhBanner() {
  return (
    <section className="bg-muted/40 py-5 sm:py-6">
      <div className="mx-auto max-w-6xl px-4">
        <a
          href={CHO_XANH_HYUTE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative block overflow-hidden rounded-xl bg-gradient-to-br from-primary to-[#045C34] text-primary-foreground shadow-sm ring-1 ring-primary/20 transition hover:shadow-md"
        >
          <div className="pointer-events-none absolute -right-10 -top-12 size-44 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-16 size-36 rounded-full bg-secondary/25" />
          <div className="pointer-events-none absolute left-1/3 top-0 hidden size-24 rounded-full bg-white/5 lg:block" />

          <div className="relative flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-secondary-foreground">
                  <Leaf className="size-3" />
                  Chợ xanh
                </span>
                <span className="text-xs font-medium text-primary-foreground/80">Công đoàn HYUTE</span>
              </div>

              <h2 className="mt-3 text-xl font-bold leading-snug sm:text-2xl">
                Chợ xanh Công đoàn HYUTE
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-primary-foreground/90 sm:text-base">
                Kênh mua bán nội bộ của Công đoàn HYUTE: đoàn viên đăng tin bán nông sản, thực phẩm
                sạch, đồ dùng và các sản phẩm khác, hoặc đăng tin cần mua. Kết nối trên cả ba cơ sở
                Khoái Châu, Mỹ Hào và Hải Phòng.
              </p>

              <ul className="mt-4 flex flex-wrap gap-2">
                {HIGHLIGHTS.map((item) => (
                  <li
                    key={item.label}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-primary-foreground/95"
                  >
                    <item.icon className="size-3.5 text-secondary" />
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>

            <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-md bg-secondary px-4 py-2.5 text-sm font-semibold text-secondary-foreground transition group-hover:brightness-110">
              Vào Chợ xanh
              <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
            </span>
          </div>
        </a>
      </div>
    </section>
  );
}
