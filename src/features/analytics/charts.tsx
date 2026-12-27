"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { longDate, monthName, shortDate, shortMonth } from "@/lib/dates";
import { toBanglaDigits } from "@/lib/digits";
import { formatTaka } from "@/lib/money";
import { shortTaka, type Slice } from "./period";

// Colours were checked for contrast and for colour blindness, in light and in dark.
// Every chart also says its numbers in words: in labels, in the tooltip, and in the table below it.

const AXIS = { fill: "var(--muted-foreground)", fontSize: 13 };
const GRID = <CartesianGrid vertical={false} stroke="var(--border)" />;
// Recharts normally moves the tooltip one frame after the pointer. On an iPhone a tap sends "move" and
// "click" together, so the click would come before the chart knows where it was tapped.
const AT_ONCE: [] = [];

function TooltipBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-popover-foreground">
      <p className="text-sm text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function Key({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <p className="flex items-center gap-2">
      <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: color }} />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </p>
  );
}

type Point = { day: string; balance_minor: number };

export function BalanceChart({ points, onPick }: { points: Point[]; onPick: (day: string) => void }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <LineChart
        data={points}
        throttledEvents={AT_ONCE}
        margin={{ top: 10, right: 14, bottom: 0, left: 0 }}
        onClick={(state) => typeof state.activeLabel === "string" && onPick(state.activeLabel)}
      >
        {GRID}
        <XAxis dataKey="day" tickFormatter={shortDate} tick={AXIS} tickLine={false} axisLine={false} minTickGap={48} />
        <YAxis tickFormatter={shortTaka} tick={AXIS} tickLine={false} axisLine={false} width={70} domain={["auto", "auto"]} />
        <Tooltip
          cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1 }}
          content={({ active, payload }) => {
            const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined;
            return point ? (
              <TooltipBox title={longDate(point.day)}>
                <Key color="var(--chart-income)" label="balance" value={formatTaka(point.balance_minor)} />
              </TooltipBox>
            ) : null;
          }}
        />
        <Line
          type="linear"
          dataKey="balance_minor"
          stroke="var(--chart-income)"
          strokeWidth={2}
          dot={points.length === 1 ? { r: 4 } : false}
          activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
          animationDuration={300}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

type Month = { month: string; income_minor: number; expense_minor: number };

export function MoneyBars({ months, onPick }: { months: Month[]; onPick: (month: string) => void }) {
  const labelled = months.length <= 3; // more would run into each other on a phone
  const bar = (key: "income_minor" | "expense_minor", color: string) => (
    <Bar dataKey={key} fill={color} radius={[4, 4, 0, 0]} maxBarSize={28} animationDuration={300}>
      {labelled && (
        <LabelList
          dataKey={key}
          position="top"
          formatter={(value) => (Number(value) > 0 ? shortTaka(Number(value)).replace("৳", "") : "")}
          fill="var(--foreground)"
          fontSize={11}
        />
      )}
    </Bar>
  );
  return (
    <>
      <ul className="mb-1 flex gap-5 text-sm">
        {[
          ["আয়", "var(--chart-income)"],
          ["ব্যয়", "var(--chart-expense)"],
        ].map(([label, color]) => (
          <li key={label} className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-[3px]" style={{ background: color }} />
            {label}
          </li>
        ))}
      </ul>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart
          data={months}
          throttledEvents={AT_ONCE}
          margin={{ top: 18, right: 4, bottom: 0, left: 0 }}
          barGap={2}
          onClick={(state) => typeof state.activeLabel === "string" && onPick(state.activeLabel)}
        >
          {GRID}
          <XAxis dataKey="month" tickFormatter={shortMonth} tick={AXIS} tickLine={false} axisLine={false} minTickGap={4} />
          <YAxis tickFormatter={shortTaka} tick={AXIS} tickLine={false} axisLine={false} width={70} />
          <Tooltip
            cursor={{ fill: "var(--secondary)" }}
            content={({ active, payload }) => {
              const month = active ? (payload?.[0]?.payload as Month | undefined) : undefined;
              return month ? (
                <TooltipBox title={monthName(month.month.slice(0, 7))}>
                  <Key color="var(--chart-income)" label="আয়" value={formatTaka(month.income_minor)} />
                  <Key color="var(--chart-expense)" label="ব্যয়" value={formatTaka(month.expense_minor)} />
                </TooltipBox>
              ) : null;
            }}
          />
          {bar("income_minor", "var(--chart-income)")}
          {bar("expense_minor", "var(--chart-expense)")}
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

const sliceColor = (slice: Slice, index: number) =>
  slice.key === "other" || index > 4 ? "var(--chart-other)" : `var(--chart-${index + 1})`;
const percent = (share: number) => `${toBanglaDigits(share < 0.01 ? "<1" : Math.round(share * 100))}%`;

/** Darkest is largest. The list beside it carries the names, so the colour never has to. */
export function SpendingDonut({ slices, total, onPick }: { slices: Slice[]; total: number; onPick: (slice: Slice) => void }) {
  return (
    <div className="sm:flex sm:items-center sm:gap-6">
      <div className="relative mx-auto size-52 shrink-0">
        <PieChart width={208} height={208}>
          <Pie
            data={slices}
            dataKey="amount"
            nameKey="name"
            innerRadius={68}
            outerRadius={102}
            startAngle={90}
            endAngle={-270}
            stroke="var(--background)"
            strokeWidth={2}
            animationDuration={300}
            onClick={(_, index) => onPick(slices[index])}
          >
            {slices.map((slice, index) => (
              <Cell key={slice.key} fill={sliceColor(slice, index)} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              const slice = active ? (payload?.[0]?.payload as Slice | undefined) : undefined;
              return slice ? (
                <TooltipBox title={slice.name}>
                  <p className="font-semibold tabular-nums">{formatTaka(slice.amount)}</p>
                </TooltipBox>
              ) : null;
            }}
          />
        </PieChart>
        <p className="pointer-events-none absolute inset-0 grid place-content-center text-center leading-tight">
          <span className="text-sm text-muted-foreground">মোট ব্যয়</span>
          <span className="text-lg font-semibold tabular-nums">{shortTaka(total)}</span>
        </p>
      </div>
      <ul className="mt-3 flex-1 divide-y sm:mt-0">
        {slices.map((slice, index) => (
          <li key={slice.key}>
            <button
              type="button"
              onClick={() => onPick(slice)}
              className="flex min-h-11 w-full items-center gap-3 text-left"
            >
              <span aria-hidden className="size-3 shrink-0 rounded-[3px]" style={{ background: sliceColor(slice, index) }} />
              <span className="min-w-0 flex-1 truncate">{slice.name}</span>
              <span className="font-medium tabular-nums">{formatTaka(slice.amount)}</span>
              <span className="w-11 text-right text-muted-foreground tabular-nums">{percent(slice.share)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type AttendanceMonth = { month: string; attended: number; total: number; rate: number | null };

export function AttendanceBars({ months, target }: { months: AttendanceMonth[]; target: number }) {
  return (
    <>
      <p className="mb-1 flex items-center gap-2 text-sm">
        <span aria-hidden className="w-6 border-t-2 border-dashed border-foreground" />
        Target {toBanglaDigits(target)}%
      </p>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={months} margin={{ top: 20, right: 4, bottom: 0, left: 0 }}>
          {GRID}
          <XAxis dataKey="month" tickFormatter={shortMonth} tick={AXIS} tickLine={false} axisLine={false} minTickGap={4} />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 50, 100]}
            tickFormatter={(value) => `${toBanglaDigits(value)}%`}
            tick={AXIS}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <Tooltip
            cursor={{ fill: "var(--secondary)" }}
            content={({ active, payload }) => {
              const month = active ? (payload?.[0]?.payload as AttendanceMonth | undefined) : undefined;
              return month?.rate != null ? (
                <TooltipBox title={monthName(month.month.slice(0, 7))}>
                  <Key color="var(--chart-income)" label={`${toBanglaDigits(month.total)}টার মধ্যে ${toBanglaDigits(month.attended)}টা`} value={`${toBanglaDigits(month.rate)}%`} />
                </TooltipBox>
              ) : null;
            }}
          />
          <Bar dataKey="rate" fill="var(--chart-income)" radius={[4, 4, 0, 0]} maxBarSize={36} animationDuration={300}>
            {months.length <= 6 && (
              <LabelList
                dataKey="rate"
                position="top"
                formatter={(value) => (value == null ? "" : `${toBanglaDigits(Number(value))}%`)}
                fill="var(--foreground)"
                fontSize={12}
                // The page colour around the digits keeps them readable where the target line passes.
                stroke="var(--background)"
                strokeWidth={4}
                paintOrder="stroke"
              />
            )}
          </Bar>
          <ReferenceLine
            y={target}
            stroke="var(--foreground)"
            strokeDasharray="5 4"
          />
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}
