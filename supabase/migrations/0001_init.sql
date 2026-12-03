-- 全人類しりとり 初期スキーマ
-- 設計の要点:
--   * チェーンは1本だけ。状態は chain_state (id=1 の1行) が持ち、version が継続回数と一致する
--   * 投稿は submit_word RPC の中でのみ行う（1トランザクション＋行ロック＋楽観ロック）
--   * words.reading と words.prev_word_id に UNIQUE 制約を張り、二重登録を物理的に防ぐ

create table public.chain_state (
  id int primary key check (id = 1),
  current_word_id bigint,
  version int not null default 0
);

create table public.words (
  id bigint generated always as identity primary key,
  reading text not null unique,               -- 正規化済みひらがな読み（使用済み判定キー）
  display_name text not null default '名無しの人類',
  anon_id text not null,                      -- 匿名ID（localStorage発行）
  prev_word_id bigint unique references public.words(id),  -- 1つの言葉の「次」は1つだけ
  created_at timestamptz not null default now()
);

create table public.dictionary_words (
  reading text primary key,                   -- 正規化済みひらがな読み
  source text not null default ''             -- 出典 (sudachidict / neologd / jmdict / jmnedict 等)
);

create table public.ng_words (
  reading text primary key                    -- モデレーション用（辞書の有効性とは別）
);

create table public.rejected_words (
  id bigint generated always as identity primary key,
  reading text not null,
  code text not null,
  created_at timestamptz not null default now()
);

alter table public.chain_state
  add constraint chain_state_current_word_fk
  foreign key (current_word_id) references public.words(id);

-- ============ かな判定ヘルパー（lib/kana.ts と同一ルール） ============

-- カタカナ→ひらがな正規化
create or replace function public.shiritori_normalize(input text)
returns text language sql immutable as $$
  select translate(
    regexp_replace(coalesce(input, ''), '\s', '', 'g'),
    'ァィゥェォャュョッアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヰヱヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポヴヵヶ',
    'ぁぃぅぇぉゃゅょっあいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔゕゖ'
  );
$$;

-- 小さいかな→大きいかな
create or replace function public.shiritori_promote(ch text)
returns text language sql immutable as $$
  select translate(ch, 'ぁぃぅぇぉゃゅょっゎゕゖ', 'あいうえおやゆよつわかけ');
$$;

create or replace function public.shiritori_first_kana(reading text)
returns text language sql immutable as $$
  select public.shiritori_promote(left(reading, 1));
$$;

-- 最後のかな: 末尾の「ー」は直前のかなに戻す
create or replace function public.shiritori_last_kana(reading text)
returns text language sql immutable as $$
  select public.shiritori_promote(
    right(regexp_replace(reading, 'ー+$', ''), 1)
  );
$$;

-- ============ 投稿RPC（全判定を1トランザクションで実施） ============
-- 戻り値は lib/types.ts の SubmitResult と同じ形の JSON。

create or replace function public.submit_word(
  p_raw_word text,
  p_display_name text,
  p_anon_id text,
  p_base_version int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reading text := public.shiritori_normalize(p_raw_word);
  v_name text := coalesce(nullif(btrim(coalesce(p_display_name, '')), ''), '名無しの人類');
  v_state public.chain_state%rowtype;
  v_head public.words%rowtype;
  v_new public.words%rowtype;
  v_still_usable boolean;
begin
  if v_reading = '' then
    insert into public.rejected_words(reading, code) values (v_reading, 'EMPTY');
    return jsonb_build_object('ok', false, 'code', 'EMPTY',
      'message', '言葉を入力してね');
  end if;

  if v_reading !~ '^[ぁ-ゖー]+$' then
    insert into public.rejected_words(reading, code) values (v_reading, 'NOT_KANA');
    return jsonb_build_object('ok', false, 'code', 'NOT_KANA',
      'message', '漢字は使えません。読み（かな）で入力してね');
  end if;

  -- チェーン状態を行ロックし、以降の判定と登録を直列化する（先着1人だけが通る）
  select * into v_state from public.chain_state where id = 1 for update;
  select * into v_head from public.words where id = v_state.current_word_id;

  -- 先越され（楽観ロック）: 見ていたバージョンが古い
  if p_base_version <> v_state.version then
    v_still_usable :=
      v_head.id is not null
      and public.shiritori_first_kana(v_reading) = public.shiritori_last_kana(v_head.reading)
      and public.shiritori_last_kana(v_reading) <> 'ん'
      and not exists (select 1 from public.words w where w.reading = v_reading)
      and exists (select 1 from public.dictionary_words d where d.reading = v_reading)
      and not exists (select 1 from public.ng_words n where n.reading = v_reading);
    insert into public.rejected_words(reading, code) values (v_reading, 'STALE_VERSION');
    return jsonb_build_object(
      'ok', false, 'code', 'STALE_VERSION',
      'message', '先に' || v_head.display_name || 'さんが『' || v_head.reading || '』で繋ぎました',
      'winner', jsonb_build_object('reading', v_head.reading, 'displayName', v_head.display_name),
      'stillUsable', v_still_usable,
      'newHead', v_head.reading,
      'newNextKana', public.shiritori_last_kana(v_head.reading)
    );
  end if;

  -- 同じ人の連続投稿は禁止
  if v_head.id is not null and v_head.anon_id = p_anon_id and coalesce(p_anon_id, '') <> '' then
    insert into public.rejected_words(reading, code) values (v_reading, 'CONSECUTIVE');
    return jsonb_build_object('ok', false, 'code', 'CONSECUTIVE',
      'message', '同じ人は連続で繋げられません。誰かが繋ぐのを待ってね');
  end if;

  -- 最初のかな
  if v_head.id is not null
     and public.shiritori_first_kana(v_reading) <> public.shiritori_last_kana(v_head.reading) then
    insert into public.rejected_words(reading, code) values (v_reading, 'BAD_START');
    return jsonb_build_object('ok', false, 'code', 'BAD_START',
      'message', '『' || public.shiritori_last_kana(v_head.reading) ||
                 '』から始まる言葉じゃないと繋げられないよ（今は ' || v_head.reading || ' の次）');
  end if;

  -- 「ん」終わり
  if public.shiritori_last_kana(v_reading) = 'ん' then
    insert into public.rejected_words(reading, code) values (v_reading, 'END_N');
    return jsonb_build_object('ok', false, 'code', 'END_N',
      'message', '『ん』で終わる言葉は使えません。しりとりが終わっちゃう');
  end if;

  -- 使用済み
  if exists (select 1 from public.words w where w.reading = v_reading) then
    insert into public.rejected_words(reading, code) values (v_reading, 'ALREADY_USED');
    return jsonb_build_object('ok', false, 'code', 'ALREADY_USED',
      'message', '『' || v_reading || '』はもう使われています');
  end if;

  -- モデレーションNG（辞書の有効性とは別）
  if exists (select 1 from public.ng_words n where n.reading = v_reading) then
    insert into public.rejected_words(reading, code) values (v_reading, 'NG_WORD');
    return jsonb_build_object('ok', false, 'code', 'NG_WORD',
      'message', 'その言葉は使えません');
  end if;

  -- 辞書チェック（出典のある言葉なら何でもOK。本当に作られた造語だけを弾く）
  if not exists (select 1 from public.dictionary_words d where d.reading = v_reading) then
    insert into public.rejected_words(reading, code) values (v_reading, 'NOT_IN_DICT');
    return jsonb_build_object('ok', false, 'code', 'NOT_IN_DICT',
      'message', '『' || v_reading || '』は辞書に載っていない言葉です');
  end if;

  -- 登録（UNIQUE制約: reading / prev_word_id が二重登録を物理的に防ぐ）
  insert into public.words(reading, display_name, anon_id, prev_word_id)
  values (v_reading, v_name, coalesce(p_anon_id, ''), v_head.id)
  returning * into v_new;

  update public.chain_state
     set current_word_id = v_new.id, version = version + 1
   where id = 1
   returning * into v_state;

  return jsonb_build_object(
    'ok', true,
    'version', v_state.version,
    'word', jsonb_build_object(
      'id', v_new.id,
      'reading', v_new.reading,
      'displayName', v_new.display_name,
      'anonId', v_new.anon_id,
      'prevWordId', v_new.prev_word_id,
      'createdAt', v_new.created_at
    )
  );
end;
$$;

grant execute on function public.submit_word(text, text, text, int) to anon, authenticated;

-- ============ RLS ============
-- 読み取りは公開、書き込みは RPC (security definer) 経由のみ。

alter table public.chain_state enable row level security;
alter table public.words enable row level security;
alter table public.dictionary_words enable row level security;
alter table public.ng_words enable row level security;
alter table public.rejected_words enable row level security;

create policy "words are public to read"
  on public.words for select using (true);
create policy "chain_state is public to read"
  on public.chain_state for select using (true);
-- dictionary_words / ng_words / rejected_words はポリシーなし = anon からは読めない
-- （判定は RPC 内でのみ行う）

-- ============ Realtime ============
do $$
begin
  alter publication supabase_realtime add table public.words;
exception
  when undefined_object then
    raise notice 'supabase_realtime publication not found, skip';
  when duplicate_object then
    raise notice 'words already in publication, skip';
end $$;

-- ============ 初期データ: 最初の言葉 ============
insert into public.words(reading, display_name, anon_id, prev_word_id)
values ('しりとり', '名無しの人類', 'system', null);

insert into public.chain_state(id, current_word_id, version)
select 1, id, 1 from public.words where reading = 'しりとり';
