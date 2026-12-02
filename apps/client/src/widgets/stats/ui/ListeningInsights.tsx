import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApiRuntime } from "../../../shared/api";
import { AlbumLink, ArtistLink, SongLink } from "../../../entities/listening";
import { ImageIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "../../../shared/ui/avatar";
import { Button } from "../../../shared/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../../../shared/ui/card";
import type { ListeningInsight } from "../../../shared/config/listening-insights";
import {
  getPeriod,
  PeriodFilter,
  periods,
} from "../../../features/filter-period";
import { Skeleton } from "../../../shared/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../../shared/ui/tooltip";

type MediaKind = "song" | "artist" | "album";

type Totals = { plays: number; durationMs: number };
type Ranking = {
  id: string;
  label: string;
  count: number;
  imageUrl?: string;
}[];
type Recap = Totals & {
  year: string;
  topSongs: Ranking;
  topArtists: Ranking;
  topAlbums: Ranking;
};
type Insights = {
  selected: Totals;
  previous: Totals | null;
  heatmap: number[][];
  artwork: Ranking;
  calendar: [string, number][];
  calendarStart: string;
  calendarEnd: string;
  averageReleaseAge: number | null;
  currentStreak: number;
  longestStreak: number;
  distributions: Record<string, [string, number][]>;
  genreCoverage: number;
  discoveries: { label: string; kind: "song" | "artist"; rows: Ranking }[];
  annual: Recap[];
  anniversaries: { date: string; songs: Ranking }[];
};

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const number = new Intl.NumberFormat();
const hours = (ms: number) =>
  `${number.format(Math.round(ms / 360000) / 10)} h`;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = 86_400_000;

function difference(value: number, before: number) {
  if (!before) return "No prior activity";
  const change = Math.round(((value - before) / before) * 100);
  return `${change > 0 ? "+" : ""}${change}%`;
}

function Values({
  current,
  previous,
}: {
  current: Totals;
  previous: Totals | null;
}) {
  return (
    <dl className="grid grid-cols-2 gap-4 tabular-nums">
      {[
        [
          "Plays",
          number.format(current.plays),
          previous && difference(current.plays, previous.plays),
        ],
        [
          "Listening time",
          hours(current.durationMs),
          previous && difference(current.durationMs, previous.durationMs),
        ],
      ].map(([label, value, change]) => (
        <div key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold">{value}</dd>
          {change && (
            <dd className="text-xs text-muted-foreground">{change}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

function Ranked({
  rows,
  kind,
  publicToken,
}: {
  rows: Ranking;
  kind?: MediaKind;
  publicToken?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  if (!rows.length)
    return <p className="text-muted-foreground">No matches for this period</p>;
  return (
    <ol className="space-y-1.5">
      {rows.map((row) => {
        const media = { id: row.id, name: row.label };
        const content = kind ? (
          <span className="inline-flex max-w-full items-center gap-3">
            <Avatar className="size-11 rounded-lg after:rounded-[inherit]">
              <AvatarImage
                src={row.imageUrl}
                alt=""
                loading="lazy"
                className="rounded-[inherit]"
              />
              <AvatarFallback className="rounded-[inherit]">
                <ImageIcon aria-hidden="true" className="size-4" />
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 font-medium wrap-anywhere">
              {row.label}
            </span>
          </span>
        ) : (
          row.label
        );
        return (
          <li key={row.id}>
            <div className="flex items-center gap-3 py-1">
              <div className="min-w-0 flex-1 font-medium wrap-anywhere">
                {kind === "song" ? (
                  <SongLink song={media} publicToken={publicToken}>
                    {content}
                  </SongLink>
                ) : kind === "artist" ? (
                  <ArtistLink artist={media} publicToken={publicToken}>
                    {content}
                  </ArtistLink>
                ) : kind === "album" ? (
                  <AlbumLink album={media} publicToken={publicToken}>
                    {content}
                  </AlbumLink>
                ) : (
                  content
                )}
              </div>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {number.format(row.count)}
              </span>
            </div>
            {!kind && (
              <div
                className="mt-1 h-1 rounded-full bg-primary/60"
                aria-hidden="true"
                style={{ width: `${(100 * row.count) / max}%` }}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

const subtitles: Record<ListeningInsight, string> = {
  habits: "See when you listen and how your routine changes.",
  taste: "Explore the genres, eras and releases you play.",
  discoveries: "Find new favorites and revisit songs from your history.",
  recap: "Revisit the songs, artists and albums that shaped your year.",
};

function InsightHero({
  section,
  label,
  artwork,
  year,
}: {
  section: ListeningInsight;
  label: string;
  artwork: Ranking;
  year?: string;
}) {
  return (
    <div className="relative isolate overflow-hidden rounded-2xl bg-neutral-950 text-white">
      {artwork[0]?.imageUrl && (
        <img
          alt=""
          src={artwork[0].imageUrl}
          className="absolute inset-0 -z-20 h-full w-full scale-110 object-cover opacity-40 blur-3xl"
        />
      )}
      <div className="absolute inset-0 -z-10 bg-linear-to-r from-black/75 to-transparent" />
      <div className="flex min-h-48 flex-wrap items-center justify-between gap-6 p-6 sm:p-8">
        <div className="min-w-0 space-y-2">
          <h1
            id="listening-insights-title"
            className="text-4xl font-semibold tracking-tight sm:text-5xl"
          >
            {year ? `${year} ${label}` : label}
          </h1>
          <p className="max-w-sm text-sm text-neutral-200">
            {subtitles[section]}
          </p>
        </div>
        {artwork.length > 0 && (
          <div className="flex -space-x-3 pr-2">
            {artwork.map((item, index) => (
              <img
                key={item.id}
                src={item.imageUrl}
                alt={item.label}
                width={100}
                height={100}
                className={`size-18 rounded-xl object-cover shadow-lg ring-1 ring-white/20 sm:size-25 ${index % 2 ? "rotate-4" : "-rotate-4"}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function exportRecap(recap: Recap) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#102722";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 72px system-ui";
  ctx.fillText(`${recap.year} Listening Recap`, 64, 120);
  ctx.font = "34px system-ui";
  ctx.fillText(
    `${number.format(recap.plays)} plays · ${hours(recap.durationMs)} listened`,
    64,
    205,
  );
  const lists = [
    ["Top songs", recap.topSongs],
    ["Top artists", recap.topArtists],
    ["Top albums", recap.topAlbums],
  ] as const;
  for (const [index, [label, rows]] of lists.entries()) {
    const x = 64 + index * 365;
    ctx.font = "bold 28px system-ui";
    ctx.fillText(label, x, 315);
    ctx.font = "23px system-ui";
    for (const [rank, row] of rows.entries())
      ctx.fillText(`${rank + 1}. ${row.label}`, x, 365 + rank * 45, 335);
  }
  const link = document.createElement("a");
  link.download = `spotistat-recap-${recap.year}.png`;
  link.href = canvas.toDataURL();
  link.click();
}

export function ListeningInsights({
  publicToken,
  section,
  label,
}: {
  publicToken?: string;
  section: ListeningInsight;
  label: string;
}) {
  const { client, queryClient } = useApiRuntime(publicToken);
  const [selection, setSelection] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const preset = params.get("period");
    const end = Date.parse(params.get("end") ?? "");
    return {
      period: periods.find((item) => item.value === preset)?.value ?? "30",
      end:
        Number.isFinite(end) && end > 0 && end <= Date.now()
          ? new Date(end)
          : new Date(),
      year: params.get("year") ?? "",
    };
  });
  const { start, end } = getPeriod(
    section === "recap" ? "all" : selection.period,
    selection.end,
  );
  function setFilter(key: "period" | "year", value: string) {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    if (key === "period") url.searchParams.set("end", end.toISOString());
    window.history.replaceState(window.history.state, "", url);
    setSelection({ ...selection, [key]: value });
  }
  const query = useQuery<Insights>(
    {
      queryKey: [...client.queryKey, "listeningInsights", section, start, end],
      placeholderData: (previous, previousQuery) => {
        const scope = [...client.queryKey, "listeningInsights", section];
        return scope.every(
          (part, index) => part === previousQuery?.queryKey[index],
        )
          ? previous
          : undefined;
      },
      queryFn: async ({ signal }) =>
        (
          await client.http.get<Insights>("/spotify/insights", {
            params: { section, start, end },
            signal,
          })
        ).data,
    },
    queryClient,
  );

  const header = (artwork: Ranking = [], year?: string) => (
    <>
      <InsightHero
        section={section}
        label={label}
        artwork={artwork}
        year={year}
      />
      {section !== "recap" && (
        <div className="flex items-center gap-3">
          <PeriodFilter
            value={selection.period}
            onChange={(value) => setFilter("period", value)}
          />
          <span role="status">
            {query.isPlaceholderData && (
              <>
                <Skeleton
                  aria-hidden="true"
                  className="h-3 w-16 motion-reduce:animate-none"
                />
                <span className="sr-only">Updating statistics…</span>
              </>
            )}
          </span>
        </div>
      )}
    </>
  );
  if (!query.data)
    return (
      <section className="space-y-5" aria-labelledby="listening-insights-title">
        {header()}
        {query.isPending ? (
          <Skeleton className="h-48" aria-label="Loading listening insights" />
        ) : (
          <Card>
            <CardContent className="flex items-center justify-between gap-3">
              <p role="alert">Could not load listening insights</p>
              <Button variant="outline" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}
      </section>
    );
  const data = query.data;
  const recap =
    data.annual.find((item) => item.year === selection.year) ?? data.annual[0];
  const prior = recap
    ? data.annual.find((item) => Number(item.year) === Number(recap.year) - 1)
    : undefined;
  const heatMax = Math.max(1, ...data.heatmap.flat());
  const daily = new Map(data.calendar);
  const lastDay = Date.parse(data.calendarEnd);
  const firstDay = Math.max(
    Date.parse(data.calendarStart),
    lastDay - 364 * dayMs,
  );
  const calendar = Array.from(
    { length: Math.floor((lastDay - firstDay) / dayMs) + 1 },
    (_, i) => isoDay(firstDay + i * dayMs),
  );
  const dayMax = Math.max(1, ...calendar.map((day) => daily.get(day) ?? 0));
  const artwork = (
    section === "recap"
      ? (recap?.topAlbums ?? [])
      : section === "discoveries"
        ? data.discoveries.flatMap(({ rows }) => rows.slice(0, 1))
        : (data.artwork ?? [])
  )
    .filter(
      (row, index, rows) =>
        row.imageUrl && rows.findIndex((item) => item.id === row.id) === index,
    )
    .slice(0, 3);
  return (
    <section className="space-y-5" aria-labelledby="listening-insights-title">
      {header(artwork, section === "recap" ? recap?.year : undefined)}
      {section === "habits" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Period comparison</CardTitle>
            </CardHeader>
            <CardContent>
              <Values current={data.selected} previous={data.previous} />
              <p className="mt-2 text-xs text-muted-foreground">
                {data.previous
                  ? "Compared with the preceding period of equal length."
                  : "All saved listening history."}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Listening streaks</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-6">
              <span>
                <strong className="block text-3xl font-semibold tabular-nums">
                  {data.currentStreak}
                </strong>{" "}
                days current
              </span>
              <span>
                <strong className="block text-3xl font-semibold tabular-nums">
                  {data.longestStreak}
                </strong>{" "}
                days longest in period
              </span>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Listening by weekday and hour</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <TooltipProvider>
                <table className="w-full min-w-[38rem] table-fixed border-separate border-spacing-1 text-center text-xs tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col" className="w-12">
                        Day
                      </th>
                      {Array.from({ length: 24 }, (_, hour) => (
                        <th scope="col" key={hour}>
                          {hour}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.heatmap.map((row, index) => (
                      <tr key={index}>
                        <th scope="row">{weekdays[index]}</th>
                        {row.map((count, hour) => {
                          const text = `${weekdays[index]} ${String(hour).padStart(2, "0")}:00 · ${number.format(count)} ${count === 1 ? "play" : "plays"}`;
                          return (
                            <td key={hour} className="p-0">
                              <Tooltip>
                                <TooltipTrigger
                                  render={<span />}
                                  tabIndex={-1}
                                  className="block h-7 w-full rounded-sm bg-muted"
                                  style={{
                                    backgroundColor: count
                                      ? `color-mix(in srgb, var(--primary) ${20 + (80 * count) / heatMax}%, var(--muted))`
                                      : undefined,
                                  }}
                                >
                                  <span className="sr-only">{text}</span>
                                </TooltipTrigger>
                                <TooltipContent>{text}</TooltipContent>
                              </Tooltip>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TooltipProvider>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Listening calendar</CardTitle>
            </CardHeader>
            <CardContent>
              {data.calendar.length ? (
                <>
                  <p className="mb-3 text-xs text-muted-foreground">
                    {calendar[0]} – {calendar.at(-1)} · latest 365 days of
                    activity at most
                  </p>
                  <TooltipProvider>
                    <ul className="flex flex-wrap gap-1">
                      {calendar.map((day) => {
                        const count = daily.get(day) ?? 0;
                        const text = `${day} · ${number.format(count)} ${count === 1 ? "play" : "plays"}`;
                        return (
                          <li key={day}>
                            <Tooltip>
                              <TooltipTrigger
                                render={<span />}
                                tabIndex={-1}
                                className="block size-4 rounded-sm bg-muted"
                                style={{
                                  backgroundColor: count
                                    ? `color-mix(in srgb, var(--primary) ${20 + (80 * count) / dayMax}%, var(--muted))`
                                    : undefined,
                                }}
                              >
                                <span className="sr-only">{text}</span>
                              </TooltipTrigger>
                              <TooltipContent>{text}</TooltipContent>
                            </Tooltip>
                          </li>
                        );
                      })}
                    </ul>
                  </TooltipProvider>
                </>
              ) : (
                <p className="text-muted-foreground">
                  No listening in this period
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      {section === "taste" && (
        <div className="space-y-4">
          {data.averageReleaseAge !== null && (
            <p className="text-sm text-muted-foreground">
              The music you played is {Math.round(data.averageReleaseAge)} years
              old on average, based on releases with a known year.
            </p>
          )}
          <div className="gap-5 lg:columns-2 [&>[data-slot=card]]:mb-5 [&>[data-slot=card]]:break-inside-avoid">
            {Object.entries(data.distributions).map(([label, rows]) => (
              <Card key={label}>
                <CardHeader>
                  <CardTitle>{label}</CardTitle>
                </CardHeader>
                <CardContent>
                  {label === "Genres" && (
                    <p className="mb-3 text-xs text-muted-foreground">
                      {Math.round(data.genreCoverage * 100)}% of credited artist
                      plays have genre data from Spotify or MusicBrainz. A play
                      may count in multiple genres.
                    </p>
                  )}
                  <Ranked
                    rows={rows.map(([label, count]) => ({
                      id: label,
                      label,
                      count,
                    }))}
                  />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
      {section === "discoveries" && (
        <div className="gap-5 lg:columns-2 [&>[data-slot=card]]:mb-5 [&>[data-slot=card]]:break-inside-avoid">
          {data.discoveries.map(({ label, kind, rows }) => (
            <Card key={label}>
              <CardHeader>
                <CardTitle>{label}</CardTitle>
              </CardHeader>
              <CardContent>
                <Ranked rows={rows} kind={kind} publicToken={publicToken} />
              </CardContent>
            </Card>
          ))}
          <Card>
            <CardHeader>
              <CardTitle>On this day</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.anniversaries.length ? (
                data.anniversaries.map(({ date, songs }) => (
                  <div key={date}>
                    <p className="font-medium">{date}</p>
                    <Ranked
                      rows={songs}
                      kind="song"
                      publicToken={publicToken}
                    />
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground">
                  No saved plays on this date in earlier years
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      {section === "recap" &&
        (recap ? (
          <Card>
            <CardHeader>
              <CardTitle>Annual recap</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  className="h-8 rounded-lg border bg-background px-2"
                  aria-label="Recap year"
                  value={recap.year}
                  onChange={(event) => setFilter("year", event.target.value)}
                >
                  {data.annual.map((item) => (
                    <option key={item.year}>{item.year}</option>
                  ))}
                </select>
                <Button variant="outline" onClick={() => exportRecap(recap)}>
                  Download recap image
                </Button>
              </div>
              <Values current={recap} previous={prior ?? null} />
              {prior && (
                <p className="text-xs text-muted-foreground">
                  Compared with {prior.year}
                  {recap.year === data.calendarEnd.slice(0, 4)
                    ? " (current year is still in progress)"
                    : ""}
                  .
                </p>
              )}
              <div className="grid gap-4 md:grid-cols-3">
                {(
                  [
                    ["Top songs", recap.topSongs, "song"],
                    ["Top artists", recap.topArtists, "artist"],
                    ["Top albums", recap.topAlbums, "album"],
                  ] as const
                ).map(([label, rows, kind]) => (
                  <div key={label}>
                    <h3 className="mb-3 border-b pb-2 text-base font-semibold">
                      {label}
                    </h3>
                    <Ranked rows={rows} kind={kind} publicToken={publicToken} />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : (
          <p className="text-muted-foreground">No saved listening history</p>
        ))}
    </section>
  );
}
