"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

/** $20 floor; first segment peaks ~$70; second peak $60. */
const MOCK_CHART_DATA = [
  { date: "04-04", revenue: 20 },
  { date: "04-05", revenue: 30 },
  { date: "04-06", revenue: 37 },
  { date: "04-07", revenue: 34 },
  { date: "04-08", revenue: 58 },
  { date: "04-09", revenue: 70 },
  { date: "04-10", revenue: 58 },
  { date: "04-11", revenue: 55 },
  { date: "04-12", revenue: 36 },
  { date: "04-13", revenue: 36 },
  { date: "04-14", revenue: 36 },
  { date: "04-15", revenue: 48 },
  { date: "04-16", revenue: 60 },
  { date: "04-17", revenue: 60 },
];

export function DashboardMockRevenueChart() {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={MOCK_CHART_DATA}
          margin={{ top: 6, right: 6, left: 0, bottom: 4 }}
        >
          <defs>
            <linearGradient id="revenueGradMock" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#C62828" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#C62828" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#9ca3af" />
          <YAxis
            tick={{ fontSize: 12 }}
            stroke="#9ca3af"
            tickFormatter={(v) => `$${v}`}
          />
          <Tooltip
            formatter={(value) => [`$${Number(value).toFixed(2)}`, "Revenue"]}
          />
          <Area
            type="linear"
            dataKey="revenue"
            stroke="#C62828"
            strokeWidth={2}
            fill="url(#revenueGradMock)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
