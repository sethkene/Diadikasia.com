-- Diadikasia: Targeted Removal of Original Scaffold/Demo Procedures
--
-- Identifies ONLY the 11 original scaffold/demo rows inserted by supabase/seed.sql:
--   1. submission_id IS NULL (not linked to any instructor video submission)
--   2. author_id IS NULL (not authored by any registered profile)
--   3. storage_path IS NULL AND external_video_url IS NULL (no uploaded/linked video)
--   4. Exact 7-column match on (discipline, category, title, instructor_display, organization, region, duration)
--
-- Foreign-key integrity:
--   - reels.linked_procedure_id, chat_messages.procedure_id, notifications.procedure_id
--     use ON DELETE SET NULL, preserving all Reels, chats, and notifications.
--   - procedure_progress, saved_procedures, practice_milestones, procedure_comments,
--     and procedure_likes use ON DELETE CASCADE, cleaning up only rows referencing
--     the removed demo procedure IDs while preserving all user profiles and genuine activity.
--   - Genuine instructor-submitted procedures, pending video_submissions, and user profiles
--     are never touched.

delete from public.procedures p
where p.submission_id is null
  and p.author_id is null
  and p.storage_path is null
  and p.external_video_url is null
  and (
    p.discipline,
    p.category,
    p.title,
    p.instructor_display,
    p.organization,
    p.region,
    p.duration
  ) in (
    ('nursing', 'IV Therapy', 'Peripheral IV catheter insertion', 'Amina Garba, RN, Nurse Educator', 'Northern Skills Lab', 'African', '07:20'),
    ('nursing', 'Wound Care', 'Aseptic wound dressing change', 'Sofia Lindqvist, RN, Wound Care Specialist', 'Nordic Wound Care Academy', 'European', '08:30'),
    ('nursing', 'Renal & Urinary', 'Female urinary catheterization', 'Priya Nair, RN, MSc', 'Lakeview College of Nursing', 'Asian', '09:40'),
    ('nursing', 'Medication', 'Giving an intramuscular injection', 'Chidi Okafor, RN, BNSc', 'Lagos Nursing Simulation Hub', 'African', '07:12'),
    ('nursing', 'Fundamentals', 'Measuring blood pressure manually', 'Lena Hartmann, RN, MSc', 'Rhine Clinical Training Centre', 'European', '06:05'),
    ('nursing', 'Emergency & Trauma', 'Adult CPR (basic life support)', 'Kenji Mori, RN, BLS Instructor', 'Sakura Simulation Centre', 'Asian', '06:50'),
    ('surgical', 'Perioperative & Aseptic', 'Surgical hand scrub and gowning', 'Dr. Tobias Wagner, MD, Consultant Surgeon', 'Rhine Teaching Hospital', 'European', '06:48'),
    ('surgical', 'General Surgery', 'Simple interrupted suturing', 'Dr. Fatima Bello, MBBS, FWACS', 'Savannah Surgical Training Unit', 'African', '05:15'),
    ('surgical', 'Perioperative & Aseptic', 'Draping the sterile field', 'Dr. Wei Chen, MD', 'Pearl River Surgical Institute', 'Asian', '04:50'),
    ('surgical', 'Orthopedic', 'Applying a forearm cast', 'Dr. Ioana Pop, MD', 'Carpathian Orthopedic Centre', 'European', '08:05'),
    ('surgical', 'Cardiothoracic', 'Chest drain: setup and assisting', 'Dr. Ngozi Eze, MD, FWACS', 'Lagos Surgical Training Hub', 'African', '09:30')
  );
