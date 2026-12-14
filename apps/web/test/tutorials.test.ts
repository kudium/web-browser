import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import type { Database } from "../src/db";
import { tutorials } from "../src/tutorials";

// Public content routes must not need a database connection or authenticated session.
const app = createApp({ db: {} as Database, assetOrigins: [] });

describe("browser tutorials", () => {
  test("all guides have working public pages and screenshot URLs", async () => {
    const index = await app.request("/tutorials");
    expect(index.status).toBe(200);
    const html = await index.text();
    for (const guide of tutorials) {
      const path = `/tutorials/${guide.slug}`;
      expect(html).toContain(`href="${path}"`);
      const page = await app.request(path);
      expect(page.status).toBe(200);
      const guideHtml=await page.text();
      expect(guideHtml).toContain(guide.title.replaceAll("&", "&amp;"));
      for(const section of guide.sections || []) for(const screenshot of section.images || []) {
        expect(guideHtml).toContain(`/assets/product/demo/${screenshot.name}.webp?v=16`);
        expect(guideHtml).toContain(screenshot.alt);
        const image=await app.request(`/assets/product/demo/${screenshot.name}.webp`);
        expect(image.status).toBe(200);
        expect(image.headers.get('content-type')).toBe('image/webp');
        expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(1000);
      }
      if (guide.image) {
        const image = await app.request(
          `/assets/product/demo/${guide.image}.webp`
        );
        expect(image.status).toBe(200);
        expect(image.headers.get("content-type")).toBe("image/webp");
        expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(1000);
      }
    }
  });

  test("unknown guides and private capture artifacts are not exposed", async () => {
    for (const path of [
      "/tutorials/missing-guide",
      "/assets/product/demo/manifest.json",
      "/assets/product/demo/workspace-light.png",
      "/assets/product/demo/appearance-aurora.png",
      "/assets/product/demo/developer-git.png",
      "/assets/product/demo/toast-stack.png",
      "/assets/product/demo/toast-error.png",
      "/assets/product/demo/unknown.webp",
      "/assets/product/demo/unknown.mp4",
    ]) {
      expect((await app.request(path)).status).toBe(404);
    }
  });

  test("the homepage serves refreshed screenshots and only its public recording", async () => {
    const homepage = await (await app.request("/")).text();
    expect(homepage.match(/class="hero-slide"[\s\S]*?<img[^>]+src="([^"]+)"/)?.[1]).toBe("/assets/product/demo/developer-terminal.webp?v=16");
    expect(homepage.match(/class="home-feature-story"/g)).toHaveLength(11);
    expect(homepage).toContain('aria-label="Footer navigation"');
    expect(homepage).toContain('class="nav-menu"');
    expect(homepage).toContain('class="whats-new-fab"');
    expect(homepage).toContain('aria-label="Preview browser appearances"');
    expect(homepage.match(/data-appearance="/g)).toHaveLength(3);
    expect(homepage).toContain('aria-label="Kudium on GitHub"');
    expect(homepage).toContain('href="/use-cases#developers"');
    for (const removed of ["Designed in the open", "Coming next", "Coming soon", "Available now", "Real browser UI.", "Spaces, groups &amp; collections", "↗"]) {
      expect(homepage).not.toContain(removed);
    }
    for (const name of ["favorites-list-detail", "favorites-list-dark", "appearance-aurora", "appearance-dusk", "appearance-sand", "developer-git", "developer-git-detail", "horizontal-previews-detail", "design-workspace", "focus-workspace", "ai-context", "today-workspace", "notes-workspace", "developer-terminal", "developer-files", "external-ai-workspace", "custom-panels-workspace", "email-workspace"]) {
      expect(homepage).toContain(`/assets/product/demo/${name}.webp?v=16`);
      expect((await app.request(`/assets/product/demo/${name}.webp`)).status).toBe(200);
    }
    for(const slug of ["appearance", "developer-git", "tab-previews", "focus-mode", "external-ai", "email-aliases"]) {
      expect(homepage).toContain(`/tutorials/${slug}`);
      expect((await app.request(`/tutorials/${slug}`)).status).toBe(200);
    }
    const video = await app.request("/assets/product/demo/space-search.mp4");
    expect(video.status).toBe(200);
    expect(video.headers.get("content-type")).toBe("video/mp4");
    expect((await video.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });
});
