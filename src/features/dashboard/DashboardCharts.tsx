import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney, minorToMajor } from '@/lib/format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DashboardSummaryDTO } from '@/types';

const STOCK_COLORS: Record<string, string> = {
  'In Stock': '#1F9D6B',
  Reserved: '#E3A008',
  'In Transit': '#2F6FDE',
};

export default function DashboardCharts({ data }: { data: DashboardSummaryDTO }) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const revCashData = data.revenue_vs_cash_series.map((d) => ({
    period: d.period,
    Revenue: minorToMajor(d.revenue),
    Cash: minorToMajor(d.cash),
  }));
  const hasRevCashActivity = data.revenue_vs_cash_series.some(
    (d) => d.revenue !== 0 || d.cash !== 0,
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Revenue vs Cash Collected (continuous daily line chart) */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Revenue vs. Cash Collected</CardTitle>
          <p className="text-[11px] text-muted-foreground">
            Revenue dated by final payment; cash collected includes refunds on refund date
          </p>
        </CardHeader>
        <CardContent className="h-[280px]">
          {!hasRevCashActivity ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              No sales or payment activity in this period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={revCashData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E6ED" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} minTickGap={16} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  formatter={(value) => formatMoney(Math.round(Number(value) * 100))}
                />
                <Line
                  type="monotone"
                  dataKey="Revenue"
                  stroke="#0E1116"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={500}
                />
                <Line
                  type="monotone"
                  dataKey="Cash"
                  stroke="#F25C2A"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={500}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Best-selling models */}
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Best-Selling Models</CardTitle>
          <p className="text-[11px] text-muted-foreground">
            Completed, non-returned sales basis
          </p>
        </CardHeader>
        <CardContent className="h-[280px]">
          {data.best_selling_models.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              No completed sales in period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.best_selling_models} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E6ED" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="model"
                  width={100}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip />
                <Bar
                  dataKey="units"
                  name="Units Sold"
                  fill="#2F6FDE"
                  radius={[0, 4, 4, 0]}
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={500}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Stock by Status */}
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Active Stock Mix</CardTitle>
          <p className="text-[11px] text-muted-foreground">As of today</p>
        </CardHeader>
        <CardContent className="h-[280px] flex flex-col">
          <div className="flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.stock_by_status}
                  dataKey="count"
                  nameKey="status"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={4}
                  isAnimationActive={!prefersReducedMotion}
                  animationDuration={500}
                >
                  {data.stock_by_status.map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={STOCK_COLORS[entry.status] ?? '#64748B'}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value, _name, item) => {
                    const row = item?.payload as { value?: number } | undefined;
                    if (row?.value !== undefined) {
                      return `${String(value)} unit(s) · ${formatMoney(row.value)}`;
                    }
                    return `${String(value)} unit(s)`;
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2 text-xs">
            {data.stock_by_status.map((s) => (
              <div key={s.status} className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: STOCK_COLORS[s.status] ?? '#64748B' }}
                />
                <span>
                  {s.status}: <strong>{s.count}</strong>
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
