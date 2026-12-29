import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  COPY_LINK_SUCCESS,
  OWN_APP_ACTIONS,
  PERMISSION_EMPTY,
  PERMISSION_OFF,
  PERMISSION_ON,
  PERMISSION_RESET,
  VISIBILITY_LABELS,
  clapLabel,
  deletePrompt,
  deleteSuccess,
  permissionsTitle,
} from "../../manage-apps/expectations.ts";
import {
  SIGNUP_ACTION,
  SIGNUP_BUTTON,
  SIGNUP_NOTICE,
  SIGNUP_PASSWORD_ERROR,
  SIGNUP_TAKEN_ERROR,
  SIGNUP_TITLE,
  SIGNUP_USERNAME_ERROR,
} from "../../manage-account/expectations.ts";

// d~start(+account_desktop_test, :main.account_session, :splash.account_control, :splash.publish_sheet,
// d~      :manage-apps.own_published_apps, :manage-apps.published_permissions,
// d~      :manage-account.account_access)
test("tray: signing in remembers the account and rejects a wrong password", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-account-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/account-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("ACCOUNT_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("ACCOUNT_RESULT=".length)) as {
      error?: string;
      startsSignedOut?: string;
      signedOutPublishTitle?: string;
      sheetTitle?: string;
      createAccountAction?: string;
      signupTitle?: string;
      signupNotice?: string;
      signupButtons?: string[];
      signupPasswordType?: string;
      signupAutocompletes?: string[];
      signupCancelCloses?: boolean;
      signupCancelSignedOut?: string;
      signupCancelSaved?: boolean;
      signupUsernameError?: string;
      signupPasswordError?: string;
      signupTakenError?: string;
      signupRejectedSignedOut?: string;
      signupRejectedNoFile?: boolean;
      signupName?: string;
      signupSheetClosed?: boolean;
      signupSavedFile?: boolean;
      signupSavedPassword?: boolean;
      signupRemoteName?: string;
      signupSignedOut?: string;
      signupSignedOutFileGone?: boolean;
      wrongError?: string;
      stillSignedOut?: string;
      headerAfter?: string;
      sheetClosed?: boolean;
      savedFile?: boolean;
      afterRestart?: string | null;
      accountSheet?: string;
      headerAfterSignOut?: string;
      fileGone?: boolean;
      afterSignOutRestart?: string | null;
      firstPublishTitle?: string;
      visibilityOptions?: string[];
      visibilityDefault?: string;
      firstPublishText?: string;
      remoteVisibility?: string[];
      updateText?: string;
      updateHasChoice?: boolean;
      expiredHeaderBefore?: string;
      expiredReason?: string;
      expiredHeaderAfter?: string;
      signedOutPublishedNote?: string;
      signedOutPublishedCards?: number;
      publishedTitle?: string;
      publishedVisibility?: string;
      publishedClapsBefore?: string;
      publishedActions?: string[];
      publishedOpened?: string;
      publishedCopied?: string;
      publishedCopyToast?: string;
      publishedClaps?: string;
      deletePrompt?: string;
      deleteCancelledCards?: number;
      deleteToast?: string;
      deletedRemotely?: boolean;
      deleteFailedToast?: string;
      deleteFailedKeepsCard?: boolean;
      expiredPublishedNote?: string;
      forgedPublishedList?: string;
      forgedPublishedDelete?: string;
      forgedPublishedOpen?: string;
      forgedOpenedNothing?: boolean;
      invalidOpenUrl?: string;
      invalidDeleteId?: string;
      publishedStillThere?: boolean;
      permissionsSheetTitle?: string;
      permissionsDescription?: string;
      permissionsRows?: number;
      permissionsRowText?: string;
      permissionActionsBefore?: string[];
      permissionActionsAfter?: string[];
      permissionActionsReset?: string[];
      permissionGrantedRemote?: boolean;
      permissionResetRemote?: boolean;
      forgedPublishedPermissions?: string;
      forgedSetPublishedPermission?: string;
      forgedSignUp?: string;
      forgedSignUpCreatedNothing?: boolean;
      forgedSignUpKeptAccount?: string;
      invalidPermissionId?: string;
      invalidPermissionCapability?: string;
      invalidPermissionAction?: string;
      permissionStillOff?: boolean;
      permissionsEmpty?: string;
    };
    assert.equal(result.error, undefined);
    assert.equal(result.startsSignedOut, "Sign in");
    assert.equal(result.signedOutPublishTitle, "Sign in");
    assert.equal(result.sheetTitle, "Sign in");
    assert.equal(result.createAccountAction, SIGNUP_ACTION);
    assert.equal(result.signupTitle, SIGNUP_TITLE);
    assert.equal(result.signupNotice, SIGNUP_NOTICE);
    assert.deepEqual(result.signupButtons, ["Cancel", SIGNUP_BUTTON]);
    assert.equal(result.signupPasswordType, "password");
    assert.deepEqual(result.signupAutocompletes, ["username", "new-password"]);
    assert.equal(result.signupCancelCloses, true);
    assert.equal(result.signupCancelSignedOut, "Sign in");
    assert.equal(result.signupCancelSaved, false);
    assert.equal(result.signupUsernameError, SIGNUP_USERNAME_ERROR);
    assert.equal(result.signupPasswordError, SIGNUP_PASSWORD_ERROR);
    assert.equal(result.signupTakenError, SIGNUP_TAKEN_ERROR);
    assert.equal(result.signupRejectedSignedOut, "Sign in");
    assert.equal(result.signupRejectedNoFile, true);
    assert.equal(result.signupName, "carol");
    assert.equal(result.signupSheetClosed, true);
    assert.equal(result.signupSavedFile, true);
    assert.equal(result.signupSavedPassword, false);
    assert.equal(result.signupRemoteName, "carol");
    assert.equal(result.signupSignedOut, "Sign in");
    assert.equal(result.signupSignedOutFileGone, true);
    assert.equal(result.wrongError, "Could not sign in. Check your username and password.");
    assert.equal(result.stillSignedOut, "Sign in");
    assert.equal(result.headerAfter, "alice");
    assert.equal(result.sheetClosed, true);
    assert.equal(result.savedFile, true);
    assert.equal(result.afterRestart, "alice");
    assert.equal(result.accountSheet, "Account");
    assert.equal(result.headerAfterSignOut, "Sign in");
    assert.equal(result.fileGone, true);
    assert.equal(result.afterSignOutRestart, null);
    assert.equal(result.firstPublishTitle, "Publish · Alpha");
    assert.deepEqual(result.visibilityOptions, ["public", "link", "private"]);
    assert.equal(result.visibilityDefault, "public");
    assert.match(String(result.firstPublishText), /as alice/);
    assert.match(String(result.firstPublishText), /Do not publish spam, malware, or apps that collect data about visitors/);
    assert.deepEqual(result.remoteVisibility, ["link"]);
    assert.match(String(result.updateText), /Private link/);
    assert.match(String(result.updateText), /[Rr]eplaces the live version/);
    assert.equal(result.updateHasChoice, false);
    assert.equal(result.expiredHeaderBefore, "alice");
    assert.equal(result.expiredReason, "Your sign-in expired. Sign in again to continue.");
    assert.equal(result.expiredHeaderAfter, "Sign in");
    assert.equal(result.signedOutPublishedNote, "Sign in to see your published apps.");
    assert.equal(result.signedOutPublishedCards, 0);
    assert.equal(result.publishedTitle, "Alpha");
    assert.equal(result.publishedVisibility, VISIBILITY_LABELS.link);
    assert.equal(result.publishedClapsBefore, clapLabel(0));
    for (const action of OWN_APP_ACTIONS) assert.ok(result.publishedActions?.includes(action), action);
    assert.match(String(result.publishedOpened), /\/alice\/alpha$/);
    assert.match(String(result.publishedCopied), /\/alice\/alpha$/);
    assert.equal(result.publishedCopyToast, COPY_LINK_SUCCESS);
    assert.equal(result.publishedClaps, clapLabel(1));
    assert.equal(result.deletePrompt, deletePrompt("Alpha"));
    assert.equal(result.deleteCancelledCards, 1);
    assert.equal(result.deleteToast, deleteSuccess("Alpha"));
    assert.equal(result.deletedRemotely, true);
    assert.match(String(result.deleteFailedToast), /^Could not delete Doomed: /);
    assert.equal(result.deleteFailedKeepsCard, true);
    assert.equal(result.expiredPublishedNote, "Sign in to see your published apps.");
    assert.equal(result.forgedPublishedList, "rejected");
    assert.equal(result.forgedPublishedDelete, "rejected");
    assert.equal(result.forgedPublishedOpen, "rejected");
    assert.equal(result.forgedOpenedNothing, true);
    assert.equal(result.invalidOpenUrl, "The app's address is invalid.");
    assert.equal(result.invalidDeleteId, "Unknown application.");
    assert.equal(result.publishedStillThere, true);
    assert.equal(result.permissionsSheetTitle, permissionsTitle("Alpha"));
    assert.equal(result.permissionsDescription, "Grows food.");
    assert.equal(result.permissionsRows, 1);
    assert.match(String(result.permissionsRowText), /Microphone/);
    assert.deepEqual(result.permissionActionsBefore, [PERMISSION_RESET, PERMISSION_OFF]);
    assert.equal(result.permissionGrantedRemote, true);
    assert.deepEqual(result.permissionActionsAfter, [PERMISSION_RESET, PERMISSION_ON]);
    assert.equal(result.permissionResetRemote, true);
    assert.deepEqual(result.permissionActionsReset, [PERMISSION_RESET, PERMISSION_OFF]);
    assert.equal(result.forgedPublishedPermissions, "rejected");
    assert.equal(result.forgedSetPublishedPermission, "rejected");
    assert.equal(result.forgedSignUp, "rejected");
    assert.equal(result.forgedSignUpCreatedNothing, true);
    assert.equal(result.forgedSignUpKeptAccount, "alice");
    assert.equal(result.invalidPermissionId, "Unknown application.");
    assert.equal(result.invalidPermissionCapability, "Unknown capability.");
    assert.equal(result.invalidPermissionAction, "Unknown permission action.");
    assert.equal(result.permissionStillOff, true);
    assert.equal(result.permissionsEmpty, PERMISSION_EMPTY);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+account_desktop_test)
