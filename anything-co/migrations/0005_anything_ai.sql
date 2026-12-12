-- Add the new product to already-published directories without replacing owner
-- edits, reordering existing entries or modifying the roadmap archive. Empty
-- installations use src/default.json until their first edit.
UPDATE site
SET content = json_set(content, '$.products', json((
      SELECT json_group_array(json(item))
      FROM (
        SELECT '{"title":"Anything AI","url":"https://ai.anything-co.workers.dev/","description":"Chat, rewrite a draft, summarize notes, or turn an idea into a plan."}' AS item
        UNION ALL SELECT value FROM json_each(site.content, '$.products')
      )
    ))),
    revision = revision + 1
WHERE id = 1 AND json_type(content, '$.products') = 'array'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(site.content, '$.products')
    WHERE lower(json_extract(value, '$.title')) = 'anything ai'
       OR rtrim(lower(json_extract(value, '$.url')), '/') = 'https://ai.anything-co.workers.dev'
  );
