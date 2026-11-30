import { expect, test, type APIRequestContext } from "@playwright/test";
import { apiRequestMethods } from "../../utils/network/apiRequestMethods";
import { loadRequestBody } from "../../data/dataLoader";
import { POST_ENDPOINTS } from "../../data/endpoints";

/** API page object for /posts: multi-call flows a single generic step can't express. */
class PostsApi {
  private createdId: number | null = null;

  reset(): void {
    this.createdId = null;
  }

  /** The id the API gave the post this scenario created. */
  get lastCreatedId(): number {
    if (this.createdId === null) throw new Error('No post created yet — add "Given a new post is created" first.');
    return this.createdId;
  }

  async create(request: APIRequestContext): Promise<number> {
    return test.step("Create a post", async () => {
      const response = await apiRequestMethods.post(request, POST_ENDPOINTS.POSTS, loadRequestBody("createPost"));
      expect(response.status(), "creating a post").toBe(201);
      this.createdId = (await response.json()).id;
      return this.createdId!;
    });
  }

  async commentsOf(request: APIRequestContext, postId: number): Promise<{ postId: number; email: string }[]> {
    return test.step(`Read the comments of post ${postId}`, async () => {
      const response = await apiRequestMethods.get(request, POST_ENDPOINTS.POSTS + `/${postId}/comments`);
      expect(response.ok(), `reading the comments of post ${postId}`).toBe(true);
      return response.json();
    });
  }
}

export const postsApi = new PostsApi();
