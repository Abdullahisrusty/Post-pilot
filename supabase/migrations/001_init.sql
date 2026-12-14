-- Create profiles table with trigger for on-signup profile creation
create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  email text not null,
  full_name text,
  plan text default 'free' not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create social_connections table (server-only: RLS, no client policies)
create table if not exists social_connections (
  user_id uuid references auth.users on delete cascade not null,
  platform text not null,
  access_token text not null,
  refresh_token text,
  expires_at timestamp with time zone,
  account_id text,
  account_name text,
  scopes text[],
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  constraint social_connections_user_id_platform_key unique (user_id, platform)
);

-- Create oauth_sessions table (server-only)
create table if not exists oauth_sessions (
  state uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  platform text not null,
  redirect_uri text not null,
  expires_at timestamp with time zone not null
);

-- Create analytics_snapshots table (RLS: users can select their own rows)
create table if not exists analytics_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  platform text not null,
  metric text not null,
  value text not null,
  period_start timestamp with time zone not null,
  period_end timestamp with time zone not null,
  raw jsonb,
  fetched_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Create subscriptions table (users can select their own row)
create table if not exists subscriptions (
  user_id uuid references auth.users on delete cascade primary key,
  provider_customer_id text,
  provider_subscription_id text unique,
  status text,
  plan text,
  current_period_end timestamp with time zone
);

-- Trigger: create profile on auth.user signup
create or replace function handle_new_user()
returns trigger as $$
begin
  insert into profiles (id, email, full_name, plan)
    values (new.id, new.email, null, 'free');
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function handle_new_user();

-- Enable RLS on all tables
alter table profiles enable row level security;
alter table social_connections enable row level security;
alter table oauth_sessions enable row level security;
alter table analytics_snapshots enable row level security;
alter table subscriptions enable row level security;

-- Profiles: users can read/update their own profile
create policy "profiles_select_own" on profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on profiles
  for update using (auth.uid() = id);

-- social_connections: NO client policies (server-only via service role)

-- oauth_sessions: NO client policies (server-only via service role)

-- analytics_snapshots: users can select their own rows
create policy "analytics_snapshots_select_own" on analytics_snapshots
  for select using (auth.uid() = user_id);

-- subscriptions: users can select their own row
create policy "subscriptions_select_own" on subscriptions
  for select using (auth.uid() = user_id);