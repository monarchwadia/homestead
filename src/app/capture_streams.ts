// d~start(+capture_streams, :sandbox.capture_source)
export function captureStreams<T>(
  source: T | undefined,
  audioRequested: boolean,
  systemAudioGranted: boolean,
): { video: T; audio?: "loopback" } | null {
  if (!source) return null;
  return audioRequested && systemAudioGranted ? { video: source, audio: "loopback" } : { video: source };
}
// d~end(+capture_streams)
