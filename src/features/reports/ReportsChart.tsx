import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney, minorToMajor } from '@/lib/format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function ReportsChart({
  title,
  data,
  dataKey,
  isMoney = true,
  color = '#F25C2A',
  colorBySign = false,
}: {
  title: string;
  data: { name: string; value: number }[];
  dataKey: string;
  isMoney?: boolean;
  color?: string;
  colorBySign?: boolean;
}) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const chartData = data.map((d) => ({
    name: d.name,
    raw: d.value,
    [dataKey]: isMoney ? minorToMajor(d.value) : d.value,
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-[260px]">
        {chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            No chart data for the selected filters.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E6ED" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v) =>
                  isMoney ? formatMoney(Math.round(Number(v) * 100)) : String(v)
                }
              />
              <Bar
                dataKey={dataKey}
                fill={color}
                radius={[4, 4, 0, 0]}
                isAnimationActive={!prefersReducedMotion}
                animationDuration={480}
              >
                {colorBySign &&
                  chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.raw < 0 ? '#D92D20' : color} />
                  ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
