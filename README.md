# ProxyLink

A self-hosted search-link shortener and remote Chromium viewer. The dashboard can run on Vercel as a static preview; live sessions require a persistent VPS. ProxyLink is an independent service, not a Google product.

## Try the demo

```bash
npm ci
npm run preview
```

Open http://localhost:3000. Paste a complete HTTPS Google Search URL or select **Use example search**, generate a link, and open it. The preview stores links in browser localStorage, supports copy, disable, delete, filtering and open counts, and retains /s/:code in the URL. Preview links are only usable in the browser where they were created. The viewer explicitly explains that no remote page has been rendered; it never invents search results.

## Deploy the dashboard on Vercel

Import this GitHub repository, select branch `main`, and accept the checked-in configuration: Other framework preset, `npm run build`, output directory `public`. Use Node 22+ (Node 24 recommended). Vercel serves the static dashboard and short-link preview route; it does not run the long-lived Chromium service. No secret is needed for preview mode.

To connect the dashboard to the VPS, enter the VPS HTTPS origin and the admin token in **Connection settings**. The token stays in sessionStorage for that tab and is only used for admin API calls. The VPS must allow the exact Vercel deployment origin using `DASHBOARD_ORIGINS`. Set `public/config.js` if you want to prefill that VPS origin; never put a token in frontend code.

## VPS live service

Requirements: Ubuntu/Debian server with Node.js 22+, Chromium compatible with the installed Puppeteer version, a controlled public domain, and TLS. Use a dedicated unprivileged service user with Chromium's sandbox enabled. Start with two simultaneous sessions and monitor memory and bandwidth. Do not expose the service before securing network egress and admin access.

### Docker

1. Clone this repository on the VPS and `cd URL-shortner`.
2. Copy `.env.example` to `.env`; generate a secret with `openssl rand -hex 32` and set `ADMIN_TOKEN`. Set `PUBLIC_ORIGINS` to the HTTPS origins you actually own (comma-separated), and `DASHBOARD_ORIGINS` to the exact authorized Vercel origin(s).
3. Run `docker compose up -d --build`. The service listens on VPS loopback port 3000; JSON link records persist in the Docker volume.
4. Configure DNS and install Nginx. Adapt `deploy/nginx.conf` to each domain, run `nginx -t`, then install HTTPS certificates (e.g. Certbot for Nginx) and force HTTPS. The example file is HTTP only until TLS is configured.
5. Open the dashboard on Vercel or your VPS domain and connect using the HTTPS origin and admin token.

Chromium's sandbox must work inside your container. Some hosts disable unprivileged user namespaces or restrict the required syscalls; if Chromium refuses to start, use a properly sandboxed dedicated non-root VPS service instead of disabling the sandbox. Confirm the server's browser and egress access in your deployment environment.

### Run directly on the VPS

```bash
npm ci --omit=dev
export ADMIN_TOKEN="$(openssl rand -hex 32)"
export PUBLIC_ORIGINS="https://go.example.com"
export DASHBOARD_ORIGINS="https://your-project.vercel.app"
export CHROME_PATH="/usr/bin/chromium"
export HOST="127.0.0.1"
npm start
```

Store the generated secret privately and use a systemd service with a restricted user for long-running operation. Set `DATA_DIR` to a durable writable path. Keep the browser's sandbox enabled.

## How live links work

1. The admin API validates and stores the **entire original Search URL**, without stripping query parameters.
2. It issues a cryptographically random short code on one of the configured, controlled domains.
3. The visitor opens that domain's /s/:code path. The viewer displays the actual destination and asks to start a remote session.
4. Puppeteer opens Google Search in an isolated Chromium browser context on the VPS. Google's outbound connection uses the VPS network egress IP (unless your infrastructure explicitly routes traffic elsewhere).
5. The viewer requests genuine Chromium JPEG frames through the server and forwards clicks, scrolling and supported key/text input. No Google Search API, fake Google HTML, iframe or redirect is used.
6. End the session to release resources. Sessions expire after 90 seconds idle or five minutes total.

Only Google Search is supported by this demo. External result destinations, sign-in pages and arbitrary URLs are deliberately blocked; the viewer is not a general-purpose web proxy. It does not handle downloads, third-party navigation, audio/video streaming, password entry, or unrestricted browsing. Google may show consent, CAPTCHA, unusual-traffic or error pages; the service does not bypass these. Search results depend on the VPS region, cookies, network and Google's response. This version streams pixels over HTTP rather than mirroring the page DOM; text selection and accessibility inside the rendered page are limited. Frame polling runs roughly every 600 ms, subject to network and rendering delay.

## Safety and operating limits

- Admin mutations require a bearer token; public links expose the full destination to visitors.
- Public session handles are random capability tokens; session opens and concurrent capacity are globally limited.
- The destination allowlist and browser request interception reject unrelated hosts, non-HTTPS URLs, internal addresses, and unrelated top-level paths. This is defense in depth, not a substitute for OS/network isolation. Deny access to private, loopback, metadata and internal networks at the browser's network boundary; restrict outbound network access to verified allowed destinations, isolate Chromium, and do not run this public service on a server containing sensitive workloads.
- Keep tokens and link store private, never solicit visitor credentials, and comply with Google terms and access restrictions.
- The single-process JSON database is intended for a small demo; multi-instance deployments need a durable database, authentication/rate limit storage and operational monitoring.
- This is a preview/MVP, not a production security audit.

## Tests

```bash
npm test
npm run build
```

Tests cover original URL preservation, destination/origin restrictions, admin authorization, link management, restart persistence, and CORS. Live Google rendering requires validation on your VPS.

## Files

- `public/`: responsive dashboard and viewer
- `service/`: Node HTTP API, validation and Puppeteer engine
- `tests/`: policy and API tests
- `deploy/`: Docker and Nginx configuration
- `vercel.json`: Vercel static deployment configuration

## Client presentation mode

The Vercel demo defaults to `demoOnly: true` in `public/config.js`. It displays a simulated four-stage connection and an intentionally distinct, clearly labeled sample search page. The preview can accept search text, switch sample categories, and demonstrate result interactions without contacting Google or running a remote browser. Use `/s/demo` for a universal example; newly generated demo codes are local to the browser where they were created. When the VPS is ready, set `demoOnly: false` and follow the live service setup above.

### Actual remote-browser test independent of Google

Use `https://url-shortner-eight-kappa.vercel.app/live-test.html` from the live dashboard. It is an explicitly allowlisted, controlled Vercel page with live JavaScript interactions. The local Puppeteer service renders this real hosted page and forwards interactions; Google's verification protections are not bypassed. The test page is not Google Search and must not be presented as such.

### Host-controlled Google tab presentation (localhost only)

When headless access is challenged, an operator can manually open the original Google Search URL in normal Chrome and explicitly share that public tab with ProxyLink. Generate a Google link in live mode, choose **Share tab** beside the link, then open the original destination and return to the host page. Click **Share Google tab** and select the specific public Chrome tab, not a window or desktop. Open the shortened viewer and choose **Watch host tab**. The host operates the page; viewers receive live JPEG pixels and cannot send input to it. This is not unattended headless rendering or a method for bypassing Google access controls. The browser cannot independently verify which URL was selected by the host. Share only the intended public page, never credentials, private tabs or sensitive content. Frames are in RAM, expire after sharing stops or inactivity, and are visible to anyone who can access the short link. Do not expose this local presentation feature publicly.
