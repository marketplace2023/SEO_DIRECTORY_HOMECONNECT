BEGIN;
CREATE TABLE IF NOT EXISTS service_city (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  country TEXT NOT NULL
);
INSERT INTO service_city(id,name,region,country)
SELECT DISTINCT ON (catalog_id) catalog_id,city_name,'','' FROM contractor_city
WHERE catalog_id IS NOT NULL AND catalog_id<>''
ORDER BY catalog_id, position
ON CONFLICT DO NOTHING;
ALTER TABLE contractor_city
  ADD CONSTRAINT contractor_city_catalog_fk FOREIGN KEY (catalog_id) REFERENCES service_city(id);
INSERT INTO schema_migration(id) VALUES('011_service_city_catalog') ON CONFLICT DO NOTHING;
COMMIT;
