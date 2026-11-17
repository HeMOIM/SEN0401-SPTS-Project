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

Single-port mode (e.g. on a VPS): build with an empty `VITE_API_URL` so the app calls the API on its
own origin, and let Vite forward `/api`, `/id` and `/ontology` to the backend (`API_PROXY_TARGET`,
default `http://127.0.0.1:8000`):

```sh
VITE_API_URL= npm run build
npx vite preview --host 0.0.0.0 --port 5173
```
