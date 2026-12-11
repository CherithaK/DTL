import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

import { AsyncLocalStorage } from 'node:async_hooks';

export const requestDb = new AsyncLocalStorage();
let local;
if (!process.env.VERCEL) {
  const folder = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(folder, {recursive: true});
  local = new DatabaseSync(process.env.DB_PATH || path.join(folder, 'hearth.db'));
  local.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
}

// Each concurrent cloud request has its own private SQLite snapshot.
export const db = new Proxy({}, {
  get(_, property) {
    const connection = requestDb.getStore() || local;
    const value = connection[property];
    return typeof value === 'function' ? value.bind(connection) : value;
  }
});

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS households (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      joining_code TEXT NOT NULL UNIQUE,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      household_id INTEGER REFERENCES households(id) ON DELETE SET NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'cook', 'member')),
      is_cook INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS member_allergies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      allergen TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, allergen)
    );

    CREATE TABLE IF NOT EXISTS meals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER REFERENCES households(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('breakfast', 'lunch', 'dinner')),
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      base_group TEXT,
      base_name TEXT,
      prep_time_mins INTEGER NOT NULL DEFAULT 25,
      servings_default INTEGER NOT NULL DEFAULT 4,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      allergens_unknown INTEGER NOT NULL DEFAULT 0,
      is_seeded INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meal_ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meal_id INTEGER NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
      ingredient_name TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'pcs',
      is_optional INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS meal_variations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meal_id INTEGER NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      allergens_json TEXT NOT NULL DEFAULT '[]',
      excludes_allergens_json TEXT NOT NULL DEFAULT '[]',
      is_allergen_free_option INTEGER NOT NULL DEFAULT 0,
      extra_ingredients_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS pantry_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'pcs',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(household_id, name)
    );

    CREATE TABLE IF NOT EXISTS shopping_list_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      ingredient_name TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'pcs',
      is_checked INTEGER NOT NULL DEFAULT 0,
      added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meal_preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      plan_date TEXT NOT NULL,
      slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner')),
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      meal_id INTEGER NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(household_id, plan_date, slot, user_id, meal_id)
    );

    CREATE TABLE IF NOT EXISTS daily_meal_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      plan_date TEXT NOT NULL,
      slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner')),
      finalised_meal_id INTEGER REFERENCES meals(id) ON DELETE SET NULL,
      selected_variation_ids_json TEXT NOT NULL DEFAULT '[]',
      servings INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'awaiting_preferences' CHECK (status IN ('awaiting_preferences', 'preferences_submitted', 'meal_finalised', 'meal_prepared')),
      override_reason TEXT DEFAULT '',
      finalised_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      finalised_at TEXT,
      prepared_at TEXT,
      UNIQUE(household_id, plan_date, slot)
    );

    CREATE TABLE IF NOT EXISTS meal_selection_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      plan_date TEXT NOT NULL,
      slot TEXT NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner')),
      meal_id INTEGER REFERENCES meals(id) ON DELETE SET NULL,
      meal_name TEXT NOT NULL,
      satisfied_user_ids_json TEXT NOT NULL DEFAULT '[]',
      total_members_count INTEGER NOT NULL DEFAULT 1,
      finalised_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS consumption_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      plan_id INTEGER REFERENCES daily_meal_plans(id) ON DELETE SET NULL,
      meal_id INTEGER REFERENCES meals(id) ON DELETE SET NULL,
      confirmed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      items_json TEXT NOT NULL DEFAULT '[]',
      confirmed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
