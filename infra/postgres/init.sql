-- Synapse requires C collation. The w4 app database is created automatically (POSTGRES_USER=w4).
CREATE DATABASE synapse ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0;
