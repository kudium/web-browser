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
      "/assets/product/demo/home-trip-1.png",
      "/assets/product/demo/home-manifest.json",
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

  test("the homepage shows published captures of real websites and links to its guides", async () => {
    const homepage = await (await app.request("/")).text();
    for (const marker of ['aria-label="Footer navigation"', 'class="nav-menu"', 'class="whats-new-fab"', 'aria-label="Preview browser appearances"', 'aria-label="Kudium on GitHub"', 'href="/use-cases"', 'href="/download"']) {
      expect(homepage).toContain(marker);
    }
    expect(homepage.match(/data-appearance="/g)).toHaveLength(3);
    expect(homepage.match(/data-step="/g)).toHaveLength(4);
    for (const removed of ["Coming soon", "Atlas Studio", "launch-film", "hero-slide"]) expect(homepage).not.toContain(removed);
    const images = new Set([...homepage.matchAll(/\/assets\/product\/demo\/[\w-]+\.webp\?v=\w+/g)].map(match => match[0]));
    expect(images.size).toBeGreaterThan(20);
    for (const image of images) {
      expect(image).toContain("/home-");
      const response = await app.request(image);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/webp");
    }
    // Every image needs a description and reserved space, so the page never shifts while loading.
    for (const [image] of homepage.matchAll(/<img[^>]*\/demo\/[^>]*>/g)) expect(image).toMatch(/(?=.*alt="[^"]+")(?=.*width="\d+")(?=.*height="\d+")/);
    for (const [, slug] of homepage.matchAll(/href="(\/tutorials\/[\w-]+)"/g)) expect((await app.request(slug)).status).toBe(200);
    for (const asset of ["home.css", "home.js"]) {
      expect(homepage).toContain(`/assets/${asset}?v=`);
      expect((await app.request(`/assets/${asset}`)).status).toBe(200);
    }
  });
});
