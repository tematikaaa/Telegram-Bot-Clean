-- Создаёт таблицы users и workouts
create table if not exists users (
  id bigint primary key,
  username text,
  first_name text,
  last_name text,
  weight numeric null,
  height numeric null,
  gender text null,
  created_at timestamptz default now(),
  notes text
);

create table if not exists workouts (
  id bigserial primary key,
  user_id bigint references users(id) on delete cascade,
  exercise text not null,
  reps int not null,
  weight numeric null,
  date timestamptz default now()
);

create index if not exists workouts_user_exercise_idx on workouts (user_id, exercise, date desc);
