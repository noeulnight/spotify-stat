import { useQuery } from "@tanstack/react-query";
import { useAccount } from "../../../entities/account";
import { createListeningQueries } from "../../../entities/listening";
import { useApiRuntime } from "../../../shared/api";
import { Button } from "../../../shared/ui/button";
import { Skeleton } from "../../../shared/ui/skeleton";
import { LyricsBody, LyricsSurface, PlaybackInfo } from "./LyricsViewer";

export function NowPlayingPage({
  publicToken,
  floating = false,
}: {
  publicToken?: string;
  floating?: boolean;
}) {
  const { client, queryClient } = useApiRuntime(publicToken);
  const account = useAccount(client, queryClient);
  const playback = useQuery(
    {
      ...createListeningQueries(client).currentlyPlaying(),
      enabled: account.data?.status === true,
      refetchIntervalInBackground: floating,
    },
    queryClient,
  );

  const error = account.isError || playback.isError;
  const loading =
    account.isPending || (account.data?.status && playback.isPending);
  const current = account.data?.status ? playback.data : undefined;
  const playbackInfo = current ? (
    <PlaybackInfo
      playback={current}
      publicToken={publicToken}
      floating={floating}
      page={!floating}
    />
  ) : null;

  return (
    <div className="@container/now-playing relative flex min-h-0 flex-1 flex-col">
      {loading ? (
        <div
          role="status"
          aria-label="Loading playback"
          className="space-y-4 px-4"
        >
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-2 w-full" />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center gap-3"
        >
          <p className="text-muted-foreground">Playback unavailable</p>
          <Button
            variant="outline"
            onClick={() =>
              void (account.isError ? account.refetch() : playback.refetch())
            }
          >
            Retry
          </Button>
        </div>
      ) : !account.data?.status ? (
        <p className="flex flex-1 items-center justify-center text-muted-foreground">
          {publicToken ? "Share unavailable" : "Log in to view playback"}
        </p>
      ) : current ? (
        <LyricsSurface playback={current}>
          <div
            className={
              floating
                ? "flex min-h-0 flex-1 flex-col"
                : "flex min-h-0 flex-1 flex-col @2xl/now-playing:grid @2xl/now-playing:grid-cols-[minmax(14rem,2fr)_minmax(0,3fr)]"
            }
          >
            {!floating && (
              <div className="shrink-0 pt-4 @2xl/now-playing:flex @2xl/now-playing:min-w-0 @2xl/now-playing:flex-col @2xl/now-playing:justify-center @2xl/now-playing:px-6 @2xl/now-playing:pt-0">
                {playbackInfo}
              </div>
            )}
            <LyricsBody
              playback={current}
              publicToken={publicToken}
              mode={floating ? "floating" : "page"}
            />
          </div>
          {floating && playbackInfo}
        </LyricsSurface>
      ) : (
        <p className="flex flex-1 items-center justify-center text-muted-foreground">
          Nothing playing
        </p>
      )}
    </div>
  );
}
