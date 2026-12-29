import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  COPY_APP_LINK_ACTION,
  COPY_LINK_SUCCESS,
  DOWNLOAD_EGG_ACTION,
  DOWNLOAD_HOMESTEAD_ACTIONS,
  EDIT_APP_ACTION,
  EDIT_APP_STEPS,
  EDIT_APP_TITLE,
  OPEN_IN_HOMESTEAD_ACTION,
  OWN_APP_ACTIONS,
  PERMISSION_OFF,
  PERMISSION_ON,
  PERMISSION_RESET,
  VISIBILITY_LABELS,
  clapLabel,
  deletePrompt,
  permissionsTitle,
} from "../../manage-apps/expectations.ts";
import {
  SIGNUP_BUTTON,
  SIGNUP_NOTICE,
  SIGNUP_PASSWORD_ERROR,
  SIGNUP_TAKEN_ERROR,
  SIGNUP_TITLE,
  SIGNUP_USERNAME_ERROR,
} from "../../manage-account/expectations.ts";

// d~start(+server_browser_test, :server.homepage_state, :server.homepage_capabilities,
// d~      :server.homepage, :server.delete, :server.visibility, :server.make, :server.makers,
// d~      :manage-apps.own_published_apps, :manage-apps.published_permissions,
// d~      :manage-apps.edit_app, :manage-apps.app_bar_cta, :server.app_egg, :manage-account.account_access)
test("server: a published app saves on the homepage and resolves permissions", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/server-browser-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("SERVER_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("SERVER_RESULT=".length)) as {
      error?: string;
      published?: boolean;
      homeState?: unknown;
      homeSaved?: { count?: number };
      homeConfirm?: string;
      homeTitle?: string;
      homeSdk?: boolean;
      permissionsButton?: boolean;
      permissionTitle?: string;
      permissionDescription?: string;
      permissionRows?: number;
      permissionRowText?: string;
      permissionActionsBefore?: string[];
      permissionActionsAfter?: string[];
      permissionActionsReset?: string[];
      permissionGranted?: boolean;
      appPermissionSheet?: boolean;
      permissionInMenu?: boolean;
      noProgressPromptInitially?: boolean;
      publishedAppUrl?: string;
      editActionText?: string;
      editCopyAction?: string;
      editOpenAction?: string;
      editDownloadAction?: string;
      editPlatformActions?: string[];
      editSteps?: string[];
      editInstallHelp?: string[];
      editFitsNarrow?: boolean;
      editCTA?: { height: number; fill: string; gradient: string };
      remixCTA?: { height: number; fill: string; gradient: string };
      editHref?: string;
      editTitle?: string;
      editUrl?: string;
      editOpenHref?: string;
      editDownloadHref?: string;
      editCopied?: string;
      editCopyLabel?: string;
      editDialogClosed?: boolean;
      anonymousExplanation?: boolean;
      anonymousConnectLoaded?: boolean;
      frontEmpty?: string;
      frontFailed?: string;
      publishModes?: string[];
      privateHidden?: boolean;
      deleteCancelled?: boolean;
      deleteMessage?: string;
      deleteList?: string;
      deleteFromExplore?: boolean;
      frontApps?: string;
      frontAppHref?: string | null;
      frontReleases?: string;
      frontHeading?: string;
      frontOrder?: boolean;
      frontWholeCard?: string;
      frontViewport?: boolean;
      phoneWidth?: number;
      phoneOverflow?: boolean;
      phoneOrder?: boolean;
      homesteadReleases?: string;
      signinPath?: string;
      signinHeaderName?: string;
      signinUnsafePath?: string;
      preflightWording?: boolean;
      frontByHref?: string;
      frontInviteHref?: string;
      phoneNoteVisible?: boolean;
      privatePublishHeading?: string;
      publicPublishHeading?: string;
      publicPublishPlayHref?: string;
      publicPublishHasCopy?: boolean;
      clapCountAfterClick?: string;
      clapCountAfterRemove?: string;
      keepProgressLink?: string;
      tabProgressAfterSignin?: string;
      tabProgressSaved?: Record<string, unknown>;
      tabProgressCopyRemoved?: boolean;
      accountWinsCount?: string;
      accountWinsSaved?: Record<string, unknown>;
      hideButtonForCurator?: boolean;
      hideButtonForVisitor?: boolean;
      curatorAfterHidePath?: string;
      curatorHiddenFromArcade?: boolean;
      ownerSeesHiddenNotice?: boolean;
      visitorHiddenPageText?: string;
      signupTitle?: string;
      signupNotice?: string;
      signupButton?: string;
      signupUsernameError?: string;
      signupTakenError?: string;
      signupError?: string;
      signupStillSignedOut?: boolean;
      signupName?: string;
      signupMessage?: string;
      formPublishedApps?: string;
      ownActions?: string[];
      ownOpenHref?: string;
      ownVisibility?: string;
      ownClapsBefore?: string;
      ownCopy?: { copied?: string; message?: string };
      ownClaps?: string;
      deletePrompt?: string;
      loginName?: string;
      legacyLoginName?: string;
      legacyApp?: string;
      siteErrors?: string[];
    };
    assert.equal(result.error, undefined);
    assert.equal(result.published, true);
    assert.equal(result.homeState, null);
    assert.deepEqual(result.homeSaved, { count: 7 });
    assert.equal(result.homeConfirm, "ok");
    assert.equal(result.homeTitle, "probe app");
    assert.equal(result.homeSdk, true);
    assert.equal(result.permissionsButton, true);
    assert.equal(result.permissionTitle, permissionsTitle("Probe"));
    assert.equal(result.permissionDescription, "Grows food.");
    assert.equal(result.permissionRows, 1);
    assert.match(result.permissionRowText ?? "", /Microphone/);
    assert.deepEqual(result.permissionActionsBefore, [PERMISSION_RESET, PERMISSION_OFF]);
    assert.equal(result.permissionGranted, true);
    assert.deepEqual(result.permissionActionsAfter, [PERMISSION_RESET, PERMISSION_ON]);
    assert.deepEqual(result.permissionActionsReset, [PERMISSION_RESET, PERMISSION_OFF]);
    assert.equal(result.appPermissionSheet, true);
    assert.equal(result.permissionInMenu, true);
    assert.equal(result.noProgressPromptInitially, true);
    assert.equal(result.editActionText, EDIT_APP_ACTION);
    assert.equal(result.editCopyAction, COPY_APP_LINK_ACTION);
    assert.equal(result.editOpenAction, OPEN_IN_HOMESTEAD_ACTION);
    assert.equal(result.editDownloadAction, DOWNLOAD_EGG_ACTION);
    assert.deepEqual(result.editPlatformActions, Object.values(DOWNLOAD_HOMESTEAD_ACTIONS));
    assert.deepEqual(result.editSteps, EDIT_APP_STEPS);
    assert.deepEqual(result.editInstallHelp, ["Windows", "macOS (Apple Silicon)", "Linux"]);
    assert.equal(result.editFitsNarrow, true);
    assert.ok((result.editCTA?.height ?? 0) >= 44, "owner edit button stays large at 390px");
    assert.equal(result.editCTA?.fill, "rgb(29, 78, 155)");
    assert.equal(result.editCTA?.gradient, "none");
    assert.ok((result.remixCTA?.height ?? 0) >= 44, "remix button is large");
    assert.match(result.remixCTA?.gradient ?? "", /linear-gradient.*rgb\(96, 53, 188\).*rgb\(156, 40, 111\)/);
    const eggUrl = `${result.publishedAppUrl}/egg`;
    assert.equal(result.editUrl, eggUrl);
    assert.equal(result.editHref, "");
    assert.equal(result.editTitle, EDIT_APP_TITLE);
    assert.equal(result.editOpenHref, `homestead://import?url=${encodeURIComponent(eggUrl)}`);
    assert.equal(result.editDownloadHref, eggUrl);
    assert.equal(result.editCopied, eggUrl);
    assert.equal(result.editCopyLabel, "Copied!");
    assert.equal(result.editDialogClosed, true);
    assert.ok(result.siteErrors?.every((error) => !error.includes("Uncaught")));
    assert.equal(result.anonymousExplanation, true);
    assert.equal(result.anonymousConnectLoaded, true);
    assert.deepEqual(result.siteErrors, []);
    assert.match(result.frontEmpty ?? "", /No apps published yet\./);
    assert.match(result.frontEmpty ?? "", /Put your app here/);
    assert.match(result.frontFailed ?? "", /Could not load the apps/);
    assert.match(result.frontApps ?? "", /Probe/);
    assert.match(result.frontAppHref ?? "", /\/(alice|bob)\/[a-z0-9-]+$/);
    assert.equal(result.frontReleases, "");
    assert.equal(result.frontHeading, "Play something");
    assert.equal(result.frontOrder, true);
    assert.match(result.frontWholeCard ?? "", /Play/);
    assert.equal(result.frontViewport, true);
    assert.ok((result.phoneWidth ?? 999) <= 400);
    assert.equal(result.phoneOverflow, false);
    assert.equal(result.phoneOrder, true);
    assert.doesNotMatch(result.homesteadReleases ?? "", /^Loading|^$/);
    assert.equal(result.signinPath, "/");
    assert.equal(result.signinHeaderName, "bob");
    assert.equal(result.signinUnsafePath, "/");
    assert.equal(result.preflightWording, true);
    assert.match(result.frontByHref ?? "", /^\/by\//);
    assert.equal(result.frontInviteHref, "/make");
    assert.equal(result.phoneNoteVisible, true);
    assert.equal(result.privatePublishHeading, "Your app is private. Only you can open it.");
    assert.equal(result.publicPublishHeading, "Your app is in the arcade!");
    assert.match(result.publicPublishPlayHref ?? "", /\/bob\/arcade-thing$/);
    assert.equal(result.publicPublishHasCopy, true);
    assert.equal(result.clapCountAfterClick, "1");
    assert.equal(result.clapCountAfterRemove, "false");
    assert.equal(result.keepProgressLink, "Sign in to keep your progress");
    assert.equal(result.tabProgressAfterSignin, "1");
    assert.deepEqual(result.tabProgressSaved, { count: 1 });
    assert.equal(result.tabProgressCopyRemoved, true);
    assert.equal(result.accountWinsCount, "5");
    assert.deepEqual(result.accountWinsSaved, { count: 5 });
    assert.equal(result.hideButtonForCurator, true);
    assert.equal(result.hideButtonForVisitor, false);
    assert.equal(result.curatorAfterHidePath, "/");
    assert.equal(result.curatorHiddenFromArcade, true);
    assert.equal(result.ownerSeesHiddenNotice, true);
    assert.match(result.visitorHiddenPageText ?? "", /Back to the arcade/);
    assert.equal(result.signupTitle, SIGNUP_TITLE);
    assert.equal(result.signupNotice, SIGNUP_NOTICE);
    assert.equal(result.signupButton, SIGNUP_BUTTON);
    assert.equal(result.signupUsernameError, SIGNUP_USERNAME_ERROR);
    assert.equal(result.signupTakenError, SIGNUP_TAKEN_ERROR);
    assert.equal(result.signupError, SIGNUP_PASSWORD_ERROR);
    assert.equal(result.signupStillSignedOut, true);
    assert.equal(result.signupName, "bob");
    assert.match(result.formPublishedApps ?? "", /Probe/);
    for (const action of OWN_APP_ACTIONS) assert.ok(result.ownActions?.includes(action), action);
    assert.match(result.ownOpenHref ?? "", /\/bob\/probe$/);
    assert.equal(result.ownVisibility, VISIBILITY_LABELS.private);
    assert.equal(result.ownClapsBefore, clapLabel(0));
    assert.match(result.ownCopy?.copied ?? "", /\/bob\/probe$/);
    assert.equal(result.ownCopy?.message, COPY_LINK_SUCCESS);
    assert.equal(result.ownClaps, clapLabel(1));
    assert.equal(result.deletePrompt, deletePrompt("Probe"));
    assert.deepEqual(result.publishModes, ["public", "link", "private"]);
    assert.equal(result.privateHidden, true);
    assert.equal(result.deleteCancelled, true);
    assert.match(result.deleteMessage ?? "", /Deleted Probe/);
    assert.doesNotMatch(result.deleteList ?? "", /Probe/);
    assert.equal(result.deleteFromExplore, false);
    assert.equal(result.loginName, "bob");
    assert.equal(result.legacyLoginName, "legacy");
    assert.equal(result.legacyApp, "5:approved");
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+server_browser_test)
