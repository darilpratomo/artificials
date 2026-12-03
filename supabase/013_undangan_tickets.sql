-- Entry tickets for the Outsourcing Awards 2026 invitation (public/undangan, worker/undangan.ts).
-- Run once in the Supabase SQL editor after 001–012. Only the Worker (service role)
-- reads or writes this table: RLS is on and there are no policies.
-- Stored: the name a guest typed, their group (L/P, none for VIPs), the VIP invitation
-- number, the number given at the door and two timestamps. No IP, user agent or cookie.
begin;
create table if not exists public.undangan_guests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z2-9]{10}$'),
  name text not null check (char_length(name) between 1 and 80),
  gender text check (gender in ('L', 'P')),
  vip_no int unique check (vip_no between 1 and 999),
  number int check (number > 0),
  registered_at timestamptz not null default now(),
  checked_in_at timestamptz,
  -- Guests have a group; VIP invitations have a VIP number instead, and no door number.
  check ((gender is null) <> (vip_no is null)),
  check (number is null or gender is not null)
);
-- One person per number in each group: a man and a woman with the same number are a pair.
create unique index if not exists undangan_guests_number_idx
  on public.undangan_guests (gender, number) where number is not null;
create index if not exists undangan_guests_registered_idx on public.undangan_guests (registered_at);
alter table public.undangan_guests enable row level security;
revoke all on public.undangan_guests from anon, authenticated;
commit;
