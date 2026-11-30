-- =====================================================================
-- Product photos (one per product), stored in a PRIVATE Storage bucket.
-- Photos are never served from public URLs: the app streams them through
-- its own signed-in route (/product-image/...), and Storage RLS lets only
-- admins read or write objects in this bucket.
-- Safe to re-run.
-- =====================================================================

alter table public.products add column if not exists image_path text;

-- The storage schema only exists on Supabase (not in the PGlite tests).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('product-images', 'product-images', false, 2097152,
            array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    execute 'drop policy if exists product_images_admin_all on storage.objects';
    execute $p$
      create policy product_images_admin_all on storage.objects
        for all to authenticated
        using (bucket_id = 'product-images' and public.is_admin())
        with check (bucket_id = 'product-images' and public.is_admin())
    $p$;
  end if;
end $$;
