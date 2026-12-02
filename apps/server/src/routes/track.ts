import { Router } from "express";
import { z } from "zod";

import {
  getArtists,
  getTracks,
  getTrackListeningTotal,
  getTrackFirstAndLastListened,
  bestPeriodOfTrack,
  getTrackRecentHistory,
  getRankOf,
  ItemType,
} from "../database";
import { getAlbums } from "../database/queries/album";
import {
  getListeningActivity,
  getArtistPlayCount,
} from "../database/queries/listeningActivity";
import { getRecordingVersions } from "../database/queries/recordings";
import { isLoggedOrGuest, validate } from "../tools/middleware";
import { LoggedRequest } from "../tools/types";

export const router = Router();

const getTracksSchema = z.object({ ids: z.string() });

router.get("/:ids", isLoggedOrGuest, async (req, res) => {
  const { ids } = validate(req.params, getTracksSchema);
  const tracks = await getTracks(ids.split(","));
  if (!tracks || tracks.length === 0) {
    res.status(404).end();
    return;
  }
  res.status(200).send(tracks);
});

const getTrackStats = z.object({ id: z.string() });

router.get("/:id/stats", isLoggedOrGuest, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { id } = validate(req.params, getTrackStats);
  const [track] = await getTracks([id]);
  const [trackArtist] = track?.artists ?? [];
  if (!track || !trackArtist) {
    res.status(404).end();
    return;
  }
  const versions = await getRecordingVersions(id, track.external_ids?.isrc);
  const promises = [
    getAlbums([track.album]),
    getTrackListeningTotal(user, versions),
    getArtists([trackArtist]),
    getTrackFirstAndLastListened(user, versions),
    bestPeriodOfTrack(user, versions),
    getTrackRecentHistory(user, versions),
    getListeningActivity(user, { id: { $in: versions } }),
    getArtistPlayCount(user, trackArtist),
  ];
  const [
    [album],
    total,
    [artist],
    firstLast,
    bestPeriod,
    recentHistory,
    activity,
    artistPlayCount,
  ] = await Promise.all(promises);
  if (!total.count) {
    res.status(200).send({ code: "NEVER_LISTENED" });
    return;
  }
  res
    .status(200)
    .send({
      track,
      artist,
      album,
      bestPeriod,
      firstLast,
      recentHistory,
      total,
      activity,
      artistPlayCount,
    });
});

router.get("/:id/rank", isLoggedOrGuest, async (req, res) => {
  const { user } = req as LoggedRequest;
  const { id } = validate(req.params, getTrackStats);

  const [track] = await getTracks([id]);
  if (!track) {
    res.status(404).end();
    return;
  }
  const versions = await getRecordingVersions(id, track.external_ids?.isrc);
  const rank = await getRankOf(ItemType.track, user, id, versions);
  res.status(200).send(rank);
});
