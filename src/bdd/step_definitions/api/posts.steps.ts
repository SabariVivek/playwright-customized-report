import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";
import { test } from "../../../fixtures/auth/authFixture";
import { postsApi } from "../../../pages/api/PostsApi";
import { explained, addRunDetails } from "../../../utils/errors/stepFailure";
import { API_LAST_CALL, API_ENV_DOWN } from "../../../data/failureHints/apiCommon";

const { Given, Then } = createBdd(test);

addRunDetails(() => {
  try {
    return { "Created post id": String(postsApi.lastCreatedId) };
  } catch {
    return {};
  }
});

Given("a new post is created", async ({ $step, request }) => {
  await explained($step, { does: "create the post the scenario needs", check: [API_ENV_DOWN] }, () =>
    postsApi.create(request),
  );
});

Then(
  "post {int} should have {int} comments, each linked back to it",
  async ({ $step, request }, postId: number, count: number) => {
    await explained($step, { does: "read the post's comments", check: [API_LAST_CALL, API_ENV_DOWN] }, async () => {
      const comments = await postsApi.commentsOf(request, postId);
      expect(comments).toHaveLength(count);
      for (const comment of comments) expect(comment.postId, `comment of ${comment.email}`).toBe(postId);
    });
  },
);

Then("the created post should have a new id", async ({ $step }) => {
  await explained($step, { does: "read the created post's id", check: [API_LAST_CALL] }, async () => {
    expect(postsApi.lastCreatedId).toBeGreaterThan(100);
  });
});
