import { useId, useState } from "react";
import { copy } from "@/components/ecosystem/primitives";
import type { Language } from "@/domain/types";
import type { MarketingPoint } from "@/domain/marketing";

export type ChartMetric = "views" | "calls" | "website" | "requests";
export function MarketingChart({
  points,
  metric,
  label,
  language,
}: {
  points: MarketingPoint[];
  metric: ChartMetric;
  label: string;
  language: Language;
}) {
  const t = copy(language);
  const gradientId = useId();
  const [picked, setPicked] = useState<number>();
  const step = points.length > 180 ? 14 : points.length > 35 ? 7 : 1;
  const groups = Array.from(
    { length: Math.ceil(points.length / step) },
    (_, index) => {
      const group = points.slice(index * step, (index + 1) * step);
      const values = group.flatMap((point) =>
        point[metric] === null ? [] : [point[metric]],
      );
      return {
        start: group[0].date,
        end: group.at(-1)!.date,
        value: values.length
          ? values.reduce((sum, value) => sum + value, 0)
          : null,
      };
    },
  );
  if (!groups.some((group) => group.value !== null))
    return (
      <div className="mk-chart-empty">
        <p>
          {t(
            "No hay datos disponibles para esta métrica en el período.",
            "There is no data for this metric in the selected period.",
          )}
        </p>
      </div>
    );
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  const shortDate = (date: string) =>
    new Date(date + "T12:00:00").toLocaleDateString(language, {
      month: "short",
      day: "numeric",
    });
  const width = 570,
    height = 218,
    left = 53,
    right = 19,
    top = 13,
    bottom = 31;
  const plotBottom = height - bottom;
  const maximum = Math.max(0, ...groups.map((group) => group.value ?? 0));
  const increment = Math.max(
    1,
    10 ** Math.floor(Math.log10(Math.max(1, maximum))) / 2,
  );
  const ceiling = Math.max(4, Math.ceil(maximum / increment) * increment);
  const x = (index: number) =>
    left + (index / Math.max(1, groups.length - 1)) * (width - left - right);
  const y = (value: number) =>
    plotBottom - (value / ceiling) * (plotBottom - top);
  const runs: { i: number; value: number }[][] = [];
  groups.forEach(({ value }, index) => {
    if (value === null) return;
    if (index === 0 || groups[index - 1].value === null) runs.push([]);
    runs.at(-1)!.push({ i: index, value });
  });
  const selectedIndex = Math.min(
    picked ?? runs.at(-1)!.at(-1)!.i,
    groups.length - 1,
  );
  const selected = groups[selectedIndex];
  const grid = Array.from({ length: 5 }, (_, index) => (ceiling * index) / 4);
  const ticks = [
    ...new Set(
      Array.from({ length: 5 }, (_, index) =>
        Math.round(((groups.length - 1) * index) / 4),
      ),
    ),
  ];
  return (
    <div className="mk-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        onPointerMove={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const inner =
            (((event.clientX - bounds.left) / bounds.width) * width - left) /
            (width - left - right);
          setPicked(
            Math.min(
              groups.length - 1,
              Math.max(0, Math.round(inner * (groups.length - 1))),
            ),
          );
        }}
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="0"
            x2="0"
            y1="0"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop offset="0%" stopColor="#77baff" stopOpacity=".58" />
            <stop offset="100%" stopColor="#eaf5ff" stopOpacity=".4" />
          </linearGradient>
        </defs>
        {grid.map((value) => (
          <g key={value}>
            <line
              x1={left}
              x2={width - right}
              y1={y(value)}
              y2={y(value)}
              stroke="#e0e7ef"
            />
            <text x={left - 8} y={y(value) + 4} textAnchor="end">
              {number.format(value)}
            </text>
          </g>
        ))}
        {ticks.map((index) => (
          <text
            x={x(index)}
            y={height - 9}
            textAnchor={
              index === 0
                ? "start"
                : index === groups.length - 1
                  ? "end"
                  : "middle"
            }
            key={index}
          >
            {shortDate(groups[index].start)}
          </text>
        ))}
        {runs.map((run) => {
          const line = run
            .map(({ i, value }) => `${x(i)},${y(value)}`)
            .join(" ");
          return (
            <g key={run[0].i}>
              <polygon
                fill={`url(#${gradientId})`}
                points={`${x(run[0].i)},${plotBottom} ${line} ${x(run.at(-1)!.i)},${plotBottom}`}
              />
              <polyline
                fill="none"
                stroke="#166cc4"
                strokeWidth={3}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={line}
              />
              {run.length <= 32 &&
                run.map(({ i, value }) => (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(value)}
                    r={2.7}
                    fill="white"
                    stroke="#166cc4"
                    strokeWidth={1.7}
                  />
                ))}
            </g>
          );
        })}
        <line
          x1={x(selectedIndex)}
          x2={x(selectedIndex)}
          y1={top}
          y2={plotBottom}
          stroke="#79a2c7"
          strokeDasharray="4 3"
        />
        {selected.value !== null && (
          <circle
            cx={x(selectedIndex)}
            cy={y(selected.value)}
            r={4.8}
            fill="white"
            stroke="#145eac"
            strokeWidth={2}
          />
        )}
      </svg>
      <div className="mk-chart-caption">
        <label>
          {step === 1
            ? t("Explorar días", "Explore days")
            : t("Explorar intervalos", "Explore intervals")}
          <input
            type="range"
            min={0}
            max={groups.length - 1}
            value={selectedIndex}
            onChange={(event) => setPicked(Number(event.target.value))}
            aria-valuetext={
              shortDate(selected.start) +
              " · " +
              (selected.value === null
                ? t("Sin datos", "No data")
                : number.format(selected.value))
            }
          />
        </label>
        <output>
          <b>
            {selected.value === null ? "—" : number.format(selected.value)}{" "}
            {label}
          </b>{" "}
          · {shortDate(selected.start)}
          {selected.end !== selected.start && " – " + shortDate(selected.end)}
        </output>
      </div>
    </div>
  );
}
