# Third-party code, served from our own site

The website and the staff portal load no scripts from other sites. A
compromised CDN can't change what runs in the portal, the Content Security
Policy allows scripts from this site only, and the service worker can keep
these files for offline use.

| File | Package | Source in the npm package | sha256 of the source file | Licence |
|---|---|---|---|---|
| `supabase-js-2.118.0.mjs` | `@supabase/supabase-js@2.118.0` | `dist/umd/supabase.js` | `ee3be8de192b97cb1d73d1e95d6b82bb1f6b658c0f97c4ef757fc331996ed3d3` | MIT (`LICENSE-supabase-js.txt`) |
| `qrcode-generator-1.4.4.js` | `qrcode-generator@1.4.4` | `qrcode.js` (unchanged) | `18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780` | MIT (header of the file) |

`supabase-js-2.118.0.mjs` is the source file unchanged, with two additions:
a comment line at the top, and one line at the end that exports
`createClient`. That last line is what makes the file an ES module.

## Updating

1. In an empty folder, run `npm pack @supabase/supabase-js@<version>`. npm
   checks the download against the registry's integrity hash.
2. Extract it: `tar -xzf supabase-supabase-js-<version>.tgz`.
3. Rebuild `supabase-js-<version>.mjs` from `package/dist/umd/supabase.js`:
   - the comment line at the top,
   - the file,
   - `export const createClient = supabase.createClient;` at the end.
4. Point `js/supabase-client.js` at the new file name. A new name means
   browsers can't use an old cached copy.
5. Update this table, then test the site and the portal before deploying.
