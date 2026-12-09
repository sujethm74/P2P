const Database = require("better-sqlite3");
const db = new Database("chat.db");
console.log("Database has connected successfully!");

db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`).run();

db.prepare(`
    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sender_id INTEGER NOT NULL,
        receiver_id INTEGER NOT NULL,
        message TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sender_id) REFERENCES users(id),
        FOREIGN KEY (receiver_id) REFERENCES users(id)
    )
`).run();

const messageColumns = db.pragma("table_info(messages)");
const hasReadAt = messageColumns.some(
    column => column.name === "read_at"
);
if (!hasReadAt) {
    db.exec(`
        ALTER TABLE messages
        ADD COLUMN read_at DATETIME DEFAULT NULL
    `);
    console.log("Message read status column created successfully");
}

db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        owner_id INTEGER NOT NULL,
        contact_id INTEGER NOT NULL,
        display_name TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(owner_id, contact_id),
        FOREIGN KEY (owner_id) REFERENCES users(id),
        FOREIGN KEY (contact_id) REFERENCES users(id)
    )
`);
console.log("Contacts table created successfully");

console.log("Database tables created successfully");
module.exports = db;

