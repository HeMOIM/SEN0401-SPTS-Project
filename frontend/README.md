# ClauseTrail frontend

Requires Node 20 and the ClauseTrail API (default `http://localhost:8000`).

```sh
source ~/.nvm/nvm.sh && nvm use 20
npm install
cp .env.example .env
npm run dev
```

Set `VITE_API_URL` in `.env` to the backend base URL. It is a public, build-time setting; never put secrets here. Verification also requires the browser to reach `publicRpcUrl` returned by `/api/config`. Uploads are normalised by the backend before the browser hashes the returned UTF-8 text.

```sh
npm run build
npm test
npm run preview -- --port 4173
```

Operator tokens are entered on Review and stored in localStorage; Sign out clears the token.

Build the nginx SPA container with `docker build --build-arg VITE_API_URL=http://localhost:8000 -t clausetrail-frontend .`, then `docker run --rm -p 8080:80 clausetrail-frontend`. Use API and RPC URLs reachable from the visitor's browser.
