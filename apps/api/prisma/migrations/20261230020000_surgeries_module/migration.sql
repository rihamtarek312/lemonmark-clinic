-- The operating list and surgery records become their own module ("surgeries"),
-- so laser and aesthetics clinics can run without them. Existing clinic plans keep it.
UPDATE "SubscriptionPlan" SET modules = array_append(modules, 'surgeries')
  WHERE code IN ('clinic', 'fertility') AND NOT ('surgeries' = ANY(modules));
INSERT INTO "FeatureFlag" (id, "tenantId", key, enabled)
SELECT gen_random_uuid(), f."tenantId", 'surgeries', true
FROM "FeatureFlag" f
JOIN "Subscription" s ON s."tenantId" = f."tenantId"
JOIN "SubscriptionPlan" p ON p.id = s."planId"
WHERE f.key = 'emr' AND f.enabled AND p.code <> 'aesthetics'
ON CONFLICT ("tenantId", key) DO NOTHING;
