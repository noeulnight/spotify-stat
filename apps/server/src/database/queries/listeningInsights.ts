import { getWithDefault } from "../../tools/env";
import { AlbumModel, ArtistModel, InfosModel, TrackModel } from "../Models";
import type { User } from "../schemas/user";
import { getRecordingCodes } from "./recordings";

function increment(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function ranked(counts: Map<string, number>, limit = 10) {
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

type Entity = {
  firstInPeriod: boolean;
  last: string;
  plays: number;
  selected: number;
  returned: boolean;
  days: Set<string>;
  years: Set<string>;
};

const dayMs = 86_400_000;
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / dayMs);

export async function getListeningInsights(
  user: User,
  start: Date,
  end: Date,
  section: "habits" | "taste" | "discoveries" | "recap",
) {
  const habits = section === "habits";
  const taste = section === "taste";
  const discoveries = section === "discoveries";
  const codes =
    discoveries || section === "recap" ? await getRecordingCodes() : null;
  const representatives = new Map<string, string>();
  const timezone =
    user.settings.timezone ?? getWithDefault("TIMEZONE", "Europe/Paris");
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const today = format.format(end).slice(0, 10);
  const thisYear = today.slice(0, 4);
  const heatmap = Array.from({ length: habits ? 7 : 0 }, () =>
    Array<number>(24).fill(0),
  );
  const calendar = new Map<string, number>();
  const songs = new Map<string, Entity>();
  const artists = new Map<string, Entity>();
  const selectedAlbums = new Map<string, number>();
  const length = new Map<string, number>();
  const onThisDay = new Map<string, Map<string, number>>();
  const years = new Map<
    string,
    {
      plays: number;
      durationMs: number;
      songs: Map<string, number>;
      artists: Map<string, number>;
      albums: Map<string, number>;
    }
  >();
  const selected = { plays: 0, durationMs: 0 };
  const previous = { plays: 0, durationMs: 0 };
  const previousStart = new Date(
    start.getTime() - (end.getTime() - start.getTime()),
  );
  const startDay = format.format(start).slice(0, 10);
  let currentStreak = 0;
  let latestDay = "";

  function record(
    map: Map<string, Entity>,
    id: string,
    day: string,
    inPeriod: boolean,
  ) {
    let item = map.get(id);
    if (!item) {
      item = {
        firstInPeriod: inPeriod,
        last: day,
        plays: 0,
        selected: 0,
        returned: false,
        days: new Set(),
        years: new Set(),
      };
      map.set(id, item);
    }
    if (inPeriod) {
      item.selected++;
      item.days.add(day);
      if (daysBetween(item.last, day) >= 90) item.returned = true;
    }
    item.plays++;
    item.last = day;
    item.years.add(day.slice(0, 4));
  }

  const history = InfosModel.find({
    owner: user._id,
    blacklistedBy: { $exists: false },
    played_at: taste ? { $gte: start, $lt: end } : { $lt: end },
  })
    .select("id artistIds primaryArtistId albumId durationMs played_at")
    .sort({ played_at: 1 })
    .lean()
    .cursor();
  for await (const play of history) {
    const local = format.format(play.played_at);
    const day = local.slice(0, 10);
    const year = day.slice(0, 4);
    if (habits && day !== latestDay) {
      currentStreak = daysBetween(latestDay, day) === 1 ? currentStreak + 1 : 1;
      latestDay = day;
    }
    const inPeriod = play.played_at >= start;
    const duration = play.durationMs ?? 0;
    if (habits) {
      if (inPeriod) {
        selected.plays++;
        selected.durationMs += duration;
        increment(calendar, day);
        increment(selectedAlbums, play.albumId);
        heatmap[(new Date(day).getUTCDay() + 6) % 7]![
          Number(local.slice(11, 13))
        ]!++;
      } else if (play.played_at >= previousStart) {
        previous.plays++;
        previous.durationMs += duration;
      }
      continue;
    }
    const artistIds = new Set(
      [play.primaryArtistId, ...(play.artistIds ?? [])].filter(Boolean),
    );
    const code = codes?.get(play.id);
    const songId = code ? (representatives.get(code) ?? play.id) : play.id;
    if (code && !representatives.has(code)) representatives.set(code, songId);

    if (discoveries) record(songs, songId, day, inPeriod);
    if (taste || discoveries) {
      for (const id of artistIds) record(artists, id, day, inPeriod);
    }
    if (taste) {
      increment(selectedAlbums, play.albumId);
      increment(
        length,
        duration < 120000
          ? "<2 min"
          : duration < 240000
            ? "2–4 min"
            : duration < 360000
              ? "4–6 min"
              : "6+ min",
      );
    }
    if (discoveries && year !== thisYear && day.slice(5) === today.slice(5)) {
      const counts = onThisDay.get(day) ?? new Map();
      increment(counts, songId);
      onThisDay.set(day, counts);
    }
    if (section !== "recap") continue;
    let annual = years.get(year);
    if (!annual) {
      annual = {
        plays: 0,
        durationMs: 0,
        songs: new Map(),
        artists: new Map(),
        albums: new Map(),
      };
      years.set(year, annual);
    }
    annual.plays++;
    annual.durationMs += duration;
    increment(annual.songs, songId);
    increment(annual.albums, play.albumId);
    for (const id of artistIds) increment(annual.artists, id);
  }

  let streak = 0;
  let longest = 0;
  let lastDay = "";
  for (const day of calendar.keys()) {
    streak = daysBetween(lastDay, day) === 1 ? streak + 1 : 1;
    longest = Math.max(streak, longest);
    lastDay = day;
  }
  if (daysBetween(latestDay, today) > 1) currentStreak = 0;
  const entityList = (
    entities: Map<string, Entity>,
    predicate: (item: Entity) => boolean,
    value: (item: Entity) => number,
  ) =>
    ranked(
      new Map(
        [...entities]
          .filter(([, item]) => predicate(item))
          .map(([id, item]) => [id, value(item)]),
      ),
    );
  const songLists = discoveries
    ? {
        "New songs": entityList(
          songs,
          (item) => item.firstInPeriod,
          (item) => item.selected,
        ),
        "Back after 90 days": entityList(
          songs,
          (item) => item.returned,
          (item) => item.selected,
        ),
        "Most repeated songs": entityList(
          songs,
          (item) => item.selected > 1,
          (item) => item.selected,
        ),
        "Most revisited songs": entityList(
          songs,
          (item) => item.days.size > 1,
          (item) => item.days.size,
        ),
        "Forgotten favorites": entityList(
          songs,
          (item) => item.plays >= 3 && daysBetween(item.last, today) >= 90,
          (item) => item.plays,
        ),
        "Evergreen songs": entityList(
          songs,
          (item) => item.years.size >= 3,
          (item) => item.years.size,
        ),
      }
    : {};
  const artistLists = discoveries
    ? {
        "New artists": entityList(
          artists,
          (item) => item.firstInPeriod,
          (item) => item.selected,
        ),
        "Artists listened to most": entityList(
          artists,
          (item) => item.selected > 0,
          (item) => item.selected,
        ),
        "Most revisited artists": entityList(
          artists,
          (item) => item.days.size > 1,
          (item) => item.days.size,
        ),
      }
    : {};
  const annual = [...years]
    .reverse()
    .map(([year, row]) => ({
      year,
      plays: row.plays,
      durationMs: row.durationMs,
      topSongs: ranked(row.songs, 5),
      topArtists: ranked(row.artists, 5),
      topAlbums: ranked(row.albums, 5),
    }));
  const anniversaries = [...onThisDay]
    .reverse()
    .map(([date, counts]) => ({ date, songs: ranked(counts, 5) }));
  const songIds = [
    ...Object.values(songLists).flatMap((rows) => rows ?? []),
    ...annual.flatMap((row) => row.topSongs),
    ...anniversaries.flatMap((row) => row.songs),
  ].map(([id]) => id);
  const artistIds = taste
    ? [...artists.keys()]
    : [
        ...Object.values(artistLists).flatMap((rows) => rows ?? []),
        ...annual.flatMap((row) => row.topArtists),
      ].map(([id]) => id);
  const [songMetadata, artistMetadata] = await Promise.all([
    TrackModel.find({ id: { $in: [...new Set(songIds)] } })
      .select("id name album")
      .lean(),
    ArtistModel.find({ id: { $in: [...new Set(artistIds)] } })
      .select(taste ? "id name genres musicBrainzGenres" : "id name images")
      .lean(),
  ]);
  const artworkIds = ranked(selectedAlbums, 3).map(([id]) => id);
  const albumMetadata = await AlbumModel.find({
    id: {
      $in: [
        ...new Set([
          ...(taste ? selectedAlbums.keys() : artworkIds),
          ...songMetadata.map((song) => song.album),
          ...annual.flatMap((row) => row.topAlbums.map(([id]) => id)),
        ]),
      ],
    },
  })
    .select(taste ? "id name release_date album_type images" : "id name images")
    .lean();
  const editions = new Map<string, number>();
  const decades = new Map<string, number>();
  const releaseYears = new Map<string, number>();
  const genres = new Map<string, number>();
  let releaseAgeTotal = 0;
  let datedPlays = 0;
  let genrePlays = 0;
  let categorizedArtistPlays = 0;
  for (const album of taste ? albumMetadata : []) {
    const plays = selectedAlbums.get(album.id) ?? 0;
    if (!plays) continue;
    if (album.album_type)
      editions.set(
        album.album_type,
        (editions.get(album.album_type) ?? 0) + plays,
      );
    const year = Number(album.release_date?.slice(0, 4));
    if (year > 0) {
      releaseAgeTotal += (Number(thisYear) - year) * plays;
      datedPlays += plays;
      const decade = String(Math.floor(year / 10) * 10);
      decades.set(decade, (decades.get(decade) ?? 0) + plays);
      releaseYears.set(
        String(year),
        (releaseYears.get(String(year)) ?? 0) + plays,
      );
    }
  }
  for (const artist of taste ? artistMetadata : []) {
    const plays = artists.get(artist.id)?.selected ?? 0;
    if (!plays) continue;
    genrePlays += plays;
    const tags = artist.genres?.length
      ? artist.genres
      : (artist.musicBrainzGenres ?? []);
    if (tags.length) categorizedArtistPlays += plays;
    for (const genre of new Set(tags))
      genres.set(genre, (genres.get(genre) ?? 0) + plays);
  }
  const albums = new Map(albumMetadata.map((album) => [album.id, album]));
  const media = new Map([
    ...albumMetadata.map(
      (album) =>
        [
          album.id,
          { name: album.name, imageUrl: album.images?.[0]?.url },
        ] as const,
    ),
    ...artistMetadata.map(
      (artist) =>
        [
          artist.id,
          { name: artist.name, imageUrl: artist.images?.[0]?.url },
        ] as const,
    ),
    ...songMetadata.map(
      (song) =>
        [
          song.id,
          {
            name: song.name,
            imageUrl: albums.get(song.album)?.images?.[0]?.url,
          },
        ] as const,
    ),
  ]);
  const named = (rows: [string, number][]) =>
    rows.map(([id, count]) => {
      const item = media.get(id);
      return { id, label: item?.name ?? id, imageUrl: item?.imageUrl, count };
    });
  return {
    selected,
    previous: start.getTime() > 0 ? previous : null,
    heatmap,
    artwork: named(ranked(selectedAlbums, 3)).filter((item) => item.imageUrl),
    calendar: [...calendar],
    calendarStart:
      start.getTime() === 0
        ? (calendar.keys().next().value ?? today)
        : startDay,
    calendarEnd: today,
    currentStreak,
    longestStreak: longest,
    distributions: {
      Genres: ranked(genres),
      "Release decades": [...decades].sort(),
      "Release years": ranked(releaseYears),
      "Release types": ranked(editions),
      "Track lengths": [...length].sort(),
    },
    averageReleaseAge: datedPlays ? releaseAgeTotal / datedPlays : null,
    genreCoverage: genrePlays ? categorizedArtistPlays / genrePlays : 0,
    discoveries: [
      ...Object.entries(songLists).map(([label, rows]) => ({
        label,
        kind: "song",
        rows: named(rows ?? []),
      })),
      ...Object.entries(artistLists).map(([label, rows]) => ({
        label,
        kind: "artist",
        rows: named(rows ?? []),
      })),
    ],
    annual: annual.map((row) => ({
      ...row,
      topSongs: named(row.topSongs),
      topArtists: named(row.topArtists),
      topAlbums: named(row.topAlbums),
    })),
    anniversaries: anniversaries.map((row) => ({
      ...row,
      songs: named(row.songs),
    })),
  };
}
