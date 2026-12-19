Deployed Supabase Edge Function `resource-file` (Dec 2026).
Passes one AIG Resources PDF from Google Drive to an admin browser for the two-page viewer.
- Requires a signed-in user; reads resource_library as that user (admin-only RLS), so non-admins get 403.
- Only PDFs, max 40 MB, nothing stored (Cache-Control: no-store).
Source lives in the Supabase dashboard (Edge Functions, resource-file).
