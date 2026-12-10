import test from "node:test";
import assert from "node:assert/strict";
import { captureStreams } from "./capture_streams.ts";
// d~start(+capture_streams_test, :sandbox.capture_source)

test("no source yields no stream", () => {
  assert.equal(captureStreams(undefined, false), null);
  assert.equal(captureStreams(undefined, true), null);
});

test("a video-only request sends the screen", () => {
  assert.deepEqual(captureStreams("screen:1", false), { video: "screen:1" });
});

test("an audio request adds loopback system audio", () => {
  assert.deepEqual(captureStreams("screen:1", true), { video: "screen:1", audio: "loopback" });
});
// d~end(+capture_streams_test)
