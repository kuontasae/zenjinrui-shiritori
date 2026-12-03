-- 0003: words.position（チェーンの何番目か）を追加する
-- 表示用の #N は DB の id ではなく position を使う。
-- id はテスト投稿の削除などで欠番になり得るため、件数とズレる。
alter table public.words add column if not exists position int;

update public.words w
   set position = t.rn
  from (select id, row_number() over (order by id) as rn from public.words) t
 where t.id = w.id
   and w.position is null;

create unique index if not exists words_position_key on public.words(position);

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
      and exists (select 1 from public.dictionary_words d where hashtextextended(d.reading, 0) = hashtextextended(v_reading, 0) and d.reading = v_reading)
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
  if not exists (select 1 from public.dictionary_words d where hashtextextended(d.reading, 0) = hashtextextended(v_reading, 0) and d.reading = v_reading) then
    insert into public.rejected_words(reading, code) values (v_reading, 'NOT_IN_DICT');
    return jsonb_build_object('ok', false, 'code', 'NOT_IN_DICT',
      'message', '『' || v_reading || '』は辞書に載っていない言葉です');
  end if;

  -- 登録（UNIQUE制約: reading / prev_word_id が二重登録を物理的に防ぐ）
  insert into public.words(reading, display_name, anon_id, prev_word_id, position)
  values (v_reading, v_name, coalesce(p_anon_id, ''), v_head.id, v_state.version + 1)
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
      'position', v_new.position,
      'createdAt', v_new.created_at
    )
  );
end;
$$;

grant execute on function public.submit_word(text, text, text, int) to anon, authenticated;
