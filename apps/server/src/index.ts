import { startServer } from "./bin/www";
import { connect } from "./database";
import {
  backfillCatalogSearchFields,
  rebuildAllStatsRollups,
} from "./database/rollups";
import { runMigrations } from "./migrations";
import { enrichMusicBrainzGenres } from "./tools/musicBrainzGenres";

if (process.argv[2] === "--migrate") {
  runMigrations();
} else if (process.argv[2] === "--backfill-stats") {
  connect()
    .then(async (connection) => {
      try {
        await backfillCatalogSearchFields();
        await rebuildAllStatsRollups();
      } finally {
        await connection.disconnect();
      }
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
} else if (process.argv[2] === "--enrich-genres") {
  const limit = Number(process.argv[3] ?? 30);
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error("Expected a positive artist limit");
  }
  connect()
    .then(async (connection) => {
      try {
        await enrichMusicBrainzGenres(limit);
      } finally {
        await connection.disconnect();
      }
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
} else {
  startServer();
}
