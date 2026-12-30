# Homepage

Alex's homepage: an index of the apps and projects, an apps page and an about page. Plain HTML, CSS and JavaScript in `site/`, without a build step.

- `data.js` is the one list behind the index and the apps page. Add a project there.
- `art/meadow.js` draws the meadow and the devices in characters.
- `apps.html?mobile` shows only the iPhone and iPad apps, for links in a bio. `&c=tiktok` or `&c=instagram` names the source for App Store Connect.
- After a change to a script or the styles, raise `?v=` in every page.
- Clips of Taiko, Afield and Slate are filmed pages. Their sources are in `~/Studio/media/WIP/homepage-2026-12-30/site7/demo`.

## Look at it

Use a server that supports byte ranges, or Safari plays no clips:

```sh
npx vite preview --outDir site --port 4330
```

## Going live

`.github/workflows/deploy.yml` puts `site/` on GitHub Pages. It only runs by hand. `site/CNAME` names the address, `alex.weichart.de`, which needs a DNS entry first. The old address, alexanderweichart.de, forwards to it later.
