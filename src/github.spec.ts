import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createRef = vi.fn();
const updateRef = vi.fn();
vi.mock("@actions/github", () => ({
  getOctokit: () => ({ rest: { git: { createRef, updateRef } } }),
}));

const { GitHub } = await import("./github");

describe("GitHub", () => {
  let dir: string;
  let repo: string;
  let first: string;
  let second: string;

  let env: NodeJS.ProcessEnv;
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "bump-semver-action-"));
    const home = join(dir, "home");
    repo = join(dir, "repo");
    mkdirSync(home);
    mkdirSync(repo);
    // Keep the developer's global git config (e.g. tag.gpgSign) out of the test.
    vi.stubEnv("HOME", home);
    vi.stubEnv("XDG_CONFIG_HOME", home);
    vi.spyOn(process, "cwd").mockReturnValue(repo);
    // simple-git drops inherited GIT_* variables (such as GIT_DIR) before it
    // runs git, so the fixture commands drop them too and stay in this repository.
    env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.toUpperCase().startsWith("GIT_"),
      ),
    );

    git("init", "-q");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.com");
    git("commit", "-q", "--allow-empty", "-m", "first");
    first = git("rev-parse", "HEAD");
    git("commit", "-q", "--allow-empty", "-m", "second");
    second = git("rev-parse", "HEAD");

    createRef.mockReset();
    updateRef.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  describe("createTag", () => {
    it("creates the tag locally and on GitHub", async () => {
      const github = new GitHub({ owner: "owner", repo: "repo", token: "t" });
      await github.createTag({ tag: "v1.2.3", sha: first });

      expect(git("rev-parse", "v1.2.3")).toBe(first);
      expect(createRef).toHaveBeenCalledWith({
        owner: "owner",
        repo: "repo",
        ref: "refs/tags/v1.2.3",
        sha: first,
      });
    });
  });

  describe("updateTag", () => {
    it("creates the tag locally and moves it on GitHub", async () => {
      const github = new GitHub({ owner: "owner", repo: "repo", token: "t" });
      await github.updateTag({ tag: "v1.2.3", sha: second });

      expect(git("rev-parse", "v1.2.3")).toBe(second);
      expect(updateRef).toHaveBeenCalledWith({
        owner: "owner",
        repo: "repo",
        ref: "tags/v1.2.3",
        sha: second,
        force: true,
      });
    });
  });
});
