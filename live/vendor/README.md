# Vendored libraries (no CDN)

## satellite-7.2.0.min.js

SGP4 propagation for the station orbits on the Earth scene (`live/layers.js`). MIT licence, `satellite.js-LICENSE.md`.

Built from the npm package `satellite.js@7.2.0` (tarball sha256
`eebc66f7d16609a9cd67552facb67fa919cb471adbc6823001348195e912a6d2`, registry integrity
`sha512-O0GqxEU3SZ6ez1JPYyptPboZMZ6xK1xGEOm+OjUHgi1CuqDEVr+SRQXlbT2eApeoQ7HLh7yFiXR4S8M/+tpVaQ==`). Only the
functions the page uses are bundled (no WebAssembly part):

```
npm pack satellite.js@7.2.0 && tar -xzf satellite.js-7.2.0.tgz
cat > entry.mjs <<'JS'
export { json2satrec } from './package/dist/io.js';
export { propagate, gstime } from './package/dist/propagation.js';
export { eciToGeodetic, degreesLat, degreesLong } from './package/dist/transforms.js';
JS
npx esbuild@0.24.0 entry.mjs --bundle --minify --format=iife --global-name=satellite --target=es2018 --outfile=out.js
```

`out.js` (sha256 `805be0837a1e2c5d3441257f022c7ff2ddb67528d9b0f973bfec43ed451ffc68`) is the file here, with a one-line
licence header added.
