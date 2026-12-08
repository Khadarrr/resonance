"use client";

import Script from "next/script";
import { Headphones, LoaderCircle, Volume2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

type SoundCloudWidgetEvents = {
  READY: string;
  PLAY: string;
  PAUSE: string;
  FINISH: string;
  ERROR: string;
  PLAY_PROGRESS: string;
};

type SoundCloudProgress = {
  currentPosition: number;
};

type SoundCloudWidgetListener = (progress?: SoundCloudProgress) => void;

type SoundCloudWidget = {
  bind: (eventName: string, listener: SoundCloudWidgetListener) => void;
  unbind: (eventName: string) => void;
  load: (url: string, options: SoundCloudWidgetLoadOptions) => void;
  setVolume: (volume: number) => void;
};

type SoundCloudWidgetLoadOptions = {
  color: string;
  auto_play: boolean;
  hide_related: boolean;
  show_comments: boolean;
  show_reposts: boolean;
  show_teaser: boolean;
  show_user: boolean;
  single_active: boolean;
  callback: () => void;
};

type SoundCloudWidgetFactory = {
  (iframe: HTMLIFrameElement): SoundCloudWidget;
  Events: SoundCloudWidgetEvents;
};

const WIDGET_OPTIONS = {
  color: "#c7a477",
  auto_play: false,
  hide_related: true,
  show_comments: false,
  show_reposts: false,
  show_teaser: true,
  show_user: true,
  single_active: true,
};

declare global {
  interface Window {
    SC?: { Widget: SoundCloudWidgetFactory };
  }
}

type SoundCloudPlayerProps = {
  onPlayingChange: (playing: boolean) => void;
  onPlayerReady: (ready: boolean) => void;
  onPositionChange: (positionSeconds: number) => void;
};

const DEFAULT_TRACK_URL =
  "https://soundcloud.com/dontoliver/vogue-feat-tame-impala-fka?in=dontoliver/sets/nitrous-928236448";

function normalizeSoundCloudUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:" ||
    !["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"].includes(host) ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname.split("/").filter(Boolean).length < 2
  ) {
    return null;
  }

  url.hostname = "soundcloud.com";
  url.hash = "";
  return url.toString();
}

function buildPlayerUrl(trackUrl: string) {
  const params = new URLSearchParams({
    url: trackUrl,
    color: WIDGET_OPTIONS.color,
    auto_play: String(WIDGET_OPTIONS.auto_play),
    hide_related: String(WIDGET_OPTIONS.hide_related),
    show_comments: String(WIDGET_OPTIONS.show_comments),
    show_reposts: String(WIDGET_OPTIONS.show_reposts),
    show_teaser: String(WIDGET_OPTIONS.show_teaser),
    show_user: String(WIDGET_OPTIONS.show_user),
    single_active: String(WIDGET_OPTIONS.single_active),
  });
  return `https://w.soundcloud.com/player/?${params.toString()}`;
}

export default function SoundCloudPlayer({
  onPlayingChange,
  onPlayerReady,
  onPositionChange,
}: SoundCloudPlayerProps) {
  const [inputUrl, setInputUrl] = useState(DEFAULT_TRACK_URL);
  const [trackUrl, setTrackUrl] = useState(DEFAULT_TRACK_URL);
  const [playerUrl, setPlayerUrl] = useState(() => buildPlayerUrl(DEFAULT_TRACK_URL));
  const [apiReady, setApiReady] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [volume, setVolume] = useState(72);
  const [status, setStatus] = useState("Loading the default SoundCloud track...");
  const [statusTone, setStatusTone] = useState<"info" | "error">("info");
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const widgetRef = useRef<SoundCloudWidget | null>(null);

  const handleApiReady = useCallback(() => {
    if (window.SC) {
      setApiReady(true);
      setStatus("Connecting to the SoundCloud player...");
      setStatusTone("info");
    } else {
      setLoading(false);
      setStatus("SoundCloud's player API did not initialize.");
      setStatusTone("error");
    }
  }, []);

  const handleApiError = useCallback(() => {
    setApiReady(false);
    setPlayerReady(false);
    setLoading(false);
    setStatus("SoundCloud could not connect. Check your connection and try again.");
    setStatusTone("error");
  }, []);

  const handleWidgetReady = useCallback(() => {
    setPlayerReady(true);
    setLoading(false);
    setStatus("Ready to play alongside your loop.");
    setStatusTone("info");
  }, []);

  const handleWidgetPlay = useCallback(() => {
    onPlayingChange(true);
    setStatus("Playing alongside your loop.");
    setStatusTone("info");
  }, [onPlayingChange]);

  const handleWidgetPause = useCallback(() => {
    onPlayingChange(false);
    setStatus("Stream paused.");
  }, [onPlayingChange]);

  const handleWidgetFinish = useCallback(() => {
    onPlayingChange(false);
    onPositionChange(0);
    setStatus("Track finished.");
  }, [onPlayingChange, onPositionChange]);

  const handleWidgetError = useCallback(() => {
    setPlayerReady(false);
    setLoading(false);
    onPlayingChange(false);
    onPositionChange(0);
    setStatus("This SoundCloud track may be private, unavailable, or blocked.");
    setStatusTone("error");
  }, [onPlayingChange, onPositionChange]);

  const handleWidgetProgress = useCallback(
    (progress?: SoundCloudProgress) => {
      if (typeof progress?.currentPosition === "number" && Number.isFinite(progress.currentPosition)) {
        onPositionChange(progress.currentPosition / 1000);
      }
    },
    [onPositionChange],
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedUrl = normalizeSoundCloudUrl(inputUrl);
    if (!normalizedUrl) {
      setStatus("Enter a track or playlist link from soundcloud.com.");
      setStatusTone("error");
      return;
    }

    onPlayerReady(false);
    onPlayingChange(false);
    onPositionChange(0);
    setPlayerReady(false);
    setLoading(true);
    setStatus("Loading the SoundCloud player...");
    setStatusTone("info");
    setTrackUrl(normalizedUrl);
    if (widgetRef.current) {
      widgetRef.current.load(normalizedUrl, {
        ...WIDGET_OPTIONS,
        callback: handleWidgetReady,
      });
    } else {
      setPlayerUrl(buildPlayerUrl(normalizedUrl));
    }
  };

  useLayoutEffect(() => {
    if (!playerUrl || !trackUrl || !apiReady || widgetRef.current) return;

    const iframe = iframeRef.current;
    const api = window.SC;
    if (!iframe || !api) {
      setStatus("SoundCloud's player could not initialize.");
      setStatusTone("error");
      setLoading(false);
      return;
    }

    const widget = api.Widget(iframe);
    const { READY, PLAY, PAUSE, FINISH, ERROR, PLAY_PROGRESS } = api.Widget.Events;

    widgetRef.current = widget;
    widget.bind(READY, handleWidgetReady);
    widget.bind(PLAY, handleWidgetPlay);
    widget.bind(PAUSE, handleWidgetPause);
    widget.bind(FINISH, handleWidgetFinish);
    widget.bind(ERROR, handleWidgetError);
    widget.bind(PLAY_PROGRESS, handleWidgetProgress);
    widget.load(trackUrl, {
      ...WIDGET_OPTIONS,
      callback: handleWidgetReady,
    });

    return () => {
      if (iframe.isConnected) {
        widget.unbind(READY);
        widget.unbind(PLAY);
        widget.unbind(PAUSE);
        widget.unbind(FINISH);
        widget.unbind(ERROR);
        widget.unbind(PLAY_PROGRESS);
      }
      if (widgetRef.current === widget) widgetRef.current = null;
    };
  }, [
    apiReady,
    handleWidgetError,
    handleWidgetFinish,
    handleWidgetPause,
    handleWidgetPlay,
    handleWidgetProgress,
    handleWidgetReady,
    playerUrl,
    trackUrl,
  ]);

  useEffect(() => {
    if (playerReady) widgetRef.current?.setVolume(volume);
  }, [playerReady, volume]);

  useEffect(() => {
    onPlayerReady(playerReady);
    return () => onPlayerReady(false);
  }, [onPlayerReady, playerReady]);

  return (
    <section className="soundcloud-section" aria-labelledby="soundcloud-title">
      {playerUrl && (
        <Script
          id="soundcloud-widget-api"
          src="https://w.soundcloud.com/player/api.js"
          strategy="lazyOnload"
          onReady={handleApiReady}
          onError={handleApiError}
        />
      )}
      <div className="soundcloud-heading">
        <div className="soundcloud-title">
          <Headphones size={14} />
          <h3 id="soundcloud-title">SoundCloud</h3>
        </div>
      </div>
      <p className="soundcloud-description">
        Load a public track or playlist. It plays alongside your loop with its own volume.
      </p>
      <form className="soundcloud-form" onSubmit={handleSubmit}>
        <label className="soundcloud-input-label" htmlFor="soundcloud-url">Track or playlist URL</label>
        <div className="soundcloud-input-row">
          <input
            id="soundcloud-url"
            className="soundcloud-url"
            type="text"
            inputMode="url"
            autoComplete="url"
            value={inputUrl}
            onChange={(event) => setInputUrl(event.target.value)}
            placeholder="soundcloud.com/artist/track"
            aria-describedby="soundcloud-help"
          />
          <button type="submit" className="soundcloud-load" disabled={loading}>
            <Headphones size={13} />
            <span>{loading ? "Loading" : "Load"}</span>
          </button>
        </div>
        <span id="soundcloud-help" className="soundcloud-help">
          The room follows playback position; the embedded player does not expose waveform levels.
        </span>
      </form>
      <div className="soundcloud-status" data-tone={statusTone} role="status" aria-live="polite">
        {statusTone === "info" && loading ? <LoaderCircle size={12} className="soundcloud-spinner" /> : <span className="soundcloud-status-dot" />}
        <span>{status}</span>
      </div>
      {playerUrl && (
        <>
          <iframe
            ref={iframeRef}
            className="soundcloud-frame"
            src={playerUrl}
            title="SoundCloud track player"
            allow="autoplay; encrypted-media"
            loading="lazy"
          />
          <label className="soundcloud-volume">
            <span><Volume2 size={12} /> STREAM VOLUME</span>
            <input
              type="range"
              min="0"
              max="100"
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              aria-label="SoundCloud stream volume"
            />
            <b>{volume}</b>
          </label>
        </>
      )}
    </section>
  );
}
