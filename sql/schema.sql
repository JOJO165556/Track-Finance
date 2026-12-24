-- Track Finance — schéma Neon (Postgres)
-- À exécuter dans la console SQL de Neon après avoir activé Data API + Neon Auth.
-- RLS : chaque utilisateur ne voit que ses propres lignes (auth.user_id() = claim JWT).

create table if not exists envelopes (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  name text not null,
  type text not null default 'autre',
  color text not null default '#2545D4',
  icon text,
  created_at timestamptz not null default now()
);

create table if not exists incomes (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  date date not null,
  due_date date,
  amount numeric(14,2) not null check (amount > 0),
  source text not null default 'autre',
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  date date not null,
  amount numeric(14,2) not null check (amount > 0),
  envelope_id uuid references envelopes(id) on delete set null,
  description text not null default '',
  status text not null default 'realisee' check (status in ('prevue','realisee')),
  category text not null default 'Autre',
  created_at timestamptz not null default now()
);

create table if not exists allocations (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  income_id uuid not null references incomes(id) on delete cascade,
  envelope_id uuid not null references envelopes(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table if not exists transfers (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  from_envelope_id uuid references envelopes(id) on delete set null,
  to_envelope_id uuid not null references envelopes(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  name text not null,
  target_amount numeric(14,2) not null check (target_amount > 0),
  deadline date,
  icon text,
  color text not null default '#6B4FA0',
  created_at timestamptz not null default now()
);

create table if not exists project_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  project_id uuid not null references projects(id) on delete cascade,
  from_envelope_id uuid references envelopes(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  date date not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists labels (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.user_id()),
  kind text not null check (kind in ('income_source','expense_category')),
  name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, name)
);

-- Index pour les requêtes fréquentes
create index if not exists idx_incomes_user_date on incomes(user_id, date desc);
create index if not exists idx_expenses_user_date on expenses(user_id, date desc);
create index if not exists idx_allocations_income on allocations(income_id);
create index if not exists idx_transfers_env on transfers(to_envelope_id);
create index if not exists idx_contributions_project on project_contributions(project_id);

-- Row-Level Security : chaque table limitée à l'utilisateur du JWT
alter table envelopes enable row level security;
alter table incomes enable row level security;
alter table expenses enable row level security;
alter table allocations enable row level security;
alter table transfers enable row level security;
alter table projects enable row level security;
alter table project_contributions enable row level security;
alter table labels enable row level security;

do $$
declare t text;
begin
  foreach t in array array['envelopes','incomes','expenses','allocations','transfers','projects','project_contributions','labels']
  loop
    execute format('drop policy if exists own_rows on %I', t);
    execute format(
      'create policy own_rows on %I for all to authenticated using ((select auth.user_id()) = user_id) with check ((select auth.user_id()) = user_id)',
      t
    );
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
