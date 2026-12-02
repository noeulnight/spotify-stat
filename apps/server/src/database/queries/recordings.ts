import type { PipelineStage } from "mongoose";

import { TrackModel } from "../Models";

const isrcPattern = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/;

export function normalizeIsrc(value: unknown) {
  if (typeof value !== "string") return undefined;
  const code = value.trim().replaceAll("-", "").toUpperCase();
  return isrcPattern.test(code) ? code : undefined;
}

function normalizedIsrc(field: string) {
  return {
    $toUpper: {
      $replaceAll: {
        input: {
          $trim: {
            input: {
              $convert: { input: field, to: "string", onError: "", onNull: "" },
            },
          },
        },
        find: "-",
        replacement: "",
      },
    },
  };
}

export function recordingKeys(trackId: string): PipelineStage[] {
  return [
    {
      $lookup: {
        from: "tracks",
        localField: trackId.slice(1),
        foreignField: "id",
        as: "recordingCodes",
        pipeline: [
          { $project: { _id: 0, code: normalizedIsrc("$external_ids.isrc") } },
        ],
      },
    },
    {
      $set: {
        recordingKey: {
          $let: {
            vars: {
              code: { $ifNull: [{ $first: "$recordingCodes.code" }, ""] },
            },
            in: {
              $cond: [
                { $regexMatch: { input: "$$code", regex: isrcPattern } },
                { $concat: ["isrc:", "$$code"] },
                trackId,
              ],
            },
          },
        },
      },
    },
  ];
}

export async function getRecordingVersions(trackId: string, isrc: unknown) {
  const code = normalizeIsrc(isrc);
  if (!code) return [trackId];

  const versions = await TrackModel.aggregate<{ id: string }>([
    { $match: { "external_ids.isrc": { $type: "string" } } },
    {
      $match: { $expr: { $eq: [normalizedIsrc("$external_ids.isrc"), code] } },
    },
    { $project: { _id: 0, id: 1 } },
  ]);
  return [...new Set([trackId, ...versions.map(({ id }) => id)])];
}

// Group version totals first so the catalog lookup runs once per version and time bucket.
export function mergeRecordingBuckets(
  trackId: string,
  bucket: Record<string, unknown> | null,
): PipelineStage[] {
  const attachKeys: PipelineStage[] = bucket
    ? [
        { $group: { _id: trackId, buckets: { $push: "$$ROOT" } } },
        ...recordingKeys("$_id"),
        { $unwind: "$buckets" },
        {
          $replaceWith: {
            $mergeObjects: ["$buckets", { recordingKey: "$recordingKey" }],
          },
        },
      ]
    : recordingKeys(trackId);
  return [
    ...attachKeys,
    { $sort: { count: -1, [trackId.slice(1)]: 1 } },
    {
      $group: {
        _id: { ...bucket, recording: "$recordingKey" },
        trackId: { $first: trackId },
        count: { $sum: "$count" },
      },
    },
  ];
}

export async function getRecordingCodes() {
  const tracks = await TrackModel.find({
    "external_ids.isrc": { $type: "string" },
  })
    .select("id external_ids.isrc")
    .lean();
  const codes = new Map<string, string>();
  for (const track of tracks) {
    const code = normalizeIsrc(track.external_ids?.isrc);
    if (code) codes.set(track.id, code);
  }
  return codes;
}
