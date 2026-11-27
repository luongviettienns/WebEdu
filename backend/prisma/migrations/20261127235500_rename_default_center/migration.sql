UPDATE "system_settings"
SET "value" = 'Trạm Hán Ngữ Nihao', "updated_at" = CURRENT_TIMESTAMP
WHERE "key" = 'CENTER_NAME'
  AND "value" IN ('Trung Tâm TD Hán Ngữ', 'Trạm Hán ngữ Nihao', 'WebEdu');
