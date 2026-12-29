import test from "node:test";
import assert from "node:assert/strict";
import { importUrlFromLink } from "./deep_link.ts";

// d~start(+app_import_link_parser_test, :main.app_links, :manage-apps.edit_app)
test("a homestead import link yields only its http app egg URL", () => {
  const egg = "https://geekandrobot.com/alice/garden/egg";
  assert.equal(importUrlFromLink(`homestead://import?url=${encodeURIComponent(egg)}`), egg);
  assert.equal(importUrlFromLink("homestead://import?url=http%3A%2F%2F127.0.0.1%3A8795%2Falice%2Fgarden%2Fegg"), "http://127.0.0.1:8795/alice/garden/egg");
  assert.equal(importUrlFromLink("homestead://import?url=file%3A%2F%2F%2Fetc%2Fpasswd"), undefined);
  assert.equal(importUrlFromLink("homestead://other?url=https%3A%2F%2Fgeekandrobot.com%2Fa%2Fgarden%2Fegg"), undefined);
  assert.equal(importUrlFromLink("https://geekandrobot.com/alice/garden/egg"), undefined);
  assert.equal(importUrlFromLink("homestead://import"), undefined);
  assert.equal(importUrlFromLink(42), undefined);
});
// d~end(+app_import_link_parser_test)
