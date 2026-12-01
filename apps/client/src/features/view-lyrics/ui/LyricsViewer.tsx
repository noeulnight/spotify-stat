import { useState, type ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";
import { createPortal } from "react-dom";
import { ImageIcon, Maximize2, X } from "lucide-react";
import {
  MediaInfo,
  PlaybackProgress,
  PlaybackControls,
  ArtistLink,
  AlbumLink,
  SongLink,
  type CurrentlyPlayingResponse,
} from "../../../entities/listening";
import { Button, buttonVariants } from "../../../shared/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "../../../shared/ui/avatar";
import { useIsMobile } from "../../../shared/lib/use-mobile";
import { useSidebar } from "../../../shared/ui/sidebar";
import { ResizablePlaybackPanel } from "./ResizablePlaybackPanel";
import { LyricsContent } from "./LyricsContent";
import { LyricsBackdrop } from "./LyricsBackdrop";
import { LyricsWindowButton } from "./LyricsWindowButton";

export function LyricsViewer({
  playback,
  publicToken,
}: {
  playback: CurrentlyPlayingResponse;
  publicToken?: string;
}) {
  const { setOpenMobile } = useSidebar();
  const prefix = publicToken ? `/share/${encodeURIComponent(publicToken)}` : "";
  const pageHref = `${prefix}/now-playing`;
  const [open, setOpen] = useState(playback.isPlaying);
  const [wasPlaying, setWasPlaying] = useState(playback.isPlaying);
  if (wasPlaying !== playback.isPlaying) {
    setWasPlaying(playback.isPlaying);
    if (playback.isPlaying) setOpen(true);
  }
  const trigger = (
    <div className="w-full min-w-0 space-y-3">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar size="lg" className="rounded-md after:rounded-md">
          <AvatarImage
            src={playback.album.imageUrl ?? undefined}
            alt=""
            className="rounded-md"
          />
          <AvatarFallback className="rounded-md">
            <ImageIcon aria-hidden="true" />
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="marquee">
            <p className="text-sm font-medium">{playback.track.name}</p>
          </div>
          <div className="marquee">
            <p className="text-xs text-muted-foreground">
              {playback.artists.map((artist) => artist.name).join(", ")}
            </p>
          </div>
        </div>
      </div>
      <PlaybackProgress playback={playback} />
    </div>
  );
  const isMobile = useIsMobile();
  if (!isMobile) {
    const target =
      typeof document !== "undefined"
        ? document.getElementById("lyrics-panel-slot")
        : null;
    return (
      <Collapsible.Root open={open} onOpenChange={setOpen} className="contents">
        <Collapsible.Trigger
          aria-label="Open now playing"
          render={
            <Button
              variant="ghost"
              className="h-auto w-full cursor-pointer justify-start bg-transparent p-0 text-left whitespace-normal hover:bg-sidebar-accent/60 aria-expanded:bg-transparent aria-expanded:hover:bg-sidebar-accent/60 dark:hover:bg-sidebar-accent/60"
            />
          }
        >
          {trigger}
        </Collapsible.Trigger>
        {target &&
          createPortal(
            <ResizablePlaybackPanel>
              <LyricsSurface playback={playback}>
                <header className="flex shrink-0 items-start gap-2 p-4">
                  <h2 className="min-w-0 flex-1 text-sm font-medium">
                    Now playing
                  </h2>
                  <a
                    href={pageHref}
                    aria-label="Open full lyrics page"
                    title="Open full lyrics page"
                    className={buttonVariants({
                      variant: "ghost",
                      size: "icon-sm",
                    })}
                  >
                    <Maximize2 aria-hidden="true" />
                  </a>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Close now playing"
                    onClick={() => setOpen(false)}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </header>
                <PlaybackInfo playback={playback} publicToken={publicToken} />
                <LyricsBody playback={playback} publicToken={publicToken} />
              </LyricsSurface>
            </ResizablePlaybackPanel>,
            target,
          )}
      </Collapsible.Root>
    );
  }
  return (
    <a
      href={pageHref}
      aria-label="Open now playing"
      className={buttonVariants({
        variant: "ghost",
        className:
          "h-auto w-full cursor-pointer justify-start bg-transparent p-0 text-left whitespace-normal hover:bg-sidebar-accent/60 dark:hover:bg-sidebar-accent/60",
      })}
      onClick={() => setOpenMobile(false)}
    >
      {trigger}
    </a>
  );
}

export function PlaybackInfo({
  playback,
  publicToken,
  floating = false,
  page = false,
}: {
  playback: CurrentlyPlayingResponse;
  publicToken?: string;
  floating?: boolean;
  page?: boolean;
}) {
  const artists = playback.artists.map((artist, index) => (
    <span key={artist.id}>
      {index > 0 && ", "}
      <ArtistLink artist={artist} publicToken={publicToken} />
    </span>
  ));
  return (
    <div
      className={
        floating
          ? "lyrics-window-player space-y-3"
          : `shrink-0 space-y-3 px-4 pb-4 ${page ? "@2xl/now-playing:mx-auto @2xl/now-playing:w-full @2xl/now-playing:max-w-md" : ""}`
      }
    >
      {floating ? (
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">
            <SongLink
              song={{ id: playback.track.id, name: playback.track.name }}
              publicToken={publicToken}
            />
          </p>
          <p className="truncate text-sm text-muted-foreground">{artists}</p>
        </div>
      ) : (
        <div
          className={`flex items-center gap-2 ${page ? "@2xl/now-playing:hidden" : ""}`}
        >
          <div className="min-w-0 flex-1">
            <MediaInfo
              marquee
              trackId={playback.track.id}
              albumId={playback.album.id}
              title={playback.track.name}
              imageUrl={playback.album.imageUrl ?? undefined}
              publicToken={publicToken}
              subTitle={artists}
            />
          </div>
          <LyricsWindowButton publicToken={publicToken} />
        </div>
      )}
      {page && (
        <div className="hidden @2xl/now-playing:block">
          <AlbumLink
            album={{ id: playback.album.id, name: "View album" }}
            publicToken={publicToken}
          >
            <span className="sr-only">View album</span>
            <Avatar className="mx-auto aspect-square h-auto w-[min(100%,24rem,45dvh)] rounded-2xl shadow-lg after:rounded-[inherit]">
              <AvatarImage
                src={playback.album.imageUrl ?? undefined}
                alt=""
                className="rounded-[inherit]"
              />
              <AvatarFallback className="rounded-[inherit]">
                <ImageIcon aria-hidden="true" className="size-12" />
              </AvatarFallback>
            </Avatar>
          </AlbumLink>
          <div className="mt-4 flex items-center justify-center gap-2">
            <p className="min-w-0 truncate text-xl font-semibold">
              <SongLink
                song={{ id: playback.track.id, name: playback.track.name }}
                publicToken={publicToken}
              />
            </p>
            <LyricsWindowButton publicToken={publicToken} />
          </div>
          <p className="truncate text-center text-sm text-muted-foreground">
            {artists}
          </p>
        </div>
      )}
      <PlaybackProgress playback={playback} />
      {!publicToken && (
        <div className={floating ? "lyrics-window-controls" : undefined}>
          <PlaybackControls isPlaying={playback.isPlaying} />
        </div>
      )}
    </div>
  );
}

export function LyricsSurface({
  playback,
  children,
}: {
  playback: CurrentlyPlayingResponse;
  children: ReactNode;
}) {
  const cover = playback.album.imageUrl;
  return (
    <div
      data-lyrics-artwork={cover ? "" : undefined}
      className={`relative isolate flex min-h-0 flex-1 flex-col overflow-hidden ${cover ? "dark bg-neutral-950 text-foreground" : ""}`}
    >
      {cover && (
        <LyricsBackdrop imageUrl={cover} playing={playback.isPlaying} />
      )}
      {children}
    </div>
  );
}

export function LyricsBody({
  playback,
  publicToken,
  mode = "panel",
}: {
  playback: CurrentlyPlayingResponse;
  publicToken?: string;
  mode?: "panel" | "floating" | "page";
}) {
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${mode === "floating" ? "px-4" : "px-6 py-4"}`}
    >
      <LyricsContent
        key={playback.track.id}
        trackId={playback.track.id}
        playback={playback}
        publicToken={publicToken}
        mode={mode}
      />
    </div>
  );
}
