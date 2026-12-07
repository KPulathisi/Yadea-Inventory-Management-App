-- =====================================================================
-- View-only users.
-- admins.role is 'admin' (full access, as before) or 'viewer'.
-- is_admin() now means "can make changes", so every write policy and
-- every RPC that checks it keeps viewers out. is_member() means "can
-- read", and each table gets a read-only policy for it.
-- The main admin is always 'admin'. Safe to re-run.
-- =====================================================================
alter table public.admins add column if not exists role text not null default 'admin';
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check
  check (role in ('admin', 'viewer') and (not is_owner or role = 'admin'));

-- Can change data: admins only.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and role = 'admin'
  );
$$;

-- Can see data: admins and viewers.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- A read-only policy next to every admin_all policy. Policies are OR-ed,
-- so admins keep full access and viewers can only select.
do $$
declare t text;
begin
  for t in
    select tablename from pg_policies where schemaname = 'public' and policyname = 'admin_all'
  loop
    execute format('drop policy if exists member_read on public.%I', t);
    execute format('create policy member_read on public.%I for select to authenticated using (public.is_member())', t);
  end loop;
end $$;

-- Viewers can see product photos too.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'drop policy if exists product_images_member_read on storage.objects';
    execute $p$
      create policy product_images_member_read on storage.objects
        for select to authenticated
        using (bucket_id = 'product-images' and public.is_member())
    $p$;
  end if;
end $$;

-- The main admin can switch other people between admin and viewer.
drop policy if exists admins_owner_update on public.admins;
create policy admins_owner_update on public.admins
  for update to authenticated
  using (public.is_owner() and not is_owner)
  with check (public.is_owner() and not is_owner);
