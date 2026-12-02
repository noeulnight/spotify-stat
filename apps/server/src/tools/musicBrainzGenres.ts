import { ArtistModel } from "../database/Models";
import { logger } from "./logger";
import { wait } from "./misc";
import { Version } from "./version";

async function request<T>(path: string): Promise<T | null> {
  const lookup = () =>
    fetch(`https://musicbrainz.org/ws/2${path}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": `Spotistat/${Version.thisOne().toString()} (https://github.com/noeulnight/spotify-stat)`,
      },
      signal: AbortSignal.timeout(15_000),
    });
  let response = await lookup();
  for (const backoff of [3000, 8000]) {
    if (response.status !== 429 && response.status !== 503) break;
    const retryAfter = Number(response.headers.get("retry-after"));
    if (retryAfter > 30) break;
    await response.body?.cancel();
    await wait(Math.max(backoff, retryAfter * 1000 || 0));
    response = await lookup();
  }
  await wait(1100);
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(`MusicBrainz returned HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function findGenres(spotifyId: string) {
  const url = new URLSearchParams({
    resource: `https://open.spotify.com/artist/${spotifyId}`,
    inc: "artist-rels",
    fmt: "json",
  });
  const linked = await request<{ relations?: { artist?: { id: string } }[] }>(
    `/url?${url}`,
  );
  const ids = new Set(
    linked?.relations?.flatMap(({ artist }) => (artist ? [artist.id] : [])),
  );
  const [mbid] = ids;
  if (ids.size !== 1 || !mbid || !/^[\da-f-]{36}$/i.test(mbid)) return [];

  const artist = await request<{ genres?: { name: string; count: number }[] }>(
    `/artist/${mbid}?inc=genres&fmt=json`,
  );
  return (artist?.genres ?? [])
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 6)
    .map(({ name }) => name.toLowerCase());
}

export async function enrichMusicBrainzGenres(limit: number) {
  const noSpotifyGenres = { "genres.0": { $exists: false } };
  const retryAfter = new Date(Date.now() - 30 * 24 * 60 * 60_000);
  const artists = await ArtistModel.find({
    ...noSpotifyGenres,
    id: /^[A-Za-z0-9]{22}$/,
    "musicBrainzGenres.0": { $exists: false },
    $or: [
      { musicBrainzGenresCheckedAt: { $exists: false } },
      { musicBrainzGenresCheckedAt: { $lt: retryAfter } },
    ],
  })
    .select("id")
    .sort({ _id: 1 })
    .limit(limit)
    .lean();

  let updated = 0;
  for (const [index, artist] of artists.entries()) {
    const genres = await findGenres(artist.id);
    const result = await ArtistModel.updateOne(
      {
        _id: artist._id,
        ...noSpotifyGenres,
        "musicBrainzGenres.0": { $exists: false },
      },
      {
        $set: {
          musicBrainzGenres: genres,
          musicBrainzGenresCheckedAt: new Date(),
        },
      },
    );
    if (genres.length && result.modifiedCount) updated++;
    if ((index + 1) % 10 === 0)
      logger.info(`[genres] Checked ${index + 1}, enriched ${updated}`);
  }
  logger.info(`[genres] Checked ${artists.length}, enriched ${updated}`);
}
