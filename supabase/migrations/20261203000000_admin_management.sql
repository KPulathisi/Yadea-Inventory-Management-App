-- =====================================================================
-- Admin management from inside the app.
-- One "main admin" (the ADMIN_EMAIL GitHub secret, set by the deploy
-- workflow through set_main_admin) can see every admin and add or remove
-- the others. Every admin, main or not, still has full access to the
-- shop data through is_admin(). The main admin's own row can never be
-- removed or created from the app: only set_main_admin changes it.
-- Safe to re-run.
-- =====================================================================

alter table public.admins add column if not exists is_owner   boolean     not null default false;
alter table public.admins add column if not exists created_at timestamptz not null default now();

-- Store emails in lower case so the primary key, lookups and the app agree.
-- (Earlier README steps let mixed-case emails in; merge any duplicates.)
delete from public.admins a
  using public.admins b
  where lower(trim(a.email)) = lower(trim(b.email))
    and a.email <> b.email
    and (b.is_owner, a.email) > (a.is_owner, b.email);
update public.admins set email = lower(trim(email)) where email <> lower(trim(email));

create or replace function public.admins_normalise_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(trim(new.email));
  return new;
end $$;

drop trigger if exists admins_normalise_email on public.admins;
create trigger admins_normalise_email before insert or update on public.admins
  for each row execute function public.admins_normalise_email();

-- At most one main admin.
create unique index if not exists admins_single_owner on public.admins (is_owner) where is_owner;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where is_owner
      and email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- Makes p_email the (only) main admin, adding it to the allowlist if needed.
-- Called by the deploy workflow; not callable by app users.
create or replace function public.set_main_admin(p_email text)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_email = '' then
    raise exception 'Main admin email is empty';
  end if;
  update public.admins set is_owner = false where is_owner and email <> v_email;
  insert into public.admins (email, is_owner) values (v_email, true)
    on conflict (email) do update set is_owner = true;
end $$;

revoke execute on function public.set_main_admin(text) from public, anon, authenticated;

-- Row level security for the allowlist itself.
-- Everyone keeps admins_read_self (from the first migration); the main admin
-- can also see, add and remove the other admins.
drop policy if exists admins_owner_read on public.admins;
create policy admins_owner_read on public.admins
  for select to authenticated
  using (public.is_owner());

drop policy if exists admins_owner_insert on public.admins;
create policy admins_owner_insert on public.admins
  for insert to authenticated
  with check (public.is_owner() and not is_owner);

drop policy if exists admins_owner_delete on public.admins;
create policy admins_owner_delete on public.admins
  for delete to authenticated
  using (public.is_owner() and not is_owner);
