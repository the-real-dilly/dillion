CREATE TABLE kitchen (id INTEGER PRIMARY KEY, subject TEXT NOT NULL, secret TEXT NOT NULL, last_step INTEGER NOT NULL DEFAULT -1, session TEXT, expires INTEGER);
--> statement-breakpoint
CREATE TABLE throttle (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE records (name TEXT PRIMARY KEY, value TEXT NOT NULL, revision INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE orders (id TEXT PRIMARY KEY, ticket TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, pickup TEXT NOT NULL, status TEXT NOT NULL, details TEXT NOT NULL, total INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX pickup_status ON orders(pickup,status);
--> statement-breakpoint
CREATE INDEX orders_created ON orders(created);
