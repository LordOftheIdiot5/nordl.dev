# nordl.dev

The homepage. Static, no build step, published to GitHub Pages on push to `main`.

**Living Nordl ecosystem and visitor-experience plan:** [GitHub issue #3](https://github.com/LordOftheIdiot5/nordl.dev/issues/3). Cross-platform review findings go there (not in the production UI), with product-specific implementation tracked separately in [Leivro #172](https://github.com/LordOftheIdiot5/models/issues/172), [Stockwatch #165](https://github.com/LordOftheIdiot5/stockwatch/issues/165) and [Energy WORKPLAN](https://github.com/LordOftheIdiot5/energy/blob/main/WORKPLAN.md). The live homepage already links all three platforms and includes a partnership CTA; the new plan tests their journeys rather than introducing misleading duplicates.

The apex `nordl.dev` points here; projects live on subdomains, so one domain and
one renewal covers everything rather than a name per idea.

- `worldpulse.nordl.dev` — [WorldPulse](https://github.com/LordOftheIdiot5/Wallet)

## nordl-kit and the NORDL logo

`kit/v1/nordl-kit.css` is the shared look for every Nordl site (see `kit/README.md`): sites copy a
pinned version rather than linking it. `brand/nordl-intelligence.svg` is the master logo, built from
the existing Nordl family logo (same compass and NORDL letters) with INTELLIGENCE as its product word.

## Live figures on the homepage

`index.html` holds `<!--P:slot-->…<!--/P:slot-->` markers with honest fallback content.
During the existing Pages build, `scripts/build_home_pulse.py` reads the platforms' already-published
public files (Energy, Stockwatch, the news archive health check, Crypto's Bitcoin history, Sentinel,
Leivro data health), computes a few dated observations and writes them into the staged copy only.
A source that fails keeps its fallback; nothing is cached, so an old figure is never shown as current.
No credentials, databases or new schedules. Preview locally:

    python scripts/build_home_pulse.py --site <a copy of this folder>

## DNS

The apex needs A records, not a CNAME, because a CNAME cannot sit alongside the
other records a zone apex must carry.

    A  @  185.199.108.153
    A  @  185.199.109.153
    A  @  185.199.110.153
    A  @  185.199.111.153

## The pulse badge

`pulse.svg` is generated on chain by `PulseRenderer`
(`0x50bf16D32C4c8A4E8Fe4A3fD1bc0A5029F0b65a0` on Sepolia) and fetched at deploy
time:

    node scripts/fetch-pulse.js

It carries real state without any client-side script, so the page stays static.
Accurate as of the last deploy rather than the last second, which is the trade
being made deliberately.

## Google AdSense site ownership (nordl.dev)

The public site includes the ownership verification meta tag and a root-level ads.txt file for ca-pub-8277014667878301. This does not load the Google ad-serving script, create an active ad slot, or mean that Google has approved the site. In the AdSense verification screen, choose Meta tag (or ads.txt snippet), not AdSense code snippet. Confirm the deployed homepage source and /ads.txt before requesting review. Ad serving requires site approval, updated privacy information and the required consent management setup.

## CipherPost tester page

The tester page is cipherpost.html, with scoped styles in cipherpost-page.css. Feedback uses
vidar@nordl.dev and the official Nordl Telegram channel. The ordinary chat preview is an illustration
with sample data, not a live conversation or a testimonial.

On each beta release, update both download URLs and the displayed build together. Check the release
feeds and file availability before publishing; the browser audit checks that the page's build labels
and links agree.

Responsive QA and the 1200 × 630 social image can be regenerated with Playwright installed:

    node scripts/cipherpost-page-audit.cjs http://127.0.0.1:8774/cipherpost.html <absolute-output-directory> --render-share

Serve this checkout on loopback port 8774 first. Optional CIPHERPOST_PLAYWRIGHT and CIPHERPOST_CHROMIUM
environment variables select an existing QA package/browser. Screenshots and reports belong outside
the published checkout. The generated public image is img/cipherpost-share.png.

Existing social posts may retain their cached preview; the new image metadata applies when the platform
fetches the page again.
