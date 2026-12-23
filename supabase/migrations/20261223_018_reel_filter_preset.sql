-- Diadikasia Migration 018: Non-destructive visual filter presets for Reels videos
-- Photos bake the selected filter directly into the lightweight compressed WebP/JPEG
-- (and store 'original' here to prevent double-filtering on playback).
-- Videos store the preset name and render with GPU-accelerated CSS filters in-app (0 KB overhead).

alter table public.reels
  add column if not exists filter_preset text not null default 'original';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'reels_filter_preset_check'
      and conrelid = 'public.reels'::regclass
  ) then
    alter table public.reels
      add constraint reels_filter_preset_check
      check (
        filter_preset in (
          'original',
          'bright_lab',
          'clinical_crisp',
          'crisp_notes',
          'warm_study',
          'diadikasia_teal',
          'mono_clean'
        )
      );
  end if;
end $$;
