# Render SEO launch guide

Moved from Netlify to Render on 3 Dec 2026, with enquiries sent by email through Resend instead of Netlify Forms. Nothing has been deployed, published or changed in DNS.

## 1. Resolve first

- [x] **Graphhene:** the owner states it is a friend's site that stays live. Skip section 7 and add no redirects. Keep rewriting shared text.
- [x] **Portfolio and products:** the owner states they are their own. Blog and remaining pages are rewritten.
- [ ] **Legal pages:** privacy policy and terms still match the friend's site; get them reviewed. They should say that enquiries are emailed through Resend (a US email service) and hosted on Render.
- [ ] **Enquiry email (Resend):** verify `novixsoftwares.com` in Resend (section 3) so enquiries can come from your own domain and reach any inbox.
- [ ] **Domain and brand:** confirm `https://novixsoftwares.com` without `www`, and the spelling "Novix". The README names this domain, but ownership is not proven by the project. It currently shows a Hostinger parking page.
- [ ] **Facts:** answer the open content questions (`SEO-COPY-CHANGES.md`, kept outside this repository), including legal review of the privacy policy and terms.

## 2. How the site runs on Render

One **Node web service** (`render.yaml`) builds the site and then runs `server/index.mjs`, which:

- serves each of the 131 prerendered pages at its clean URL (`/about` → `dist/about.html`) with status 200;
- answers every other URL with the not-found page and a **real 404**, never a 200 copy of the home page;
- sends **301s** from `/services/:slug` and `/products/:slug` (91 rules), from `/about/` and from `/about.html` to the one canonical URL;
- adds `X-Robots-Tag: noindex, nofollow` to every response of a non-release build;
- caches fingerprinted `/assets` files for a year and revalidates pages on every visit, sends prebuilt Brotli or gzip copies, and supports the range requests Safari needs to play the video;
- runs `POST /api/enquiry`, which checks the enquiry and emails it with Resend (`server/enquiry.mjs`);
- answers `/healthz` for Render's health check.

| Setting | Value | Source |
|---|---|---|
| Build command | `npm ci --include=dev && npm run build` | `render.yaml` |
| Start command | `npm start` | `render.yaml` |
| Node | 24 | `.nvmrc`, which Render reads |
| Plan | Free for now; Starter or above for launch | `render.yaml`. The free plan sleeps after 15 idle minutes, and the next visitor or crawler then waits about a minute. Upgrade by editing `plan` in `render.yaml`, not only in the dashboard |
| Region | Singapore (closest to India) | `render.yaml` |

**Do not use a Render Static Site** for this project: it cannot run the enquiry API, and the Resend key must never be in the browser.

## 3. Resend (the enquiry email)

1. In [Resend](https://resend.com) → **Domains**, add `novixsoftwares.com` and add the DNS records it shows at Hostinger. **Keep the existing MX records** for Hostinger mail. If Resend asks for an SPF record and one already exists, merge them into one record rather than adding a second.
2. When the domain shows **Verified**, set `RESEND_FROM`, for example `Novix Softwares website <enquiries@novixsoftwares.com>`. The address does not need its own inbox: replies go to the visitor, because each email's reply-to is their address.
3. Until then, leave `RESEND_FROM` empty. Resend's test sender (`onboarding@resend.dev`) is used, and it **only delivers to the email address of your own Resend account**, so `ENQUIRY_TO` must be that address while testing.
4. **The API key is a secret.** Put it only in Render's environment variables and your local `.env`, which git ignores. Never in code, `render.yaml` or a commit. If a key has been pasted anywhere else (a chat, a ticket, a screenshot), delete it in Resend → API Keys and create a new one. A key with **Sending access** only, limited to your domain, is enough.

The form shows "received" only after Resend accepts the email. Otherwise the visitor keeps what they typed and is offered email or WhatsApp. The server drops spam-trap submissions silently and lets one address send at most 5 enquiries in 10 minutes, which protects the Resend quota.

## 4. Environment variables

| Variable | Value | Notes |
|---|---|---|
| `RELEASE` | `1` | Set by `render.yaml`. Makes the build indexable. Pull request previews (`IS_PULL_REQUEST=true`) stay noindex even though they copy it |
| `SITE_URL` | `https://novixsoftwares.com` | Asked for when you create the Blueprint. Setting it is your confirmation of the domain. HTTPS, no path. A release build fails without it |
| `RESEND_API_KEY` | `re_…` | **Secret.** Asked for when you create the Blueprint |
| `ENQUIRY_TO` | The inbox for enquiries | Several addresses: separate them with commas |
| `RESEND_FROM` | `Novix Softwares website <enquiries@novixsoftwares.com>` | Only after the domain is verified in Resend; empty until then |
| `REDIRECT_ALIASES` | `true` | Add only after section 6 step 1 works |

Render sets `PORT` and `IS_PULL_REQUEST` itself. Changing a variable needs a new deploy (choose **Save, rebuild, and deploy**), because the build decides indexing and redirects.

| Build | Indexable | Behaviour |
|---|---|---|
| `RELEASE=1` with a valid `SITE_URL` | Yes | The production service |
| Render pull request preview, CI, local | No | `noindex` meta tags and `X-Robots-Tag: noindex, nofollow` from the server. `robots.txt` stays open so crawlers can see the noindex |
| `SITE_URL=… npm run build:release` | Yes | To check production output locally |

## 5. Create the service and check it

1. Push this branch, then in Render choose **New → Blueprint**, pick the repository and fill in the variables it asks for.
2. Watch the build log: it should end with `SEO verification passed … release build` and `compressed … files`, and the service log should show no `WARNING` about `RESEND_API_KEY` or `ENQUIRY_TO`.
3. Run the deploy check against the onrender.com address:

   ```bash
   SITE_URL=https://novixsoftwares.com npm run check:deploy -- https://<service>.onrender.com --production
   ```

   Until the domain is connected (section 6), the two checks for `http://novixsoftwares.com` and `www` are expected to fail; everything else should pass. It covers every route, its canonical and robots tags, 404s, the 91 path redirects, the clean-URL redirects, key files, and that the enquiry API is live. It sends an empty enquiry, which is refused, so **no email is sent**. For a pull request preview, leave out `SITE_URL` and `--production`: it then expects noindex.
4. Send **one real enquiry** from the site and check it arrives, that **Reply** goes to the visitor's address, and that it is not in spam.
5. Run the [Rich Results Test](https://search.google.com/test/rich-results) and [Schema.org Validator](https://validator.schema.org/) on home, a service, a product and an article.
6. Test both themes on a real phone and desktop, keyboard navigation and reduced motion.

## 6. Domain, HTTPS and alias redirects

1. In the service's **Settings → Custom Domains**, add **`novixsoftwares.com` first**. Render then adds `www.novixsoftwares.com` and redirects it to the apex itself. (Adding `www` first would make `www` the primary domain.)
2. At Hostinger, add the DNS records Render shows. **Keep the MX records** (Hostinger mail) and the SPF, DKIM and DMARC records, including Resend's. Confirm `info@novixsoftwares.com` still receives mail afterwards. Remove the parking page by pointing DNS away from it.
3. Wait for Render's certificate. Render redirects HTTP to HTTPS on its own.
4. Once `https://novixsoftwares.com` works, add `REDIRECT_ALIASES=true` and redeploy. Every other host, `<service>.onrender.com` included, then answers a path-preserving 301 to the production origin (`/healthz` excepted). Turning this on before the domain works would redirect the only working address. You may instead switch off the onrender.com address in the same settings; it then returns 404 rather than a redirect.
5. Run:

   ```bash
   SITE_URL=https://novixsoftwares.com RENDER_HOST=<service>.onrender.com \
     npm run check:deploy -- https://novixsoftwares.com --production
   ```

   Leave out `RENDER_HOST` if you switched the onrender.com address off.
6. Confirm that pages send **no** `X-Robots-Tag: noindex`, `/sitemap.xml` lists 104 URLs on the final origin, `/robots.txt` allows crawling, and a made-up URL returns 404.

## 7. Only if you own Graphhene and are renaming it

**Skip this section if you do not own it.** No migration rules are in this repository.

- **Where redirects run:** on whatever serves `graphhenesoftwares.com`. Deploying the new site cannot redirect visitors who still reach the old host. If the old domain is instead moved to the same Render service, add it as a custom domain and add host rules to `server/app.mjs`.
- **Rule:** after the new production site is verified, 301 each old URL to the **same path** on the new origin, including `www` and HTTP. All 102 old sitemap paths exist in this build.
- **Beyond the sitemap:** compare Search Console pages, server logs and linked URLs, including old archives, files and parameter URLs. Map each to its closest equivalent. Let removed content with no equivalent return 404 or 410; do not send it all to the homepage.
- **Search Console:** verify both domains, submit the new sitemap and use Change of Address.
- Keep the redirects for as long as possible, at least a year, and keep the old domain registered. Follow [Google's site move guide](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes) and monitor both properties.

## 8. After launch

- [ ] Confirm domain, HTTPS, redirects, real 404s, indexable headers and sitemap URLs.
- [ ] Verify a **Domain property** in [Google Search Console](https://search.google.com/search-console) with the DNS record Google gives you. Submit `/sitemap.xml`. Add Bing Webmaster Tools if wanted.
- [ ] Use URL Inspection on home and the priority pages. After crawling, review Page indexing and compare your canonical with Google's.
- [ ] **Baseline:** record weekly organic clicks, impressions and queries, plus enquiries actually received by form, email, phone and WhatsApp.
- [ ] **Analytics:** none is installed. If you add it, supply your own ID, count a form lead only when `submitLead` returns `'sent'`, count email, phone and WhatsApp clicks separately as clicks (not leads), never send names, numbers, emails or messages, and update the privacy policy and consent handling.
- [ ] **Core Web Vitals:** check field data in Search Console once enough exists. Targets at the 75th percentile are LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Until then, lab results do not show a pass.
- [ ] **Google Business Profile:** only if the business meets [Google's eligibility rules](https://support.google.com/business/answer/7039811), which require in-person contact with customers during stated hours. An online-only business does not qualify. Use the exact real name, address and hours.

## 9. Ongoing plan

| When | Do |
|---|---|
| Weeks 1–4 | Watch indexing and enquiries; fix crawl errors; start rewriting priority pages from your own experience |
| Monthly | Publish one useful article from the six briefs, reviewed by someone who has done the work; add real project evidence as clients approve it |
| Quarterly | Review queries per page, then improve or merge overlapping and unindexed pages with 301s; recheck claims, prices and details |
| As earned | List accurate profiles in relevant directories and ask real clients or partners for mentions. Do not buy links |

No outreach has been sent. Results take time and none are guaranteed. SEO needs continuing upkeep.
