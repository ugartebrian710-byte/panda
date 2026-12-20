# Archived Site Backup

This directory stores the retired storefront completely outside `src/`, `public/`, `index.html`, and `netlify.toml`, so zero files or strings from it are included in the active production build (`dist/`).

## One-Prompt Restore
To switch back later, ask:

> "Archive the current RelayPipe app into `_archive/relaypipe/` and restore the site from `_archive/mist-and-turf/`."

The restore moves `src/`, `public/`, `index.html`, `netlify.toml`, `.env.example`, and `supabase/schema.sql` back to the workspace root and rebuilds.
