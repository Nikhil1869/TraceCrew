# Deploy TraceCrew

The bundled build serves the React dashboard and FastAPI on one HTTPS origin. Runtime state remains in one process and one replica. Deployment needs no model download, API secret, database service or judge login.

[Open the verified deployment](https://tracecrew.onrender.com/) · [Verification results](DEPLOYMENT_VERIFICATION.md)

## Judges

Open the service root. Choose **Run investigation** to run Scout, Atlas and Folio on the database fixture. Choose other incidents for different specialists. Network shows profiles and real signed handoff relationships. Discovery and Decisions expose the rankings and audit trail.

Run **Impersonation**, **Fake reviews** and **Bad work** separately. Compare the last with **Bad work · zero penalty**. Emergency stop cancels one active investigation. The header control stops the whole browser session. Download **Signed JSON** and run `python -m tracecrew verify path-to-export.json` against the submission source.

## One Render service

Connect Render's GitHub App to the private TraceCrew repository and deploy the root Blueprint. For manual setup, choose **Web Service**, branch **main**, runtime **Docker**, plan **Free**, and Dockerfile `./Dockerfile`. Leave the override start command empty because the image runs `python -m tracecrew serve`. Set `TRACECREW_HOST=0.0.0.0` and `TRACECREW_REQUIRE_FRONTEND=1`. Render supplies `PORT` and `RENDER_EXTERNAL_HOSTNAME`. Set health check path to `/healthz`. Leave the root directory blank and use one instance. Check the selected plan shows $0 before deploying and use a workspace without a payment method to avoid overage charges.

Render supplies managed TLS. The free instance has 512 MB RAM and 0.1 CPU. After 15 idle minutes Render can stop it. The provider estimates about one minute for the next cold start. A restart also resets visitor sessions. The app uses short HTTP requests and polling. [Free tier](https://render.com/docs/free), [compute limits](https://render.com/docs/compute-plans), [service configuration](https://render.com/docs/web-services), [request limit](https://render.com/articles/why-does-my-render-app-time-out-after-30-seconds).

## Other providers reviewed

| Provider | Fit for this app |
|---|---|
| Hugging Face Spaces | CPU Basic offers 2 vCPU, 16 GB RAM and ephemeral disk. New Docker/Gradio compute Space creation requires a paid plan, so it fails the no-charge requirement. [Spaces](https://huggingface.co/docs/hub/spaces-overview) |
| Koyeb | A free service type allows 0.1 vCPU, 512 MB, sleeps after an hour and has no volumes. New signup requires a paid plan and valid payment method. [Instance limits](https://www.koyeb.com/docs/reference/instances), [onboarding update](https://www.koyeb.com/blog/koyeb-is-joining-mistral-ai-to-build-the-future-of-ai-infrastructure) |
| Vercel | The Hobby plan can serve FastAPI and Vite assets, with managed HTTPS and concurrent requests. Its functions can execute in different instances, so in-process sessions and background work would require redesign. [FastAPI](https://vercel.com/docs/frameworks/backend/fastapi), [Hobby limits](https://vercel.com/docs/plans/hobby) |
| Cloudflare Pages | Serves Vite assets. Pages Functions use Workers quotas and runtime. A Quick Tunnel can relay the separate FastAPI server for a temporary demo with HTTPS, up to 200 in-flight requests and no SLA. [Pages Functions](https://developers.cloudflare.com/pages/functions/pricing/), [Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) |
| Railway | Free accounts can run a container with a usage cap and service sleep. The no-account VM has 2 vCPU and 2 GB, but its preview is limited to the originating IP until claimed. [Free plan](https://docs.railway.com/pricing/free-plan), [VM access](https://railway.com/free-vm) |
| GitHub Pages | Hosts Vite static assets over HTTPS. The Python process would need a separate host. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) |

## Locally

Install the Python development requirements and run `npm ci --prefix frontend` and `npm run build --prefix frontend` from the root. Run `python -m tracecrew serve --bundled`. The deployment ZIP can already contain the built frontend. The classic operator console is still available via `python -m tracecrew serve`.

On a hosting service with managed HTTPS set `TRACECREW_PUBLIC_ORIGIN` to the exact origin when the provider does not set `RENDER_EXTERNAL_HOSTNAME`. Production rejects unexpected Host and Origin values. A random Secure, HttpOnly, SameSite=Strict cookie authorizes access to that visitor's tasks only. Sessions expire after two hours. Limits are 40 sessions, 20 tasks per session, two active tasks per session and four globally. Per-session budgets are 240 reads and 24 writes per minute. New sessions share a global admission budget. API POST bodies are capped at 8 KiB. Persistent data, multiple replicas and operator accounts are outside the demo architecture.

## License information

The repository owner retains rights to the original source and supplied frontend for hackathon review. Runtime dependency metadata is in the Python package metadata and frontend npm lockfile. The deployed frontend uses React, Vite, Radix UI, React Flow and other packages with their respective upstream licenses. The ZIP includes the font licenses for [Archivo](licenses/Archivo.txt) and [Commit Mono](licenses/Commit-Mono.txt).
