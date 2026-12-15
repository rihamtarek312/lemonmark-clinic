-- Dr. Omar Aboali's site and dashboard move from cream to a white background (requested by the clinic).
-- Only changes the value set at go-live; a color chosen later in Settings is left alone.
UPDATE "Tenant" SET "publicBackground" = '#FFFFFF' WHERE slug = 'dromaraboali' AND "publicBackground" = '#FAF6EF';
