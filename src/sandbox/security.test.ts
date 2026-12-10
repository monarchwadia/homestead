import test from "node:test";
import assert from "node:assert/strict";
import { allowPermission } from "./security.ts";
// d~start(+media_permission_test, :sandbox.media_permission)

const granted = (set: string[]) => (capability: string) => set.includes(capability);

test("display capture needs capture.screen", () => {
  assert.equal(allowPermission(granted([]), "display-capture", []), false);
  assert.equal(allowPermission(granted(["capture.screen"]), "display-capture", []), true);
});

test("the microphone needs capture.mic", () => {
  assert.equal(allowPermission(granted([]), "media", ["audio"]), false);
  assert.equal(allowPermission(granted(["capture.mic"]), "media", ["audio"]), true);
});

test("a microphone grant does not open the camera", () => {
  assert.equal(allowPermission(granted(["capture.mic"]), "media", ["video"]), false);
  assert.equal(allowPermission(granted(["capture.mic"]), "media", ["audio", "video"]), false);
});

test("every other permission is denied", () => {
  assert.equal(allowPermission(granted(["capture.screen", "capture.mic"]), "geolocation", []), false);
  assert.equal(allowPermission(granted(["capture.screen", "capture.mic"]), "notifications", []), false);
});
// d~end(+media_permission_test)
