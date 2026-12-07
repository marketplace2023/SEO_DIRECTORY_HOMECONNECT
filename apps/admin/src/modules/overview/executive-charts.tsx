import { useEffect, useState } from "react";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { copy } from "@/components/ecosystem/primitives";
import { usCounties } from "@/data/us-areas";
import { type Language } from "@/domain/types";
import { dayMs } from "./executive-data";

export const executiveColors = {
  blue: "#1676cf",
  green: "#398921",
  red: "#c01825",
  amber: "#946000",
  muted: "#657483",
};

export function Donut({
  total,
  caption,
  segments,
  language,
}: {
  total: number;
  caption: string;
  segments: { label: string; count: number; color: string }[];
  language: Language;
}) {
  const number = new Intl.NumberFormat(language);
  const percent = new Intl.NumberFormat(language, { style: "percent" });
  let edge = 0;
  const slices = segments
    .filter((row) => row.count > 0)
    .map((row) => {
      const start = edge;
      edge += (row.count / total) * 100;
      return row.color + " " + start + "% " + edge + "%";
    });
  return (
    <div className="exec-donut-group">
      <div
        className="exec-ring"
        aria-hidden="true"
        style={{
          background: slices.length
            ? `conic-gradient(${slices.join(",")})`
            : "#e4ebf2",
        }}
      >
        <span>
          <strong>{number.format(total)}</strong>
          <small>{caption}</small>
        </span>
      </div>
      <ul>
        {segments.map((row) => (
          <li key={row.label}>
            <i aria-hidden="true" style={{ background: row.color }} />
            <span>{row.label}</span>
            <b>
              {percent.format(total ? row.count / total : 0)}{" "}
              <small>({number.format(row.count)})</small>
            </b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ActivityChart({
  intervals,
  series,
  labels,
  language,
  period,
}: {
  intervals: number[];
  series: { values: number[] }[];
  labels: string[];
  language: Language;
  period: number;
}) {
  const [visible, setVisible] = useState([true, true, true]);
  const palette = [
    executiveColors.blue,
    executiveColors.green,
    executiveColors.red,
  ];
  const number = new Intl.NumberFormat(language, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const stamp = new Intl.DateTimeFormat(language, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const max = Math.max(
    4,
    ...series.flatMap((row, index) => (visible[index] ? row.values : [])),
  );
  const scale = Math.ceil(max / 4) * 4;
  const x = (index: number) =>
    35 + (index / Math.max(1, intervals.length - 1)) * 423;
  const y = (value: number) => 153 - (value / scale) * 130;
  const ticks = new Set([0, 2, 4, intervals.length - 1]);
  const t = copy(language);
  return (
    <div className="exec-line">
      <div className="exec-chart-legend">
        {labels.map((row, index) => (
          <button
            type="button"
            key={row}
            aria-pressed={visible[index]}
            onClick={() =>
              setVisible((prior) =>
                prior.map((value, i) => (i === index ? !value : value)),
              )
            }
          >
            <i aria-hidden="true" style={{ background: palette[index] }} />
            {row}
          </button>
        ))}
      </div>
      <svg
        viewBox="0 0 477 187"
        role="img"
        aria-label={
          labels
            .flatMap((label, index) =>
              visible[index]
                ? [
                    label +
                      ": " +
                      series[index].values.reduce(
                        (total, value) => total + value,
                        0,
                      ),
                  ]
                : [],
            )
            .join(" · ") || t("Series ocultas", "All series hidden")
        }
      >
        {[0, 1, 2, 3, 4].map((tick) => (
          <g key={tick}>
            <line
              x1="35"
              x2="458"
              y1={y((tick * scale) / 4)}
              y2={y((tick * scale) / 4)}
              stroke="#e7edf1"
            />
            <text
              x="30"
              y={y((tick * scale) / 4) + 4}
              textAnchor="end"
              fill="#465568"
              fontSize="11"
            >
              {number.format((tick * scale) / 4)}
            </text>
          </g>
        ))}
        {intervals.map(
          (day, index) =>
            ticks.has(index) && (
              <text
                key={day}
                y="174"
                x={x(index)}
                fill="#465568"
                fontSize="10"
                textAnchor={
                  index === 0
                    ? "start"
                    : index === intervals.length - 1
                      ? "end"
                      : "middle"
                }
              >
                {stamp.format(day)}
              </text>
            ),
        )}
        {series.map(
          ({ values }, index) =>
            visible[index] && (
              <g key={labels[index]}>
                <polyline
                  points={values
                    .map((point, i) => `${x(i)},${y(point)}`)
                    .join(" ")}
                  fill="none"
                  stroke={palette[index]}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {values.map((point, i) => (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(point)}
                    r="4"
                    fill={palette[index]}
                  >
                    <title>
                      {labels[index]} · {stamp.format(intervals[i])}
                      {period > 7
                        ? " – " +
                          stamp.format(
                            (intervals[i + 1] ??
                              intervals[0] + period * dayMs) - dayMs,
                          )
                        : ""}{" "}
                      · {point}
                    </title>
                  </circle>
                ))}
              </g>
            ),
        )}
      </svg>
    </div>
  );
}

type Counties = FeatureCollection<Polygon | MultiPolygon, { NAME: string }>;
export function VerificationMap({
  county,
  onChange,
  language,
  countyColors,
}: {
  county: string;
  onChange: (value: string) => void;
  language: Language;
  countyColors?: Record<string, string>;
}) {
  const [source, setSource] = useState<Counties>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/maps/georgia-counties.geojson", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.json() as Promise<Counties>;
      })
      .then(setSource)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const t = copy(language);
  const features = (source?.features ?? []).flatMap((feature) => {
    const id = feature.properties.NAME.toLowerCase();
    const descriptor = usCounties.find(([value]) => value === id);
    if (!descriptor) return [];
    const rings =
      feature.geometry.type === "MultiPolygon"
        ? feature.geometry.coordinates.flat()
        : feature.geometry.coordinates;
    return [{ id, label: descriptor[1], rings }];
  });
  if (!features.length)
    return (
      <div className="exec-county-buttons">
        {usCounties.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onChange(county === id ? "" : id)}
            aria-pressed={county === id}
          >
            {label}
          </button>
        ))}
      </div>
    );
  const positions = features.flatMap((row) => row.rings.flat());
  const west = Math.min(...positions.map(([x]) => x)),
    north = Math.max(...positions.map(([, y]) => y));
  const east = Math.max(...positions.map(([x]) => x)),
    south = Math.min(...positions.map(([, y]) => y));
  const scale = Math.min(123 / (east - west), 133 / (north - south));
  const colors = ["#c5e3a8", "#f4e0a1", "#b2dbb3", "#d8e799"];
  const position = ([x, y]: number[]) =>
    [
      (10 + (x - west) * scale).toFixed(1),
      (7 + (north - y) * scale).toFixed(1),
    ].join(",");
  return (
    <svg
      className="exec-county-map"
      viewBox="0 0 145 150"
      aria-label={t(
        "Filtrar por condado en el mapa",
        "Filter by county on the map",
      )}
    >
      {features.map(({ id, label, rings }, index) => {
        const coords = rings[0];
        const [x, y] = position([
          coords.reduce((n, point) => n + point[0], 0) / coords.length,
          coords.reduce((n, point) => n + point[1], 0) / coords.length,
        ])
          .split(",")
          .map(Number);
        return (
          <g
            key={id}
            tabIndex={0}
            role="button"
            aria-label={label}
            aria-pressed={county === id}
            onClick={() => onChange(county === id ? "" : id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onChange(county === id ? "" : id);
              }
            }}
          >
            <title>{label}</title>
            <path
              d={rings
                .map((ring) => "M" + ring.map(position).join("L") + "Z")
                .join("")}
              fill={
                county === id
                  ? "#cc443c"
                  : (countyColors?.[id] ?? colors[index])
              }
              stroke="#fff"
              strokeWidth="1.3"
            />
            <circle
              cx={x}
              cy={y}
              r="3"
              fill={county === id ? "#fff" : "#ba1c25"}
            />
          </g>
        );
      })}
    </svg>
  );
}
