import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import {
  ArrowRight,
  MapPin,
  Star,
  ShoppingBag,
  ChefHat,
  Sparkles,
  ShieldCheck,
  Zap,
  CreditCard,
  BarChart3,
  Clock,
  Heart,
  Flame,
  Smartphone,
  Users,
  Banknote,
  Moon,
  Sun,
  Package,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Ember — Home-cooked food from your neighbourhood",
  description:
    "Singapore's marketplace for home-based food businesses. Discover homemade meals nearby, or turn your kitchen into a thriving business.",
};

export default function LandingPage() {
  return (
    <>
      <Hero />
      <TrustBar />
      <ForCustomers />
      <HowItWorks />
      <ForSellers />
      <FeatureGrid />
      <Faq />
      <FinalCta />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Hero                                                                       */
/* -------------------------------------------------------------------------- */

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-white">
      {/* Ambient gradient — contained in section (no negative z-index) */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute inset-0 bg-gradient-to-b from-white via-orange-50/25 to-white" />
        <div className="absolute -top-40 -right-40 h-[520px] w-[520px] rounded-full bg-gradient-to-br from-amber-100/50 via-orange-100/35 to-transparent blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-[420px] w-[420px] rounded-full bg-gradient-to-tr from-orange-50/60 to-amber-50/30 blur-3xl" />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl px-6 pt-16 pb-24 md:pt-24 md:pb-32">
        <div className="grid gap-14 lg:grid-cols-2 lg:gap-10 items-center">
          {/* Left: copy */}
          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white/70 px-3 py-1.5 text-xs font-medium text-orange-700 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" />
              Now open in Singapore
            </div>

            <h1 className="mt-6 text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight leading-[1.02] text-stone-800">
              Home-cooked,{" "}
              <span className="relative inline-block">
                <span className="bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 bg-clip-text text-transparent">
                  just around
                </span>
              </span>{" "}
              the corner.
            </h1>

            <p className="mt-6 max-w-xl text-lg leading-relaxed text-stone-600">
              Ember connects you to passionate home chefs in your neighbourhood.
              Order fresh, authentic meals and bakes — or turn your kitchen into
              a thriving business.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link
                href="/marketplace"
                className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-[0_12px_32px_-8px_rgba(234,88,12,0.45)] transition-all hover:bg-primary/90 hover:shadow-[0_16px_40px_-8px_rgba(234,88,12,0.5)]"
              >
                Browse the marketplace
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-orange-200 bg-white px-6 text-sm font-semibold text-orange-950 shadow-sm transition-all hover:border-orange-300 hover:bg-orange-50/50 hover:shadow-md"
              >
                <ChefHat className="h-4 w-4" />
                Start selling
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 text-sm text-stone-600">
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  {["bg-amber-300", "bg-orange-400", "bg-red-400"].map((c, i) => (
                    <div
                      key={i}
                      className={`h-7 w-7 rounded-full ${c} ring-2 ring-white`}
                    />
                  ))}
                </div>
                <span>
                  <strong className="text-stone-800">120+</strong> home chefs
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                <span>
                  <strong className="text-stone-800">4.9</strong> average rating
                </span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-orange-500" />
                <span>Across Singapore</span>
              </div>
            </div>
          </div>

          {/* Right: product visual */}
          <div className="relative">
            <HeroVisual />
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-lg">
      {/* Main food image card */}
      <div className="relative aspect-[4/5] overflow-hidden rounded-[28px] bg-stone-100 shadow-lg shadow-stone-200/80 ring-1 ring-stone-200/80">
        <Image
          src="/hero-home-spread.jpg"
          alt="Colourful home-cooked dishes and fresh ingredients on a table"
          fill
          priority
          sizes="(max-width: 1024px) 90vw, 500px"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-stone-900/55 via-stone-900/15 to-transparent" />

        {/* Top badge */}
        <div className="absolute top-5 left-5 right-5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur px-3 py-1.5 text-xs font-semibold text-stone-800">
            <Flame className="h-3.5 w-3.5 text-orange-500" />
            Trending now
          </span>
          <button className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/95 backdrop-blur text-rose-500">
            <Heart className="h-4 w-4 fill-current" />
          </button>
        </div>

        {/* Bottom listing info */}
        <div className="absolute bottom-5 left-5 right-5 rounded-2xl bg-white/95 backdrop-blur-md p-4 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-orange-600">Weekend Kitchen Co.</p>
              <h3 className="mt-0.5 font-semibold text-stone-800 leading-snug">
                Chef&apos;s weekend spread
              </h3>
              <div className="mt-1.5 flex items-center gap-3 text-xs text-stone-600">
                <span className="flex items-center gap-1">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  4.9 (128)
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  Tiong Bahru
                </span>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xl font-bold text-stone-800">$48</p>
              <p className="text-[10px] text-stone-500 font-medium">set</p>
            </div>
          </div>
        </div>
      </div>

      {/* Floating order confirmation card */}
      <div className="absolute -left-6 top-24 hidden sm:block">
        <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-md shadow-stone-200/60 ring-1 ring-stone-200/80">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-green-100">
            <ShoppingBag className="h-4 w-4 text-green-600" />
          </div>
          <div>
            <p className="text-xs font-semibold text-stone-800">Order confirmed</p>
            <p className="text-[11px] text-stone-500">Ready for pickup · 2:30 PM</p>
          </div>
        </div>
      </div>

      {/* Floating stats card */}
      <div className="absolute -right-4 bottom-10 hidden sm:block">
        <div className="rounded-2xl bg-white px-4 py-3 shadow-md shadow-stone-200/60 ring-1 ring-stone-200/80">
          <p className="text-[10px] font-medium uppercase tracking-wide text-stone-500">
            Today&apos;s sales
          </p>
          <p className="text-lg font-bold text-stone-800">$428.00</p>
          <div className="mt-1 flex items-center gap-1 text-[11px] text-green-600 font-medium">
            <span>↑ 18%</span>
            <span className="text-stone-400 font-normal">vs yesterday</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Trust bar                                                                  */
/* -------------------------------------------------------------------------- */

function TrustBar() {
  const items = [
    { label: "Home chefs", value: "120+" },
    { label: "Orders delivered", value: "3,400+" },
    { label: "Neighbourhoods", value: "32" },
    { label: "Avg rating", value: "4.9★" },
  ];

  return (
    <section className="border-y border-stone-100 bg-stone-50/40">
      <div className="mx-auto max-w-7xl px-6 py-10">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {items.map((s) => (
            <div key={s.label} className="text-center md:text-left">
              <div className="text-3xl md:text-4xl font-bold tracking-tight text-stone-800">
                {s.value}
              </div>
              <div className="mt-1 text-sm text-stone-500">{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  For customers                                                              */
/* -------------------------------------------------------------------------- */

function ForCustomers() {
  const features = [
    {
      icon: Sparkles,
      title: "Authentic, not algorithmic",
      desc: "Real meals made by real people — nasi lemak, laksa, sourdough, kueh. Dishes you won't find on any food delivery app.",
    },
    {
      icon: MapPin,
      title: "Explore your neighbourhood",
      desc: "Discover home kitchens near you on an interactive map. Pick up warm food within walking distance.",
    },
    {
      icon: ShieldCheck,
      title: "Pay in seconds, safely",
      desc: "Checkout with Apple Pay, Google Pay, PayNow, or card. Secured end-to-end by Stripe.",
    },
  ];

  return (
    <section className="bg-white py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeader
          eyebrow="For food lovers"
          title="Food with a story. Delivered with soul."
          description="Skip the chains. Ember helps you find passionate home cooks — and the dishes they've perfected over generations."
        />

        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className="group relative overflow-hidden rounded-3xl border border-stone-200 bg-white p-8 shadow-sm transition-all hover:border-orange-200 hover:bg-orange-50/30 hover:shadow-md"
            >
              <div className="absolute top-0 right-0 h-32 w-32 rounded-full bg-gradient-to-br from-amber-200/40 to-orange-200/0 blur-2xl" />
              <div className="relative">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-[0_8px_20px_-8px_rgba(234,88,12,0.5)]">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-xl font-semibold tracking-tight text-stone-800">
                  {f.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-stone-600">
                  {f.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  How it works                                                               */
/* -------------------------------------------------------------------------- */

function HowItWorks() {
  const steps = [
    {
      n: "01",
      icon: MapPin,
      title: "Find your neighbour's kitchen",
      desc: "Search by dish, browse by cuisine, or explore home cooks within walking distance on the map.",
    },
    {
      n: "02",
      icon: ShoppingBag,
      title: "Order — fresh or pre-order",
      desc: "Buy what's listed now, or pre-order specialty bakes for the date you need. Pay in one tap.",
    },
    {
      n: "03",
      icon: Heart,
      title: "Pick up. Eat. Rate.",
      desc: "Get notified the moment your food is ready. Leave a review to help others find your new favourite.",
    },
  ];

  return (
    <section id="how-it-works" className="border-t border-stone-100 bg-stone-50/30 py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeader
          eyebrow="How it works"
          title="From craving to first bite in three steps."
        />

        <div className="mt-16 grid gap-8 md:grid-cols-3 md:gap-6 relative">
          {/* Connecting line */}
          <div className="hidden md:block absolute top-10 left-[16%] right-[16%] h-px bg-gradient-to-r from-transparent via-orange-300 to-transparent" />

          {steps.map((s) => (
            <div key={s.n} className="relative">
              <div className="relative z-10 mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-white ring-4 ring-stone-100 shadow-md">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-red-500 text-white">
                  <s.icon className="h-6 w-6" />
                </div>
              </div>
              <div className="mt-6 text-center">
                <div className="text-xs font-bold tracking-[0.2em] text-orange-600">
                  STEP {s.n}
                </div>
                <h3 className="mt-2 text-xl font-semibold tracking-tight text-stone-800">
                  {s.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-stone-600 max-w-xs mx-auto">
                  {s.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  For sellers                                                                */
/* -------------------------------------------------------------------------- */

function ForSellers() {
  const points = [
    {
      icon: Zap,
      title: "Launch in minutes",
      desc: "Photos, prices, pickup windows — go live from your phone. No POS, no rental deposit, no minimum orders.",
    },
    {
      icon: CreditCard,
      title: "Get paid, automatically",
      desc: "Stripe Connect sends earnings to your bank. Buyers can use Apple Pay, Google Pay, cards, or PayNow at checkout.",
    },
    {
      icon: BarChart3,
      title: "See what actually sells",
      desc: "Revenue trends, repeat buyers, and your best-performing dishes — so you know what to batch next weekend.",
    },
    {
      icon: Clock,
      title: "Pre-orders on your calendar",
      desc: "Offer slots for bakes and set menus. Customers pick a date before they pay; you stay in control of prep.",
    },
  ];

  const rhythmPills = [
    { icon: Moon, label: "After-work listings" },
    { icon: Sun, label: "Weekend-only menus" },
    { icon: Package, label: "Self pickup" },
    { icon: Banknote, label: "No shop rent" },
  ];

  const pathSteps = [
    {
      step: "1",
      title: "Create your store",
      desc: "Name, banner, pickup area — done in one sitting.",
    },
    {
      step: "2",
      title: "Post your first dish",
      desc: "Active or pre-order. You set quantity and timing.",
    },
    {
      step: "3",
      title: "Get paid weekly",
      desc: "Stripe handles compliance and payouts while you cook.",
    },
  ];

  return (
    <section
      id="for-sellers"
      className="border-t border-stone-100 bg-white py-20 md:py-28"
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50/80 px-3 py-1.5 text-xs font-semibold text-orange-800">
            <ChefHat className="h-3.5 w-3.5 text-primary" />
            For home chefs &amp; HBB sellers
          </div>
          <h2 className="mt-5 text-4xl font-bold tracking-tight text-stone-800 md:text-5xl md:leading-[1.12]">
            Earn from your kitchen on your own schedule.
          </h2>
          <p className="mt-2 text-xl font-semibold text-primary md:text-2xl">
            Real income — without the restaurant grind.
          </p>
          <p className="mt-5 text-base leading-relaxed text-stone-600 md:text-lg">
            Ember is for people who already cook well and want neighbours as
            customers — not another gig app. List when you have capacity; pause
            when life gets busy.
          </p>
        </div>

        <div className="mt-14 grid gap-12 lg:mt-16 lg:grid-cols-12 lg:items-start lg:gap-12">
          {/* Main column: stacked sections, minimal nesting */}
          <div className="space-y-12 lg:col-span-7">
            {/* Rhythm — inline chips, no card-in-card */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-stone-500">
                How you&apos;ll work it
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {rhythmPills.map((pill) => (
                  <span
                    key={pill.label}
                    className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white py-1.5 pl-1.5 pr-3.5 text-sm font-medium text-stone-700"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <pill.icon className="h-3.5 w-3.5" strokeWidth={2.25} />
                    </span>
                    {pill.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Path — one soft panel, columns separated by dividers (not 3 cards) */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-stone-500">
                From zero to first payout
              </p>
              <div className="mt-4 rounded-2xl bg-stone-100/80 p-6 sm:p-8">
                <div className="grid gap-8 sm:grid-cols-3 sm:gap-10">
                  {pathSteps.map((s) => (
                    <div key={s.step}>
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                        {s.step}
                      </div>
                      <h3 className="mt-3 text-sm font-semibold text-stone-800">
                        {s.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-stone-600">
                        {s.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Features — single bordered list, rows instead of 4 mini-cards */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-stone-500">
                What you get
              </p>
              <ul className="mt-4 divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
                {points.map((p) => (
                  <li key={p.title} className="flex gap-4 p-5 first:pt-5 last:pb-5 sm:gap-5 sm:p-6">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                      <p.icon className="h-5 w-5" strokeWidth={2.25} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-stone-800">{p.title}</h4>
                      <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                        {p.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/signup"
                className="group inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-md shadow-orange-600/20 transition-colors hover:bg-primary/90"
              >
                Open your store
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-6 text-sm font-semibold text-stone-700 transition-colors hover:border-orange-200 hover:bg-orange-50/50"
              >
                I have an account
              </Link>
            </div>
          </div>

          <aside className="lg:col-span-5 lg:sticky lg:top-24">
            <div className="flex flex-col gap-5">
              <DashboardMock />
              <SideHustleSnapshot />
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

function SideHustleSnapshot() {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            Payout snapshot
          </p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-stone-800">
            ~$340
            <span className="text-base font-semibold text-stone-500"> /mo</span>
          </p>
        </div>
        <p className="text-sm text-stone-600">
          <span className="text-stone-500">Next deposit</span>{" "}
          <span className="font-semibold text-stone-800">Tue · 8:00 AM</span>
        </p>
      </div>
      <p className="mt-3 text-xs text-stone-500">
        Illustrative for sellers listing 2–3 slots per week.
      </p>
      <ul className="mt-5 space-y-3 border-t border-stone-100 pt-5 text-sm text-stone-600">
        <li className="flex gap-3">
          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
          <span>Map + dish discovery — buyers find you for what you cook.</span>
        </li>
        <li className="flex gap-3">
          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
          <span>One dashboard for web and app orders, payouts, and prep.</span>
        </li>
        <li className="flex gap-3">
          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
          <span>Built for self-pickup and pre-orders — how most HBBs operate.</span>
        </li>
      </ul>
    </div>
  );
}

function DashboardMock() {
  const chartData = [40, 55, 42, 68, 75, 62, 88, 95, 82, 110, 98, 125, 118, 142];
  const max = Math.max(...chartData);

  return (
    <div className="relative isolate">
      <div
        className="pointer-events-none absolute -inset-3 rounded-[28px] bg-gradient-to-br from-orange-100/50 via-amber-50/40 to-transparent blur-2xl"
        aria-hidden
      />

      <div className="relative rounded-2xl bg-white p-5 shadow-lg shadow-stone-200/70 ring-1 ring-stone-200/80 text-stone-800">
        {/* Window chrome */}
        <div className="flex items-center gap-1.5 pb-4 border-b border-stone-100">
          <div className="h-2.5 w-2.5 rounded-full bg-red-400" />
          <div className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <div className="h-2.5 w-2.5 rounded-full bg-green-400" />
          <div className="ml-3 text-[11px] font-medium text-stone-400">
            ember.sg / dashboard
          </div>
        </div>

        {/* Header */}
        <div className="pt-4 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-semibold">Today&apos;s overview</h4>
            <p className="text-[11px] text-stone-500">Tuesday, 14:32</p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-[10px] font-semibold text-green-700">
            ● Live
          </div>
        </div>

        {/* Stat cards */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { label: "Revenue", value: "$428", delta: "+18%" },
            { label: "Orders", value: "24", delta: "+6" },
            { label: "Rating", value: "4.9", delta: "★" },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-xl border border-stone-100 bg-stone-50/30 p-3"
            >
              <p className="text-[10px] font-medium uppercase tracking-wide text-stone-500">
                {s.label}
              </p>
              <p className="mt-1 text-lg font-bold">{s.value}</p>
              <p className="text-[10px] font-medium text-green-600">{s.delta}</p>
            </div>
          ))}
        </div>

        {/* Chart */}
        <div className="mt-4 rounded-xl border border-stone-100 bg-stone-50/20 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold">Revenue (14 days)</p>
            <p className="text-[10px] text-stone-500">
              <span className="text-green-600 font-semibold">+32% ↑</span> vs last
            </p>
          </div>
          <div className="mt-3 flex h-24 items-end gap-1">
            {chartData.map((v, i) => (
              <div
                key={i}
                className="flex-1 rounded-t bg-gradient-to-t from-orange-500 to-amber-400"
                style={{ height: `${(v / max) * 100}%` }}
              />
            ))}
          </div>
        </div>

        {/* Recent orders */}
        <div className="mt-3 space-y-2">
          {[
            { n: "#2481", name: "Laksa bowl", price: "$12.80", status: "Preparing" },
            { n: "#2480", name: "Kueh lapis box", price: "$24.00", status: "Ready" },
          ].map((o) => (
            <div
              key={o.n}
              className="flex items-center justify-between rounded-xl border border-stone-100 bg-white px-3 py-2.5"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-600 text-[10px] font-bold">
                  {o.n.slice(-3)}
                </div>
                <div>
                  <p className="text-xs font-semibold">{o.name}</p>
                  <p className="text-[10px] text-stone-500">{o.n}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold">{o.price}</p>
                <p
                  className={`text-[10px] font-medium ${
                    o.status === "Ready" ? "text-green-600" : "text-amber-600"
                  }`}
                >
                  {o.status}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Feature grid                                                               */
/* -------------------------------------------------------------------------- */

function FeatureGrid() {
  const features = [
    {
      icon: Smartphone,
      title: "iOS app",
      desc: "Native app for buyers with Apple Pay and instant notifications.",
    },
    {
      icon: MapPin,
      title: "Live map",
      desc: "See every home kitchen in your area, filtered by cuisine and distance.",
    },
    {
      icon: Clock,
      title: "Pre-orders",
      desc: "Lock in specialty bakes and meals for the exact date you need.",
    },
    {
      icon: Star,
      title: "Verified reviews",
      desc: "Only customers who actually bought a dish can leave a review.",
    },
    {
      icon: CreditCard,
      title: "Safe checkout",
      desc: "Stripe-powered payments with Apple Pay, Google Pay, cards, and PayNow.",
    },
    {
      icon: Users,
      title: "Store pages",
      desc: "Every seller gets a polished mini-storefront with banner, bio, and socials.",
    },
  ];

  return (
    <section className="border-t border-stone-100 bg-white py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeader
          eyebrow="Everything you need"
          title="Built for real home cooks, real neighbourhoods."
          description="A thoughtful, modern platform — with the reliability of the tools you already trust."
        />

        <div className="mt-14 grid gap-px rounded-3xl overflow-hidden bg-stone-100 ring-1 ring-stone-200 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className="group bg-white p-8 transition-colors hover:bg-orange-50/40"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-primary transition-colors group-hover:bg-orange-100">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-stone-800">
                {f.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">
                {f.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  FAQ                                                                        */
/* -------------------------------------------------------------------------- */

function Faq() {
  const items = [
    {
      q: "Is Ember free to join as a seller?",
      a: "Yes — there's no subscription or setup fee. We take a small service fee on each order, which covers payment processing and platform costs. You keep the rest.",
    },
    {
      q: "How do I get paid?",
      a: "We use Stripe Connect. Once you verify your bank account, payouts land automatically on a rolling basis — typically within 2 business days.",
    },
    {
      q: "Do I need any licences to sell home-cooked food in Singapore?",
      a: "For most small-scale home-based food businesses in Singapore, no licence is needed — but do check the SFA guidelines for the foods you plan to sell. Ember is designed to comply with SFA's home-based business framework.",
    },
    {
      q: "Can buyers order on the web or do they need the app?",
      a: "Both. Buyers can browse, order, and pay directly on the web marketplace, or download the iOS app for the full mobile experience with push notifications.",
    },
    {
      q: "What kinds of food can I sell?",
      a: "Anything you can cook well — meals, snacks, drinks, desserts, and ingredients. Many of our top sellers specialise in baked goods, local favourites, and niche cuisines.",
    },
  ];

  return (
    <section id="faq" className="border-t border-stone-100 bg-stone-50/25 py-24 md:py-32">
      <div className="mx-auto max-w-3xl px-6">
        <SectionHeader
          eyebrow="FAQ"
          title="Questions, answered."
          align="center"
        />

        <div className="mt-12 space-y-3">
          {items.map((item, i) => (
            <details
              key={i}
              className="group rounded-2xl border border-stone-200 bg-white px-6 py-5 transition-all open:shadow-sm"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-4 list-none">
                <h4 className="font-semibold text-stone-800">{item.q}</h4>
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600 transition-transform group-open:rotate-45">
                  <span className="text-lg leading-none">+</span>
                </div>
              </summary>
              <p className="mt-4 text-sm leading-relaxed text-stone-600">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Final CTA                                                                  */
/* -------------------------------------------------------------------------- */

function FinalCta() {
  return (
    <section className="relative border-t border-stone-100 bg-white py-24 md:py-32">
      <div className="mx-auto max-w-6xl px-6">
        <div className="relative overflow-hidden rounded-[32px] border border-stone-200 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/50 p-10 shadow-lg shadow-stone-200/50 md:p-16">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-orange-100/40 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-12 -left-12 h-48 w-48 rounded-full bg-amber-100/50 blur-3xl" />
          <div className="absolute top-6 right-6 text-primary/15">
            <Flame className="h-20 w-20" strokeWidth={1.2} />
          </div>

          <div className="relative">
            <h2 className="max-w-2xl text-4xl font-bold tracking-tight text-stone-800 md:text-5xl lg:text-6xl lg:leading-[1.05]">
              Ready to taste what&apos;s cooking nearby?
            </h2>
            <p className="mt-5 max-w-xl text-lg text-stone-600">
              Join thousands of Singaporeans discovering the home chefs in their
              neighbourhood — or start your own home food business today.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row gap-3">
              <Link
                href="/marketplace"
                className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-md shadow-orange-600/25 transition-all hover:bg-primary/90"
              >
                Browse the marketplace
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-12 items-center justify-center rounded-full border border-stone-300 bg-white px-6 text-sm font-semibold text-stone-700 shadow-sm transition-all hover:border-orange-200 hover:bg-orange-50/50"
              >
                Become a seller
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Utilities                                                                  */
/* -------------------------------------------------------------------------- */

function SectionHeader({
  eyebrow,
  title,
  description,
  align = "left",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
}) {
  return (
    <div
      className={
        align === "center" ? "text-center max-w-2xl mx-auto" : "max-w-2xl"
      }
    >
      {eyebrow && (
        <div className="text-xs font-bold tracking-[0.2em] text-orange-600 uppercase">
          {eyebrow}
        </div>
      )}
      <h2 className="mt-3 text-4xl md:text-5xl font-bold tracking-tight leading-[1.1] text-stone-800">
        {title}
      </h2>
      {description && (
        <p className="mt-5 text-lg leading-relaxed text-stone-600">
          {description}
        </p>
      )}
    </div>
  );
}
