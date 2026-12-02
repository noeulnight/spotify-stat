import type { PipelineStage } from "mongoose";

import { Timesplit } from "../../tools/types";
import { InfosModel } from "../Models";
import { User } from "../schemas/user";
import { mergeRecordingBuckets, recordingKeys } from "./recordings";
import {
  getRollupAlbumDateRatio,
  getRollupBest,
  getRollupBestOfHour,
  getRollupDayRepartition,
  getRollupDifferentArtistsPer,
  getRollupFeatRatio,
  getRollupMostListenedArtist,
  getRollupTimePer,
} from "./rollupStats";
import {
  basicMatch,
  bestArtistLookupStages,
  getGroupByDateProjection,
  getGroupingByTimeSplit,
  getTrackSortType,
  getTrackSumType,
  lightAlbumLookupPipeline,
  lightTrackLookupPipeline,
  sortByTimeSplit,
} from "./statsTools";

export type ItemType = { field: string; collection: string };

export const ItemType = {
  track: { field: "$id", collection: "tracks" },
  album: { field: "$albumId", collection: "albums" },
  artist: { field: "$primaryArtistId", collection: "artists" },
} as const satisfies Record<string, ItemType>;

export const getMostListenedSongs = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit: Timesplit = Timesplit.hour,
) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: { ...getGroupByDateProjection(user.settings.timezone), id: 1 },
    },

    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), track: "$id" },
        count: { $sum: 1 },
      },
    },
    ...mergeRecordingBuckets(
      "$_id.track",
      getGroupingByTimeSplit(timeSplit, "_id"),
    ),
    { $sort: { count: -1, trackId: 1 } },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        tracks: { $push: "$trackId" },
        counts: { $push: "$count" },
      },
    },
    {
      $project: {
        _id: 1,
        tracks: { $slice: ["$tracks", user.settings.nbElements] },
        counts: { $slice: ["$counts", user.settings.nbElements] },
      },
    },
    { $unwind: { path: "$tracks", includeArrayIndex: "trackIdx" } },
    {
      $lookup: {
        from: "tracks",
        localField: "tracks",
        foreignField: "id",
        as: "tracks",
      },
    },
    { $unwind: "$tracks" },
    {
      $lookup: {
        from: "albums",
        localField: "tracks.album",
        foreignField: "id",
        as: "tracks.album",
      },
    },
    { $unwind: "$tracks.album" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        tracks: { $push: "$tracks" },
        counts: { $push: { $arrayElemAt: ["$counts", "$trackIdx"] } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getMostListenedArtist = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.hour,
) => {
  const rollup = await getRollupMostListenedArtist(user, start, end, timeSplit);
  if (rollup) return rollup;
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        durationMs: 1,
        primaryArtistId: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: {
          ...getGroupingByTimeSplit(timeSplit),
          artistId: "$primaryArtistId",
        },
        count: { $sum: getTrackSumType(user, "$durationMs") },
      },
    },
    { $sort: { count: -1, "_id.artistId": 1 } },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$_id.artistId" },
        counts: { $push: "$count" },
      },
    },
    {
      $project: {
        _id: 1,
        artists: { $slice: ["$artists", user.settings.nbElements] },
        counts: { $slice: ["$counts", user.settings.nbElements] },
      },
    },
    { $unwind: { path: "$artists", includeArrayIndex: "artIdx" } },
    {
      $lookup: {
        from: "artists",
        localField: "artists",
        foreignField: "id",
        as: "artists",
        pipeline: [{ $project: { _id: 1, id: 1, name: 1 } }],
      },
    },
    { $unwind: "$artists" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$artists" },
        counts: { $push: { $arrayElemAt: ["$counts", "$artIdx"] } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getSongsPer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: { ...getGroupByDateProjection(user.settings.timezone), id: 1 },
    },
    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), track: "$id" },
        count: { $sum: 1 },
      },
    },
    ...mergeRecordingBuckets(
      "$_id.track",
      getGroupingByTimeSplit(timeSplit, "_id"),
    ),
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        count: { $sum: "$count" },
        differents: { $sum: 1 },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getTimePer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const rollup = await getRollupTimePer(user, start, end, timeSplit);
  if (rollup) return rollup;
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        durationMs: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit),
        count: { $sum: "$durationMs" },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const albumDateRatio = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const rollup = await getRollupAlbumDateRatio(user, start, end, timeSplit);
  if (rollup) return rollup;
  // infos already carries `albumId`, so the per-play `tracks` lookup is
  // unnecessary. Group by (timeBucket, albumId) first to collapse repeat
  // plays into a single row, then look the album up once per unique row.
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        albumId: 1,
      },
    },
    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), albumId: "$albumId" },
        plays: { $sum: 1 },
      },
    },
    {
      $lookup: {
        from: "albums",
        localField: "_id.albumId",
        foreignField: "id",
        as: "album",
      },
    },
    { $unwind: "$album" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        totalYear: {
          $sum: {
            $multiply: [
              "$plays",
              {
                $toInt: {
                  $arrayElemAt: [{ $split: ["$album.release_date", "-"] }, 0],
                },
              },
            ],
          },
        },
        count: { $sum: "$plays" },
      },
    },
    {
      $project: {
        _id: 1,
        totalYear: { $divide: ["$totalYear", "$count"] },
        count: 1,
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);

  return res;
};

export const featRatio = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit: Timesplit,
) => {
  const rollup = await getRollupFeatRatio(user, start, end, timeSplit);
  if (rollup) return rollup;
  // infos already carries `artistIds`, so the per-play `tracks` lookup is
  // unnecessary — compute the artist count from the denormalized field.
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        artistsSize: { $size: { $ifNull: ["$artistIds", []] } },
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit),
        1: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 1] }, then: 1, else: 0 },
          },
        },
        2: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 2] }, then: 1, else: 0 },
          },
        },
        3: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 3] }, then: 1, else: 0 },
          },
        },
        4: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 4] }, then: 1, else: 0 },
          },
        },
        5: {
          $sum: {
            $cond: { if: { $eq: ["$artistsSize", 5] }, then: 1, else: 0 },
          },
        },
        totalPeople: { $sum: "$artistsSize" },
        count: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 1,
        1: 1,
        2: 1,
        3: 1,
        4: 1,
        5: 1,
        count: 1,
        totalPeople: 1,
        average: { $divide: ["$totalPeople", "$count"] },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const differentArtistsPer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  const rollup = await getRollupDifferentArtistsPer(
    user,
    start,
    end,
    timeSplit,
  );
  if (rollup) return rollup;
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        primaryArtistId: 1,
        durationMs: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: {
          ...getGroupingByTimeSplit(timeSplit),
          artistId: `$primaryArtistId`,
        },
      },
    },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        differents: { $sum: 1 },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);

  return res;
};

export const getDayRepartition = async (user: User, start: Date, end: Date) => {
  const rollup = await getRollupDayRepartition(user, start, end);
  if (rollup) return rollup;
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        durationMs: 1,
        id: 1,
      },
    },
    {
      $group: {
        _id: "$hour",
        count: { $sum: getTrackSumType(user, "$durationMs") },
      },
    },
    { $sort: { _id: 1 } },
  ]);
  return res;
};

export const getBestArtistsPer = async (
  user: User,
  start: Date,
  end: Date,
  timeSplit = Timesplit.day,
) => {
  // infos already carries `primaryArtistId` and `durationMs`, so the per-play
  // `tracks` lookup is unnecessary.
  const res = await InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $project: {
        ...getGroupByDateProjection(user.settings.timezone),
        primaryArtistId: 1,
        durationMs: 1,
      },
    },
    {
      $group: {
        _id: { ...getGroupingByTimeSplit(timeSplit), art: "$primaryArtistId" },
        count: { $sum: getTrackSumType(user, "$durationMs") },
      },
    },
    { $sort: { count: -1, "_id.art": 1 } },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$_id.art" },
        counts: { $push: "$count" },
      },
    },
    {
      $project: {
        _id: 1,
        artists: { $slice: ["$artists", user.settings.nbElements] },
        counts: { $slice: ["$counts", user.settings.nbElements] },
      },
    },
    { $unwind: { path: "$artists", includeArrayIndex: "artIdx" } },
    {
      $lookup: {
        from: "artists",
        localField: "artists",
        foreignField: "id",
        as: "artists",
      },
    },
    { $unwind: "$artists" },
    {
      $group: {
        _id: getGroupingByTimeSplit(timeSplit, "_id"),
        artists: { $push: "$artists" },
        counts: { $push: { $arrayElemAt: ["$counts", "$artIdx"] } },
      },
    },
    ...sortByTimeSplit(timeSplit, "_id"),
  ]);
  return res;
};

export const getBest = async (
  itemType: ItemType,
  user: User,
  start: Date,
  end: Date,
  nb: number,
  offset: number,
) => {
  const isTrack = itemType.collection === "tracks";
  if (!isTrack) {
    const rollup = await getRollupBest(
      itemType.collection,
      user,
      start,
      end,
      nb,
      offset,
    );
    if (rollup) return rollup;
  }
  const mergeTracks: PipelineStage[] = isTrack
    ? [
        ...recordingKeys("$_id"),
        { $sort: { [getTrackSortType(user)]: -1, _id: 1 } },
        {
          $group: {
            _id: "$recordingKey",
            representative: { $first: "$$ROOT" },
            duration_ms: { $sum: "$duration_ms" },
            count: { $sum: "$count" },
          },
        },
        {
          $replaceRoot: {
            newRoot: {
              $mergeObjects: [
                "$representative",
                { duration_ms: "$duration_ms", count: "$count" },
              ],
            },
          },
        },
      ]
    : [];
  return InfosModel.aggregate([
    ...basicMatch(user._id, start, end),
    {
      $group: {
        _id: itemType.field,
        duration_ms: { $sum: "$durationMs" },
        count: { $sum: 1 },
        trackId: { $first: "$id" },
        albumId: { $first: "$albumId" },
        primaryArtistId: { $first: "$primaryArtistId" },
        trackIds: { $addToSet: "$id" },
      },
    },
    ...mergeTracks,
    { $unset: ["recordingKey", "recordingCodes"] },
    { $addFields: { differents: { $size: "$trackIds" } } },
    {
      $facet: {
        infos: [
          { $sort: { [getTrackSortType(user)]: -1, _id: 1 } },
          { $skip: offset },
          { $limit: nb },
        ],
        computations: [
          {
            $group: {
              _id: null,
              total_duration_ms: { $sum: "$duration_ms" },
              total_count: { $sum: "$count" },
            },
          },
        ],
      },
    },
    { $unwind: "$infos" },
    { $unwind: "$computations" },
    {
      $project: {
        _id: "$infos._id",
        result: { $mergeObjects: ["$infos", "$computations"] },
      },
    },
    {
      $replaceRoot: {
        newRoot: { $mergeObjects: ["$result", { _id: "$_id" }] },
      },
    },
    { $lookup: lightTrackLookupPipeline("trackId") },
    { $unwind: "$track" },
    { $lookup: lightAlbumLookupPipeline("albumId") },
    { $unwind: "$album" },
    ...bestArtistLookupStages(itemType.collection),
  ]);
};

export const getBestOfHour = async (
  itemType: ItemType,
  user: User,
  start: Date,
  end: Date,
) => {
  const isTrack = itemType.collection === "tracks";
  const rollup = isTrack
    ? null
    : await getRollupBestOfHour(itemType.collection, user, start, end);
  const mergeTracks: PipelineStage[] = isTrack
    ? [
        ...mergeRecordingBuckets("$_id.itemId", { hour: "$_id.hour" }),
        {
          $project: {
            _id: { hour: "$_id.hour", itemId: "$trackId" },
            total: "$count",
          },
        },
      ]
    : [{ $set: { total: "$count" } }];
  const bestOfHour =
    rollup ??
    (await InfosModel.aggregate([
      ...basicMatch(user._id, start, end),
      {
        $group: {
          _id: {
            hour: getGroupByDateProjection(user.settings.timezone).hour,
            itemId: itemType.field,
          },
          count: { $sum: 1 },
        },
      },
      ...mergeTracks,
      { $sort: { total: -1, "_id.itemId": 1 } },
      {
        $group: {
          _id: "$_id.hour",
          items: { $push: { itemId: "$_id.itemId", total: "$total" } },
          total: { $sum: "$total" },
        },
      },
      {
        $project: {
          hour: "$_id",
          total: "$total",
          items: { $slice: ["$items", 20] },
        },
      },
      {
        $lookup: {
          from: itemType.collection,
          localField: "items.itemId",
          foreignField: "id",
          as: "full_items",
          pipeline: [{ $project: { _id: 0, id: 1, name: 1 } }],
        },
      },
      { $sort: { _id: 1 } },
    ]));
  bestOfHour.forEach((hour: any) => {
    hour.full_items = Object.fromEntries(
      hour.full_items.map((e: any) => [e.id, e]),
    );
  });
  return bestOfHour;
};

export const getLongestListeningSession = async (
  userId: string,
  start: Date,
  end: Date,
  limit = 30,
) => {
  const sessionBreakThreshold = 10 * 60 * 1000;

  // Sessionize by gap-detection: pull each row's previous played_at/durationMs
  // via $shift, flag rows whose gap exceeds the threshold as session starts,
  // then cumulative-sum the flags to assign a session id. This replaces an
  // earlier $reduce + $concatArrays implementation that was O(N²) in the
  // number of plays.
  const longestSessions = await InfosModel.aggregate([
    ...basicMatch(userId, start, end),
    { $sort: { played_at: 1, _id: 1 } },
    {
      $setWindowFields: {
        partitionBy: "$owner",
        sortBy: { played_at: 1, _id: 1 },
        output: {
          _prevPlayedAt: { $shift: { output: "$played_at", by: -1 } },
          _prevDurationMs: { $shift: { output: "$durationMs", by: -1 } },
        },
      },
    },
    {
      $addFields: {
        subtract: {
          $cond: [
            { $ifNull: ["$_prevPlayedAt", false] },
            {
              $subtract: [
                "$played_at",
                { $add: ["$_prevPlayedAt", "$_prevDurationMs"] },
              ],
            },
            sessionBreakThreshold + 1,
          ],
        },
      },
    },
    {
      $setWindowFields: {
        partitionBy: "$owner",
        sortBy: { played_at: 1, _id: 1 },
        output: {
          _sessionId: {
            $sum: {
              $cond: [{ $gt: ["$subtract", sessionBreakThreshold] }, 1, 0],
            },
            window: { documents: ["unbounded", "current"] },
          },
        },
      },
    },
    {
      $group: {
        _id: { owner: "$owner", sessionId: "$_sessionId" },
        distance: {
          $push: {
            subtract: "$subtract",
            info: {
              _id: "$_id",
              owner: "$owner",
              id: "$id",
              albumId: "$albumId",
              primaryArtistId: "$primaryArtistId",
              artistIds: "$artistIds",
              durationMs: "$durationMs",
              played_at: "$played_at",
              blacklistedBy: "$blacklistedBy",
            },
          },
        },
        firstPlayedAt: { $min: "$played_at" },
        lastPlaybackEnd: { $max: { $add: ["$played_at", "$durationMs"] } },
      },
    },
    {
      $addFields: {
        sessionLength: { $subtract: ["$lastPlaybackEnd", "$firstPlayedAt"] },
      },
    },
    { $sort: { sessionLength: -1, "_id.sessionId": 1 } },
    { $limit: limit },
    {
      $project: {
        _id: "$_id.owner",
        sessionLength: 1,
        startedAt: "$firstPlayedAt",
        endedAt: "$lastPlaybackEnd",
        distanceToLast: { distance: "$distance" },
      },
    },
    {
      $lookup: {
        from: "tracks",
        localField: "distanceToLast.distance.info.id",
        foreignField: "id",
        as: "full_tracks",
      },
    },
  ]);

  longestSessions.forEach((longestSession) => {
    longestSession.full_tracks = Object.fromEntries(
      longestSession.full_tracks.map((track: any) => [track.id, track]),
    );
  });

  return longestSessions;
};

export const getRankOf = async (
  itemType: ItemType,
  user: User,
  itemId: string,
  trackVersions = [itemId],
) => {
  if (itemType.collection === "tracks") {
    const rows = await InfosModel.aggregate<{
      id: string;
      versions: string[];
      count: number;
    }>([
      { $match: { owner: user._id, blacklistedBy: { $exists: false } } },
      { $group: { _id: "$id", count: { $sum: 1 } } },
      ...recordingKeys("$_id"),
      { $sort: { count: -1, _id: 1 } },
      {
        $group: {
          _id: "$recordingKey",
          id: { $first: "$_id" },
          versions: { $push: "$_id" },
          count: { $sum: "$count" },
        },
      },
      { $sort: { count: -1, id: 1 } },
    ]);
    const position = rows.findIndex(({ versions }) =>
      versions.some((id) => trackVersions.includes(id)),
    );
    if (position < 0)
      return { index: -1, isMax: false, isMin: false, results: [] };

    const count = rows[position]!.count;
    return {
      index: rows.findIndex((row) => row.count === count),
      isMax: position === 0,
      isMin: position === rows.length - 1,
      results: rows
        .slice(Math.max(position - 1, 0), position + 2)
        .map((row) => ({
          id: row === rows[position] ? itemId : row.id,
          count: row.count,
        })),
    };
  }
  const res = await InfosModel.aggregate([
    { $match: { owner: user._id } },
    { $group: { _id: itemType.field, count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $group: { _id: 1, array: { $push: { id: "$_id", count: "$count" } } } },
    { $project: { index: { $indexOfArray: ["$array.id", itemId] }, array: 1 } },
    {
      $project: {
        index: 1,
        isMax: {
          $cond: { if: { $eq: ["$index", 0] }, then: true, else: false },
        },
        isMin: {
          $cond: {
            if: { $eq: ["$index", { $subtract: [{ $size: "$array" }, 1] }] },
            then: true,
            else: false,
          },
        },
        results: {
          $slice: ["$array", { $max: [{ $subtract: ["$index", 1] }, 0] }, 3],
        },
      },
    },
  ]);
  return res[0];
};
