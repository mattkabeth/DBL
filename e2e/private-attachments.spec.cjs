const { test, expect } = require("@playwright/test");
const { createClient } = require("@supabase/supabase-js");
const { randomUUID } = require("node:crypto");

const BUCKET = "submission-files";
const collaborationId = process.env.E2E_COLLABORATION_ID;
const deliverableId = process.env.E2E_DELIVERABLE_ID;
const baseUrl = process.env.E2E_BASE_URL || "http://127.0.0.1:4173/DBL/";

const credentials = {
  talent: {
    email: process.env.E2E_TALENT_EMAIL,
    password: process.env.E2E_TALENT_PASSWORD,
  },
  reviewer: {
    email: process.env.E2E_REVIEWER_EMAIL,
    password: process.env.E2E_REVIEWER_PASSWORD,
  },
  outsider: {
    email: process.env.E2E_OUTSIDER_EMAIL,
    password: process.env.E2E_OUTSIDER_PASSWORD,
  },
};

function requiredEnvironment() {
  const required = [
    ["SUPABASE_URL", process.env.SUPABASE_URL],
    ["SUPABASE_ANON_KEY", process.env.SUPABASE_ANON_KEY],
    ["E2E_COLLABORATION_ID", collaborationId],
    ["E2E_DELIVERABLE_ID", deliverableId],
    ["E2E_TALENT_EMAIL", credentials.talent.email],
    ["E2E_TALENT_PASSWORD", credentials.talent.password],
    ["E2E_REVIEWER_EMAIL", credentials.reviewer.email],
    ["E2E_REVIEWER_PASSWORD", credentials.reviewer.password],
    ["E2E_OUTSIDER_EMAIL", credentials.outsider.email],
    ["E2E_OUTSIDER_PASSWORD", credentials.outsider.password],
  ];
  const missing = required.filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) {
    throw new Error(
      "Missing GitHub Actions configuration: " + missing.join(", ") +
      ". See docs/E2E_TESTING.md. Do not paste passwords or API keys into chat."
    );
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  for (const [name, value] of [["E2E_COLLABORATION_ID", collaborationId], ["E2E_DELIVERABLE_ID", deliverableId]]) {
    if (!uuid.test(value)) throw new Error(name + " must be a UUID.");
  }
}

function makeClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function signInApi(account) {
  const client = makeClient();
  const { data, error } = await client.auth.signInWithPassword(account);
  if (error) throw new Error("Supabase sign-in failed for an E2E test account: " + error.message);
  if (!data?.user?.id) throw new Error("Supabase did not return a signed-in E2E user.");
  return { client, user: data.user };
}

async function signInThroughApp(page, account, roleLabel) {
  const url = new URL(baseUrl);
  url.hash = "collaboration/" + collaborationId;
  await page.goto(url.toString());

  const authForm = page.locator("#authForm");
  await expect(authForm, roleLabel + " account should reach the DBBLE sign-in form").toBeVisible({
    timeout: 30_000,
  });
  await page.locator("#authModeToggle").click();
  await page.locator("#accountEmail").fill(account.email);
  await page.locator("#accountPassword").fill(account.password);
  await page.locator("#authSubmitBtn").click();

  const title = page.locator("[data-collaboration-title]");
  await expect(title, roleLabel + " account should load the collaboration after sign-in")
    .not.toHaveText(/Loading collaboration|Collaboration unavailable/, { timeout: 45_000 });
  await expect(page.locator("[data-collaboration-deliverables]")).toBeVisible();
  const currentHash = await page.evaluate(() => location.hash);
  expect(currentHash).toBe("#collaboration/" + collaborationId);
}

test("private attachments: collaborator uploads, reviewer downloads, outsider is denied", async ({ browser }) => {
  requiredEnvironment();

  const talent = await signInApi(credentials.talent);
  const reviewer = await signInApi(credentials.reviewer);
  const outsider = await signInApi(credentials.outsider);

  const { data: collaboration, error: collaborationError } = await reviewer.client
    .from("collaborations")
    .select("id, business_id, status")
    .eq("id", collaborationId)
    .single();
  expect(collaborationError, "Reviewer must be able to read the test collaboration").toBeNull();
  expect(collaboration.id).toBe(collaborationId);
  expect(collaboration.status).toBe("active");

  const { data: talentMembership, error: talentMembershipError } = await talent.client
    .from("collaboration_members")
    .select("id, status")
    .eq("collaboration_id", collaborationId)
    .eq("user_id", talent.user.id)
    .maybeSingle();
  expect(talentMembershipError).toBeNull();
  expect(talentMembership?.status, "Talent test account must be an active collaborator").toBe("active");

  const { data: reviewerMembership, error: reviewerMembershipError } = await reviewer.client
    .from("business_members")
    .select("role")
    .eq("business_id", collaboration.business_id)
    .eq("user_id", reviewer.user.id)
    .maybeSingle();
  expect(reviewerMembershipError).toBeNull();
  expect(
    ["owner", "admin", "project_manager", "reviewer"],
    "Reviewer test account must have a file-review role",
  ).toContain(reviewerMembership?.role);

  const { data: deliverable, error: deliverableError } = await talent.client
    .from("deliverables")
    .select("id, collaboration_id, status")
    .eq("id", deliverableId)
    .single();
  expect(deliverableError).toBeNull();
  expect(deliverable.collaboration_id).toBe(collaborationId);

  const { data: priorSubmissions, error: priorSubmissionsError } = await talent.client
    .from("submissions")
    .select("id, version, status, storage_paths, submitted_at, submission_text")
    .eq("deliverable_id", deliverableId)
    .order("version", { ascending: false });
  expect(priorSubmissionsError).toBeNull();

  // Reuse the existing private attachment on reruns. On the first run, exercise
  // the real UI upload and submission path using this dedicated deliverable.
  const priorPrivateSubmission = (priorSubmissions || []).find(
    (item) => Array.isArray(item.storage_paths) && item.storage_paths.length > 0,
  );
  let storagePath = priorPrivateSubmission?.storage_paths?.[0] || null;

  const talentContext = await browser.newContext();
  const talentPage = await talentContext.newPage();
  try {
    await signInThroughApp(talentPage, credentials.talent, "Talent");
    if (!storagePath) {
      expect(
        ["pending", "in_progress", "revision_requested"],
        "A first run requires an unused or revision-requested deliverable. Choose a fresh test deliverable if this one is already submitted.",
      ).toContain(deliverable.status);

      const form = talentPage.locator("#submission-uploads-" + deliverableId).locator("xpath=ancestor::form");
      await expect(form, "Talent should see the submission form for the test deliverable").toBeVisible();
      const fileBody = "DBBLE private attachment E2E sentinel " + randomUUID();
      const fileName = "dbble-e2e-" + randomUUID() + ".txt";
      const note = "Automated private attachment test " + randomUUID();

      await form.locator('textarea[name="submission_text"]').fill(note);
      await form.locator('input[type="file"][name="attachments"]').setInputFiles({
        name: fileName,
        mimeType: "text/plain",
        buffer: Buffer.from(fileBody, "utf8"),
      });
      await form.locator('button[type="submit"]').click();

      await expect(
        talentPage.locator(".collaboration-submission-card").filter({ hasText: note }),
        "The talent UI should show the newly saved submission",
      ).toBeVisible({ timeout: 45_000 });

      const { data: createdSubmission, error: createdSubmissionError } = await talent.client
        .from("submissions")
        .select("id, storage_paths, status")
        .eq("deliverable_id", deliverableId)
        .eq("submission_text", note)
        .single();
      expect(createdSubmissionError, "The submission row should persist the uploaded path").toBeNull();
      expect(createdSubmission.status).toBe("submitted");
      expect(createdSubmission.storage_paths).toHaveLength(1);
      storagePath = createdSubmission.storage_paths[0];
      expect(storagePath).toContain("/" + talent.user.id + "/");
    }
  } finally {
    await talentContext.close();
  }

  expect(storagePath, "A private object path must be attached to a saved submission").toBeTruthy();

  // Storage SELECT policy must refuse both signed-link creation and uploads from
  // a signed-in account without collaboration membership or reviewer privileges.
  const { data: signedUrlAttempt, error: outsiderReadError } = await outsider.client
    .storage.from(BUCKET).createSignedUrl(storagePath, 300);
  expect(outsiderReadError, "An unrelated account must not create a signed download URL").toBeTruthy();
  expect(signedUrlAttempt?.signedUrl).toBeFalsy();

  const outsiderUploadPath = [
    collaborationId,
    deliverableId,
    outsider.user.id,
    randomUUID() + ".txt",
  ].join("/");
  const { error: outsiderUploadError } = await outsider.client.storage
    .from(BUCKET)
    .upload(outsiderUploadPath, Buffer.from("unauthorized upload"), {
      contentType: "text/plain",
      upsert: false,
    });
  expect(outsiderUploadError, "An unrelated account must not upload into the collaboration").toBeTruthy();

  const reviewerContext = await browser.newContext();
  const reviewerPage = await reviewerContext.newPage();
  try {
    await signInThroughApp(reviewerPage, credentials.reviewer, "Business reviewer");
    const prepareButton = reviewerPage.getByRole("button", { name: /Prepare private attachment/ }).first();
    await expect(prepareButton, "The business reviewer should see the private attachment entry").toBeVisible();
    await prepareButton.click();

    const downloadLink = reviewerPage.getByRole("link", { name: /Download private attachment/ }).first();
    await expect(downloadLink, "The reviewer should receive a temporary download link").toBeVisible();
    const signedUrl = await downloadLink.getAttribute("href");
    expect(signedUrl).toBeTruthy();
    expect(signedUrl).toContain("/object/sign/" + BUCKET + "/");

    const response = await reviewerPage.request.get(signedUrl);
    expect(response.status(), "The reviewer signed link should return the private file").toBe(200);
    const downloadedBody = await response.text();
    expect(downloadedBody).toContain("DBBLE private attachment E2E sentinel");
  } finally {
    await reviewerContext.close();
  }
});
