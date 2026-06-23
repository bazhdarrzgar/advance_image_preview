const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error connecting to database:', err.message);
  } else {
    console.log('Connected to SQLite database.');
  }
});

// Initialize database tables
const initDb = () => {
  return new Promise((resolve, reject) => {
    db.run(
      `CREATE TABLE IF NOT EXISTS images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        original_filename TEXT NOT NULL,
        current_filename TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_size INTEGER,
        uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        rotation INTEGER DEFAULT 0,
        flip_h INTEGER DEFAULT 0,
        flip_v INTEGER DEFAULT 0
      )`,
      (err) => {
        if (err) {
          console.error('Error creating images table:', err.message);
          return reject(err);
        }
        
        db.run(
          `CREATE TABLE IF NOT EXISTS excel_files (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL,
            original_filename TEXT NOT NULL,
            headers TEXT NOT NULL,
            data TEXT NOT NULL,
            uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )`,
          (err) => {
            if (err) {
              console.error('Error creating excel_files table:', err.message);
              return reject(err);
            }
            console.log('Database tables initialized.');
            resolve();
          }
        );
      }
    );
  });
};

// Helper to add missing columns in older databases
const addColumnIfNotExists = (tableName, columnName, columnDef) => {
  return new Promise((resolve) => {
    db.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`, (err) => {
      if (err) {
        if (err.message.includes('duplicate column name') || err.message.includes('already exists')) {
          resolve();
        } else {
          console.warn(`Warning adding column ${columnName}:`, err.message);
          resolve();
        }
      } else {
        console.log(`Column ${columnName} added to table ${tableName}.`);
        resolve();
      }
    });
  });
};

// Upgrade database if older schema is present
const upgradeDb = async () => {
  try {
    await initDb();
    await addColumnIfNotExists('images', 'rotation', 'INTEGER DEFAULT 0');
    await addColumnIfNotExists('images', 'flip_h', 'INTEGER DEFAULT 0');
    await addColumnIfNotExists('images', 'flip_v', 'INTEGER DEFAULT 0');
  } catch (error) {
    console.error('Database migration failed:', error);
  }
};

upgradeDb();

module.exports = {
  db,
  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  },
  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  },
  run(sql, params = []) {
    return new Promise(function (resolve, reject) {
      db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ id: this.lastID, changes: this.changes });
      });
    });
  }
};
