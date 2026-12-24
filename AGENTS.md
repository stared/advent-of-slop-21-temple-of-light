# My Advent of AI Slop entry

One small web page, made for one day of [Advent of AI Slop](https://advent-of-slop.quesma.com) (1 to 24 December
2026). The task of each day is behind its door there. One repository per day, named
`advent-of-slop-<day>-<title>`, for example `advent-of-slop-01-living-fishtank`.

## Design principles

- **Reason from first principles.** Understand why a reference works before borrowing from it.
- **Question everything, including existing work.** Compare radically different approaches. Reconsider even the
  premise at any stage, regardless of the effort already spent.
- **Design for discovery.** Consider what visitors notice, feel, expect and eventually understand. Give them time.
- **Think in relationships.** Seek opportunities for the same elements to serve multiple purposes, interact and
  reveal one another.
- **Take physical consistency seriously.** Follow the consequences of each phenomenon. Check that approximations
  hold up under close inspection, from unexpected angles and as conditions change.
- **Exercise restraint.** Ask what becomes possible by removing something.
- **Review at every scale.** Revisit details, relationships, spatial organization, pacing and the whole experience.
- **Challenge your assumptions.** Explore freely, linger and return. Distinguish technical verification from
  evidence about the experience.
- **Pursue excellence.** Treat rendering cost, difficulty and the prospect of a rewrite as engineering problems
  to solve. They alone never justify an inferior design.

## Temple of Light

A wordless, explorable testament to a civilization's mastery of light. Let the architecture, materials and
physical processes speak. Curiosity, contemplation and awe should arise from what visitors discover for themselves.

## What is here

- `index.html` and `src/main.ts`: the page.
- `src/badge.ts`: the label in the top right corner, "Advent of AI Slop", the number of the day and its title, which
  link to the calendar and to the day, and "Share", which offers this page to X, LinkedIn, Bluesky and Facebook,
  or copies its link.
- `public/preview.png`: the picture shown when the link is shared.
- `.github/workflows/pages.yml`: publishes the page on GitHub Pages after every push to `main`.

## Building it

What the page does and how it looks is free: any library, any framework, any style. Add packages with pnpm.

Keep these in `index.html`:

- `<title>`, the description and the `og:` tags, rewritten for what was built.
- `<advent-badge day="N" name="...">` with the day this is for and the title of that day, and the script that loads
  `src/badge.ts`.

Replace `public/preview.png` with a 1200 by 630 screenshot of the finished page.

The page is served from `https://<login>.github.io/<repository>/`, so:

- Links and file paths are relative (`./`), never starting with `/`.
- There is no server. Everything runs in the browser, and anything in the page, API keys included, is public.

## README

Update `README.md` for what was built, briefly:

- Sources: external data, pictures, sounds or similar that the page uses, each with a link.
- One section on how it was made: the model, the agent, and the tokens used.

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/; must pass before a push
```

## Publishing

Push to `main`. A minute later the page is at `https://<login>.github.io/<repository>/`.

Once per repository, GitHub Pages has to take its site from GitHub Actions (Settings > Pages > Source), or:

```sh
gh api -X POST "repos/{owner}/{repo}/pages" -f build_type=workflow
```

A push made before that fails in the "Publish" workflow: run it again (`gh run rerun --failed`).

To be listed on the calendar, the repository is public and belongs to the person's own account, not an
organization. They submit the address of the page and of the repository on the day's page.
