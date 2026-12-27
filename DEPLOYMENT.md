# Deploy Examix

The repository includes a Docker image and [render.yaml](./render.yaml). The image builds the
React client and server together, then serves both from one web service.

## Free-hosting limitations

- A hosted web service may sleep or have limited compute.
- MongoDB and Redis should be external managed services; Render's Redis offering and Atlas free
  availability/quota may change.
- Local storage is ephemeral on hosted containers. Configure S3-compatible storage for durable
  uploads.
- The worker runs inside the web process; for reliable/scale production use, run it separately.
- AI/provider free tiers have quotas and changing model availability.

## 1. Push the repository

Commit and push [Examix](.) to GitHub/GitLab/another Render-supported Git provider.

Do not commit real secrets or `.env` files.

## 2. Create external services

Create:

1. MongoDB Atlas M0 (or another reachable MongoDB provider).
2. Redis (for example an external managed Redis; Upstash/Render/other provider availability can change).
3. An optional S3-compatible bucket.

Configure Atlas Network Access for the hosted service/network, and create a database user for
Examix. Record only the server environment values.

## 3. Deploy on Render

In Render, create a Blueprint from `render.yaml`, or create a Docker Web Service manually:

- Repository: this repository
- Runtime: Docker
- Dockerfile: `./Dockerfile`
- Health check: `/health`
- Plan: Free

Set environment variables:

| Variable | Value |
|---|---|
| `CLIENT_URL` | Your exact Render HTTPS URL, for example `https://examix.onrender.com` |
| `MONGO_URI` | External MongoDB URI |
| `REDIS_URL` | External Redis URI |
| `AI_PROVIDER` | `gemini` or `openai` |
| `AI_API_KEY` | Provider key stored only in Render |
| `GEMINI_MODEL` | An available model, for example `gemini-2.5-flash` |
| `STORAGE_PROVIDER` | `local` for testing or `s3` for persistence |

Render can generate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` from the Blueprint. For manual
setup, set two distinct random strings of at least 32 characters.

If `STORAGE_PROVIDER=s3`, also set `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`,
and `S3_SECRET_ACCESS_KEY` as applicable.

## 4. Verify

Open the Render URL:

- `/health` should return `{"status":"ok"}`
- Login/signup should work.
- Socket.io should connect to the same origin.
- Upload processing requires reachable Redis and persistent/durable storage.

Do not use `mongodb+srv://` against local Docker MongoDB. It is appropriate for Atlas/SRV deployments.

## 5. Build locally

```powershell
docker build -t examix .
docker run --rm -p 4000:4000 `
  -e MONGO_URI="<mongo-uri>" `
  -e REDIS_URL="<redis-uri>" `
  -e CLIENT_URL="http://localhost:4000" `
  -e JWT_ACCESS_SECRET="<32-plus-character-secret>" `
  -e JWT_REFRESH_SECRET="<different-32-plus-character-secret>" `
  -e AI_PROVIDER="gemini" `
  -e AI_API_KEY="<provider-key>" `
  examix
```
