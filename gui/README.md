# StockBridge GUI

The GUI is the first vertical slice of StockBridge. It discovers services from
the registry and runs against Mock Service Worker until the backend exists.

```bash
npm install
npm run dev
```

Open `http://localhost:5173/?scenario=normal`. Available demo scenarios are
`normal`, `slow`, `empty`, `error`, `primary-down`, and `all-down`.

To use a live registry, edit the served runtime `public/config.js` (or generate
the same file at container startup) to set `apiMode: "live"` and the ordered
`registryUrls`. The bundle does not contain service URLs.

```bash
npm run test
npm run build
```
