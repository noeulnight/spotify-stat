import { Timesplit } from "../../tools/types";
import { InfosModel, TrackModel } from "../Models";
import { User } from "../schemas/user";
import { searchCatalogIds } from "./catalogSearch";
import { getGroupByDateProjection, getGroupingByTimeSplit } from "./statsTools";

export const getTracks = (tracksId: string[]) =>
  TrackModel.find({ id: { $in: tracksId } });

export const searchTrack = async (str: string, limit = 20) => {
  const ids = await searchCatalogIds("track", str, limit);
  return TrackModel.find({ id: { $in: ids } })
    .populate("full_album")
    .populate("full_artists");
};

export const getTrackListenedCount = (user: User, trackId: string) =>
  InfosModel.where({ owner: user._id, id: trackId }).countDocuments();

export const getTrackListeningTotal = async (
  user: User,
  trackIds: string[],
) => {
  const [total] = await InfosModel.aggregate([
    { $match: { owner: user._id, id: { $in: trackIds } } },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        durationMs: { $sum: "$durationMs" },
      },
    },
    { $project: { _id: 0, count: 1, durationMs: 1 } },
  ]);
  return total ?? { count: 0, durationMs: 0 };
};

export const getTrackFirstAndLastListened = async (
  user: User,
  trackIds: string[],
) => {
  const res = await InfosModel.aggregate([
    { $match: { owner: user._id, id: { $in: trackIds } } },
    { $sort: { played_at: 1, _id: 1 } },
    {
      $group: {
        _id: null,
        first: { $first: "$$ROOT" },
        last: { $last: "$$ROOT" },
      },
    },
  ]);
  return res[0];
};

export const bestPeriodOfTrack = async (user: User, trackIds: string[]) => {
  const res = await InfosModel.aggregate([
    { $match: { owner: user._id, id: { $in: trackIds } } },
    {
      $project: { ...getGroupByDateProjection(user.settings.timezone), id: 1 },
    },
    {
      $group: { _id: null, items: { $push: "$$CURRENT" }, total: { $sum: 1 } },
    },
    { $unwind: "$items" },
    {
      $group: {
        _id: getGroupingByTimeSplit(Timesplit.month, "items"),
        count: { $sum: 1 },
        total: { $last: "$total" },
      },
    },
    { $sort: { count: -1, "_id.year": 1, "_id.month": 1 } },
    { $limit: 2 },
  ]);
  return res;
};

export const getTrackRecentHistory = async (user: User, trackIds: string[]) =>
  InfosModel.find()
    .where({ owner: user._id, id: { $in: trackIds } })
    .limit(10)
    .sort({ played_at: -1, _id: -1 });

export const getTrackBySpotifyId = (id: string) => TrackModel.findOne({ id });

export const checkBlacklistConsistency = () =>
  InfosModel.updateMany(
    { blacklistedBy: { $size: 0 } },
    { $unset: { blacklistedBy: 1 } },
  );

export const unblacklistByArtist = async (userId: string, artistId: string) => {
  const tracks = await TrackModel.find({ "artists.0": artistId });
  const trackIds = tracks.map((t) => t.id);
  await InfosModel.updateMany(
    {
      owner: userId,
      id: { $in: trackIds },
      blacklistedBy: { $elemMatch: { $eq: "artist" } },
    },
    { $pull: { blacklistedBy: "artist" } },
  );
  await InfosModel.updateMany(
    { owner: userId, blacklistedBy: { $size: 0 } },
    { $unset: { blacklistedBy: 1 } },
  );
};

export const blacklistByArtist = async (userId: string, artistId: string) => {
  const tracks = await TrackModel.find({ "artists.0": artistId });
  const trackIds = tracks.map((t) => t.id);
  return InfosModel.updateMany(
    { owner: userId, id: { $in: trackIds } },
    { $addToSet: { blacklistedBy: "artist" } },
  );
};
